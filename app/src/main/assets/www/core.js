/*
 * IPTVCore — platform-neutral product logic shared by the Mac app (Electron) and, later, the
 * Fire TV app (Android WebView shell / or as the reference for a Kotlin port).
 *
 * Contains: Xtream Codes client + lenient parsing, server URL handling, error model, language
 * filter, library sections (dedupe, categories, search, recently added), favourites/history/resume
 * rules, next-episode logic, live capability rules, and log redaction. No UI, no Node/DOM APIs
 * except `fetch`, which is injectable.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IPTVCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ───────────────────────────── Lenient value helpers ─────────────────────────────

  function str(v) {
    if (v === null || v === undefined || v === false) return null;
    if (typeof v === 'string') { const t = v.trim(); return t ? t : null; }
    if (typeof v === 'number' && isFinite(v)) return Number.isInteger(v) ? String(v) : String(v);
    if (v === true) return '1';
    if (Array.isArray(v)) return v.length ? str(v[0]) : null;
    return null;
  }
  function int(v) {
    if (typeof v === 'number' && isFinite(v)) return Math.trunc(v);
    if (typeof v === 'string') { const n = Number(v.trim()); return v.trim() !== '' && isFinite(n) ? Math.trunc(n) : null; }
    if (typeof v === 'boolean') return v ? 1 : 0;
    return null;
  }
  function num(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v === 'string') { const n = Number(v.trim().replace(',', '.')); return v.trim() !== '' && isFinite(n) ? n : null; }
    return null;
  }
  function bool(v) {
    if (typeof v === 'boolean') return v;
    const i = int(v);
    if (i !== null) return i !== 0;
    return typeof v === 'string' && /^(true|yes)$/i.test(v);
  }
  function first(obj, ...keys) {
    for (const k of keys) { const s = str(obj && obj[k]); if (s !== null) return s; }
    return null;
  }
  /** Lowercased, accent-insensitive form for matching and search. */
  function fold(s) {
    return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  function b64(s) {
    if (!s || typeof s !== 'string') return s;
    const t = s.trim();
    if (t.length < 4 || t.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return s;
    try {
      let bytes;
      if (typeof Buffer !== 'undefined') bytes = Buffer.from(t, 'base64');
      else bytes = Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return text || s;
    } catch { return s; }
  }
  /** Turns a JSON list response that may be an array, an index-keyed object, or an empty sentinel into an array. */
  function asList(data) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') {
      const keys = Object.keys(data);
      if (!keys.length) return [];
      return keys.sort((a, b) => (Number(a) || 0) - (Number(b) || 0)).map((k) => data[k]).filter((x) => x && typeof x === 'object');
    }
    return [];
  }

  // ───────────────────────────── Errors ─────────────────────────────

  const ERR = {
    invalidServerURL: ['That server address doesn\'t look right.', 'Enter the full address your provider gave you, for example https://example.com:8080.'],
    invalidCredentials: ['The username or password was not accepted.', 'Check the username and password with your provider. They are case-sensitive.'],
    accountInactive: ['This account is not active.', 'Contact your provider to renew or re-enable the subscription.'],
    unreachable: ['The server couldn\'t be reached.', 'Check your internet connection and the server address.'],
    timeout: ['The server took too long to respond.', 'The server may be busy. Try again in a moment.'],
    secureConnectionFailed: ['A secure connection to the server couldn\'t be established.', 'Try the http:// version of the address if your provider supports it.'],
    httpStatus: ['The server returned an error.', 'Try again later. If it keeps happening, contact your provider.'],
    unsupportedResponse: ['The server\'s response wasn\'t understood.', 'This server may not be Xtream Codes-compatible.'],
    cancelled: ['The request was cancelled.', ''],
  };

  class XtreamError extends Error {
    constructor(code, detail, status) {
      const [msg, hint] = ERR[code] || ERR.unsupportedResponse;
      let message = msg;
      if (code === 'accountInactive' && detail) message = `This account is ${String(detail).toLowerCase()}.`;
      if (code === 'httpStatus' && status) message = `The server returned an error (HTTP ${status}).`;
      if (code === 'unsupportedResponse' && detail) message = detail;
      super(message);
      this.name = 'XtreamError';
      this.code = code;
      this.detail = detail || null;
      this.status = status || null;
      this.hint = code === 'httpStatus' && status === 404 ? 'This address doesn\'t appear to be an Xtream Codes-compatible server.'
        : code === 'unreachable' && detail ? `${hint} (${detail})` : hint;
    }
    get isTransport() { return this.code === 'unreachable' || this.code === 'timeout' || this.code === 'secureConnectionFailed'; }
    toJSON() { return { code: this.code, message: this.message, hint: this.hint, status: this.status }; }
  }

  function mapError(e) {
    if (e instanceof XtreamError) return e;
    if (e && e.name === 'AbortError') return new XtreamError('timeout');
    const c = (e && (e.cause && (e.cause.code || e.cause.name))) || (e && e.code) || '';
    const m = String((e && e.message) || '') + ' ' + String((e && e.cause && e.cause.message) || '');
    if (/TIMEOUT|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|HeadersTimeout/i.test(c + m)) return new XtreamError('timeout');
    if (/CERT|SSL|TLS|self.signed|unable to verify/i.test(c + m)) return new XtreamError('secureConnectionFailed');
    if (/ENOTFOUND|EAI_AGAIN/i.test(c + m)) return new XtreamError('unreachable', 'Server name not found');
    if (/ECONNREFUSED/i.test(c + m)) return new XtreamError('unreachable', 'Connection refused');
    if (/ECONNRESET|socket hang up|other side closed/i.test(c + m)) return new XtreamError('unreachable', 'Connection lost');
    if (/ENETUNREACH|EHOSTUNREACH|ENOTCONN|offline|Failed to fetch|NetworkError/i.test(c + m)) return new XtreamError('unreachable', 'No network connection');
    return new XtreamError('unreachable', (e && e.message) || 'Network error');
  }

  // ───────────────────────────── Server addresses ─────────────────────────────

  /** Candidate base URLs for user input, most secure first. */
  function serverCandidates(raw) {
    let s = String(raw || '').trim();
    if (!s || /\s/.test(s)) return [];
    const hadScheme = /^https?:\/\//i.test(s);
    if (!hadScheme) s = 'https://' + s;
    let u;
    try { u = new URL(s); } catch { return []; }
    if (!u.hostname) return [];
    let path = u.pathname.replace(/\/(player_api|get|xmltv|panel_api)\.php$/i, '').replace(/\/+$/, '');
    const base = `${u.protocol.toLowerCase()}//${u.host}${path}`;
    if (hadScheme) return [base];
    return [base, `http://${u.host}${path}`];
  }

  // ───────────────────────────── Model normalisers ─────────────────────────────

  function category(r) {
    const id = first(r, 'category_id');
    if (!id) return null;
    const p = first(r, 'parent_id');
    return { id, name: first(r, 'category_name') || 'Uncategorised', parentId: p && p !== '0' ? p : null };
  }
  function liveChannel(r) {
    const id = int(r && r.stream_id);
    if (id === null) return null;
    return {
      id, number: int(r.num), name: first(r, 'name') || `Channel ${id}`, logo: first(r, 'stream_icon'),
      epgId: first(r, 'epg_channel_id'), categoryId: first(r, 'category_id'), added: int(r.added),
      hasArchive: bool(r.tv_archive), archiveDays: int(r.tv_archive_duration) || 0,
    };
  }
  function movie(r) {
    const id = int(r && r.stream_id);
    if (id === null) return null;
    return {
      id, number: int(r.num), name: first(r, 'name', 'title') || `Movie ${id}`, poster: first(r, 'stream_icon', 'cover'),
      categoryId: first(r, 'category_id'), added: int(r.added), rating: num(r.rating), ext: first(r, 'container_extension'),
    };
  }
  function series(r) {
    const id = int(r && r.series_id);
    if (id === null) return null;
    const bd = Array.isArray(r.backdrop_path) ? str(r.backdrop_path[0]) : str(r.backdrop_path);
    const rd = first(r, 'releaseDate', 'release_date');
    return {
      id, number: int(r.num), name: first(r, 'name', 'title') || `Series ${id}`, cover: first(r, 'cover'),
      plot: first(r, 'plot'), cast: first(r, 'cast'), director: first(r, 'director'), genre: first(r, 'genre'),
      releaseDate: rd, year: rd && rd.length >= 4 ? rd.slice(0, 4) : null, added: int(r.last_modified),
      rating: num(r.rating), backdrop: bd, categoryId: first(r, 'category_id'),
    };
  }
  function episode(r, seasonKey) {
    const id = first(r, 'id', 'stream_id');
    if (!id) return null;
    const info = r.info && typeof r.info === 'object' && !Array.isArray(r.info) ? r.info : {};
    let season = int(r.season);
    const sk = int(seasonKey);
    if (season === null) season = sk !== null ? sk : 1;
    else if (season === 1 && sk !== null && sk !== 1) season = sk;
    const number = int(r.episode_num) || 0;
    return {
      id, season, number, title: first(r, 'title', 'name') || `Episode ${number}`, ext: first(r, 'container_extension'),
      plot: first(info, 'plot', 'overview'), image: first(info, 'movie_image', 'cover_big'),
      duration: int(info.duration_secs), rating: num(info.rating), releaseDate: first(info, 'releasedate', 'air_date'),
    };
  }
  function parseSeriesInfo(data, seriesId) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new XtreamError('unsupportedResponse', 'Series details were in an unexpected format.');
    const eps = [];
    const e = data.episodes;
    if (e && !Array.isArray(e) && typeof e === 'object') {
      for (const k of Object.keys(e)) for (const r of asList(e[k])) { const x = episode(r, k); if (x) eps.push(x); }
    } else if (Array.isArray(e)) {
      for (const item of e) {
        if (Array.isArray(item)) for (const r of item) { const x = episode(r); if (x) eps.push(x); }
        else { const x = episode(item); if (x) eps.push(x); }
      }
    }
    const seen = new Set();
    const episodes = eps.filter((x) => !seen.has(x.id) && seen.add(x.id)).sort((a, b) => a.season - b.season || a.number - b.number);
    const seasons = asList(data.seasons).map((s) => ({
      number: int(s.season_number), name: first(s, 'name'), cover: first(s, 'cover_big', 'cover'), overview: first(s, 'overview'),
    })).filter((s) => s.number !== null).sort((a, b) => a.number - b.number);
    const info = data.info && typeof data.info === 'object' && !Array.isArray(data.info) ? data.info : {};
    return {
      seriesId, seasons, episodes, fetchedAt: Date.now(),
      plot: first(info, 'plot'), genre: first(info, 'genre'), cast: first(info, 'cast'),
      releaseDate: first(info, 'releaseDate', 'release_date'), rating: num(info.rating), cover: first(info, 'cover'),
      backdrop: Array.isArray(info.backdrop_path) ? str(info.backdrop_path[0]) : str(info.backdrop_path),
    };
  }
  function playableSeasons(details) { return [...new Set(details.episodes.map((e) => e.season))].sort((a, b) => a - b); }

  function parseVodInfo(data) {
    const info = data && data.info && typeof data.info === 'object' && !Array.isArray(data.info) ? data.info : {};
    const md = data && data.movie_data && typeof data.movie_data === 'object' && !Array.isArray(data.movie_data) ? data.movie_data : {};
    const rd = first(info, 'releasedate', 'release_date', 'releaseDate');
    return {
      plot: first(info, 'plot', 'description'), genre: first(info, 'genre'), releaseDate: rd, year: rd && rd.length >= 4 ? rd.slice(0, 4) : null,
      duration: int(info.duration_secs), durationText: first(info, 'duration'), rating: num(info.rating),
      cast: first(info, 'cast', 'actors'), director: first(info, 'director'), poster: first(info, 'movie_image', 'cover_big'),
      backdrop: Array.isArray(info.backdrop_path) ? str(info.backdrop_path[0]) : str(info.backdrop_path), ext: first(md, 'container_extension'),
    };
  }

  function parseEPG(data) {
    const list = asList(data && data.epg_listings);
    const out = [];
    for (const r of list) {
      let start = int(r.start_timestamp), end = int(r.stop_timestamp) || int(r.end_timestamp);
      if (start === null && r.start) start = Date.parse(String(r.start).replace(' ', 'T') + 'Z') / 1000;
      if (end === null && (r.end || r.stop)) end = Date.parse(String(r.end || r.stop).replace(' ', 'T') + 'Z') / 1000;
      if (!start || !end || end <= start) continue;
      const title = b64(str(r.title) || '') || 'Untitled programme';
      out.push({
        id: str(r.id) || String(start), title, description: r.description ? b64(str(r.description)) : null,
        start: start * 1000, end: end * 1000, hasArchive: bool(r.has_archive),
      });
    }
    const seen = new Set();
    return out.sort((a, b) => a.start - b.start).filter((e) => !seen.has(e.start) && seen.add(e.start));
  }

  function parseAccount(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new XtreamError('unsupportedResponse', 'The server did not return Xtream Codes account data.');
    }
    const u = data.user_info;
    if (!u || typeof u !== 'object') throw new XtreamError('invalidCredentials');
    const s = data.server_info || {};
    const exp = int(u.exp_date);
    return {
      auth: int(u.auth) === 1, status: str(u.status), expiresAt: exp && exp > 946684800 ? exp * 1000 : null,
      isTrial: int(u.is_trial) === 1, activeConnections: int(u.active_cons), maxConnections: int(u.max_connections),
      allowedFormats: Array.isArray(u.allowed_output_formats) ? u.allowed_output_formats.map(str).filter(Boolean) : [],
      serverTimezone: str(s.timezone), message: str(u.message),
    };
  }

  // ───────────────────────────── Client ─────────────────────────────

  function enc(s) { return encodeURIComponent(s); }

  class XtreamClient {
    /** @param creds {server, username, password}; @param fetchImpl optional fetch */
    constructor(creds, fetchImpl, userAgent) {
      this.creds = creds;
      this.fetch = fetchImpl || ((...a) => fetch(...a));
      this.userAgent = userAgent || 'IPTVPlayer/1.0';
    }
    get base() { return this.creds.server.replace(/\/+$/, ''); }
    apiURL(action, params) {
      const q = [`username=${enc(this.creds.username)}`, `password=${enc(this.creds.password)}`];
      if (action) q.push(`action=${enc(action)}`);
      for (const k of Object.keys(params || {}).sort()) q.push(`${enc(k)}=${enc(params[k])}`);
      return `${this.base}/player_api.php?${q.join('&')}`;
    }
    xmltvURL() { return `${this.base}/xmltv.php?username=${enc(this.creds.username)}&password=${enc(this.creds.password)}`; }
    liveURL(id, format) { return `${this.base}/live/${enc(this.creds.username)}/${enc(this.creds.password)}/${id}.${format === 'm3u8' ? 'm3u8' : 'ts'}`; }
    movieURL(id, ext) { return `${this.base}/movie/${enc(this.creds.username)}/${enc(this.creds.password)}/${id}.${ext || 'mp4'}`; }
    episodeURL(id, ext) { return `${this.base}/series/${enc(this.creds.username)}/${enc(this.creds.password)}/${enc(id)}.${ext || 'mp4'}`; }
    /** /timeshift/{u}/{p}/{minutes}/{YYYY-MM-DD:HH-MM}/{id}.{ext}, start in the server's timezone. */
    catchupURL(id, programme, serverTimezone, format) {
      const minutes = Math.max(1, Math.ceil((programme.end - programme.start) / 60000));
      let parts;
      try {
        const f = new Intl.DateTimeFormat('en-GB', { timeZone: serverTimezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
        parts = Object.fromEntries(f.formatToParts(new Date(programme.start)).map((p) => [p.type, p.value]));
      } catch {
        const d = new Date(programme.start);
        const p2 = (n) => String(n).padStart(2, '0');
        parts = { year: d.getUTCFullYear(), month: p2(d.getUTCMonth() + 1), day: p2(d.getUTCDate()), hour: p2(d.getUTCHours()), minute: p2(d.getUTCMinutes()) };
      }
      const hour = parts.hour === '24' ? '00' : parts.hour;
      const start = `${parts.year}-${parts.month}-${parts.day}:${hour}-${parts.minute}`;
      return `${this.base}/timeshift/${enc(this.creds.username)}/${enc(this.creds.password)}/${minutes}/${start}/${id}.${format === 'm3u8' ? 'm3u8' : 'ts'}`;
    }

    async getJSON(url, timeoutMs = 30000) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      let res, text;
      try {
        res = await this.fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': this.userAgent, Accept: 'application/json,*/*' }, redirect: 'follow' });
        text = await res.text();
      } catch (e) {
        throw mapError(e);
      } finally { clearTimeout(t); }
      if (res.status === 401 || res.status === 403) throw new XtreamError('invalidCredentials');
      if (res.status < 200 || res.status >= 300) throw new XtreamError('httpStatus', null, res.status);
      const trimmed = text.trim();
      if (!trimmed || trimmed === 'null' || trimmed === 'false') return null;
      try { return JSON.parse(trimmed); } catch {
        if (/<html|<!doctype/i.test(trimmed.slice(0, 300))) throw new XtreamError('unsupportedResponse', 'The address responded with a web page, not Xtream Codes data.');
        throw new XtreamError('unsupportedResponse');
      }
    }

    async authenticate() {
      const data = await this.getJSON(this.apiURL(null), 20000);
      const acc = parseAccount(data);
      if (!acc.auth) throw new XtreamError('invalidCredentials');
      if (acc.status && acc.status.toLowerCase() !== 'active') throw new XtreamError('accountInactive', acc.status);
      return acc;
    }
    async categories(kind) {
      const action = { live: 'get_live_categories', movie: 'get_vod_categories', series: 'get_series_categories' }[kind];
      return asList(await this.getJSON(this.apiURL(action))).map(category).filter(Boolean);
    }
    async liveStreams() { return asList(await this.getJSON(this.apiURL('get_live_streams'), 120000)).map(liveChannel).filter(Boolean); }
    async movies() { return asList(await this.getJSON(this.apiURL('get_vod_streams'), 180000)).map(movie).filter(Boolean); }
    async series() { return asList(await this.getJSON(this.apiURL('get_series'), 180000)).map(series).filter(Boolean); }
    async movieDetails(id) { return parseVodInfo(await this.getJSON(this.apiURL('get_vod_info', { vod_id: String(id) }))); }
    async seriesDetails(id) { return parseSeriesInfo(await this.getJSON(this.apiURL('get_series_info', { series_id: String(id) })), id); }
    async shortEPG(id, limit = 12) {
      try { return parseEPG(await this.getJSON(this.apiURL('get_short_epg', { stream_id: String(id), limit: String(limit) }))); } catch { return []; }
    }
    async fullEPG(id) {
      try { return parseEPG(await this.getJSON(this.apiURL('get_simple_data_table', { stream_id: String(id) }), 60000)); } catch { return []; }
    }
  }

  /** Tries each candidate URL; credential errors stop immediately, transport errors fall through. */
  async function connect(server, username, password, fetchImpl, userAgent) {
    const user = String(username || '').trim(), pass = String(password || '').trim();
    if (!user || !pass) throw new XtreamError('invalidCredentials');
    const candidates = serverCandidates(server);
    if (!candidates.length) throw new XtreamError('invalidServerURL');
    let last = new XtreamError('invalidServerURL');
    for (const url of candidates) {
      const creds = { server: url, username: user, password: pass };
      try {
        const account = await new XtreamClient(creds, fetchImpl, userAgent).authenticate();
        return { creds, account };
      } catch (e) {
        last = mapError(e);
        if (!last.isTransport) throw last;
      }
    }
    throw last;
  }

  /** Fetches the six catalogue endpoints in parallel; failed parts keep previous data. */
  async function syncLibrary(client, previous, onProgress) {
    const total = 6;
    let done = 0;
    const step = (msg) => { done++; onProgress && onProgress({ done, total, message: msg }); };
    const attempt = async (fn, label) => {
      for (let i = 0; i < 2; i++) {
        try { const r = await fn(); step(`${label} loaded`); return { ok: true, value: r }; } catch (e) {
          const err = mapError(e);
          if (i === 0 && err.isTransport) { await new Promise((r) => setTimeout(r, 1500)); continue; }
          step(`${label} failed`);
          return { ok: false, error: err };
        }
      }
    };
    onProgress && onProgress({ done: 0, total, message: 'Connecting…' });
    const [lc, mc, sc, l, m, s] = await Promise.all([
      attempt(() => client.categories('live'), 'Live categories'),
      attempt(() => client.categories('movie'), 'Movie categories'),
      attempt(() => client.categories('series'), 'Series categories'),
      attempt(() => client.liveStreams(), 'Live channels'),
      attempt(() => client.movies(), 'Movies'),
      attempt(() => client.series(), 'Series'),
    ]);
    const all = [lc, mc, sc, l, m, s];
    if (all.every((r) => !r.ok)) {
      throw all.map((r) => r.error).find((e) => e.code === 'invalidCredentials') || all[0].error;
    }
    const cat = Object.assign({ liveCategories: [], movieCategories: [], seriesCategories: [], live: [], movies: [], series: [] }, previous || {});
    const warnings = [];
    const apply = (r, key, label) => { if (r.ok) cat[key] = r.value; else warnings.push(`${label}: ${r.error.message}`); };
    apply(lc, 'liveCategories', 'Live categories'); apply(mc, 'movieCategories', 'Movie categories'); apply(sc, 'seriesCategories', 'Series categories');
    apply(l, 'live', 'Live channels'); apply(m, 'movies', 'Movies'); apply(s, 'series', 'Series');
    cat.syncedAt = Date.now();
    return { catalog: cat, warnings };
  }

  function needsRefresh(lastSync, maxAgeHours, now = Date.now()) {
    if (!lastSync) return true;
    if (!maxAgeHours) return false;
    return now - lastSync > maxAgeHours * 3600 * 1000;
  }

  // ───────────────────────────── Filter ─────────────────────────────

  const DEFAULT_FILTER = Object.freeze({
    enabled: true,
    /** 'smart' = language-aware (reads "EN -", "UK|", "ENGLISH …", "GERMANY …" etc.); 'keywords' = plain keyword rule. */
    mode: 'smart',
    /** Language/country codes treated as English in smart mode. */
    languages: ['EN', 'ENG', 'ENGLISH', 'UK', 'US', 'GB', 'IE', 'CA', 'AU', 'NZ', 'ALL'],
    /** Smart mode: show categories/titles that carry no language label at all (e.g. "NETFLIX MOVIES"). */
    showUnlabelled: true,
    /** Live TV: keep every sports channel whatever its language (football is often only on foreign channels). */
    alwaysShowSports: true,
    include: ['ALL', 'ENG'], exclude: [], matchMode: 'contains', inheritFromCategory: true, appliesTo: ['live', 'movie', 'series'],
  });

  // Codes providers put in front of names ("EN - Title", "UK| News", "|DE| Film", "[FR] …", "PT/BR - …").
  const LANG_CODES = new Set(('en eng english uk us usa gb ie ca au nz all de ger deu at ch fr fra qc be nl it ita es esp spa la lat mx pt br '
    + 'pl gr cy tr ru ua ar ara ir fa ku kur il he in ind hi pk bn bd cn zh jp ja kr ko ph th vn id my se swe dk dan no nor fi fin is '
    + 'hu cz sk ro bg al hr rs si mk ba bh cg sr ex exyu yu af afr so ma tn dz eg ng za lt lv ee ge az am uz kz mt ag su bo ve hk pe co cl ec py uy do pr gt hn sv ni pa cu asia arab tamil').split(/\s+/));
  // Language/country words that mark a category as non-English when it has no code prefix.
  const FOREIGN_WORDS = ('german germany deutsch deutschland french france francais francaise italy italian italia italiano spain spanish espana espanol '
    + 'latino latin portugal portuguese portugues brasil brazil polska polish greece greek turkish turkey turksih turkiye russian russia russain '
    + 'arabic arab arabia mena osn shahid persian farsi kurdish hebrew israel india indian hindi tamil telugu malayalam punjabi bangla pakistan urdu '
    + 'somalia somali africa african afrikaans philippines filipino pinoy china chinese japan japanese korea korean thai vietnam '
    + 'nordic svenska svensk sweden swedish dansk danske denmark danish norsk norge norway norwegian suomi suomen finland finnish islands iceland icelandic '
    + 'netherlands nederland dutch belgium belgie videoland joyn romania romanian bulgaria bulgariya hungary hungarian magyar czech albania albanian '
    + 'quebec malta maltese croatia serbia bosnia exyu balkan asia asian viaplay afghanistan suriname bolivia venezuela hongkong haiti').split(/\s+/);
  const ENGLISH_WORDS = ['english', 'british', 'american', 'usa', 'uk'];
  const NON_LATIN = /[\u0370-\u03ff\u0400-\u04ff\u0590-\u06ff\u0750-\u077f\u0900-\u0dff\u0e00-\u0e7f\u10a0-\u10ff\u3040-\u9fff\uac00-\ud7af]/;
  const CODE_RE = /^\s*[|[(]?\s*([a-z]{2,6}(?:\/[a-z]{2,4})?)\s*(?:[|\]):\-\u2013])/;

  // Sports channels (any language). Providers sometimes write "SP⚽RTS".
  const SPORT_RE = /(sports?\b|sp\u26bdrts?|\bsport|football|futbol|futebol|fussball|calcio|soccer|\bbein\b|\bdazn\b|\bespn|eleven sports|eurosport|laliga|premier league|premier sports|supersport|setanta|\btsn\b|sportsnet|deportes|deportiv|sportif|\btnt sports|\bssc\b|alkass|arena sport|match!|movistar (deportes|laliga|liga)|\btudn\b|win sports|\bgol\b|rmc sport|sportklub|ziggo sport|\bmutv\b|bar(c|ç)a tv|real madrid tv|lfc tv|chelsea tv|club tv)/;
  function isSports(folded) { return !!folded && SPORT_RE.test(folded); }

  /** Leading language code of a folded name, if it is a known code. */
  const SLASH_CODE_RE = /^\s*([a-z]{2,4}\/[a-z]{2,4})\s/;
  function leadingCode(folded, accepted) {
    const m = CODE_RE.exec(folded) || SLASH_CODE_RE.exec(folded);
    if (!m) return null;
    const parts = m[1].split('/');
    return parts.some((p) => LANG_CODES.has(p) || accepted.has(p)) ? m[1] : null;
  }
  /** 'en' | 'foreign' | null from language words in a folded category name. */
  function wordLanguage(folded) {
    if (!folded) return null;
    for (const w of ENGLISH_WORDS) if (matchKeyword(folded, w, 'wholeWord')) return 'en';
    for (const w of FOREIGN_WORDS) if (matchKeyword(folded, w, 'wholeWord')) return 'foreign';
    return null;
  }

  var WORD_RE = (function () { try { return new RegExp('[\\p{L}\\p{N}]', 'u'); } catch (e) { return /[A-Za-z0-9\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/; } })();
  function isWordChar(c) { return WORD_RE.test(c); }
  function matchKeyword(text, kw, mode) {
    if (mode !== 'wholeWord') return text.includes(kw);
    let from = 0, i;
    while ((i = text.indexOf(kw, from)) !== -1) {
      const before = i === 0 || !isWordChar(text[i - 1]);
      const afterIdx = i + kw.length;
      const after = afterIdx >= text.length || !isWordChar(text[afterIdx]);
      if (before && after) return true;
      from = i + 1;
    }
    return false;
  }

  class ContentFilter {
    constructor(settings) {
      this.s = Object.assign({}, DEFAULT_FILTER, settings || {});
      const prep = (a) => [...new Set((a || []).map((k) => fold(String(k).trim())).filter(Boolean))];
      this.include = prep(this.s.include);
      this.languages = new Set(prep(this.s.languages || DEFAULT_FILTER.languages));
      this.exclude = prep(this.s.exclude);
      this.applies = new Set(this.s.appliesTo || []);
    }
    any(text, list) { for (const k of list) if (matchKeyword(text, k, this.s.matchMode)) return true; return false; }
    /** verdicts: shown | shownByOverride | hiddenNoMarker | hiddenExcluded | hiddenByOverride */
    verdictFolded(name, cat, kind, override, categoryOverride) {
      if (override === 'show') return 'shownByOverride';
      if (override === 'hide') return 'hiddenByOverride';
      if (categoryOverride === 'show') return 'shownByOverride';
      if (categoryOverride === 'hide') return 'hiddenByOverride';
      if (this.exclude.length && (this.any(name, this.exclude) || (cat && this.any(cat, this.exclude)))) return 'hiddenExcluded';
      if (!this.s.enabled || !this.applies.has(kind)) return 'shown';
      if (kind === 'live' && this.s.alwaysShowSports !== false && (isSports(name) || isSports(cat))) return 'shown';
      if (this.s.mode !== 'keywords') return this.smart(name, cat);
      if (!this.include.length) return 'shown';
      if (this.any(name, this.include)) return 'shown';
      if (this.s.inheritFromCategory && cat && this.any(cat, this.include)) return 'shown';
      return 'hiddenNoMarker';
    }
    /** Language-aware rule: title code → category code → category language words → script → unlabelled. */
    smart(name, cat) {
      const ok = (code) => code.split('/').some((p) => this.languages.has(p));
      const nc = leadingCode(name, this.languages);
      if (nc) return ok(nc) ? 'shown' : 'hiddenLanguage';
      const cc = cat ? leadingCode(cat, this.languages) : null;
      if (cc) return ok(cc) ? 'shown' : 'hiddenLanguage';
      const wl = wordLanguage(cat);
      if (wl) return wl === 'en' ? 'shown' : 'hiddenLanguage';
      if (NON_LATIN.test(cat || '') || NON_LATIN.test(name)) return 'hiddenLanguage';
      return this.s.showUnlabelled ? 'shown' : 'hiddenNoMarker';
    }
    verdict(name, categoryName, kind, override, categoryOverride) { return this.verdictFolded(fold(name), categoryName ? fold(categoryName) : null, kind, override, categoryOverride); }
  }
  const isShown = (v) => v === 'shown' || v === 'shownByOverride';
  const VERDICT_TEXT = {
    shown: 'Matches your language filter', shownByOverride: 'Always shown (your choice)', hiddenNoMarker: 'Hidden: no accepted language marker',
    hiddenLanguage: 'Hidden: labelled as another language',
    hiddenExcluded: 'Hidden: matches an excluded keyword', hiddenByOverride: 'Hidden (your choice)',
  };

  // ───────────────────────────── Library sections ─────────────────────────────

  /**
   * Builds a filtered, de-duplicated, indexed view of one content type.
   * @param opts {filter, overrides: {id: 'show'|'hide'}, includeHidden, lockedCategoryIds:Set, includeLocked}
   */
  function buildSection(kind, rawItems, rawCategories, opts) {
    const filter = opts.filter, overrides = opts.overrides || {}, catOverrides = opts.categoryOverrides || {};
    const locked = opts.lockedCategoryIds || new Set();
    const catNames = new Map(), catFolded = new Map();
    for (const c of rawCategories || []) if (!catNames.has(c.id)) { catNames.set(c.id, c.name); catFolded.set(c.id, fold(c.name)); }
    const seen = new Set(), items = [], byId = new Map(), byCategory = new Map(), seenInCat = new Map(), hidden = new Set(), verdicts = new Map(), keys = [];
    for (const it of rawItems || []) {
      const catId = it.categoryId || '_uncategorised';
      if (!opts.includeLocked && locked.has(catId)) continue;
      let v = verdicts.get(it.id);
      const nameFolded = fold(it.name);
      if (!v) { v = filter.verdictFolded(nameFolded, catFolded.get(catId) || null, kind, overrides[it.id], catOverrides[catId]); verdicts.set(it.id, v); }
      if (!isShown(v)) { hidden.add(it.id); if (!opts.includeHidden) continue; }
      let s = seenInCat.get(catId); if (!s) { s = new Set(); seenInCat.set(catId, s); }
      if (!s.has(it.id)) { s.add(it.id); if (!byCategory.has(catId)) byCategory.set(catId, []); byCategory.get(catId).push(it); }
      if (!seen.has(it.id)) { seen.add(it.id); items.push(it); byId.set(it.id, it); keys.push(nameFolded); }
    }
    const categories = [], listed = new Set();
    for (const c of rawCategories || []) {
      if (listed.has(c.id)) continue;
      listed.add(c.id);
      const list = byCategory.get(c.id);
      if (!list || !list.length) continue;
      categories.push({ id: c.id, name: c.name, count: list.length, isHidden: !list.some((x) => !hidden.has(x.id)) });
    }
    for (const id of [...byCategory.keys()].filter((k) => !listed.has(k)).sort()) {
      const list = byCategory.get(id);
      categories.push({ id, name: id === '_uncategorised' ? 'Uncategorised' : 'Other', count: list.length, isHidden: !list.some((x) => !hidden.has(x.id)) });
    }
    return {
      kind, items, byId, byCategory, categories, hiddenIds: hidden, hiddenCount: hidden.size, verdicts, keys, catNames,
      categoryName(item) { return item && item.categoryId ? catNames.get(item.categoryId) || null : null; },
      inCategory(id) { return id ? byCategory.get(id) || [] : items; },
      get(id) { return byId.get(Number(id)) || byId.get(id) || null; },
      search(q, limit = 200) { return searchSection(this, q, limit); },
      recentlyAdded(limit = 30) { return recentlyAdded(this, limit); },
    };
  }

  /** 0 = labelled English, 1 = no language label, 2 = labelled something else ("AR-SUBS - …"). */
  function langRank(name) { return /^\s*(4k-|8k-)?(en|eng|uk|us)\s*(-|\||:)/i.test(name) ? 0 : 1; }
  function searchSection(section, query, limit) {
    var r = searchSection0(section, query, limit);
    if (section.kind === 'live') return r;
    // Films and series often come in many copies: put the ones labelled English first.
    return r.map(function (x, i) { return [langRank(x.name), i, x]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
  }
  function searchSection0(section, query, limit) {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const joined = terms.join(' ');
    const exact = [], prefix = [], other = [];
    for (let i = 0; i < section.keys.length; i++) {
      const k = section.keys[i];
      let ok = true;
      for (const t of terms) if (!k.includes(t)) { ok = false; break; }
      if (!ok) continue;
      const it = section.items[i];
      if (section.hiddenIds.has(it.id)) continue;
      if (k === joined) exact.push(it);
      else if (k.startsWith(terms[0]) || k.includes('| ' + terms[0]) || k.includes('- ' + terms[0]) || k.includes(': ' + terms[0])) prefix.push(it);
      else other.push(it);
      if (exact.length + prefix.length >= limit) break;
    }
    return exact.concat(prefix, other).slice(0, limit);
  }

  function recentlyAdded(section, limit) {
    const dated = section.items.filter((x) => (x.added || 0) > 0 && !section.hiddenIds.has(x.id));
    if (dated.length < 2 || new Set(dated.slice(0, 500).map((x) => x.added)).size < 2) return [];
    return dated.slice().sort((a, b) => b.added - a.added).slice(0, limit);
  }

  // ───────────────────────────── User library ─────────────────────────────

  const Resume = { minPosition: 30, completion: 0.95, tail: 120, saveIntervalMs: 10000 };
  function isCompleted(pos, dur) { return dur > 0 && (pos / dur >= Resume.completion || (dur > 600 && dur - pos <= Resume.tail)); }
  function resumePosition(rec) {
    if (!rec || rec.completed || !(rec.position >= Resume.minPosition)) return null;
    if (rec.duration > 0 && isCompleted(rec.position, rec.duration)) return null;
    return rec.position;
  }
  const refKey = (kind, id) => `${kind}:${id}`;

  function emptyLibrary() { return { favourites: [], history: [], overrides: {}, lastEpisodeBySeries: {} }; }

  const Library = {
    normalize(lib) { return Object.assign(emptyLibrary(), lib || {}); },
    isFavourite(lib, kind, id) { return lib.favourites.some((f) => f.kind === kind && String(f.id) === String(id)); },
    toggleFavourite(lib, kind, id, name, artwork) {
      const on = !Library.isFavourite(lib, kind, id);
      lib.favourites = lib.favourites.filter((f) => !(f.kind === kind && String(f.id) === String(id)));
      lib.removed = lib.removed || {};
      const key = 'f|' + kind + '|' + id;
      if (on) { lib.favourites.unshift({ kind, id: String(id), name, artwork: artwork || null, addedAt: Date.now() }); delete lib.removed[key]; }
      else lib.removed[key] = Date.now(); // remembered so other devices remove it too
      return on;
    },
    favourites(lib, kind) { return lib.favourites.filter((f) => f.kind === kind); },
    record(lib, kind, id) { return lib.history.find((r) => r.kind === kind && String(r.id) === String(id)) || null; },
    upsert(lib, rec) {
      const r = Object.assign({}, rec, { id: String(rec.id), updatedAt: Date.now() });
      if (r.duration > 0) r.completed = isCompleted(r.position || 0, r.duration);
      lib.history = lib.history.filter((x) => !(x.kind === r.kind && x.id === r.id));
      lib.history.unshift(r);
      if (lib.history.length > 500) lib.history.length = 500;
      if (r.kind === 'episode' && r.seriesId != null) lib.lastEpisodeBySeries[String(r.seriesId)] = r.id;
      return r;
    },
    remove(lib, kind, id) {
      lib.history = lib.history.filter((x) => !(x.kind === kind && x.id === String(id)));
      lib.removed = lib.removed || {}; lib.removed['h|' + kind + '|' + id] = Date.now();
    },
    continueWatching(lib, limit = 20) {
      const seenSeries = new Set(), out = [];
      for (const r of lib.history) {
        if (r.kind !== 'movie' && r.kind !== 'episode') continue;
        if (r.seriesId != null) { if (seenSeries.has(r.seriesId)) continue; seenSeries.add(r.seriesId); }
        if (resumePosition(r) !== null) out.push(r);
        if (out.length >= limit) break;
      }
      return out;
    },
    recent(lib, kind, limit = 20) { return lib.history.filter((r) => r.kind === kind).slice(0, limit); },
    overridesFor(lib, kind) {
      const out = {}, p = kind + ':';
      for (const k of Object.keys(lib.overrides)) if (k.startsWith(p)) out[k.slice(p.length)] = lib.overrides[k];
      return out;
    },
    setOverride(lib, kind, id, value) { const k = refKey(kind, id); if (value) lib.overrides[k] = value; else delete lib.overrides[k]; lib.overridesAt = Date.now(); },
    categoryOverridesFor(lib, kind) {
      const out = {}, p = `cat:${kind}:`;
      for (const k of Object.keys(lib.overrides)) if (k.startsWith(p)) out[k.slice(p.length)] = lib.overrides[k];
      return out;
    },
    setCategoryOverride(lib, kind, catId, value) { const k = `cat:${kind}:${catId}`; if (value) lib.overrides[k] = value; else delete lib.overrides[k]; lib.overridesAt = Date.now(); },
    /** Favourite or hide a channel together with all its copies (HD, 4K, backups…). */
    isFavouriteChannel(lib, c) { return feedIds(c).some((id) => this.isFavourite(lib, 'live', id)); },
    toggleFavouriteChannel(lib, c) {
      const on = feedIds(c).filter((id) => this.isFavourite(lib, 'live', id));
      if (on.length) { on.forEach((id) => this.toggleFavourite(lib, 'live', id)); return false; }
      return this.toggleFavourite(lib, 'live', c.id, c.name, c.logo);
    },
    hideChannel(lib, c, hide) { feedIds(c).forEach((id) => this.setOverride(lib, 'live', id, hide ? 'hide' : null)); },
    /** Ids of channels the person hid themselves (not the ones the language filter hides). */
    hiddenChannels(lib) { const o = this.overridesFor(lib, 'live'); return Object.keys(o).filter((id) => o[id] === 'hide'); },
    /** Saved preference shared between devices (teams, theme, buffering). Newest change wins. */
    setPref(lib, key, value) { lib.prefs = lib.prefs || {}; lib.prefs[key] = { v: value, t: Date.now() }; },
  };

  // ───────────────────────────── Duplicate channels ─────────────────────────────
  // Providers list the same channel many times: HD, SD, 4K, RAW, HEVC, and again in "VIP", "NOW" and "4K"
  // packages. Group copies into one entry (best feed first, the rest kept as automatic backups).
  const QUALITY_WORDS = new Set(['hd', 'fhd', 'uhd', 'sd', '4k', '8k', 'raw', 'hevc', 'h265', 'h264', 'hdr', '50fps', '60fps', '25fps',
    '3840p', '2160p', '1080p', '1080i', '720p', 'vip', 'dolby', 'audio', 'atmos', 'backup', 'lq', 'hq', 'fps', 'multi', 'direct', 'ott', 'new']);
  const COUNTRY_RE = /^(uk|us|ie|de|it|es|fr|pt|nl|be|pl|ro|gr|tr|ar|al|ca|au|nz|se|no|dk|fi|br|mx|in|pk|za|ch|at|hu|cz|sk|hr|rs|bg|ru|ua|il|ex)$/;
  /** Feed health comes as { ok } or 'ok' / 'dead': known-broken copies go last, known-good ones edge ahead. */
  function healthRank(h) { return !h ? 0 : h === 'dead' || h.ok === false ? 100 : h === 'ok' || h.ok ? -0.5 : 0; }
  // 'uhd' puts 4K copies of a channel first (for devices and TVs that can show them); 'hd' keeps HD first.
  let picture = 'hd';
  function setPicture(p) { picture = p === 'uhd' ? 'uhd' : 'hd'; }
  const isUHD = (name) => /(^|[^a-z0-9])(4k|8k|uhd|2160p|3840p)(?![a-z0-9])/.test(fold(name));
  function channelIdentity(name, catName) {
    let f = fold(name).replace(/⚽/g, 'o');
    let prefix = '';
    const m = /^\s*([a-z0-9+]{2,6})\s*[:|]\s*/.exec(f);
    if (m) { prefix = m[1]; f = f.slice(m[0].length); }
    const words = [], quality = [];
    for (let w of f.replace(/[^a-z0-9+ ]+/g, ' ').split(/\s+/)) {
      if (!w) continue;
      if (QUALITY_WORDS.has(w) || /^\d{3,4}p$/.test(w)) { quality.push(w); continue; }
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1); // sports→sport, events→event
      words.push(w);
    }
    const cc = (/^\s*([a-z]{2})\s*\|/.exec(fold(catName || '')) || [])[1];
    const region = cc && COUNTRY_RE.test(cc) ? cc : (COUNTRY_RE.test(prefix) ? prefix : '');
    const q = new Set(quality);
    let score = q.has('hd') || q.has('1080p') || q.has('720p') ? 1 : q.has('fhd') ? 2 : !quality.length || (quality.length === 1 && q.has('vip')) ? 3 : q.has('sd') || q.has('lq') ? 4 : 5;
    if (q.has('uhd') || q.has('4k') || q.has('8k') || q.has('3840p') || q.has('2160p')) score = Math.max(score, 5);
    if (q.has('raw')) score = Math.max(score, 6);
    if (q.has('hevc') || q.has('h265')) score += 2; // older Firesticks can't decode HEVC smoothly
    if (picture === 'uhd') {
      if (isUHD(name)) score = q.has('8k') ? 0.9 : q.has('raw') ? 0.3 : 0;
      else if (isUHD(catName) && !['hd', 'fhd', 'sd', 'lq', '1080p', '720p'].some((w) => q.has(w))) score = 0.4; // unlabelled, but listed in a 4K group
    }
    return { base: words.join(' '), region, score, quality };
  }
  /**
   * items: channels in display order. health: { [id]: { ok: bool, t } } from earlier plays/checks.
   * → one entry per channel: the best working feed, with .alts (other copies, best first) and .feeds (count).
   */
  function groupChannels(items, catName, health) {
    health = health || {};
    const groups = new Map(), order = [];
    const ids = items.map((it) => channelIdentity(it.name, catName ? catName(it.categoryId) : ''));
    const withRegion = new Map();
    items.forEach((it, i) => { const id = ids[i]; if (id.base && id.region && !withRegion.has(id.base)) withRegion.set(id.base, id.region); });
    items.forEach((it, i) => {
      const id = ids[i];
      if (!id.base) { order.push({ key: null, item: it }); return; }
      const region = id.region || withRegion.get(id.base) || '';
      const key = id.base + '|' + region;
      let g = groups.get(key);
      if (!g) { g = []; groups.set(key, g); order.push({ key }); }
      g.push({ it, score: id.score, i });
    });
    const rank = (x) => {
      const h = health[x.it.id];
      return healthRank(h) + x.score + x.i / 1e6;
    };
    return order.map((o) => {
      if (!o.key) return Object.assign({}, o.item, { alts: [], feeds: 1 });
      const g = groups.get(o.key).slice().sort((a, b) => rank(a) - rank(b));
      return Object.assign({}, g[0].it, { alts: g.slice(1).map((x) => x.it), feeds: g.length });
    });
  }

  // ───────────────────────────── Sync between devices (Firestore REST) ─────────────────────────────
  // Each household has a long random "space" key; its document holds favourites, watch history and shared
  // preferences. Devices merge rather than overwrite: newest change per item wins, removals are remembered.
  const Sync = (function () {
    const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const HISTORY_MAX = 400, REMOVED_MAX_AGE = 120 * 86400000;
    const rand = (n, chars) => {
      const c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : require('crypto').webcrypto;
      const a = new Uint8Array(n); c.getRandomValues(a);
      return Array.from(a, (x) => chars[x % chars.length]).join('');
    };
    const newSpace = () => rand(40, 'abcdefghijklmnopqrstuvwxyz0123456789');
    const newCode = () => rand(8, CODE_CHARS);
    const formatCode = (c) => String(c || '').slice(0, 4) + '-' + String(c || '').slice(4);
    const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

    /** Only what's worth sharing; no passwords or server details ever leave the device. */
    function payload(lib) {
      const L = Library.normalize(lib);
      return { v: 1, favourites: L.favourites, history: L.history.slice(0, HISTORY_MAX), removed: L.removed || {},
        overrides: L.overrides || {}, overridesAt: L.overridesAt || 0, prefs: L.prefs || {} };
    }
    const fkey = (f) => f.kind + '|' + f.id;

    /** Merge two payloads/libraries. Pure: returns a new object. */
    function merge(a, b) {
      a = a || {}; b = b || {};
      const now = Date.now();
      const removed = {};
      for (const src of [a.removed || {}, b.removed || {}]) for (const k of Object.keys(src)) {
        if (now - src[k] < REMOVED_MAX_AGE && (!removed[k] || src[k] > removed[k])) removed[k] = src[k];
      }
      const favs = new Map();
      for (const f of [...(a.favourites || []), ...(b.favourites || [])]) {
        const k = fkey(f), cur = favs.get(k);
        if (!cur || (f.addedAt || 0) > (cur.addedAt || 0)) favs.set(k, f);
      }
      const favourites = [...favs.values()].filter((f) => !(removed['f|' + fkey(f)] > (f.addedAt || 0)))
        .sort((x, y) => (y.addedAt || 0) - (x.addedAt || 0));
      for (const f of favourites) delete removed['f|' + fkey(f)];
      const hist = new Map();
      for (const r of [...(a.history || []), ...(b.history || [])]) {
        const k = fkey(r), cur = hist.get(k);
        if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) hist.set(k, r);
      }
      const history = [...hist.values()].filter((r) => !(removed['h|' + fkey(r)] > (r.updatedAt || 0)))
        .sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)).slice(0, HISTORY_MAX);
      const lastEpisodeBySeries = {};
      for (const r of history.slice().reverse()) if (r.kind === 'episode' && r.seriesId != null) lastEpisodeBySeries[String(r.seriesId)] = r.id;
      const useA = (a.overridesAt || 0) >= (b.overridesAt || 0);
      const prefs = {};
      for (const src of [a.prefs || {}, b.prefs || {}]) for (const k of Object.keys(src)) if (!prefs[k] || src[k].t > prefs[k].t) prefs[k] = src[k];
      return { v: 1, favourites, history, removed, lastEpisodeBySeries,
        overrides: (useA ? a.overrides : b.overrides) || {}, overridesAt: Math.max(a.overridesAt || 0, b.overridesAt || 0), prefs };
    }
    /** Fold a merged result back into a local library object (keeps local-only fields). */
    function apply(lib, m) {
      Object.assign(lib, { favourites: m.favourites, history: m.history, removed: m.removed, lastEpisodeBySeries: m.lastEpisodeBySeries,
        overrides: m.overrides, overridesAt: m.overridesAt, prefs: m.prefs });
      return lib;
    }
    const sameData = (x, y) => JSON.stringify(payload(x)) === JSON.stringify(payload(y));

    class Client {
      constructor(cfg, fetchImpl) {
        this.cfg = cfg; this.fetch = fetchImpl || ((...x) => fetch(...x));
        this.base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents`;
      }
      url(path, q) { return `${this.base}/${path}?key=${encodeURIComponent(this.cfg.apiKey)}${q ? '&' + q : ''}`; }
      async req(method, url, body) {
        const res = await this.fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
        let json = null; try { json = await res.json(); } catch (e) {}
        return { status: res.status, json };
      }
      /** → { data, updateTime } or null when the space doesn't exist yet. */
      async getSpace(space) {
        const r = await this.req('GET', this.url('spaces/' + space));
        if (r.status === 404) return null;
        if (r.status !== 200) throw new Error('Sync server error (' + r.status + ')');
        const f = (r.json && r.json.fields) || {};
        let data = null; try { data = JSON.parse((f.data && f.data.stringValue) || 'null'); } catch (e) {}
        return { data, updateTime: r.json.updateTime };
      }
      /** Writes only if nobody else wrote since updateTime (null = must not exist). Returns false on a clash. */
      async putSpace(space, data, updateTime) {
        const pre = updateTime ? 'currentDocument.updateTime=' + encodeURIComponent(updateTime) : 'currentDocument.exists=false';
        const r = await this.req('PATCH', this.url('spaces/' + space, pre), { fields: { data: { stringValue: JSON.stringify(data) }, updatedAt: { integerValue: String(Date.now()) } } });
        if (r.status === 200) return true;
        if (r.status === 400 || r.status === 409 || r.status === 412 || r.status === 404) return false;
        throw new Error('Sync server error (' + r.status + ')');
      }
      async createCode(space) {
        for (let i = 0; i < 4; i++) {
          const code = newCode();
          const r = await this.req('POST', this.url('pairs', 'documentId=' + code), { fields: { space: { stringValue: space }, expires: { timestampValue: new Date(Date.now() + 15 * 60000).toISOString() } } });
          if (r.status === 200) return code;
          if (r.status !== 409) throw new Error('Couldn\'t create a code (' + r.status + ')');
        }
        throw new Error('Couldn\'t create a code');
      }
      /** → the space key for a valid code, or null if it's wrong or expired. */
      async redeemCode(code) {
        code = cleanCode(code);
        if (code.length !== 8) return null;
        const r = await this.req('GET', this.url('pairs/' + code));
        if (r.status !== 200) return null;
        const sp = r.json && r.json.fields && r.json.fields.space && r.json.fields.space.stringValue;
        this.req('DELETE', this.url('pairs/' + code)).catch(() => {});
        return sp || null;
      }
    }

    /** Pull, merge, push (retrying if another device wrote at the same moment). Mutates lib. → { changedLocal } */
    async function run(client, space, lib) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const remote = await client.getSpace(space);
        const merged = merge(payload(lib), remote && remote.data);
        const changedLocal = !sameData(lib, merged);
        if (remote && sameData(remote.data || {}, merged)) { apply(lib, merged); return { changedLocal }; }
        if (await client.putSpace(space, payload(merged), remote && remote.updateTime)) { apply(lib, merged); return { changedLocal }; }
      }
      throw new Error('Sync is busy — try again in a moment');
    }

    return { CONFIG: { projectId: 'fire-tv-73d63', apiKey: 'AIzaSyBzdwEn8AyIp-TrYr3p5QfLUNm_lb9r5Vo' }, Client, newSpace, newCode, formatCode, cleanCode, payload, merge, apply, run,
      configured() { return !!(this.CONFIG.projectId && this.CONFIG.apiKey); } };
  })();

  // ───────────────────────────── Profiles ("Who's watching?") ─────────────────────────────
  // One IPTV login, several people. Each profile has its own favourites, history, teams and preferences.
  // The first profile ("main") keeps the original storage names, so existing data carries straight over.
  const Profiles = (function () {
    const COLORS = ['#C70000', '#00A7A0', '#00558C', '#00E07E', '#00879A', '#D0D3FF', '#F5C451', '#7B5CFF'];
    const EMOJI = ['😀', '😎', '🦁', '🐯', '🦊', '🐼', '🐸', '🐙', '🦄', '🐝', '⚽', '🏆', '🎮', '🎬', '🍿', '⭐'];
    const now = () => Date.now();
    const rid = () => { let s = ''; const c = 'abcdefghijklmnopqrstuvwxyz0123456789'; for (let i = 0; i < 10; i++) s += c[Math.floor(Math.random() * c.length)]; return s; };
    /** Not real security (it's on the device anyway) — just keeps little fingers out of a profile. */
    function hashPin(pin) { let h = 2166136261; for (const ch of 'halo:' + String(pin)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
    function normalize(p) {
      p = Object.assign({ v: 1, list: [], removed: {}, currentId: 'main', ask: true }, p || {});
      p.list = (p.list || []).filter((x) => x && x.id && !(p.removed[x.id] >= (x.updatedAt || 0)));
      if (!p.list.some((x) => x.id === 'main') && !(p.removed.main)) p.list.unshift({ id: 'main', name: 'Me', color: COLORS[0], emoji: '', updatedAt: 0 });
      if (!p.list.length) p.list.push({ id: 'main', name: 'Me', color: COLORS[0], emoji: '', updatedAt: now() });
      if (!p.list.some((x) => x.id === p.currentId)) p.currentId = p.list[0].id;
      return p;
    }
    return {
      COLORS, EMOJI, hashPin, normalize,
      current(p) { return p.list.find((x) => x.id === p.currentId) || p.list[0]; },
      get(p, id) { return p.list.find((x) => x.id === id) || null; },
      add(p, name, color, emoji) {
        const x = { id: rid(), name: String(name || 'Profile').trim().slice(0, 20) || 'Profile', color: color || COLORS[p.list.length % COLORS.length], emoji: emoji || '', kids: false, pin: null, updatedAt: now() };
        p.list.push(x); return x;
      },
      update(p, id, fields) {
        const x = p.list.find((y) => y.id === id); if (!x) return null;
        Object.assign(x, fields, { updatedAt: now() });
        if (fields.name !== undefined) x.name = String(fields.name).trim().slice(0, 20) || x.name;
        return x;
      },
      remove(p, id) {
        if (p.list.length <= 1) return false;
        p.list = p.list.filter((x) => x.id !== id); p.removed[id] = now();
        if (p.currentId === id) p.currentId = p.list[0].id;
        return true;
      },
      checkPin(x, pin) { return !x.pin || x.pin === hashPin(pin); },
      /** Where each profile's library is saved on this device. */
      libKey(id) { return !id || id === 'main' ? 'library' : 'library@' + id; },
      /** Each profile syncs to its own document; "main" uses the household's original one. */
      spaceFor(space, id) { return !id || id === 'main' ? space : space + '-p-' + id; },
      listSpace(space) { return space + '-profiles'; },
      initial(x) { return x.emoji || String(x.name || '?').trim().charAt(0).toUpperCase() || '?'; },
      /** Shared part only (which profile this device is on stays local). */
      payload(p) { return { v: 1, list: p.list.map((x) => Object.assign({}, x)), removed: Object.assign({}, p.removed) }; },
      merge(a, b) {
        a = a || {}; b = b || {};
        const removed = {};
        for (const src of [a.removed || {}, b.removed || {}]) for (const k of Object.keys(src)) if (!removed[k] || src[k] > removed[k]) removed[k] = src[k];
        const m = new Map();
        for (const x of [...(a.list || []), ...(b.list || [])]) { const c = m.get(x.id); if (!c || (x.updatedAt || 0) > (c.updatedAt || 0)) m.set(x.id, x); }
        const order = [...(a.list || []), ...(b.list || [])].map((x) => x.id).filter((id, i, arr) => arr.indexOf(id) === i);
        const list = order.map((id) => m.get(id)).filter((x) => !(removed[x.id] >= (x.updatedAt || 0)));
        return { v: 1, list, removed };
      },
      /** Erase everything held for this household by the sync service (the profile list and every profile's document). */
      async wipe(client, space, p) {
        const list = this.listSpace(space), remote = await client.getSpace(list);
        const ids = new Set(['main', ...p.list.map((x) => x.id), ...((remote && remote.data && remote.data.list) || []).map((x) => x.id), ...Object.keys(p.removed || {}), ...Object.keys((remote && remote.data && remote.data.removed) || {})]);
        for (const doc of [...[...ids].map((id) => this.spaceFor(space, id)), list]) {
          for (let i = 0; ; i++) {
            const cur = await client.getSpace(doc);
            if (!cur || await client.putSpace(doc, {}, cur.updateTime)) break;
            if (i >= 3) throw new Error('Sync is busy — try again in a moment');
          }
        }
      },
      /** Pull, merge, push the profile list. Mutates p. → { changed } */
      async sync(client, space, p) {
        const doc = this.listSpace(space);
        for (let i = 0; i < 4; i++) {
          const remote = await client.getSpace(doc);
          const merged = this.merge(this.payload(p), remote && remote.data);
          const before = JSON.stringify(this.payload(p));
          const apply = () => { p.list = merged.list; p.removed = merged.removed; normalize(p); return { changed: before !== JSON.stringify(this.payload(p)) }; };
          if (remote && JSON.stringify(remote.data) === JSON.stringify(merged)) return apply();
          if (await client.putSpace(doc, merged, remote && remote.updateTime)) return apply();
        }
        throw new Error('Sync is busy — try again in a moment');
      },
    };
  })();

  const Episodes = {
    next(details, ep) { const i = details.episodes.findIndex((e) => e.id === ep.id); return i >= 0 && i + 1 < details.episodes.length ? details.episodes[i + 1] : null; },
    previous(details, ep) { const i = details.episodes.findIndex((e) => e.id === ep.id); return i > 0 ? details.episodes[i - 1] : null; },
    suggested(details, lib) {
      const lastId = lib.lastEpisodeBySeries[String(details.seriesId)];
      const ep = lastId && details.episodes.find((e) => e.id === lastId);
      if (ep) {
        const rec = Library.record(lib, 'episode', ep.id);
        if (rec && rec.completed) return Episodes.next(details, ep) || ep;
        return ep;
      }
      return details.episodes[0] || null;
    },
  };

  /** What the live player may offer. Standard live streams cannot pause or seek. */
  function liveCapabilities(channel, playingCatchup, seekableWindow) {
    if (playingCatchup) return { canPause: true, canSeek: true, hasCatchup: true, isCatchup: true, reason: null };
    const dvr = seekableWindow >= 60;
    return {
      canPause: dvr, canSeek: dvr, hasCatchup: !!(channel && channel.hasArchive && channel.archiveDays > 0), isCatchup: false,
      reason: dvr ? null : 'This live stream doesn\'t support pausing or rewinding.',
    };
  }

  // ───────────────────────────── Live TV grouping (tabs → sub-categories → channels) ─────────────────────────────

  var LIVE_GROUPS = [
    ['sports', 'Sports', /sport|sp⚽rt|football|futbol|futebol|soccer|calcio|\bppv\b|\bufc\b|\bwwe\b|boxing|racing|\bf1\b|formula|golf|tennis|cricket|rugby|\bnba\b|\bnfl\b|\bnhl\b|\bmlb\b|\bepl\b|laliga|premier league|\bbein\b|\bdazn\b|\bespn|eurosport|deportes|\bevents?\b/],
    ['news', 'News', /news|nachrichten|noticias|\binfo\b|actualit|journal/],
    ['kids', 'Kids', /kids|child|cartoon|kinder|enfant|junior|\bnick|toon/],
    ['movies', 'Movies', /movie|cinema|\bfilm|kino|\bcine|box ?office|24\/7|premiere/],
    ['docs', 'Documentaries', /docu|discovery|nat ?geo|history|science|nature|animal/],
    ['music', 'Music', /music|musik|radio|\bmtv\b|concert/],
    ['ent', 'Entertainment', null],
  ];
  var SPORT_BRANDS = [
    ['sky', 'Sky Sports', /sky ?sp\w*rt/], ['tnt', 'TNT Sports', /tnt ?sp\w*rt|bt ?sp\w*rt/], ['premier', 'Premier Sports', /premier ?sp\w*rt/],
    ['dazn', 'DAZN', /\bdazn\b/], ['bein', 'beIN Sports', /\bbein\b/], ['espn', 'ESPN', /\bespn/], ['euro', 'Eurosport', /eurosport/],
    ['laliga', 'LaLiga', /laliga|la liga/], ['prime', 'Prime Video', /\bprime\b|amazon/], ['viaplay', 'Viaplay', /viaplay/],
    ['supersport', 'SuperSport', /supersport/], ['ppv', 'PPV & events', /\bppv\b|\bevents?\b/],
    ['clubs', 'Club channels', /\bmutv\b|lfc ?tv|chelsea ?tv|bar(c|ç)a ?tv|real madrid ?tv|club ?tv/],
  ];
  var sportFold = function (s) { return fold(s).replace(/⚽/g, 'o'); };
  function classifyLiveCategory(name) {
    var f = sportFold(name);
    for (var i = 0; i < LIVE_GROUPS.length - 1; i++) if (LIVE_GROUPS[i][2].test(f)) return LIVE_GROUPS[i][0];
    return 'ent';
  }
  /** "UK| SPORTS ᴴᴰ" → { code: "UK", title: "Sports HD" } */
  function splitCategoryName(name) {
    var n = String(name || '').normalize('NFKC');
    var m = /^\s*[|[(]?\s*([A-Za-z]{2,6}(?:\/[A-Za-z]{2,4})?)\s*[|\]):\-–]\s*/.exec(n);
    var code = m && (LANG_CODES.has(m[1].toLowerCase().split('/')[0]) || m[1].length <= 3) ? m[1].toUpperCase() : null;
    var rest = code ? n.slice(m[0].length) : n;
    rest = rest.replace(/\s+/g, ' ').trim();
    var title = rest.toLowerCase().replace(/(^|[\s(/&+-])([a-z])/g, function (_, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(Uk|Us|Hd|Fhd|Uhd|Sd|Ppv|Tv|Bbc|Itv|Bt|Tnt|Espn|Nba|Nfl|Nhl|Mlb|Ufc|Wwe|Epl|Mutv|Lfc|Dazn|F1|4k|8k|Raw|Vip|Hevc|Fps|Bein|Ssc|Mbc|Osn|Rtl|Zdf|Ard|Rai)\b/g, function (w) { return w === 'Bein' ? 'beIN' : w.toUpperCase(); });
    return { code: code, title: title || n.trim() };
  }
  /**
   * Builds Live TV tabs from a built section:
   *   [{ id, title, subs: [{ id, title, code, channels? | catId }] }]
   * Sports also gets broadcaster sub-groups (Sky Sports, TNT, beIN…) gathered across every category.
   * Sub-categories in your languages come first.
   */
  function liveGroups(section, languages) {
    var accepted = new Set((languages || []).map(function (x) { return String(x).toUpperCase(); }));
    var byGroup = {};
    LIVE_GROUPS.forEach(function (g) { byGroup[g[0]] = []; });
    var catGroup = {};
    section.categories.forEach(function (c, i) {
      var g = classifyLiveCategory(c.name);
      catGroup[c.id] = g;
      var parts = splitCategoryName(c.name);
      byGroup[g].push({ id: 'c:' + c.id, catId: c.id, title: parts.title, code: parts.code, count: c.count, order: i, en: !parts.code || accepted.has(parts.code) });
    });
    var groups = [];
    LIVE_GROUPS.forEach(function (g) {
      var subs = byGroup[g[0]].sort(function (a, b) { return (a.en === b.en ? 0 : a.en ? -1 : 1) || a.order - b.order; });
      if (g[0] === 'sports') {
        var brands = SPORT_BRANDS.map(function (b) { return { id: 'b:' + b[0], title: b[1], re: b[2], channels: [] }; });
        section.items.forEach(function (ch) {
          var f = sportFold(ch.name);
          var isSport = catGroup[ch.categoryId] === 'sports' || SPORT_RE.test(f);
          if (!isSport) return;
          for (var i = 0; i < brands.length; i++) if (brands[i].re.test(f)) { brands[i].channels.push(ch); break; }
        });
        var langRank = function (ch) {
          var m = /^\s*[|[(]?\s*([A-Za-z]{2,6})\s*[|:\])-]/.exec(ch.name);
          return m && accepted.has(m[1].toUpperCase()) ? 0 : m ? 1 : 0;
        };
        brands = brands.filter(function (b) { return b.channels.length; }).map(function (b) {
          b.channels.sort(function (x, y) { return langRank(x) - langRank(y) || (x.number || 0) - (y.number || 0); });
          b.count = b.channels.length; delete b.re; b.brand = true;
          return b;
        });
        subs = brands.concat(subs);
      }
      if (subs.length) groups.push({ id: g[0], title: g[1], subs: subs });
    });
    return groups;
  }

  // ───────────────────────────── TV guide: category → broadcaster folder → channel ─────────────────────────────
  // Laid out like a set-top-box guide. Each channel is 'Title' or 'Title|alias|alias'; aliases are other ways providers
  // write it. Every copy of a channel (HD, 4K, RAW, VIP…) becomes one entry with a fixed number.
  // Folder: [id, title, channels, extra?] — extra is a pattern for the broadcaster's other channels, listed after these.
  var GUIDE = [
    ['ent', 'Entertainment', [
      ['bbc', 'BBC', ['BBC One', 'BBC Two', 'BBC Three|bbc 3 cbbc', 'BBC Four|bbc 4 cbeebies', 'BBC Scotland', 'BBC Alba', 'BBC News|bbc news channel|bbc world news', 'BBC Parliament|bbc parlament'], /^bbc (?!earth|lifestyle)/],
      ['itv', 'ITV', ['ITV1|itv', 'ITV2', 'ITV3', 'ITV4', 'ITVBe', 'ITV Quiz'], /^(itv|stv|utv)\b/],
      ['c4', 'Channel 4', ['Channel 4|ch 4', 'E4', 'More4', '4Seven', 'Film4'], /^(channel 4|e4) /],
      ['c5', 'Channel 5', ['Channel 5|ch 5|5', '5STAR', '5USA', '5ACTION', '5SELECT'], /^(channel 5|5) /],
      ['sky', 'Sky', ['Sky Showcase', 'Sky Witness', 'Sky Atlantic', 'Sky Max', 'Sky Comedy', 'Sky Replay'], /^sky (arts?|crime|1|mix|2|living)( \d)?$/],
      ['u', 'U / Warner Bros. Discovery', ['U&Dave|dave', 'U&Drama|drama', 'U&GOLD|gold', 'U&W|w|w watch|watch', 'U&Yesterday|yesterday', 'U&Alibi|alibi', 'Quest', 'Really', 'TLC'], /^(dmax|dave ja vu)$/],
      ['other', 'Other Entertainment', ['GREAT! TV|great tv channel', 'GREAT! Romance', 'GREAT! Mystery', 'RealityXtra|reality xtra ie', 'Legend']],
    ]],
    ['docs', 'Documentaries', [
      ['disc', 'Discovery', ['Discovery Channel|discovery', 'Discovery Science', 'Discovery Turbo', 'Animal Planet|animal plnt', 'Investigation Discovery|id'], /^discovery (?!home)/],
      ['natgeo', 'National Geographic', ['National Geographic|nat geo|national geographic channel', 'Nat Geo Wild|national geographic wild']],
      ['history', 'History', ['HISTORY|history channel', 'HISTORY2', 'PBS America', 'BBC Earth', 'Eden', 'Yesterday|u yesterday']],
      ['other', 'Other Factual', ['Crime+ Investigation|crime and investigation|ci', 'Quest', 'Quest Red', 'Smithsonian Channel|smithsonian', 'Sky Documentaries', 'Sky Nature', 'Sky History']],
    ]],
    ['news', 'News', [
      ['bbc', 'BBC', ['BBC News|bbc news channel|bbc world news', 'BBC Parliament|bbc parlament']],
      ['sky', 'Sky', ['Sky News|sky news live']],
      ['itvc4', 'ITV / Channel 4', ['ITV News', 'Channel 4 News']],
      ['other', 'Other News', ['GB News', 'Talk|talk tv', 'CNN International|cnn', 'CNBC', 'Bloomberg|bloomberg eu|bloomberg tv', 'Al Jazeera English|al jazeera en|al jazeera', 'France 24|france 24 english|france 24 en', 'Euronews|euronews english', 'Sky News Arabia']],
    ]],
    ['sports', 'Sport', [
      ['sky', 'Sky Sports', ['Sky Sports Main Event|sky sports main events', 'Sky Sports Premier League|sky sports pl', 'Sky Sports Football', 'Sky Sports Cricket', 'Sky Sports Golf', 'Sky Sports F1', 'Sky Sports Tennis', 'Sky Sports Action', 'Sky Sports Mix', 'Sky Sports News|sky sports news hq'], /^sky sports? ?/],
      ['tnt', 'TNT Sports', ['TNT Sports 1|bt sport 1', 'TNT Sports 2|bt sport 2', 'TNT Sports 3|bt sport 3', 'TNT Sports 4|bt sport 4|bt sport espn'], /^(tnt|bt) sports?\b/],
      ['euro', 'Eurosport', ['Eurosport 1|eurosport', 'Eurosport 2'], /^eurosport/],
      ['premier', 'Premier Sports', ['Premier Sports 1', 'Premier Sports 2'], /^premier sports?\b/],
      ['other', 'Other Sport', ['Racing TV|racing|racing uk', 'MUTV|manchester united|manchester united tv|man utd tv', 'LFCTV|liverpool tv|liverpool fc tv', 'Chelsea TV', 'BoxNation', 'Horse & Country|horse country tv|horse and country|horse and country tv']],
    ]],
    ['movies', 'Movies', [
      ['sky', 'Sky Cinema', ['Sky Cinema Premiere|sky cinema premier|sky premiere', 'Sky Cinema Action|sky action', 'Sky Cinema Comedy', 'Sky Cinema Drama|sky drama', 'Sky Cinema Family|sky family', 'Sky Cinema Greats|sky greats', 'Sky Cinema Sci-Fi & Horror|sky cinema sci fi|sky cinema scifi horror|sky cinema scifi|sky sci fi|sky scfi hor|sky cinema sci fi and horror', 'Sky Cinema Thriller|sky thriller'], /^sky (cinema|adventure)/],
      ['film4', 'Film4', ['Film4']],
      ['great', 'GREAT! Movies', ['GREAT! Movies', 'GREAT! Action|great movies action', 'GREAT! Romance|great movies romance', 'GREAT! Mystery'], /^great (movies|classic)/],
      ['other', 'Other Movies', ['TCM Movies|tcm', 'Talking Pictures TV|talking pictures']],
    ]],
    ['kids', 'Kids', [
      ['bbc', 'BBC', ['CBBC', 'CBeebies']],
      ['nick', 'Nickelodeon', ['Nickelodeon', 'Nick Jr.|nick junior', 'Nicktoons|nick toons'], /^nick /],
      ['cn', 'Cartoon Network', ['Cartoon Network', 'Cartoonito'], /^boomerang$/],
      ['other', 'Other Kids', ['Disney Channel', 'Disney Junior|disney jr', 'POP', 'POP MAX', 'Tiny POP', 'BabyTV']],
    ]],
    ['music', 'Music', [
      ['mtv', 'MTV', ['MTV', 'MTV Music', 'MTV 80s', 'MTV 90s'], /^mtv /],
      ['now', 'Now Music', ['Now 70s', 'Now 80s', 'Now 90s'], /^now (rock|\d0s)/],
      ['other', 'Other Music', ['Clubland TV|clubland', 'Kerrang!|kerrang tv', 'Magic|magic tv', 'Box Hits', 'Trace Urban', 'Qello Concerts|qello']],
    ]],
    ['life', 'Lifestyle', [
      ['food', 'Food & Cooking', ['Food Network', 'Good Food']],
      ['home', 'Home & Property', ['HGTV', 'Discovery Home & Health|discovery home and health']],
      ['travel', 'Travel & Lifestyle', ['Travel Channel', 'Fashion TV|ftv', 'Horse & Country|horse country tv|horse and country|horse and country tv', 'BBC Lifestyle']],
    ]],
    ['shop', 'Shopping', [
      ['qvc', 'QVC', ['QVC|qvc uk', 'QVC Beauty', 'QVC Style', 'QVC Extra'], /^qvc /],
      ['other', 'Other Shopping', ['TJC', 'Gems TV', 'Jewellery Maker', 'Ideal World'], /^(high street tv|best direct|jml|tv warehouse|craft extra|create and craft|hobby maker|must have ideas)/],
    ]],
  ];
  var GUIDE_NUM = { one: '1', two: '2', three: '3', four: '4', five: '5' };
  var GUIDE_HOME = /^(uk|gb|ie|en|eng|vip|now|4k|8k|hd|fhd|uhd|sd|raw|hevc)$/;
  var GUIDE_FOREIGN = /^\W*(german|deutsch|france|french|spain|spanish|ital|portug|netherland|dutch|belg|poland|polish|roman|greek|greece|turk|arab|alban|canad|austral|usa?\b|swed|norw|denmark|danish|finland|brazil|latin|india|pakistan|africa|swiss|austria|hungar|czech|serb|croat|bulgar|russia|ukrain|israel)/;
  var GUIDE_BOXSETS = /24\/7|\bseries\b|netflix|iplayer|itv ?x|apple tv|prime|sky store|reality show|sky mix|disney\+|paramount\+/;
  var GUIDE_REGION = /^(bbc 1|bbc 2|itv 1|itv|channel 4|channel 5) (?=.*\b(london|scot|scotland|wales|ni|northern|north|south|east|west|yorks|yorkshire|yk|midlands|cambridge|oxford|channel|anglia|granada|border|central|meridian|tyne|westcountry)\b)/;
  // The four English leagues get headers of their own, ahead of everything else: matches, clubs, TV channels, replays.
  // [id, title, code, provider group name, replay prefix, TV channels that show it]
  var LEAGUES = [
    ['epl', 'Premier League', 'PL', /\bepl\b|\bpremier league\b/, 'pl', ['Sky Sports Main Event', 'Sky Sports Premier League', 'Sky Sports Football', 'TNT Sports 1']],
    ['champ', 'Championship', 'CH', /\bchampionship\b|\bchamp ppv\b/, 'efl-ch', ['Sky Sports Main Event', 'Sky Sports Football', 'Sky Sports+']],
    ['l1', 'League One', 'L1', /\bleague (one|1)\b/, 'efl-l1', ['Sky Sports Main Event', 'Sky Sports Football', 'Sky Sports+']],
    ['l2', 'League Two', 'L2', /\bleague (two|2)\b/, 'efl-l2', ['Sky Sports Main Event', 'Sky Sports Football', 'Sky Sports+']],
  ];
  var LEAGUE_FOLDERS = [['games', 'Matches'], ['clubs', 'Clubs'], ['tv', 'TV channels'], ['events', 'Sky Sports+ matches'], ['replay', 'Replays & highlights'], ['more', 'More']];
  var NOT_LEAGUE = /national|scot|spfl|nifl|darts|pdc|snooker|rugby|super league|women|wsl|f1|formula|boxing|golf/;
  var guideIndex = null;
  var GUIDE_KEEP = new Set(['direct', 'new', 'multi', 'audio']); // quality tags elsewhere, but real words in some channel names
  var guideNoise = function (w) { return QUALITY_WORDS.has(w) && !GUIDE_KEEP.has(w); };
  /** "UK: BBC ONE ᴴᴰ ◉ +1" → { key: "bbc 1", plus: true, code: "uk", title: "BBC ONE" } */
  function guideName(name, folded) {
    var f = (folded || fold(name)).replace(/⚽/g, 'o'), code = '';
    var m = /^\s*([a-z0-9]{2,4})\s*[:|]+\s*:?\s*/.exec(f);
    if (m) { code = m[1]; f = f.slice(m[0].length); }
    var plus = /\+\s*1(?!\d)/.test(f);
    if (plus) f = f.replace(/\+\s*1(?!\d)/, ' ');
    var words = f.replace(/\((bk|backup)[^)]*\)/g, ' ').replace(/['’.]/g, '').replace(/[^a-z0-9+]+/g, ' ').split(' ').filter(function (w) { return w && !guideNoise(w) && !/^(\d{3,4}p|\+)$/.test(w); });
    words = words.map(function (w) { return w === 'sport' ? 'sports' : GUIDE_NUM[w] || w; });
    return { key: words.join(' '), plus: plus, code: code };
  }
  /** Readable name for channels that aren't in the fixed list: no country prefix, quality tags or symbols. */
  function guideTitle(name, plus) {
    var raw = String(name || '').normalize('NFKC').replace(/⚽/g, 'O').replace(/^\s*[A-Za-z0-9]{2,4}\s*[:|]+\s*:?\s*/, '');
    if (plus) raw = raw.replace(/\+\s*1(?!\d)/, ' ');
    var title = raw.replace(/[^\w\s&+!'’./:()-]+/g, ' ').split(/\s+/).filter(function (w) { return w && !guideNoise(w.toLowerCase()) && !/^(\d{3,4}p)$/i.test(w); }).join(' ');
    return prettyChannel(title);
  }
  var collate = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  var squash = function (k) { return k.replace(/[ +]/g, ''); };
  function buildGuideIndex() {
    var exact = {}, extra = [];
    GUIDE.forEach(function (cat, ci) {
      var n = (ci + 1) * 100;
      cat[2].forEach(function (fo) {
        var fid = 'g:' + cat[0] + ':' + fo[0];
        fo[2].forEach(function (spec, i) {
          var names = spec.split('|'), slot = { cat: cat[0], folder: fid, title: names[0], number: ++n, order: i };
          names.forEach(function (x) {
            var k = squash(guideName(x).key);
            (exact[k] = exact[k] || []).push(slot);
          });
        });
        if (fo[3]) extra.push({ re: fo[3], folder: fid, cat: cat[0] });
      });
    });
    return { exact: exact, extra: extra };
  }
  var GUIDE_CAPS = /\b(Uk|Us|Tv|Bbc|Itv|Stv|Utv|Bt|Tnt|Espn|Mtv|Nba|Nfl|Nhl|Mlb|Ufc|Wwe|Epl|Mutv|Lfc|Dazn|F1|Qvc|Tjc|Tcm|Cbs|Amc|Pbs|Hgtv|Dw|Trt|Rt|Nbc|Cnn|Cnbc|Gb|Id|Tlc|Rte|Ppv|Bfbs|Rmtv|Cmt|Vh1|S4c|Gbc|Jml|Ni|Atn|Tvc|Citv|Cbbc|Dmax|Afc|Fc|Mk|Epl|Pl|Efl)\b/g;
  function prettyChannel(t) {
    t = t.replace(/\s*[-:]\s*$/, '').trim();
    if (t !== t.toUpperCase()) return t;
    return t.toLowerCase().replace(/(^|[\s(/&+-])([a-z])/g, function (_, a, b) { return a + b.toUpperCase(); }).replace(GUIDE_CAPS, function (w) { return w.toUpperCase(); }).replace(/\bBein\b/g, 'beIN');
  }
  /**
   * The default TV guide. → [{ id, title, subs: [{ id, title, count, channels, folder: true }] }]
   * channels are ready to show: tidy name, guide number, best copy first with the rest in .alts.
   * Folders and categories the provider has nothing for are left out. Other UK channels go in a "More…" folder, so
   * nothing in the UK groups goes missing; other countries stay in the provider's own groups (liveGroups).
   */
  function guideTree(section, languages, health) {
    guideIndex = guideIndex || buildGuideIndex();
    health = health || {};
    var catInfo = {}, folders = {};
    section.categories.forEach(function (c) {
      var f = sportFold(c.name), m = /^\s*([a-z0-9]{2,4})\s*\|/.exec(f), code = m ? m[1] : '';
      catInfo[c.id] = { name: c.name, home: code ? GUIDE_HOME.test(code) : !GUIDE_FOREIGN.test(f), uk: /^(uk|gb|ie|en)$/.test(code), group: classifyLiveCategory(c.name), box: GUIDE_BOXSETS.test(f), ppv: /\bppv\b/.test(f), league: /^(uk|gb|en)$/.test(code) && !NOT_LEAGUE.test(f) ? LEAGUES.filter(function (l) { return l[3].test(f); })[0] || null : null };
    });
    function put(fid, key, title, number, order, it, score, plus) {
      var fo = folders[fid] || (folders[fid] = {}), k = key + (plus ? '+1' : '');
      var e = fo[k] || (fo[k] = { title: key.charAt(0) === 'x' ? (guideTitle(title, plus) || title) + (plus ? ' +1' : '') : title + (plus ? ' +1' : ''), number: plus ? null : number, order: order + (plus ? 0.5 : 0), feeds: [] });
      e.feeds.push({ it: it, rank: healthRank(health[it.id]) + score + e.feeds.length / 1e6 });
    }
    /** "EPL 01: 14:00 Sunderland vs Crystal Palace" → a match; "CHAMP: SOUTHAMPTON" → a club; "EPL 06:" → an empty slot. */
    function putLeague(l, it, score) {
      var t = String(it.name).normalize('NFKC').replace(/^\s*(uk|gb|vip)\s*[:|]+\s*/i, '').replace(/^\s*(epl|pl|champ(ionship)?|l1|l2|efl|league (one|two|1|2)|premier league(?!\s*\+))\b\s*/i, '');
      var slot = /^\s*(\d{1,3})?\s*[:|\-]?\s*/.exec(t), rest = t.slice(slot[0].length).trim(), base = 'g:' + l[0] + ':';
      if (/(^|\s)v(s|\.|s\.)?\s/i.test(rest)) { var m = guideTitle(rest); put(base + 'games', squash(fold(m)), rest.replace(/\s+/g, ' '), null, 1000, it, score); return; }
      if (slot[1] && !rest) { put(base + 'games', 'slot' + +slot[1], 'Match ' + +slot[1] + ' (no game listed yet)', null, 3000, it, score); return; }
      var nice = guideTitle(slot[1] ? t : rest) || it.name;
      if (!/\d|bein|event|ppv|\+/i.test(nice) && !slot[1]) put(base + 'clubs', 'c' + squash(fold(nice)), nice, null, 1000, it, score);
      else put(base + 'more', 'x' + squash(guideName(it.name).key), it.name, null, 1000, it, score);
    }
    var none = { home: true, league: null, uk: false, group: 'ent', box: false, ppv: false };
    section.items.forEach(function (it, n) {
      var ci = catInfo[it.categoryId] || none;
      if (!ci.home || /^\s*[#=*-]{2,}/.test(it.name)) return; // other countries, and "#### SPORT ####" divider rows
      var g = guideName(it.name, section.keys && section.keys[n]);
      if (!g.key || (g.code && !GUIDE_HOME.test(g.code) && (!ci.uk || COUNTRY_RE.test(g.code)))) return;
      var score = channelIdentity(it.name, ci.name || '').score, sq = squash(g.key);
      var slots = guideIndex.exact[sq] || (/^(bbc1|itv|channel4)london$/.test(sq) ? guideIndex.exact[sq.replace('london', '')] : null);
      if (ci.league) { putLeague(ci.league, it, score); return; }
      if (slots) {
        slots.forEach(function (s) {
          put(s.folder, squash(s.title.toLowerCase()), s.title, s.number, s.order, it, score, g.plus);
          if (s.cat === 'sports') LEAGUES.forEach(function (l) { var o = l[5].indexOf(s.title); if (o >= 0) put('g:' + l[0] + ':tv', squash(s.title.toLowerCase()), s.title, s.number, o, it, score, g.plus); });
        });
        return;
      }
      var name = it.name, k = 'x' + sq, rm = /^(pl|efl (ch|l1|l2)) (replay|highlights)\b/.exec(g.key);
      if (rm) { LEAGUES.forEach(function (l) { if (l[4].replace('-', ' ') === rm[1]) put('g:' + l[0] + ':replay', k, name.replace(/\b(PL|EFL-(CH|L1|L2))\s+/i, ''), null, 1000, it, score, g.plus); }); return; }
      if (sq === 'skysports+' || sq === 'skysports') LEAGUES.forEach(function (l) { if (l[5].indexOf('Sky Sports+') >= 0) put('g:' + l[0] + ':tv', 'skysportsplus', 'Sky Sports+', null, 9, it, score, g.plus); });
      if (/^sky sports\+? events? \d/.test(g.key)) LEAGUES.forEach(function (l) { if (l[0] !== 'epl') put('g:' + l[0] + ':events', k, name, null, 1000, it, score, g.plus); });
      if (ci.ppv || /\b(ppv|events? \d)/.test(g.key)) { put('g:sports:ppv', k, name, null, /no event/.test(g.key) ? 2500 : 1000, it, score, g.plus); return; }
      if (GUIDE_REGION.test(g.key)) { put(/^bbc/.test(g.key) ? 'g:ent:bbc' : /^itv/.test(g.key) ? 'g:ent:itv' : /^channel 4/.test(g.key) ? 'g:ent:c4' : 'g:ent:c5', k, name, null, 2000, it, score, g.plus); return; }
      if (ci.box) { if (ci.uk) put('g:ent:box', k, name, null, 1000, it, score, g.plus); return; }
      for (var i = 0; i < guideIndex.extra.length; i++) if (guideIndex.extra[i].re.test(g.key)) { put(guideIndex.extra[i].folder, k, name, null, 1000, it, score, g.plus); return; }
      if (ci.uk) put('g:' + ci.group + ':more', k, name, null, 1000, it, score, g.plus);
    });
    // Sport also keeps every other sports broadcaster (DAZN, beIN, ESPN…) from any country, as separate folders.
    var brands = [], branded = {}, sport = liveGroups(section, languages).filter(function (g) { return g.id === 'sports'; })[0];
    if (sport) sport.subs.forEach(function (b) {
      if (!b.brand || /^b:(sky|tnt|premier|euro|ppv|clubs)$/.test(b.id)) return;
      brands.push({ id: 'g:sports:' + b.id.slice(2), title: b.title, list: b.channels });
      b.channels.forEach(function (c) { branded[c.id] = 1; });
    });
    var ms = folders['g:sports:more'];
    if (ms) Object.keys(ms).forEach(function (k) { if (branded[ms[k].feeds[0].it.id]) delete ms[k]; });
    function make(fid, title) {
      var fo = folders[fid]; if (!fo || !Object.keys(fo).length) return null;
      var ch = Object.keys(fo).map(function (k) { return fo[k]; }).sort(function (a, b) { return a.order - b.order || (a.order >= 1000 ? collate.compare(a.title, b.title) : 0); }).map(function (e) {
        var f = e.feeds.sort(function (a, b) { return a.rank - b.rank; });
        var it = f[0].it, epg = it.epgId || (f.map(function (x) { return x.it.epgId; }).filter(Boolean)[0]) || it.epgId, logo = it.logo || (f.map(function (x) { return x.it.logo; }).filter(Boolean)[0]) || it.logo;
        return Object.assign({}, it, { epgId: epg, logo: logo, name: e.title, number: e.number, alts: f.slice(1).map(function (x) { return x.it; }), feeds: f.length });
      });
      return { id: fid, title: title, count: ch.length, channels: ch, folder: true };
    }
    var out = [];
    LEAGUES.forEach(function (l) {
      var own = LEAGUE_FOLDERS.some(function (x) { return x[0] !== 'tv' && x[0] !== 'events' && folders['g:' + l[0] + ':' + x[0]]; });
      if (own) out.push({ id: l[0], title: l[1], code: l[2], subs: LEAGUE_FOLDERS.map(function (x) { return make('g:' + l[0] + ':' + x[0], x[1]); }).filter(Boolean) });
    });
    GUIDE.forEach(function (cat, ci) {
      var subs = cat[2].map(function (fo) { return make('g:' + cat[0] + ':' + fo[0], fo[1]); });
      if (cat[0] === 'sports') {
        brands.forEach(function (b) {
          var ch = groupChannels(b.list, function (id) { return section.catNames.get(id) || ''; }, health);
          subs.push({ id: b.id, title: b.title, count: ch.length, channels: ch.map(function (c) {
            var g = guideName(c.name);
            return Object.assign({}, c, { number: null, name: (g.code && !GUIDE_HOME.test(g.code) ? g.code.toUpperCase() + ': ' : '') + ((guideTitle(c.name, g.plus) || c.name) + (g.plus ? ' +1' : '')) });
          }), folder: true });
        });
        subs.push(make('g:sports:ppv', 'PPV & events'));
      }
      if (cat[0] === 'ent') subs.push(make('g:ent:box', '24/7 & box sets'));
      subs.push(make('g:' + cat[0] + ':more', 'More ' + cat[1].toLowerCase()));
      subs = subs.filter(Boolean);
      if (subs.length === 1 && /:more$/.test(subs[0].id)) subs[0].title = 'All ' + cat[1].toLowerCase();
      if (subs.length) out.push({ id: cat[0], title: cat[1], code: '0' + (ci + 1), subs: subs });
    });
    return out;
  }
  /** { channelId: entry } for every copy in the guide, so favourites and history can show the tidy name and backups too. */
  function guideLookup(tree) {
    var m = {};
    tree.forEach(function (g) { g.subs.forEach(function (x) { (x.channels || []).forEach(function (c) { feedIds(c).forEach(function (id) { if (!m[id]) m[id] = c; }); }); }); });
    return m;
  }
  /** Takes channels out of an already built guide (instant, where a full rebuild takes a moment on a Firestick). */
  function guideDrop(tree, ids) {
    var gone = {}; ids.forEach(function (id) { gone[id] = 1; });
    return tree.map(function (g) {
      return Object.assign({}, g, { subs: g.subs.map(function (x) {
        if (!x.channels) return x;
        var ch = x.channels.filter(function (c) { return !gone[c.id]; });
        return ch.length === x.channels.length ? x : Object.assign({}, x, { channels: ch, count: ch.length });
      }).filter(function (x) { return !x.channels || x.channels.length; }) });
    }).filter(function (g) { return g.subs.length; });
  }
  /** Channels the person hid, one entry per channel, so they can be brought back. */
  function hiddenByUser(items, categories, lib) {
    var ids = {}; Library.hiddenChannels(lib).forEach(function (id) { ids[id] = 1; });
    var list = (items || []).filter(function (c) { return ids[c.id]; });
    if (!list.length) return [];
    var sec = buildSection('live', list, categories, { filter: new ContentFilter({ enabled: false, appliesTo: [], exclude: [] }), includeLocked: true });
    var map = guideLookup(guideTree(sec, [], {})), seen = {}, out = [];
    list.forEach(function (c) { var e = map[c.id] || c; if (!seen[e.id]) { seen[e.id] = 1; out.push(e); } });
    return out;
  }
  /** Every copy of a channel entry, so hiding or favouriting it covers them all. */
  function feedIds(c) { return [c.id].concat((c.alts || []).map(function (a) { return a.id; })); }

  // ───────────────────────────── TV guide (XMLTV) & match finder ─────────────────────────────

  function xmlText(s) {
    return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').trim();
  }
  function xmltvTime(v) {
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(v || '');
    if (!m) return null;
    let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    if (m[7]) { const sign = m[7][0] === '-' ? -1 : 1; t -= sign * (+m[7].slice(1, 3) * 60 + +m[7].slice(3, 5)) * 60000; }
    return t;
  }
  /**
   * Parses an XMLTV document into a compact guide: { channels: [epgId], progs: [[start, stop, channelIndex, title, desc]] }.
   * Keeps programmes that end after `fromTime` (default: 2 days ago).
   */
  function parseXMLTV(xml, fromTime) {
    const from = fromTime == null ? Date.now() - 2 * 86400000 : fromTime;
    const chIndex = new Map(), channels = [], progs = [];
    const re = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g;
    let m;
    while ((m = re.exec(xml))) {
      const attrs = m[1];
      const start = xmltvTime((/start="([^"]+)"/.exec(attrs) || [])[1]);
      const stop = xmltvTime((/stop="([^"]+)"/.exec(attrs) || [])[1]);
      const ch = ((/channel="([^"]+)"/.exec(attrs) || [])[1] || '').toLowerCase();
      if (!start || !stop || !ch || stop < from) continue;
      const title = xmlText((/<title[^>]*>([\s\S]*?)<\/title>/.exec(m[2]) || [])[1]);
      if (!title) continue;
      const desc = xmlText((/<desc[^>]*>([\s\S]*?)<\/desc>/.exec(m[2]) || [])[1]).slice(0, 240);
      let ci = chIndex.get(ch);
      if (ci === undefined) { ci = channels.length; channels.push(ch); chIndex.set(ch, ci); }
      progs.push([start, stop, ci, title, desc]);
    }
    return { channels, progs, fetchedAt: Date.now() };
  }

  /** Common club nicknames so "Barcelona" also finds "Barça", "Man Utd" finds "Manchester United", etc. */
  const TEAM_ALIASES = [
    ['barcelona', 'barca', 'fc barcelona'], ['real madrid', 'r madrid', 'real m'], ['atletico madrid', 'atletico de madrid', 'atleti', 'atl madrid', 'at madrid'],
    ['manchester united', 'man utd', 'man united', 'man u'], ['manchester city', 'man city'], ['tottenham', 'spurs', 'tottenham hotspur'],
    ['wolverhampton', 'wolves'], ['newcastle', 'newcastle united'], ['west ham', 'west ham united'], ['nottingham forest', "nott'm forest", 'forest'],
    ['brighton', 'brighton & hove albion', 'brighton and hove albion'], ['psg', 'paris saint-germain', 'paris sg', 'paris saint germain'],
    ['bayern', 'bayern munich', 'bayern munchen', 'fc bayern'], ['inter', 'inter milan', 'internazionale'], ['ac milan', 'milan'], ['juventus', 'juve'],
    ['borussia dortmund', 'dortmund', 'bvb'], ['celtic', 'celtic fc'], ['rangers', 'rangers fc'], ['sporting', 'sporting cp', 'sporting lisbon'],
    ['benfica', 'sl benfica'], ['porto', 'fc porto'], ['ajax', 'afc ajax'], ['napoli', 'ssc napoli'], ['leverkusen', 'bayer leverkusen'], ['southampton', 'saints', 'southampton fc'],
  ];
  function expandQuery(q) {
    const f = fold(q).trim().replace(/\s+/g, ' ');
    if (!f) return [];
    const set = new Set([f]);
    for (const group of TEAM_ALIASES) if (group.includes(f)) group.forEach((x) => set.add(x));
    return [...set];
  }
  const MATCH_RE = /\s(vs?\.?|v\.?|x|-|–|—|@)\s/i;
  const canonicalTeam = (name) => {
    const f = fold(name).replace(/^(live|en directo|en vivo|direct|live:)\s*[:-]?\s*/, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(fc|cf|afc|sc|ssc|cd|ud|rcd)\b/g, ' ').replace(/\s+/g, ' ').trim();
    for (const g of TEAM_ALIASES) if (g.some((a) => a.replace(/[^a-z0-9 ]+/g, ' ') === f)) return g[0];
    return f;
  };
  /** "Barça - Atlético de Madrid" and "Barcelona vs Atletico Madrid - LaLiga" → same key. */
  function matchupKey(title) {
    const m = MATCH_RE.exec(title);
    if (!m) return null;
    const left = title.slice(0, m.index).split(/[:|]/).pop();
    const right = title.slice(m.index + m[0].length).split(/\s[-–—|(]\s?|,|:/)[0];
    const a = canonicalTeam(left), b = canonicalTeam(right);
    if (!a || !b) return null;
    return [a, b].sort().join(' v ');
  }

  /**
   * Search the guide for a team/competition. Returns events grouped by (title, start) with the guide channel ids airing them.
   * @param opts {matchesOnly=true, from=now-3h, to=now+8d, limit=200}
   */
  function searchGuide(guide, query, opts = {}) {
    if (!guide || !guide.progs) return [];
    const alts = expandQuery(query);
    if (!alts.length) return [];
    const now = opts.now || Date.now();
    const from = opts.from != null ? opts.from : now - 3 * 3600000;
    const to = opts.to != null ? opts.to : now + 8 * 86400000;
    const matchesOnly = opts.matchesOnly !== false;
    const wordHit = (text, a) => text.includes(a) && matchKeyword(text, a, 'wholeWord');
    if (!guide._index) {
      // Folded titles/descriptions, built once per guide (non-enumerable so it is never saved to disk).
      Object.defineProperty(guide, '_index', { value: { t: guide.progs.map((p) => fold(p[3])), d: guide.progs.map((p) => fold(p[4])) }, enumerable: false });
    }
    const groups = new Map();
    for (let i = 0; i < guide.progs.length; i++) {
      const p = guide.progs[i];
      if (p[1] < from || p[0] > to) continue;
      const ft = guide._index.t[i];
      let hit = alts.some((a) => wordHit(ft, a));
      let inDesc = false;
      if (!hit && p[4]) { const fd = guide._index.d[i]; hit = alts.some((a) => wordHit(fd, a)); inDesc = hit; }
      if (!hit) continue;
      if (matchesOnly && !MATCH_RE.test(p[3]) && !(inDesc && MATCH_RE.test(p[4]))) continue;
      const mk = matchupKey(p[3]);
      const key = mk ? `${mk}|${Math.round(p[0] / 1800000)}` : fold(p[3]).replace(/[^a-z0-9]+/g, ' ').trim() + '|' + Math.round(p[0] / 300000);
      let g = groups.get(key);
      if (!g) { g = { title: p[3], desc: p[4], start: p[0], stop: p[1], channels: [] }; groups.set(key, g); }
      else if (p[3].length > g.title.length && !/^live\b/i.test(p[3])) g.title = p[3];
      const ch = guide.channels[p[2]];
      if (!g.channels.includes(ch)) g.channels.push(ch);
      if (!g.desc && p[4]) g.desc = p[4];
    }
    return [...groups.values()].sort((a, b) => a.start - b.start).slice(0, opts.limit || 200);
  }


  /**
   * Match Finder without a TV guide: many providers name event channels after the fixture
   * ("Live Football 09 : Man Utd vs Palace 12:45 pm") and keep per-club channels ("EPL SOUTHAMPTON").
   * items = live channels {id, name, categoryId}; catName(categoryId) → category name.
   * Returns { matches: [{title, start|null, timeLabel, streams}], clubs: [stream] }.
   */
  const CLUB_CAT_RE = /ppv|team|club|epl|premier|championship|league|liga|serie|bundesliga|sport|football|soccer/;
  function parseNameTime(name, now) {
    let m = /(20\d\d)-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(name);
    if (m) return { start: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime(), label: null };
    m = /\b(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d\d)\b/.exec(name);
    if (m) {
      const y = /\b(20\d\d)\b/.exec(name); const d = new Date(now);
      let t = new Date(y ? +y[1] : d.getFullYear(), +m[2] - 1, +m[1], +m[3], +m[4]).getTime();
      if (!y && t < now - 180 * 86400000) t = new Date(d.getFullYear() + 1, +m[2] - 1, +m[1], +m[3], +m[4]).getTime();
      return { start: t, label: null };
    }
    m = /\b(\d{1,2})[:.](\d\d)\s*(am|pm)?\b/i.exec(name);
    if (m) {
      let h = +m[1]; const ap = (m[3] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
      if (h > 23) return { start: null, label: null };
      return { start: null, label: String(h).padStart(2, '0') + ':' + m[2] };
    }
    return { start: null, label: null };
  }
  function matchTitleFromName(name) {
    let t = String(name).replace(/\((20\d\d-\d\d-\d\d[^)]*)\)/g, '').replace(/\b\d{1,2}[:.]\d\d\s*(am|pm)?\s*(uk)?\b/gi, '');
    const parts = t.split(/\s*[|]\s*|\s+:\s+|^[^:]{1,40}:\s*/).map((x) => x.trim()).filter(Boolean);
    const hit = parts.find((x) => MATCH_RE.test(' ' + x + ' ') || /\s@\s/.test(x)) || t;
    return hit.replace(/\s*-\s*\d{1,2}\/\d{1,2}\s*$/, '').replace(/^\(?[A-Z]{2,5}\s*\d*\)?\s*[:|-]\s*/, '').replace(/\s+/g, ' ').trim();
  }
  function searchChannelNames(items, catName, query, opts = {}) {
    const alts = expandQuery(query);
    const out = { matches: [], clubs: [] };
    if (!alts.length || !items) return out;
    const now = opts.now || Date.now();
    const groups = new Map();
    for (const it of items) {
      const fn = fold(it.name);
      if (!alts.some((a) => fn.includes(a) && matchKeyword(fn, a, 'wholeWord'))) continue;
      const isMatch = MATCH_RE.test(it.name) || /\s@\s/.test(it.name);
      if (isMatch) {
        const tm = parseNameTime(it.name, now);
        if (tm.start != null && tm.start < now - 6 * 3600000) continue;
        const title = matchTitleFromName(it.name);
        const key = (matchupKey(title) || fold(title)) + '|' + (tm.start != null ? Math.round(tm.start / 1800000) : tm.label || '');
        let g = groups.get(key);
        if (!g) { g = { title, start: tm.start, stop: tm.start != null ? tm.start + 2 * 3600000 : null, timeLabel: tm.label, streams: [], fromNames: true }; groups.set(key, g); }
        g.streams.push(it);
      } else {
        const cn = fold((catName && catName(it.categoryId)) || '');
        if (CLUB_CAT_RE.test(cn) || isSports(fn)) out.clubs.push(it);
      }
    }
    out.matches = [...groups.values()].sort((a, b) => (a.start == null ? 1 : 0) - (b.start == null ? 1 : 0) || (a.start || 0) - (b.start || 0) || (a.timeLabel || '').localeCompare(b.timeLabel || ''));
    out.clubs = out.clubs.slice(0, 40);
    return out;
  }

  // ───────────────────────────── Redaction ─────────────────────────────

  function redact(text, secrets) {
    let out = String(text);
    for (const s of secrets || []) {
      if (!s || s.length < 3) continue;
      out = out.split(s).join('•••');
      const e = encodeURIComponent(s);
      if (e !== s) out = out.split(e).join('•••');
    }
    out = out.replace(/(username|password)=[^&\s"']*/gi, (m, k) => `${k}=•••`);
    out = out.replace(/\/(live|movie|series|timeshift)\/[^/\s]+\/[^/\s]+\//gi, '/$1/•••/•••/');
    return out;
  }

  return {
    // helpers
    fold, b64, asList, str, int, num, bool,
    // errors & client
    XtreamError, mapError, serverCandidates, XtreamClient, connect, syncLibrary, needsRefresh,
    parseAccount, parseEPG, parseSeriesInfo, parseVodInfo, playableSeasons,
    normalize: { category, liveChannel, movie, series, episode },
    // filter & sections
    DEFAULT_FILTER, ContentFilter, isShown, VERDICT_TEXT, buildSection,
    // user library
    Resume, isCompleted, resumePosition, Library, emptyLibrary, Episodes, Profiles, liveCapabilities, Sync, groupChannels, channelIdentity, setPicture, isUHD,
    redact, isSports, parseXMLTV, searchGuide, expandQuery, searchChannelNames,
    liveGroups: liveGroups, guideTree: guideTree, guideLookup: guideLookup, guideDrop: guideDrop, hiddenByUser: hiddenByUser, feedIds: feedIds, classifyLiveCategory: classifyLiveCategory, splitCategoryName: splitCategoryName,
  };
});
