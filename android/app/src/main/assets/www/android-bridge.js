/* Halo Play for Android — the "native" API the shared interface (app.js) expects.
 * On the Mac this lives in Electron's main process; here it runs in the page and asks the Kotlin app
 * for anything a web page can't do: the saved login, files, network without browser restrictions, the video player. */
(function () {
  'use strict';
  const C = window.IPTVCore;
  const UA = 'HaloPlay/1.0 (Android)';
  let jobs = 0; const waiting = {};
  window.__reply = (id, v) => { const f = waiting[id]; delete waiting[id]; if (f) f(v); };
  const bridge = (op, args) => new Promise((done) => { const id = ++jobs; waiting[id] = done; window.HaloApp.post(id, op, JSON.stringify(args || {})); });
  const listeners = {};
  /** The app calls this to push events (progress, menu commands). */
  window.__nativeEvent = (channel, payload) => (listeners[channel] || []).forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } });

  /** fetch that goes through the app (/__proxy), so providers without CORS headers still work. */
  function nfetch(url, opts) {
    opts = opts || {};
    if (window.HaloDemo && HaloDemo.is(url)) return Promise.resolve(HaloDemo.respond(url));
    const u = '/__proxy?u=' + encodeURIComponent(url) + '&ua=' + encodeURIComponent(UA);
    return fetch(u, { method: 'GET', signal: opts.signal, cache: 'no-store' }).then((r) => { const why = r.headers.get('X-Failed'); if (why) throw new Error(why); return r; });
  }

  // ── Files (Application Support/Data) ──
  const storeRead = async (name) => { const s = await (await fetch('/__store?name=' + encodeURIComponent(name), { cache: 'no-store' })).text(); if (!s) return null; try { return JSON.parse(s); } catch (e) { return null; } };
  // A big provider's library is tens of megabytes. Handing that over in one go runs Android out of memory, so it goes in
  // pieces, each written to disk straight away. Writes to the same file wait for each other, so an older one can't win.
  const PIECE = 512 * 1024, writing = {};
  const storeWrite = (name, data) => {
    const text = JSON.stringify(data === undefined ? null : data);
    const send = async () => {
      const job = ++jobs;
      for (let at = 0, n = 0; ; n++) {
        let end = Math.min(at + PIECE, text.length);
        if (end < text.length && (text.charCodeAt(end - 1) & 0xFC00) === 0xD800) end--; // never split an emoji
        const last = end >= text.length;
        if (!window.HaloApp.write(job, name, text.slice(at, end), last)) throw new Error('Could not save ' + name);
        if (last) return true;
        at = end; if (n % 4 === 3) await new Promise((r) => setTimeout(r)); // let the screen breathe
      }
    };
    const run = writing[name] ? writing[name].catch(() => {}).then(send) : send();
    writing[name] = run; const tidy = () => { if (writing[name] === run) delete writing[name]; }; run.then(tidy, tidy);
    return run;
  };
  const storeRemove = (name) => bridge('remove', { name }).then(() => true);

  // ── Login (password encrypted with a key held by Android) ──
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
    if (info.shot) shotClock();
    creds = info.creds || null;
    servers = (await storeRead('servers')) || { backups: [], active: null };
  })();
  const after = (fn) => (...a) => ready.then(() => fn(...a));

  window.native = {
    platform: 'android',
    demo: HaloDemo.creds,
    links: { support: 'https://github.com/joeeesmith/FIRETV-Player/blob/main/docs/support.md', privacy: 'https://github.com/joeeesmith/FIRETV-Player/blob/main/docs/privacy.md' }, // open in the browser
    info: after(() => ({ version: info.version, platform: 'android', arch: '', electron: '', hasConnection: !!creds, connection: creds ? { server: creds.server, username: creds.username } : null })),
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
        // If it can't be saved (a full phone, say) the library still shows; it just downloads again next time.
        try { await storeWrite('catalog', r.catalog); } catch (e) { bridge('log', { msg: String(e.message) }); }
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
        // The same order as the iPhone app: .m3u8 first, then .ts.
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
    probeStreams: after(async (ids) => { const c = client(); if (!c) return errOut(new C.XtreamError('invalidCredentials')); const list = (ids || []).slice(0, 25); const r = await bridge('probe', { urls: list.map((id) => (HaloDemo.is(creds.server) ? HaloDemo.stream('movie', 9010) : c.liveURL(id, 'ts'))) }); const results = {}; list.forEach((id, i) => { results[id] = !!(r.ok && r.ok[i]); }); return { results }; }),
    onProbeProgress: (fn) => { listeners['probe:progress'] = [fn]; },
    syncHttp: (method, url, body) => bridge('syncHttp', { method, url, body: body || '' }),
    diagnostics: async (extra) => { const t = `Halo Play ${info && info.version} · Android\n${extra || ''}`; await bridge('copy', { text: C.redact(t, creds ? [creds.username, creds.password] : []) }); return t; },
    log: (level, msg) => { try { bridge('log', { level, msg: C.redact(String(msg), creds ? [creds.username, creds.password] : []) }); } catch (e) {} },
    on: (channel, fn) => { (listeners[channel] = listeners[channel] || []).push(fn); return () => { listeners[channel] = (listeners[channel] || []).filter((f) => f !== fn); }; },
    updateCheck: () => bridge('updateCheck'),
    updateInstall: () => bridge('updateInstall'),
    /** Opens the full-screen player. Resolves when it closes, with how far each item got. */
    nativePlay: (payload) => bridge('play', { payload: JSON.stringify(payload) }).then((s) => { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }),
  };

  // ── The phone's Back button or gesture: closes what's on top, then goes back a step, then to Home, then leaves the app ──
  window.__back = () => {
    const q = (x) => document.querySelector(x), seen = (e) => !!e && e.getClientRects().length > 0;
    if (q('.ctx-bg')) { q('.ctx-bg').click(); return 'ok'; }
    if (q('#modal-root').firstElementChild) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 'ok'; }
    const who = q('.who'); if (who) { const c = [...who.querySelectorAll('button')].find((b) => /^\s*(close|done|cancel)\s*$/i.test(b.textContent)); if (c) { c.click(); return 'ok'; } return 'exit'; }
    if (q('#connect-root').firstElementChild) return 'exit';
    const up = [...document.querySelectorAll('#main .back, #main .mback')].find(seen); if (up) { up.click(); return 'ok'; }
    const home = q('[data-nav="home"]'); if (home && !home.classList.contains('active')) { home.click(); return 'ok'; }
    return 'exit';
  };

  // ── Development builds only: opens a given screen of the demo for pictures (see .github/workflows/android.yml) ──
  /** Every picture is taken at 20:12 on the same evening. */
  function shotClock() {
    const Real = window.Date, t = new Real(); t.setHours(20, 12, 0, 0);
    const skew = t - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + skew); } static now() { return Real.now() + skew; } };
  }
  /** A family of four who've been watching things. */
  async function shotFamily() {
    const t = Date.now(), H = 3600e3, cat = await storeRead('catalog');
    const who = (id, name, color, emoji) => ({ id, name, color, emoji, kids: false, pin: null, updatedAt: t });
    const film = (n) => cat.movies.find((m) => m.name.indexOf(n) === 0), chan = (n) => cat.live.find((c) => c.name.indexOf(n) > 0), club = cat.series.find((x) => /Club/.test(x.name));
    const seenFilm = (n, k, position, duration, ago) => { const m = film(n); return { kind: 'movie', id: String(m.id), name: m.name, artwork: m.poster, wide: `demo/w-${k}.jpg`, ext: m.ext, position, duration, updatedAt: t - ago * H }; };
    const seenChan = (n, name, ago) => { const c = chan(n); return { kind: 'live', id: String(c.id), name, artwork: c.logo, updatedAt: t - ago * H }; };
    const fav = (kind, x, name) => ({ kind, id: String(x.id), name: name || x.name, artwork: x.poster || x.logo || x.cover, addedAt: t - 48 * H });
    window.native.write = async () => true; // the app saves its own copy as the page reloads; keep ours
    await storeWrite('profiles', { v: 1, currentId: 'main', ask: false, removed: {}, list: [who('main', 'Sam', '#C70000', ''), who('p2', 'Alex', '#00A7A0', ''), who('p3', 'Ellie', '#D0D3FF', '🦄'), who('p4', 'Max', '#00558C', '⚽')] });
    await storeWrite('library', { overrides: {}, lastEpisodeBySeries: { [String(club.id)]: '9122' }, history: [
      seenFilm('Sprite Fright', 'sprite', 412, 630, 1), seenChan('PITCH ONE', 'Pitch One', 3),
      { kind: 'episode', id: '9122', name: 'Sintel', seriesId: club.id, seriesName: club.name, season: 1, episode: 2, artwork: 'demo/w-sintel.jpg', cover: club.cover, position: 351, duration: 888, updatedAt: t - 22 * H },
      seenFilm('Spring', 'spring', 150, 464, 26), seenFilm('Wing It!', 'wingit', SHOT_AT, 238, 50), seenChan('LANTERN', 'Lantern', 60)],
      favourites: [fav('live', chan('PITCH ONE'), 'Pitch One'), fav('live', chan('HARBOUR ONE'), 'Harbour One'), fav('movie', film('Charge')), fav('live', chan('REEL ONE'), 'Reel One')] });
    await storeWrite('shots', 1);
  }
  const SHOT_AT = 140; // where Wing It! carries on from in the picture of the player
  ready.then(async () => {
    if (!info.shot) return;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const $ = (q) => document.querySelector(q);
    const until = async (find) => { for (let i = 0; i < 80 && !find(); i++) await wait(250); return find(); };
    const tap = async (q) => { const e = await until(typeof q === 'string' ? () => $(q) : q); if (e) e.click(); await wait(900); };
    const named = (q, re) => () => [...document.querySelectorAll(q)].find((e) => re.test(e.textContent));
    if (!creds) await tap('.try-demo');
    await tap('[data-nav="home"]'); await until(() => $('.rb.play')); await wait(1200);
    if (!(await storeRead('shots'))) { await shotFamily(); location.reload(); return; }
    const [a, b] = info.shot.split('-');
    const guide = async () => {
      await tap('[data-nav="live"]'); await until(() => $('[data-grp="sports"]'));
      for (const id of ['sports', 'ent']) { const g = $(`[data-grp="${id}"]`); if (g && g.classList.contains('open') !== (id === 'sports')) await tap(`[data-grp="${id}"]`); }
    };
    const allSport = () => tap('[data-cat^="g:sports"]');
    if (a === 'home' && b) { named('.section-h', /Continue watching/)().scrollIntoView(); $('.page').scrollTop -= 76; }
    if (a === 'guide') { await guide(); await allSport(); await tap('.mback.to-cats'); await guide(); }
    if (a === 'sport' || a === 'channel' || a === 'hold' || a === 'live' || a === 'catchup') { await guide(); await allSport(); }
    if (a === 'channel') await tap(() => { const c = named('.ch', /Pitch One/)(); return c && c.querySelector('.chinfo'); });
    if (a === 'live') await tap(named('.ch', /Pitch One/));
    if (a === 'hold') named('.ch', /Pitch One/)().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    if (a === 'catchup') { await tap(() => { const c = named('.ch', /Pitch One/)(); return c && c.querySelector('.chinfo'); }); await tap(named('.seg button', /Catch-up/)); await tap('[data-catchup]'); }
    if (a === 'matches') { await tap('[data-more]'); await tap('[data-go="matches"],[data-nav="matches"]'); const q = await until(() => $('#mq')); q.value = 'Northgate'; q.dispatchEvent(new Event('input')); }
    if (a === 'movies') await tap('[data-nav="movies"]');
    if (a === 'movie') { await tap('[data-nav="movies"]'); await tap(named('.vbox .card', /Sprite/)); }
    if (a === 'series') { await tap('[data-nav="series"]'); await tap(named('.vbox .card', /Club/)); }
    if (a === 'play') await tap('.rb.play');
    if (a === 'who') { await tap('[data-more]'); await tap('[data-sw]'); }
    window.__shotDone = true;
  });
})();
