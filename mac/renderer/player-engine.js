/*
 * PlayerEngine — wraps one <video> element and picks the right playback path per stream:
 *   .m3u8 → hls.js (MSE), .ts/.flv live → mpegts.js (MSE), everything else → native <video>.
 * Handles fallback URLs, automatic retry/reconnect, stall detection, track lists and cleanup.
 */
(function () {
  'use strict';

  const ext = (url) => { try { return new URL(url).pathname.split('.').pop().toLowerCase(); } catch { return ''; } };

  class PlayerEngine {
    constructor(video) {
      this.video = video;
      this.hls = null;
      this.mpegts = null;
      this.listeners = {};
      this.retry = 0;
      this.maxRetries = 4;
      this.req = null;
      this.lastProgressAt = 0;
      this.lastTime = 0;
      this.stallTimer = null;
      this.retryTimer = null;
      this.token = 0;
      this._bind();
    }

    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    emit(ev, ...a) { (this.listeners[ev] || []).forEach((f) => { try { f(...a); } catch (e) { console.error(e); } }); }

    _bind() {
      const v = this.video;
      const st = (s) => () => this.emit('state', s);
      v.addEventListener('playing', () => { this.retry = 0; this.hasPlayed = true; this.emit('state', 'playing'); });
      v.addEventListener('pause', () => { if (!v.ended) this.emit('state', 'paused'); });
      v.addEventListener('waiting', () => { this.emit('state', 'buffering'); if (this.hasPlayed) this._onRebuffer(); });
      v.addEventListener('stalled', st('buffering'));
      v.addEventListener('loadedmetadata', () => { this.emit('meta'); this.emit('tracks'); });
      v.addEventListener('timeupdate', () => {
        if (v.currentTime !== this.lastTime) { this.lastTime = v.currentTime; this.lastProgressAt = Date.now(); }
        this.emit('time', v.currentTime, this.duration());
      });
      v.addEventListener('ended', () => {
        if (this.req && this.req.live) this._scheduleRetry('Live stream ended');
        else this.emit('ended');
      });
      v.addEventListener('error', () => {
        // hls.js / mpegts.js report their own errors; ignore errors from teardown (empty src).
        if (this.engine !== 'native' || !v.getAttribute('src') || !this.req) return;
        const e = v.error;
        const code = e ? e.code : 0; // 2 network, 3 decode, 4 src not supported
        this._fail(code === 4 || code === 3 ? 'format' : 'network', e && e.message);
      });
      window.addEventListener('online', () => {
        if (this.req && (this.failed || this.retryTimer)) { this.retry = 0; this._start(this.currentURL); }
      });
    }

    /**
     * @param req {url, fallback, live:boolean, startAt:number}
     */
    load(req) {
      this.stop();
      this.req = req;
      this.retry = 0;
      this.triedFallback = false;
      this.rebuffers = 0; this.firstRebufferAt = 0; this.autoSwitched = false;
      this._start(req.url);
    }

    _start(url) {
      this._teardown();
      const token = ++this.token;
      this.failed = false;
      this.hasPlayed = false;
      this.currentURL = url;
      const level = this.req.buffer || 'balanced';
      this.emit('state', 'loading');
      const v = this.video;
      const e = ext(url);
      const live = !!this.req.live;
      this.engine = 'native';

      if (e === 'm3u8' && window.Hls && Hls.isSupported()) {
        this.engine = 'hls';
        // Live: sit a few seconds behind the live edge so there's always video already downloaded.
        const hls = new Hls({
          enableWorker: true, lowLatencyMode: false, backBufferLength: live ? 15 : 60,
          maxBufferLength: live ? 30 : 60, maxMaxBufferLength: 120,
          liveSyncDuration: { fast: 6, balanced: 10, max: 15 }[level] || 10, liveMaxLatencyDuration: { fast: 14, balanced: 22, max: 32 }[level] || 22,
          fragLoadingMaxRetry: 6, manifestLoadingMaxRetry: 3, levelLoadingMaxRetry: 4,
          startPosition: this.req.startAt > 0 ? this.req.startAt : -1,
        });
        this.hls = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, () => { if (token === this.token) { v.play().catch(() => {}); this.emit('tracks'); } });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => this.emit('tracks'));
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => this.emit('tracks'));
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (token !== this.token || !data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !this._mediaRecovered) { this._mediaRecovered = true; hls.recoverMediaError(); return; }
          const kind = data.type === Hls.ErrorTypes.NETWORK_ERROR ? (data.response && data.response.code >= 400 && data.response.code < 500 ? 'refused' : 'network')
            : (data.details && /incompatible|codec|bufferAddCodec/i.test(data.details) ? 'format' : 'network');
          this._fail(kind, data.details, data.response && data.response.code);
        });
        hls.loadSource(url);
        hls.attachMedia(v);
      } else if ((e === 'ts' || e === 'flv') && window.mpegts && mpegts.isSupported()) {
        this.engine = 'mpegts';
        // Raw MPEG-TS arrives in real time; chasing the live edge throws away the little buffer there is,
        // so only "Fast start" chases. The others gather a cushion before playing.
        const p = mpegts.createPlayer({ type: e === 'flv' ? 'flv' : 'mpegts', isLive: live, url }, {
          enableWorker: true, lazyLoad: !live, liveBufferLatencyChasing: live && level === 'fast', liveBufferLatencyMaxLatency: 10, liveBufferLatencyMinRemain: 3,
          autoCleanupSourceBuffer: true, enableStashBuffer: true, stashInitialSize: (level === 'max' ? 1024 : level === 'fast' ? 256 : 512) * 1024,
        });
        this.mpegts = p;
        p.on(mpegts.Events.ERROR, (type, detail, info) => {
          if (token !== this.token) return;
          const code = info && info.code;
          const kind = type === mpegts.ErrorTypes.MEDIA_ERROR ? 'format' : (code >= 400 && code < 500 ? 'refused' : 'network');
          this._fail(kind, `${type} ${detail}`, code);
        });
        p.on(mpegts.Events.MEDIA_INFO, () => this.emit('tracks'));
        p.attachMediaElement(v);
        p.load();
        const cushion = live ? ({ fast: 0, balanced: 2, max: 4 }[level] || 2) : 0;
        const go = () => { const pr = p.play(); if (pr && pr.catch) pr.catch(() => {}); };
        if (!cushion) go();
        else {
          const t0 = Date.now();
          const wait = setInterval(() => {
            if (token !== this.token) { clearInterval(wait); return; }
            const b = v.buffered, ahead = b && b.length ? b.end(b.length - 1) - v.currentTime : 0;
            if (ahead >= cushion || Date.now() - t0 > 8000) { clearInterval(wait); go(); }
          }, 200);
        }
      } else {
        v.src = url;
        if (this.req.startAt > 0) {
          const s = this.req.startAt;
          v.addEventListener('loadedmetadata', () => { if (token === this.token && isFinite(v.duration)) v.currentTime = Math.min(s, Math.max(0, v.duration - 5)); }, { once: true });
        }
        v.play().catch(() => {});
      }
      this.lastProgressAt = Date.now();
      this._watchStall(token);
    }

    _watchStall(token) {
      clearInterval(this.stallTimer);
      this.stallTimer = setInterval(() => {
        if (token !== this.token || this.failed || this.video.paused) return;
        const since = Date.now() - this.lastProgressAt;
        if (since > (this.req.live ? 8000 : 20000)) this._scheduleRetry('Stalled');
      }, 3000);
    }

    /** A live MPEG-TS channel that stalls twice in 2 minutes moves to HLS, which keeps seconds in hand. */
    _onRebuffer() {
      const now = Date.now();
      if (now - this.firstRebufferAt > 120000) { this.firstRebufferAt = now; this.rebuffers = 0; }
      this.rebuffers++;
      if (this.req && this.req.live && !this.autoSwitched && this.rebuffers >= 2 && ext(this.currentURL) === 'ts' && this.req.fallback && ext(this.req.fallback) === 'm3u8') {
        this.autoSwitched = true; this.triedFallback = true; this.rebuffers = 0;
        this.emit('note', 'Switching to a steadier stream…');
        window.native && native.log('info', 'Live stream kept stalling; switched to HLS');
        this._start(this.req.fallback);
      }
    }

    _fail(kind, detail, httpCode) {
      if (this.failed) return;
      window.native && native.log('warn', `Playback error (${this.engine}): ${kind} ${detail || ''} ${httpCode || ''}`);
      // Try the alternate format once (e.g. .ts → .m3u8) before anything else.
      if (this.req.fallback && !this.triedFallback && (kind === 'format' || kind === 'network' || kind === 'refused')) {
        this.triedFallback = true;
        this._start(this.req.fallback);
        return;
      }
      if (kind === 'format') { this.failed = true; this._teardown(); this.emit('error', { kind: 'format' }); return; }
      if (kind === 'refused') { this.failed = true; this._teardown(); this.emit('error', { kind: 'refused', code: httpCode }); return; }
      this._scheduleRetry(detail);
    }

    _scheduleRetry(reason) {
      if (this.retryTimer) return;
      if (this.retry >= this.maxRetries) {
        this.failed = true;
        this._teardown();
        this.emit('error', { kind: 'network', reason });
        return;
      }
      this.retry++;
      this.emit('state', 'reconnecting', this.retry);
      this.emit('reconnect', this.retry);
      const resumeAt = this.req.live ? 0 : this.video.currentTime || this.req.startAt || 0;
      const delay = Math.min(8000, 1000 * 2 ** this.retry);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (!navigator.onLine) { this.failed = true; this.emit('error', { kind: 'offline' }); return; }
        this.req = Object.assign({}, this.req, { startAt: resumeAt });
        this._start(this.currentURL || this.req.url);
      }, delay);
    }

    retryNow() {
      if (!this.req) return;
      this.retry = 0;
      this.triedFallback = false;
      const resumeAt = this.req.live ? 0 : this.video.currentTime || this.req.startAt || 0;
      this.req = Object.assign({}, this.req, { startAt: resumeAt });
      this._start(this.req.url);
    }

    // ── Controls
    play() { return this.video.play().catch(() => {}); }
    pause() { this.video.pause(); }
    get paused() { return this.video.paused; }
    duration() { const d = this.video.duration; return isFinite(d) && !(this.req && this.req.live) ? d : 0; }
    currentTime() { return this.video.currentTime || 0; }
    seek(t) {
      const v = this.video;
      const d = this.duration();
      v.currentTime = d ? Math.min(Math.max(0, t), d - 0.5) : Math.max(0, t);
    }
    /** Seekable window length for live (DVR). 0 for plain live. */
    seekableWindow() {
      const s = this.video.seekable;
      if (!s || !s.length || this.engine === 'mpegts') return 0;
      const w = s.end(s.length - 1) - s.start(0);
      return isFinite(w) ? w : 0;
    }
    liveEdge() { const s = this.video.seekable; return s && s.length ? s.end(s.length - 1) : 0; }
    liveStart() { const s = this.video.seekable; return s && s.length ? s.start(0) : 0; }

    audioTracks() {
      if (this.hls) return this.hls.audioTracks.map((t, i) => ({ id: i, label: t.name || t.lang || `Track ${i + 1}`, lang: t.lang, on: this.hls.audioTrack === i }));
      const at = this.video.audioTracks;
      if (at && at.length) return Array.from(at).map((t, i) => ({ id: i, label: t.label || t.language || `Track ${i + 1}`, lang: t.language, on: t.enabled }));
      return [];
    }
    setAudio(id) {
      if (this.hls) { this.hls.audioTrack = id; return; }
      const at = this.video.audioTracks;
      if (at) Array.from(at).forEach((t, i) => { t.enabled = i === id; });
    }
    subtitleTracks() {
      if (this.hls && this.hls.subtitleTracks.length) {
        return this.hls.subtitleTracks.map((t, i) => ({ id: i, label: t.name || t.lang || `Subtitles ${i + 1}`, lang: t.lang, on: this.hls.subtitleTrack === i }));
      }
      return Array.from(this.video.textTracks || []).filter((t) => t.kind === 'subtitles' || t.kind === 'captions')
        .map((t, i) => ({ id: i, label: t.label || t.language || `Subtitles ${i + 1}`, lang: t.language, on: t.mode === 'showing' }));
    }
    setSubtitle(id) {
      if (this.hls && this.hls.subtitleTracks.length) { this.hls.subtitleTrack = id; this.hls.subtitleDisplay = id >= 0; return; }
      Array.from(this.video.textTracks || []).filter((t) => t.kind === 'subtitles' || t.kind === 'captions')
        .forEach((t, i) => { t.mode = i === id ? 'showing' : 'disabled'; });
    }
    applyLanguagePrefs(audioLang, subLang) {
      const match = (l, want) => l && want && l.toLowerCase().startsWith(want.toLowerCase());
      const a = this.audioTracks();
      const pa = a.find((t) => match(t.lang, audioLang));
      if (pa && !pa.on) this.setAudio(pa.id);
      const s = this.subtitleTracks();
      if (!subLang) { if (s.some((t) => t.on)) this.setSubtitle(-1); }
      else { const ps = s.find((t) => match(t.lang, subLang)); if (ps) this.setSubtitle(ps.id); }
    }

    _teardown() {
      clearInterval(this.stallTimer);
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
      this._mediaRecovered = false;
      if (this.hls) { try { this.hls.destroy(); } catch {} this.hls = null; }
      if (this.mpegts) {
        try { this.mpegts.pause(); this.mpegts.unload(); this.mpegts.detachMediaElement(); this.mpegts.destroy(); } catch {}
        this.mpegts = null;
      }
      const v = this.video;
      try { v.pause(); } catch {}
      v.removeAttribute('src');
      try { v.load(); } catch {}
    }

    /** Release everything (leaving the player screen). */
    stop() {
      this.token++;
      this._teardown();
      this.req = null;
      this.failed = false;
    }
  }

  window.PlayerEngine = PlayerEngine;
})();
