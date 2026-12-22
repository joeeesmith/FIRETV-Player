/* Halo Play for iPhone — the "native" API the shared interface (app.js) expects.
 * On the Mac this lives in Electron's main process; here it runs in the page and asks the Swift app
 * for anything a web page can't do: Keychain, files, network without browser restrictions, the video player. */
(function () {
  'use strict';
  const C = window.IPTVCore;
  const UA = 'HaloPlay/1.0 (iPhone)';
  const bridge = (op, args) => window.webkit.messageHandlers.bridge.postMessage(Object.assign({ op }, args || {}));
  const listeners = {};
  /** Swift calls this to push events (progress, menu commands). */
  window.__nativeEvent = (channel, payload) => (listeners[channel] || []).forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } });

  /** fetch that goes through the app (app://local/__proxy), so providers without CORS headers still work. */
  function nfetch(url, opts) {
    opts = opts || {};
    if (window.HaloDemo && HaloDemo.is(url)) return Promise.resolve(HaloDemo.respond(url));
    const u = '/__proxy?u=' + encodeURIComponent(url) + '&ua=' + encodeURIComponent(UA);
    return fetch(u, { method: 'GET', signal: opts.signal, cache: 'no-store' });
  }

  // ── Files (Application Support/Data) ──
  const storeRead = async (name) => { const s = await bridge('read', { name }); if (!s) return null; try { return JSON.parse(s); } catch (e) { return null; } };
  const storeWrite = (name, data) => bridge('write', { name, data: JSON.stringify(data) }).then(() => true);
  const storeRemove = (name) => bridge('remove', { name }).then(() => true);

  // ── Login (password kept in the iOS Keychain) ──
  let creds = null;
  const errOut = (e) => ({ error: C.mapError(e).toJSON() });

  // ── Backup server addresses (same behaviour as the Mac app) ──
  const normUrl = (u) => String(u || '').trim().replace(/\/+$/, '');
  let servers = { backups: [], active: null };
  const allServers = () => (creds ? [...new Set([normUrl(creds.server), ...(servers.backups || []).map(normUrl)])] : []);
  const activeServer = () => { if (!creds) return null; const a = normUrl(servers.active); return a && allServers().includes(a) ? a : normUrl(creds.server); };
  const setActive = (u) => { servers.active = normUrl(u); storeWrite('servers', servers); };
  const describe = (times) => { const act = activeServer(); return allServers().map((url, i) => Object.assign({ url, main: i === 0, active: url === act }, times ? { ms: times[i] } : {})); };
  async function failoverFetch(url, opts) {
    const list = allServers(), act = activeServer();
    if (!act || list.length < 2 || !url.startsWith(act)) return nfetch(url, opts);
    let lastErr;
    for (const base of [act, ...list.filter((u) => u !== act)]) {
      try {
        const res = await nfetch(base + url.slice(act.length), opts);
        if (res.status >= 500 || res.status === 0) { lastErr = new C.XtreamError('httpStatus', null, res.status); continue; }
        if (base !== act) setActive(base);
        return res;
      } catch (e) { lastErr = e; if (opts && opts.signal && opts.signal.aborted) break; }
    }
    throw lastErr;
  }
  const client = () => (creds ? new C.XtreamClient(Object.assign({}, creds, { server: activeServer() }), failoverFetch, UA) : null);

  // ── TV guide for Match Finder ──
  let guide = null, guideLoading = null;
  const GUIDE_MAX_AGE = 6 * 3600 * 1000;
  async function getGuide(force) {
    const age = (g) => (g.progs.length ? GUIDE_MAX_AGE : 20 * 60 * 1000);
    if (!force && guide && Date.now() - guide.fetchedAt < age(guide)) return guide;
    if (!force && !guide) { const d = await storeRead('guide'); if (d && d.progs) { guide = d; if (Date.now() - d.fetchedAt < age(d)) return guide; } }
    if (guideLoading) return guideLoading;
    const c = client(); if (!c) throw new C.XtreamError('invalidCredentials');
    guideLoading = (async () => {
      window.__nativeEvent('guide:progress', 'Downloading TV guide…');
      try {
        const res = await failoverFetch(c.xmltvURL());
        if (!res.ok) throw new C.XtreamError('httpStatus', null, res.status);
        window.__nativeEvent('guide:progress', 'Indexing programmes…');
        guide = C.parseXMLTV(await res.text());
        storeWrite('guide', guide).catch(() => {});
        return guide;
      } catch (e) { if (guide) return guide; throw C.mapError(e); }
      finally { window.__nativeEvent('guide:progress', null); }
    })().finally(() => { guideLoading = null; });
    return guideLoading;
  }

  let info = null;
  const ready = (async () => {
    info = await bridge('info');
    creds = info.creds || null;
    servers = (await storeRead('servers')) || { backups: [], active: null };
  })();
  const after = (fn) => (...a) => ready.then(() => fn(...a));

  window.native = {
    platform: 'ios',
    demo: HaloDemo.creds,
    info: after(() => ({ version: info.version, platform: 'ios', arch: 'arm64', electron: '', hasConnection: !!creds, connection: creds ? { server: creds.server, username: creds.username } : null })),
    testConfig: async () => null,
    currentConnection: after(() => (creds ? Object.assign({}, creds) : null)),
    connect: after(async ({ server, username, password }) => {
      try {
        const r = await C.connect(server, username, password, nfetch, UA);
        await bridge('saveCreds', { creds: JSON.stringify(r.creds) });
        const changed = !creds || creds.server !== r.creds.server || creds.username !== r.creds.username;
        if (changed) { servers = { backups: [], active: null }; storeWrite('servers', servers); }
        creds = r.creds;
        return { account: r.account, changed, server: r.creds.server };
      } catch (e) { return errOut(e); }
    }),
    removeConnection: after(async (clearPersonal) => {
      await bridge('clearCreds'); creds = null; guide = null; servers = { backups: [], active: null };
      for (const n of ['catalog', 'account', 'seriesDetails', 'guide', 'servers']) await storeRemove(n);
      if (clearPersonal) await storeRemove('library');
      return true;
    }),
    account: after(async () => { try { return { account: await client().authenticate() }; } catch (e) { return errOut(e); } }),
    sync: after(async () => {
      if (!creds) return errOut(new C.XtreamError('invalidCredentials'));
      try {
        const r = await C.syncLibrary(client(), await storeRead('catalog'), (p) => window.__nativeEvent('sync:progress', p));
        await storeWrite('catalog', r.catalog);
        return r;
      } catch (e) { return errOut(e); }
    }),
    movieDetails: after(async (id) => { try { return { data: await client().movieDetails(id) }; } catch (e) { return errOut(e); } }),
    seriesDetails: after(async (id) => { try { return { data: await client().seriesDetails(id) }; } catch (e) { return errOut(e); } }),
    epg: after(async (id, full) => { const c = client(); if (!c) return { data: [] }; try { return { data: full ? await c.fullEPG(id) : await c.shortEPG(id, 12) }; } catch (e) { return { data: [] }; } }),
    urls: after((req) => {
      const c = client(); if (!c) return null;
      if (HaloDemo.is(creds.server)) { const d = HaloDemo.stream(req.type, req.id); return d ? { primary: d } : null; }
      switch (req.type) {
        // iPhones play HLS natively, so live TV prefers .m3u8 and falls back to .ts (played by VLC).
        case 'live': return { primary: c.liveURL(req.id, 'm3u8'), fallback: c.liveURL(req.id, 'ts') };
        case 'movie': return { primary: c.movieURL(req.id, req.ext) };
        case 'episode': return { primary: c.episodeURL(req.id, req.ext) };
        case 'catchup': return { primary: c.catchupURL(req.id, req.programme, req.tz, 'm3u8'), fallback: c.catchupURL(req.id, req.programme, req.tz, 'ts') };
        default: return null;
      }
    }),
    guideSearch: after(async (query, opts) => { try { const g = await getGuide(false); return { fetchedAt: g.fetchedAt, programmes: g.progs.length, results: g.progs.length ? C.searchGuide(g, query, opts || {}) : [] }; } catch (e) { return errOut(e); } }),
    guideRefresh: after(async () => { try { const g = await getGuide(true); return { fetchedAt: g.fetchedAt, programmes: g.progs.length }; } catch (e) { return errOut(e); } }),
    guideStatus: async () => (guide ? { fetchedAt: guide.fetchedAt, programmes: guide.progs.length } : null),
    read: storeRead, write: storeWrite, remove: storeRemove,
    sizes: () => bridge('sizes'),
    clearCache: () => bridge('clearCache'),
    reveal: async () => true,
    externalPlayers: async () => [],
    openExternal: async () => false,
    fullscreen: async () => false,
    keepAwake: (on) => bridge('keepAwake', { on: !!on }),
    setTheme: (t) => bridge('theme', { theme: t }),
    setZoom: async () => true,
    servers: after(async () => ({ servers: describe() })),
    addServer: after(async (url) => {
      try {
        if (servers.backups.length >= 3) return { error: { code: 'tooMany', message: 'You can save up to 3 backup addresses.', hint: 'Remove one first.' } };
        const r = await C.connect(url, creds.username, creds.password, nfetch, UA);
        const u = normUrl(r.creds.server);
        if (allServers().includes(u)) return { error: { code: 'duplicate', message: 'That address is already saved.', hint: '' } };
        servers.backups.push(u); await storeWrite('servers', servers);
        return { added: u, servers: describe() };
      } catch (e) { return errOut(e); }
    }),
    removeServer: after(async (url) => {
      servers.backups = servers.backups.filter((x) => normUrl(x) !== normUrl(url));
      if (normUrl(servers.active) === normUrl(url)) servers.active = null;
      await storeWrite('servers', servers); return { servers: describe() };
    }),
    rankServers: after(async () => {
      const list = allServers();
      const times = await Promise.all(list.map(async (url) => {
        const t0 = Date.now(), ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
        try { const res = await nfetch(new C.XtreamClient(Object.assign({}, creds, { server: url }), nfetch, UA).apiURL(), { signal: ctrl.signal }); return res.ok && (await res.text()).length ? Date.now() - t0 : null; }
        catch (e) { return null; } finally { clearTimeout(t); }
      }));
      let best = -1; times.forEach((ms, i) => { if (ms != null && (best < 0 || ms < times[best])) best = i; });
      if (best >= 0) setActive(list[best]);
      return { servers: describe(times) };
    }),
    nextServer: after(async () => { const list = allServers(), act = activeServer(); if (list.length < 2) return null; const nx = list[(list.indexOf(act) + 1) % list.length]; setActive(nx); return { server: nx }; }),
    connections: after(async () => { try { const a = await client().authenticate(); return { active: a.activeConnections, max: a.maxConnections }; } catch (e) { return errOut(e); } }),
    speedTest: after(async (kind, id, ext) => { const c = client(); if (!c) return errOut(new C.XtreamError('invalidCredentials')); const r = await bridge('speedTest', { url: HaloDemo.is(creds.server) ? HaloDemo.stream('movie', 9004) : kind === 'movie' ? c.movieURL(id, ext) : c.liveURL(id, 'ts') }); return r.error ? { error: { message: r.error, hint: '' } } : { mbps: r.mbps, kind }; }),
    probeStreams: after(async (ids) => { const c = client(); if (!c) return errOut(new C.XtreamError('invalidCredentials')); const list = (ids || []).slice(0, 25); const r = await bridge('probe', { urls: list.map((id) => (HaloDemo.is(creds.server) ? HaloDemo.stream('live', id) : c.liveURL(id, 'ts'))) }); const results = {}; list.forEach((id, i) => { results[id] = !!(r.ok && r.ok[i]); }); return { results }; }),
    onProbeProgress: (fn) => { listeners['probe:progress'] = [fn]; },
    syncHttp: (method, url, body) => bridge('syncHttp', { method, url, body: body || '' }),
    diagnostics: async (extra) => { const t = `Halo Play ${info && info.version} · iOS\n${extra || ''}`; await bridge('copy', { text: C.redact(t, creds ? [creds.username, creds.password] : []) }); return t; },
    log: (level, msg) => { try { bridge('log', { level, msg: C.redact(String(msg), creds ? [creds.username, creds.password] : []) }); } catch (e) {} },
    on: (channel, fn) => { (listeners[channel] = listeners[channel] || []).push(fn); return () => { listeners[channel] = (listeners[channel] || []).filter((f) => f !== fn); }; },
    /** Opens the full-screen iPhone player. Resolves when it closes, with how far each item got. */
    nativePlay: (payload) => bridge('play', { payload: JSON.stringify(payload) }).then((s) => { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }),
  };

  // Development builds only: opens a given screen of the demo for the automatic screenshots (see .github/workflows/ios.yml).
  ready.then(async () => {
    if (!info.shot) return;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const $ = (q) => document.querySelector(q);
    const until = async (q) => { for (let i = 0; i < 60 && !$(q); i++) await wait(250); return $(q); };
    const tap = async (q) => { const e = await until(q); if (e) e.click(); await wait(900); };
    if (!creds) await tap('.try-demo');
    await until('.rb.play'); await wait(1500);
    const [a, b] = info.shot.split('-');
    if (a === 'live') {
      await tap('[data-nav="live"]');
      if (b) await tap('[data-cat="_all"]');
      if (b === 'detail') await tap('.chinfo');
      if (b === 'play') await tap('.ch');
      if (b === 'hold') $('.ch').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    }
    if (a === 'movies') { await tap('[data-nav="movies"]'); }
    if (a === 'movie') { await tap('[data-nav="movies"]'); await tap('.vbox .card'); if (b) await tap('.rb.play'); }
    if (a === 'series') { await tap('[data-nav="series"]'); await tap('.vbox .card'); }
    if (a === 'who') { await tap('[data-more]'); await tap('[data-sw]'); }
  });
})();
