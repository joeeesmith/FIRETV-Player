/* IPTV Player — Fire TV interface. Shared product logic (filter, library, resume rules…) is in core.js. */
(function () {
  'use strict';
  var C = window.IPTVCore;
  var A = window.Android || null; // native bridge (absent when previewed in a browser)
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fold = C.fold;

  // ───────────── Native bridge helpers ─────────────
  var cbs = {}, cbN = 0;
  window.__native = function (id, data) { var f = cbs[id]; delete cbs[id]; if (f) f(data); };
  function nativeCall(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve) {
      var id = 'cb' + (++cbN);
      cbs[id] = resolve;
      A[method].apply(A, args.concat(id));
    });
  }
  function api(action, params, fresh) {
    var q = Object.keys(params || {}).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); });
    if (fresh) q.push('_fresh=1');
    return fetch('/x/' + action + (q.length ? '?' + q.join('&') : '')).then(function (r) {
      var cachedAt = +(r.headers.get('X-Cached-At') || 0);
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { if (r.ok) throw { message: 'The server\'s response wasn\'t understood.' }; }
        if (!r.ok) throw (j && j.error) || { message: 'Request failed (' + r.status + ')' };
        return { data: j, cachedAt: cachedAt };
      });
    });
  }

  // ───────────── Icons (simple line icons; emoji look messy on TVs) ─────────────
  var LOGO = '<svg viewBox="0 0 120 120"><rect x="6" y="6" width="108" height="108" rx="26" fill="#C70000"/><ellipse cx="60" cy="30" rx="22" ry="6" fill="none" stroke="#fff" stroke-width="4"/><path d="M48 46 L84 66 L48 86 Z" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/></svg>';
  var ICON = {
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
    live: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="m8 2 4 4 4-4"/>',
    ball: '<circle cx="12" cy="12" r="9.5"/><path d="m12 7.5 4 2.9-1.5 4.6h-5L8 10.4z"/><path d="M12 2.5v5M16 10.4l4.8-1.6M14.5 15l3 4.1M9.5 15l-3 4.1M8 10.4 3.2 8.8"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>',
    series: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>', eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.9 3.1-6 7-6s7 2.1 7 6"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.6c2.1.8 3.5 2.6 3.5 5.4"/>',
    play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12.5 4.5 4.5L19 7"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    restart: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>', list: '<path d="M4 6h12M4 12h12M4 18h8"/><path d="m17 15 4 2.5-4 2.5z" fill="currentColor"/>',
  };
  var icon = function (n) { return '<svg class="i" viewBox="0 0 24 24">' + (ICON[n] || '') + '</svg>'; };
  // Screen size: everything is sized in rem, so one root size scales the whole UI.
  var SIZES = [
    { id: 'compact', label: 'Compact', d: 'Fits the most on screen', div: 114 },
    { id: 'standard', label: 'Standard', d: 'Recommended', div: 106 },
    { id: 'large', label: 'Large', d: 'Bigger text and buttons', div: 94 },
    { id: 'binoculars', label: 'Binoculars', d: 'Extra large, easy to read from the sofa', div: 78 },
  ];
  function sizeOf(id) { return SIZES.filter(function (x) { return x.id === id; })[0] || SIZES[1]; }
  function remPx() { return parseFloat(getComputedStyle(document.documentElement).fontSize) || window.innerWidth / 106; }
  function applyTheme(sizeOverride) {
    var t = (S && S.settings && S.settings.theme) || 'dark';
    var sz = sizeOf(sizeOverride || (S && S.settings && S.settings.size));
    document.documentElement.className = 'theme-' + t + ' size-' + sz.id + (S && S.settings && S.settings.bold ? ' bold-text' : '') + (S && S.settings && S.settings.calm ? ' calm' : '');
    document.documentElement.style.fontSize = 'calc(100vw / ' + sz.div + ')';
  }

  // ───────────── State & persistence ─────────────
  var DEFAULTS = { filter: JSON.parse(JSON.stringify(C.DEFAULT_FILTER)), liveFormat: 'ts', autoplayNext: true, countdown: 10, autoRefreshHours: 24, teams: [], liveCat: null, theme: 'dark', size: 'standard', buffer: 'balanced', liveTab: null, liveSub: null, guideLayout: 'genre', picture: 'auto', recs: true, bold: false, calm: false };
  function loadJSON(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  var S = {
    settings: Object.assign({}, DEFAULTS, loadJSON('settings', {})),
    profiles: C.Profiles.normalize(loadJSON('profiles', null)),
    lib: null,
    account: loadJSON('account', null),
    seriesCache: loadJSON('seriesCache', {}),
    raw: { live: null, movie: null, series: null },
    sec: {}, section: 'home', syncing: {}, epg: {}, sched: {}, lastPlayed: null, teamMatches: null,
  };
  // Coming from an older version: start on the new category → broadcaster → channel guide.
  if (S.settings.guideV !== 2) { S.settings.guideV = 2; S.settings.liveTab = S.settings.liveSub = null; }
  S.settings.filter = Object.assign(JSON.parse(JSON.stringify(C.DEFAULT_FILTER)), S.settings.filter || {});
  S.lib = C.Library.normalize(loadJSON(C.Profiles.libKey(S.profiles.currentId), null));
  var saveTimers = {};
  function save(key, val, ms) {
    clearTimeout(saveTimers[key]);
    saveTimers[key] = setTimeout(function () { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { trimCaches(); } }, ms || 400);
  }
  function trimCaches() {
    var list = Object.keys(S.seriesCache).map(function (k) { return S.seriesCache[k]; }).sort(function (a, b) { return b.fetchedAt - a.fetchedAt; }).slice(0, 40);
    S.seriesCache = {}; list.forEach(function (d) { S.seriesCache[d.seriesId] = d; });
    try { localStorage.setItem('seriesCache', JSON.stringify(S.seriesCache)); } catch (e) { localStorage.removeItem('seriesCache'); }
  }
  var libKey = function () { return C.Profiles.libKey(S.profiles.currentId); };
  var saveLib = function () { save(libKey(), S.lib, 600); scheduleSync(); planRecs(1500); };
  var saveProfiles = function () { save('profiles', S.profiles, 100); };
  // Teams, theme and buffering are shared with your other devices when sync is on.
  var SHARED_PREFS = ['teams', 'theme', 'buffer'];
  var saveSettings = function () {
    save('settings', S.settings, 200);
    var changed = false;
    SHARED_PREFS.forEach(function (k) {
      var cur = S.lib.prefs && S.lib.prefs[k];
      if (S.settings[k] !== undefined && (!cur || JSON.stringify(cur.v) !== JSON.stringify(S.settings[k]))) { C.Library.setPref(S.lib, k, S.settings[k]); changed = true; }
    });
    if (changed) saveLib();
  };

  // ───────────── Sync with your other devices ─────────────
  /** Sync requests go through the app itself (not the web page), so browser security rules can't block them. */
  function syncFetch(u, o) {
    o = o || {};
    if (!A || !A.syncHttp) return fetch(u, o);
    return nativeCall('syncHttp', o.method || 'GET', u, o.body || '').then(function (r) {
      if (!r || !r.status) throw new Error('No connection to the sync service (' + ((r && r.error) || 'unknown') + ')');
      return { status: r.status, json: function () { return Promise.resolve(r.body ? JSON.parse(r.body) : null); } };
    });
  }
  S.sync2 = loadJSON('sync', null) || { space: null, last: 0 };
  var syncTimer = null;
  function scheduleSync(ms) { if (!S.sync2 || !S.sync2.space) return; clearTimeout(syncTimer); syncTimer = setTimeout(function () { syncNow(); }, ms || 4000); }
  function syncNow(manual) {
    var st = S.sync2;
    if (!st || !st.space || !C.Sync.configured() || st.busy) return Promise.resolve();
    st.busy = true; st.error = null;
    var before = JSON.stringify([S.lib.overrides, S.settings.teams, S.settings.theme]);
    var client = new C.Sync.Client(C.Sync.CONFIG, syncFetch);
    return C.Profiles.sync(client, st.space, S.profiles).then(function (pr) { if (pr.changed) { saveProfiles(); if (typeof renderRail === 'function' && !S.loginOpen) renderRail(); } }, function () {}).then(function () {
      return C.Sync.run(client, C.Profiles.spaceFor(st.space, S.profiles.currentId), S.lib);
    }).then(function (r) {
      st.last = Date.now(); localStorage.setItem('sync', JSON.stringify({ space: st.space, last: st.last }));
      if (r.changedLocal) {
        SHARED_PREFS.forEach(function (k) { var p = S.lib.prefs && S.lib.prefs[k]; if (p && JSON.stringify(p.v) !== JSON.stringify(S.settings[k])) S.settings[k] = p.v; });
        save('settings', S.settings, 200); save(libKey(), S.lib, 600); S.teamMatches = null; applyTheme(); planRecs(1500);
        if (before !== JSON.stringify([S.lib.overrides, S.settings.teams, S.settings.theme]) && typeof rebuildAll === 'function') rebuildAll();
        refreshVisibleAfterSync();
      }
    }, function (e) { st.error = (e && e.message) || 'Sync failed'; }).then(function () {
      st.busy = false;
      if (S.syncPanel) S.syncPanel();
    });
  }
  /** Redraw Home / Favourites with the synced data without moving focus away from where you are. */
  function refreshVisibleAfterSync() {
    if (S.loginOpen || S.serversOpen || S.syncOpen || S.whoOpen || !(S.section === 'home' || S.section === 'favourites')) return;
    var zone = cur, idx = Z[cur] && Z[cur].index;
    render();
    if (zone === 'rail' || !Z[zone]) focusZone('rail'); else focusZone(zone, idx || 0);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) scheduleSync(800); });
  setInterval(function () { if (!document.hidden) syncNow(); }, 120000);
  for (var k in { live: 1, movie: 1, series: 1 }) S.sec[k] = C.buildSection(k, [], [], { filter: new C.ContentFilter() });

  var toastT;
  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, 2200); }
  function loader(on, msg) {
    var l = $('#loader');
    if (msg != null) $('#loader-msg').textContent = msg;
    if (on) { l.classList.remove('hidden', 'fade'); }
    else { l.classList.add('fade'); setTimeout(function () { l.classList.add('hidden'); }, 260); }
  }
  function initials(t) { return String(t || '').replace(/^\s*[|[(]?\s*[A-Za-z]{2,4}\s*[|\]):-]\s*/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(); }
  function cleanName(n) { return String(n || '').replace(/^\s*[A-Z0-9]{2,5}\s*[:|-]\s*/, ''); }
  function img(url, cls) { return url && /^https?:\/\//i.test(url) ? '<img src="' + esc(url) + '" class="' + (cls || '') + '" onerror="this.remove()">' : ''; }
  function hhmm(t) { var d = new Date(t); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function dur(s) { s = Math.max(0, Math.floor(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + 'h ' + m + 'm' : m + 'm'; }
  function ago(t) { var d = (Date.now() - t) / 60000; return d < 1 ? 'just now' : d < 60 ? Math.floor(d) + ' min ago' : d < 1440 ? Math.floor(d / 60) + ' h ago' : Math.floor(d / 1440) + ' days ago'; }
  function isFav(kind, id) { return C.Library.isFavourite(S.lib, kind, id); }
  // A channel entry stands for all its copies (HD, 4K, backups…), so favourites and hiding cover every one of them.
  function isFavC(c) { return C.Library.isFavouriteChannel(S.lib, c); }
  function toggleFavC(c) { var on = C.Library.toggleFavouriteChannel(S.lib, c); saveLib(); toast(on ? '♥ ' + cleanName(c.name) + ' added to Favourites' : cleanName(c.name) + ' removed from Favourites'); return on; }
  function toggleFav(kind, id, name, art) { var on = C.Library.toggleFavourite(S.lib, kind, id, name, art); saveLib(); toast(on ? '♥ Added to Favourites' : 'Removed from Favourites'); return on; }

  // ───────────── 4K ─────────────
  /** What this Firestick and TV can show, asked once per launch. */
  function canUhd() {
    if (!S.uhd) { try { S.uhd = (A && A.uhd && JSON.parse(A.uhd())) || {}; } catch (e) { S.uhd = {}; } }
    return !!(S.uhd.decoder && S.uhd.screen);
  }
  /** Too slow for 4K by the last speed test on a film (live channels only show their own bitrate). */
  function slowFor4k() { return S.settings.mbps > 0 && S.settings.mbps < 22; }
  function uhdFirst() { var p = S.settings.picture; return p === 'uhd' || (p !== 'hd' && canUhd() && !slowFor4k()); }
  function applyPicture() { C.setPicture(uhdFirst() ? 'uhd' : 'hd'); S.tabsFor = null; }
  C.setPicture(uhdFirst() ? 'uhd' : 'hd');

  // ───────────── Catalogue loading (cache first, refresh in background) ─────────────
  var KIND = {
    live: { cats: 'get_live_categories', items: 'get_live_streams', norm: C.normalize.liveChannel, label: 'channels' },
    movie: { cats: 'get_vod_categories', items: 'get_vod_streams', norm: C.normalize.movie, label: 'movies' },
    series: { cats: 'get_series_categories', items: 'get_series', norm: C.normalize.series, label: 'series' },
  };
  function loadKind(kind, fresh) {
    var K = KIND[kind];
    S.syncing[kind] = true;
    return Promise.all([api(K.cats, null, fresh), api(K.items, null, fresh)]).then(function (r) {
      var cats = C.asList(r[0].data).map(C.normalize.category).filter(Boolean);
      var items = [], src = C.asList(r[1].data);
      for (var i = 0; i < src.length; i++) { var x = K.norm(src[i]); if (x) items.push(x); }
      S.raw[kind] = { cats: cats, items: items, cachedAt: Math.min(r[0].cachedAt || Date.now(), r[1].cachedAt || Date.now()) };
      build(kind);
      S.syncing[kind] = false;
      return S.raw[kind];
    }, function (e) { S.syncing[kind] = false; throw e; });
  }
  function lockedIds() { return new Set(); }
  function build(kind) {
    var raw = S.raw[kind]; if (!raw) return;
    S.sec[kind] = C.buildSection(kind, raw.items, raw.cats, {
      filter: new C.ContentFilter(S.settings.filter), overrides: C.Library.overridesFor(S.lib, kind),
      categoryOverrides: C.Library.categoryOverridesFor(S.lib, kind), lockedCategoryIds: lockedIds(kind), includeLocked: true,
    });
    if (kind === 'live') { S.epgIndex = null; S.liveCatNames = null; S.tabsFor = null; }
    else { S.recs = null; planRecs(600); }
  }
  function rebuildAll() { ['live', 'movie', 'series'].forEach(build); }
  function stale(kind) { var r = S.raw[kind]; return !r || C.needsRefresh(r.cachedAt, S.settings.autoRefreshHours); }

  function refreshAll(manual) {
    if (S.refreshing) return;
    S.refreshing = true;
    if (manual) toast('Refreshing your library…');
    var kinds = ['live', 'movie', 'series'];
    var i = 0;
    (function next() {
      if (i >= kinds.length) {
        S.refreshing = false;
        if (manual) toast('Library updated');
        S.teamMatches = null;
        renderRail();
        if (!S.inDetail && !S.serversOpen && !S.syncOpen && !S.whoOpen && !S.loginOpen) { var z = cur, zi = Z[cur] && Z[cur].index; render(); if (z !== 'rail' && !focusZone(z, zi)) focusZone(S.contentZone) || focusZone('rail'); }
        return;
      }
      var k = kinds[i++];
      loadKind(k, true).then(next, function (e) { if (manual) toast(e.message || 'Refresh failed'); next(); });
    })();
  }

  // ───────────── Focus engine (zones navigated with the remote) ─────────────
  var Z = {}, cur = null;
  function zone(name, z) { z.name = name; z.index = z.index || 0; Z[name] = z; return z; }
  function focusZone(name, index) {
    var z = Z[name]; if (!z || !z.count()) return false;
    var prev = Z[cur];
    if (prev && prev !== z && prev.blur) prev.blur();
    cur = name;
    var appEl = document.getElementById('app');
    if (appEl) appEl.classList.toggle('rail-open', name === 'rail');
    if (index != null) z.index = Math.max(0, Math.min(z.count() - 1, index));
    if (z.index >= z.count()) z.index = z.count() - 1;
    z.focus();
    if (z.onFocus) z.onFocus(z.index);
    return true;
  }
  function move(dir) {
    var z = Z[cur]; if (!z) return;
    if (z.move(dir)) { z.focus(); if (z.onFocus) z.onFocus(z.index); return; }
    var exit = z.exits && z.exits[dir];
    var target = typeof exit === 'function' ? exit() : exit;
    if (target) { focusZone(target); return; }
    // Up from the top of any main screen reaches the Refresh button in the corner.
    if (dir === 'up' && cur !== 'hdr' && cur !== 'rail' && Z.hdr && !S.inDetail && !S.loginOpen && !S.serversOpen && !S.syncOpen && !S.whoOpen) { S.beforeHdr = cur; focusZone('hdr'); }
  }
  function ok() { var z = Z[cur]; if (z && z.ok) z.ok(z.index); }
  function menu() { var z = Z[cur]; if (z && z.menu) z.menu(z.index); }
  function resetZones() { for (var k in Z) if (k !== 'rail' && k !== 'who' && k !== 'whob') delete Z[k]; }

  /** Virtualised list / grid. Only visible rows exist in the DOM. */
  function vzone(name, el, opts) {
    var cols = opts.cols || 1, gap = opts.gap || 0, items = opts.items;
    el.classList.add('vlist');
    el.innerHTML = '<div class="vinner"></div>';
    var inner = el.firstChild, nodes = {}, focused = -1, top = 0;
    var pad = Math.round(window.innerWidth * (opts.cols > 1 ? 0.012 : 0.006));
    var W = el.clientWidth - pad * 2, H = el.clientHeight;
    inner.style.left = pad + 'px'; inner.style.right = pad + 'px'; inner.style.top = pad + 'px';
    var colW = (W - gap * (cols - 1)) / cols;
    var rowH = opts.itemH || colW * (opts.ratio || 1.5);
    var step = rowH + gap;
    var rows = Math.ceil(items.length / cols);
    inner.style.height = (rows * step) + 'px';
    function draw() {
      var r0 = Math.max(0, Math.floor(top / step) - 2), r1 = Math.min(rows - 1, Math.ceil((top + H) / step) + 2);
      var want = {};
      for (var r = r0; r <= r1; r++) for (var c = 0; c < cols; c++) {
        var i = r * cols + c; if (i >= items.length) break;
        want[i] = 1;
        if (!nodes[i]) {
          var n = document.createElement('div');
          n.className = 'vitem';
          n.style.cssText = 'transform:translate(' + (c * (colW + gap)) + 'px,' + (r * step) + 'px);width:' + colW + 'px;height:' + rowH + 'px';
          n.innerHTML = opts.render(items[i], i);
          if (i === focused && z.active) n.firstChild.classList.add('focus');
          inner.appendChild(n); nodes[i] = n;
        }
      }
      for (var k in nodes) if (!want[k]) { inner.removeChild(nodes[k]); delete nodes[k]; }
    }
    var z = zone(name, {
      active: false,
      count: function () { return items.length; },
      move: function (d) {
        var i = z.index;
        if (d === 'up') { if (i - cols < 0) return false; z.index -= cols; }
        else if (d === 'down') { if (i + cols >= items.length) { if (Math.floor(i / cols) < rows - 1) { z.index = items.length - 1; return true; } return false; } z.index += cols; }
        else if (d === 'left') { if (cols === 1 || i % cols === 0) return false; z.index--; }
        else if (d === 'right') { if (cols === 1 || i % cols === cols - 1 || i + 1 >= items.length) return false; z.index++; }
        return true;
      },
      focus: function () {
        z.active = true;
        if (nodes[focused] && nodes[focused].firstChild) nodes[focused].firstChild.classList.remove('focus');
        focused = z.index;
        var row = Math.floor(focused / cols);
        var want = row * step - H * 0.38;
        top = Math.max(0, Math.min(Math.max(0, rows * step - H + pad * 2), want));
        inner.style.transform = 'translateY(' + (-top) + 'px)';
        draw();
        if (nodes[focused] && nodes[focused].firstChild) nodes[focused].firstChild.classList.add('focus');
      },
      blur: function () { z.active = false; if (nodes[focused] && nodes[focused].firstChild) nodes[focused].firstChild.classList.remove('focus'); if (opts.onBlur) opts.onBlur(); },
      refreshItem: function (i) { if (nodes[i]) { nodes[i].innerHTML = opts.render(items[i], i); if (i === focused && z.active) nodes[i].firstChild.classList.add('focus'); } },
      exits: opts.exits, ok: opts.ok, menu: opts.menu, hold: !!opts.menu, onFocus: opts.onFocus, index: opts.index || 0,
    });
    focused = -1;
    top = Math.max(0, Math.floor(z.index / cols) * step - H * 0.38);
    inner.style.transform = 'translateY(' + (-top) + 'px)';
    draw();
    return z;
  }

  /** Rows of horizontally scrolling items (home, search, favourites, match finder). */
  function rowsZone(name, el, rows, opts) {
    rows = rows.filter(function (r) { return r.items.length; });
    el.classList.add('rows');
    el.innerHTML = '<div class="rows-inner">' + rows.map(function (r, ri) {
      return '<div class="row ' + (r.cls || '') + '" data-r="' + ri + '">' + (r.head || '') + (r.title ? '<h2>' + esc(r.title) + (r.count ? ' <span class="c">' + esc(r.count) + '</span>' : '') + (r.see ? '<span class="see">' + esc(r.see) + '</span>' : '') + '</h2>' : '') +
        '<div class="strip">' + r.items.map(function (it, ci) { return r.render(it, ci); }).join('') + '</div></div>';
    }).join('') + '</div>';
    var inner = el.firstChild;
    var colIdx = rows.map(function () { return 0; });
    var ri = 0;
    function cell() { var rowEl = inner.children[ri]; return rowEl && rowEl.querySelector('.strip').children[colIdx[ri]]; }
    var z = zone(name, {
      count: function () { return rows.length; },
      get index() { return ri; }, set index(v) { ri = v; },
      move: function (d) {
        if (d === 'up') { if (ri === 0) return false; clear(); ri--; return true; }
        if (d === 'down') { if (ri >= rows.length - 1) return false; clear(); ri++; return true; }
        if (d === 'left') { if (colIdx[ri] === 0) return false; clear(); colIdx[ri]--; return true; }
        if (d === 'right') { if (colIdx[ri] >= rows[ri].items.length - 1) return false; clear(); colIdx[ri]++; return true; }
      },
      focus: function () {
        var c = cell(); if (!c) return;
        c.classList.add('focus');
        if (opts.onRow) opts.onRow(ri, colIdx[ri]);
        var rowEl = inner.children[ri], strip = rowEl.querySelector('.strip');
        var stripW = el.clientWidth, x = c.offsetLeft - stripW * 0.08;
        var maxX = Math.max(0, strip.scrollWidth - stripW + 20);
        strip.style.transform = 'translateX(' + (-Math.max(0, Math.min(maxX, x))) + 'px)';
        var y = rowEl.offsetTop - el.clientHeight * 0.18;
        var maxY = Math.max(0, inner.scrollHeight - el.clientHeight);
        inner.style.transform = 'translateY(' + (-Math.max(0, Math.min(maxY, y))) + 'px)';
      },
      blur: clear,
      exits: opts.exits,
      ok: function () { var r = rows[ri]; if (r.ok) r.ok(r.items[colIdx[ri]], colIdx[ri]); },
      hold: true,
      menu: function () { var r = rows[ri]; if (r.menu) r.menu(r.items[colIdx[ri]], colIdx[ri], refresh); },
    });
    function clear() { var c = cell(); if (c) c.classList.remove('focus'); }
    function refresh() { var r = rows[ri]; var c = cell(); if (c) { var tmp = document.createElement('div'); tmp.innerHTML = r.render(r.items[colIdx[ri]], colIdx[ri]); c.parentNode.replaceChild(tmp.firstChild, c); z.focus(); } }
    return z;
  }

  /** Simple list of controls rendered in full (forms, settings, button rows). */
  function listZone(name, els, opts) {
    var z = zone(name, {
      count: function () { return els.length; },
      move: function (d) {
        var horiz = opts.horizontal;
        if ((horiz && d === 'left') || (!horiz && d === 'up')) { if (z.index === 0) return false; els[z.index].classList.remove('focus'); z.index--; return true; }
        if ((horiz && d === 'right') || (!horiz && d === 'down')) { if (z.index >= els.length - 1) return false; els[z.index].classList.remove('focus'); z.index++; return true; }
        return false;
      },
      focus: function () { els.forEach(function (e, i) { e.classList.toggle('focus', i === z.index); }); var e = els[z.index]; if (e && opts.scroll) opts.scroll(e); },
      blur: function () { els.forEach(function (e) { e.classList.remove('focus'); }); },
      exits: opts.exits, ok: opts.ok, menu: opts.menu, hold: !!opts.menu, onFocus: opts.onFocus, index: opts.index || 0,
    });
    return z;
  }

  // ───────────── Keys ─────────────
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    var typing = t && t.tagName === 'INPUT';
    var k = e.key || '', code = e.keyCode;
    if (typing) {
      if (k === 'Enter' || code === 13 || k === 'ArrowDown' || k === 'ArrowUp' || code === 40 || code === 38) {
        e.preventDefault(); t.blur();
        if (t.onEnterKey) t.onEnterKey();
        if (k === 'ArrowUp' || code === 38) move('up'); else move('down');
      }
      return;
    }
    if (k === 'ArrowUp' || code === 38) { e.preventDefault(); move('up'); }
    else if (k === 'ArrowDown' || code === 40) { e.preventDefault(); move('down'); }
    else if (k === 'ArrowLeft' || code === 37) { e.preventDefault(); move('left'); }
    else if (k === 'ArrowRight' || code === 39) { e.preventDefault(); move('right'); }
    else if (k === 'Enter' || code === 13 || code === 23) {
      e.preventDefault();
      if (e.repeat) return; // held down: the timer below decides
      var z = Z[cur];
      if (!z || !z.hold) { ok(); return; }
      // Where a hold menu exists, a short press acts on release and a long press opens the menu.
      clearTimeout(okTimer); okZone = cur;
      okTimer = setTimeout(function () { okTimer = null; if (cur === okZone) menu(); }, 550);
    }
    else if (k === 'Backspace' || k === 'Escape' || code === 8 || code === 27) { e.preventDefault(); if (window.tvBack() === 'exit' && !A) {} }
    else if (k === 'm' || k === 'ContextMenu') menu();
  });
  var okTimer = null, okZone = null;
  function okUp() { if (okTimer) { clearTimeout(okTimer); okTimer = null; if (cur === okZone) ok(); } }
  document.addEventListener('keyup', function (e) { if (e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23) okUp(); });
  window.tvKey = function (name) { if (name === 'menu') menu(); else if (name === 'okup') okUp(); else if (name === 'play') ok(); };
  window.tvBack = function () {
    var a = document.activeElement;
    if (a && a.tagName === 'INPUT') { a.blur(); return 'handled'; }
    if (S.backStack && S.backStack.length) { S.backStack.pop()(); return 'handled'; }
    if (S.loginOpen) return 'exit';
    if (cur !== 'rail') { focusZone('rail'); return 'handled'; }
    if (S.section !== 'home') { go('home'); focusZone('rail'); return 'handled'; }
    return 'exit';
  };
  S.backStack = [];

  // ───────────── Rail & navigation ─────────────
  var NAV = [
    ['home', 'Home', 'home'], ['live', 'TV Guide', 'live'], ['matches', 'Match Finder', 'ball'], ['movies', 'Movies', 'film'],
    ['series', 'TV Series', 'series'], ['search', 'Search', 'search'], ['favourites', 'Favourites', 'heart'], ['settings', 'Settings', 'gear'],
  ];
  var railEls = [], railT;
  function renderRail() {
    var rail = $('#rail');
    var me = C.Profiles.current(S.profiles);
    rail.innerHTML = '<div class="brand"><div class="b">' + LOGO + '</div><span>IPTV Player</span></div>' +
      NAV.map(function (n) { return '<div class="nav' + (S.section === n[0] ? ' sel' : '') + '">' + icon(n[2]) + '<span>' + n[1] + '</span></div>'; }).join('') +
      '<div class="nav prof">' + pav(me) + '<span>' + esc(me.name) + '<small>Switch profile</small></span></div>' +
      '<div class="rail-foot">' + (S.refreshing ? 'Updating library…' : S.raw.live ? 'Library updated ' + ago(S.raw.live.cachedAt) : '') + '</div>';
    railEls = [].slice.call(rail.querySelectorAll('.nav'));
    var idx = NAV.findIndex(function (n) { return n[0] === S.section; });
    listZone('rail', railEls, {
      index: Math.max(0, idx),
      exits: { right: function () { clearTimeout(railT); if (Z.rail.index >= NAV.length) return S.contentZone; var n = NAV[Z.rail.index][0]; if (n !== S.section) go(n, true); return S.contentZone; } },
      ok: function (i) { if (i >= NAV.length) { whoIsWatching(false); return; } if (NAV[i][0] !== S.section) go(NAV[i][0]); focusZone(S.contentZone) || focusZone('rail'); },
      onFocus: function (i) {
        clearTimeout(railT);
        if (i >= NAV.length) return;
        if (NAV[i][0] !== S.section) railT = setTimeout(function () { go(NAV[i][0], true); }, 260);
      },
    });
  }
  function go(section, keepRailFocus) {
    S.section = section;
    railEls.forEach(function (e, i) { e.classList.toggle('sel', !!NAV[i] && NAV[i][0] === section); });
    render();
    if (!keepRailFocus) focusZone(S.contentZone) || focusZone('rail');
  }
  function render() {
    resetZones();
    hidePreview();
    var main = $('#main');
    main.innerHTML = '';
    var fn = { home: renderHome, live: renderLive, movies: function (m) { renderVod(m, 'movie'); }, series: function (m) { renderVod(m, 'series'); },
      matches: renderMatches, search: renderSearch, favourites: renderFavourites, settings: renderSettings }[S.section];
    fn(main);
  }
  function clockText() { return hhmm(Date.now()); }
  setInterval(function () { var t = clockText(); [].forEach.call(document.querySelectorAll('.clock'), function (c) { c.textContent = t; }); }, 15000);
  function screen(main, title, sub) {
    var s = document.createElement('div'); s.className = 'screen';
    s.innerHTML = '<div class="hdr"><div class="clock">' + clockText() + '</div><div class="hright"><div class="hbtn f">' + icon('refresh') + '<span class="rt">' + esc(refreshLabel()) + '</span></div>' +
      '<div class="htitle">' + esc(title) + '</div></div></div>' + (sub ? '<div class="hsub">' + sub + '</div>' : '');
    main.appendChild(s);
    listZone('hdr', [s.querySelector('.hbtn')], {
      exits: { left: 'rail', down: function () { return S.beforeHdr && Z[S.beforeHdr] ? S.beforeHdr : S.contentZone; } },
      ok: function () { refreshGuideNow(); },
    });
    return s;
  }

  // ───────────── Refresh button (top corner): channels + TV guide, with a running timer ─────────────
  function refreshLabel() {
    if (S.rf && S.rf.start) { var sec = Math.floor((Date.now() - S.rf.start) / 1000); return 'Refreshing… ' + Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2); }
    if (S.rf && S.rf.done) return 'Refreshed ' + ago(S.rf.done) + (S.rf.took ? ' (took ' + S.rf.took + 's)' : '');
    return 'Refresh guide';
  }
  function paintRefresh() { [].forEach.call(document.querySelectorAll('.hbtn .rt'), function (e) { e.textContent = refreshLabel(); }); [].forEach.call(document.querySelectorAll('.hbtn'), function (e) { e.classList.toggle('busy', !!(S.rf && S.rf.start)); }); }
  function refreshGuideNow() {
    if (S.rf && S.rf.start) { toast('Already refreshing — ' + refreshLabel().replace('Refreshing… ', '') + ' so far'); return; }
    S.rf = { start: Date.now() };
    var timer = setInterval(paintRefresh, 1000); paintRefresh();
    S.sched = {}; // forget cached listings so the guide reloads
    var guide = fetch('/guide/refresh').then(function (r) { return r.json(); }).catch(function () { return { error: { message: 'Guide refresh failed' } }; });
    var chans = loadKind('live', true).catch(function (e) { return { error: e }; });
    Promise.all([guide, chans]).then(function (r) {
      clearInterval(timer);
      var took = Math.round((Date.now() - S.rf.start) / 1000);
      S.rf = { done: Date.now(), took: took };
      S.teamMatches = null;
      var err = r[0] && r[0].error;
      toast(err ? 'Channels refreshed · guide: ' + (err.message || 'failed') : 'TV guide and channels refreshed in ' + took + 's');
      paintRefresh();
      if (!S.inDetail && !S.loginOpen && (S.section === 'live' || S.section === 'home')) { var z = cur, i = Z[cur] && Z[cur].index; render(); if (!focusZone(z, i)) focusZone(S.contentZone); }
    });
  }
  setInterval(function () { if (S.rf && S.rf.done && !document.hidden) paintRefresh(); }, 30000);
  function emptyMsg(el, ic, title, msg) { el.innerHTML = '<div class="empty">' + (ic && ICON[ic] ? '<div class="big">' + icon(ic) + '</div>' : '') + '<b>' + esc(title) + '</b><div>' + esc(msg || '') + '</div></div>'; }

  // ───────────── Playback ─────────────
  function catName(kind, item) { return S.sec[kind].categoryName(item) || ''; }
  function playLive(list, index) {
    // Keep payloads small: send a window of channels around the chosen one for ▲/▼ zapping.
    var from = Math.max(0, index - 150), to = Math.min(list.length, index + 150);
    var feed = function (c) { return { id: c.id, number: c.number, title: cleanName(c.name), subtitle: liveCatName(c), uhd: C.isUHD((S.sec.live.get(+c.id) || c).name) }; };
    var items = list.slice(from, to).map(function (c) {
      var x = feed(c);
      if (c.alts && c.alts.length) x.alts = c.alts.slice(0, 10).map(feed); // backups: other copies of the same channel
      return x;
    });
    var ch = list[index];
    S.lastPlayed = ch.id;
    C.Library.upsert(S.lib, { kind: 'live', id: ch.id, name: ch.name, artwork: ch.logo });
    saveLib();
    launch({ kind: 'live', items: items, index: index - from, format: S.settings.liveFormat });
  }
  function playCatchup(ch, prog) {
    launch({ kind: 'catchup', items: [{ id: ch.id, title: prog.title, subtitle: cleanName(ch.name) + ' · catch-up', start: prog.start, end: prog.end }], index: 0,
      format: S.settings.liveFormat, tz: S.account && S.account.serverTimezone });
  }
  function playMovie(m, resume) {
    var rec = C.Library.record(S.lib, 'movie', m.id);
    if (!rec) { C.Library.upsert(S.lib, { kind: 'movie', id: m.id, name: m.name, artwork: m.poster, ext: m.ext, position: 0, duration: 0 }); saveLib(); }
    launch({ kind: 'movie', items: [{ id: m.id, title: cleanName(m.name), subtitle: catName('movie', m), ext: m.ext }], index: 0, startAt: resume ? (C.resumePosition(rec) || 0) : 0 });
  }
  function playEpisodes(series, details, ep, resume) {
    var eps = details.episodes, i = eps.findIndex(function (e) { return e.id === ep.id; });
    var items = eps.slice(i, i + 40).map(function (e, n) {
      var r = C.Library.record(S.lib, 'episode', e.id);
      return { id: e.id, title: e.title, subtitle: cleanName(series.name) + ' · S' + e.season + ' E' + e.number, ext: e.ext, startAt: n === 0 && resume ? (C.resumePosition(r) || 0) : 0 };
    });
    S.pendingEp = S.pendingEp || {};
    eps.slice(i, i + 40).forEach(function (e) {
      S.pendingEp[e.id] = { kind: 'episode', id: e.id, name: e.title, artwork: e.image || series.cover, seriesId: series.id, seriesName: series.name, season: e.season, episode: e.number, ext: e.ext, cover: series.cover };
    });
    var first = S.pendingEp[ep.id];
    C.Library.upsert(S.lib, Object.assign({ position: 0, duration: 0 }, C.Library.record(S.lib, 'episode', ep.id) || {}, first));
    saveLib();
    launch({ kind: 'episode', items: items, index: 0, startAt: items[0].startAt, autoplayNext: S.settings.autoplayNext, countdown: S.settings.countdown });
  }
  function launch(payload) {
    if (!A) { toast('Playback needs the Fire TV app'); return; }
    payload.buffer = S.settings.buffer || 'balanced';
    A.play(JSON.stringify(payload));
  }
  window.tvPlaybackDone = function (res) {
    (res && res.records || []).forEach(function (r) {
      var prev = C.Library.record(S.lib, r.kind, r.id) || (S.pendingEp && S.pendingEp[r.id]) || { kind: r.kind, id: r.id, name: '' };
      C.Library.upsert(S.lib, Object.assign({}, prev, { position: r.position, duration: r.duration }));
    });
    if (res && (res.deadIds || res.okIds)) markFeeds((res.okIds || []).map(String), (res.deadIds || []).map(String));
    if (res && res.lastChannel && res.lastChannel.id) {
      var ch = entryFor(res.lastChannel.id);
      if (ch) { S.lastPlayed = ch.id; C.Library.upsert(S.lib, { kind: 'live', id: ch.id, name: ch.name, artwork: ch.logo }); }
    }
    saveLib();
    if (!S.inDetail && (S.section === 'home' || S.section === 'live')) { var z = cur, idx = Z[cur] && Z[cur].index; render(); if (!focusZone(z, idx)) focusZone(S.contentZone); }
    else if (S.inDetail && S.refreshDetail) S.refreshDetail();
  };
  // Which live feeds worked or failed recently (from playback and "Check feeds"); failures are forgotten after 24 h.
  S.feedHealth = loadJSON('feedHealth', {}) || {};
  function feedHealth() {
    var now = Date.now(), out = {};
    Object.keys(S.feedHealth).forEach(function (id) { var h = S.feedHealth[id]; if (now - h.t < (h.ok ? 7 : 1) * 86400e3) out[id] = h; });
    return out;
  }
  function markFeeds(okIds, deadIds) {
    var t = Date.now(), newlyDead = (deadIds || []).some(function (id) { return !S.feedHealth[id] || S.feedHealth[id].ok; });
    (okIds || []).forEach(function (id) { S.feedHealth[id] = { ok: true, t: t }; });
    (deadIds || []).forEach(function (id) { S.feedHealth[id] = { ok: false, t: t }; });
    var keys = Object.keys(S.feedHealth);
    if (keys.length > 4000) keys.sort(function (a, b) { return S.feedHealth[a].t - S.feedHealth[b].t; }).slice(0, keys.length - 4000).forEach(function (k) { delete S.feedHealth[k]; });
    save('feedHealth', S.feedHealth, 500);
    if (newlyDead) S.tabsFor = null; // re-sort the guide so the broken copy goes to the back
  }
  /** One entry per channel (best working feed first, other copies as automatic backups). */
  function dedupeLive(list) {
    if (S.settings.groupDupes === false || !list || list.length < 2) return list;
    return C.groupChannels(list, function (id) { return liveCatName({ categoryId: id }); }, feedHealth());
  }
  function findLive(id) { var r = S.raw.live; if (!r) return null; for (var i = 0; i < r.items.length; i++) if (r.items[i].id === +id) return r.items[i]; return null; }
  function findIn(kind, id) {
    var s = S.sec[kind].get(+id); if (s) return s;
    var r = S.raw[kind]; if (!r) return null;
    for (var i = 0; i < r.items.length; i++) if (String(r.items[i].id) === String(id)) return r.items[i];
    return null;
  }
  function resumeRecord(r) {
    if (r.kind === 'movie') { var m = findIn('movie', r.id) || { id: +r.id, name: r.name, poster: r.artwork, ext: r.ext }; playMovie(m, true); }
    else if (r.kind === 'episode') {
      var s = findIn('series', r.seriesId) || { id: r.seriesId, name: r.seriesName, cover: r.cover || r.artwork };
      loadSeries(s.id).then(function (d) { var ep = d.episodes.find(function (e) { return e.id === r.id; }) || d.episodes[0]; if (ep) playEpisodes(s, d, ep, true); }, function () { toast('Couldn\'t load this series'); });
    } else if (r.kind === 'live') {
      var ge = S.guideMap && S.guideMap[r.id];
      if (ge) { // play it from its folder, so ▲/▼ moves through the same broadcaster and the backups come along
        var fo = null; S.tabsCache.forEach(function (g) { g.subs.forEach(function (x) { if (!fo && x.channels && x.channels.indexOf(ge) >= 0) fo = x.channels; }); });
        if (fo) { playLive(fo, fo.indexOf(ge)); return; }
      }
      var ch = findLive(r.id); if (!ch) { toast('Channel no longer available'); return; }
      var list = S.sec.live.items.length ? S.sec.live.inCategory(ch.categoryId) : [ch];
      var i = list.findIndex(function (c) { return c.id === ch.id; });
      if (i < 0) { list = [ch]; i = 0; }
      playLive(list, i);
    }
  }
  function loadSeries(id, force) {
    var c = S.seriesCache[id];
    if (!force && c && Date.now() - c.fetchedAt < 6 * 3600e3) return Promise.resolve(c);
    return api('get_series_info', { series_id: id }).then(function (r) {
      var d = C.parseSeriesInfo(r.data, id);
      S.seriesCache[id] = d; save('seriesCache', S.seriesCache, 1500);
      return d;
    }, function (e) { if (c) return c; throw e; });
  }

  // ───────────── Home ─────────────
  // ───────────── Hero: big backdrop, title, pills, round buttons ─────────────
  function genres(g) { return String(g || '').split(/\s*[,/|]\s*/).map(function (x) { return x.trim(); }).filter(function (x) { return x && x.length < 22; }).slice(0, 3); }
  function heroText(o) {
    var meta = [];
    if (o.rating > 0) meta.push('<span class="star">★ ' + (Math.round(o.rating * 10) / 10) + '</span>');
    if (o.year) meta.push('<span>' + esc(o.year) + '</span>');
    if (o.extra) o.extra.forEach(function (x) { meta.push('<span>' + esc(x) + '</span>'); });
    (o.genres || []).forEach(function (g) { meta.push('<span class="gp">' + esc(g) + '</span>'); });
    (o.tags || []).forEach(function (g) { meta.push('<span class="gp teal">' + esc(g) + '</span>'); });
    return (o.kicker ? '<div class="hero-kick"><i></i>' + esc(o.kicker) + '</div>' : '') +
      '<h1 class="hero-t">' + esc(String(o.title || '').replace(/\s*[\(\[](19|20)\d\d[\)\]]\s*$/, '')) + '</h1><div class="hero-meta">' + meta.join('') + '</div>' +
      '<div class="hero-plot">' + (o.plot ? esc(o.plot) : '') + '</div>';
  }
  function roundBtn(b) { return '<div class="rb' + (b.play ? ' play' : '') + (b.on ? ' on' : '') + '">' + icon(b.ic) + '<span class="lb">' + esc(b.label) + '</span></div>'; }
  function setHeroBg(el, url, fallback) {
    if (!el) return;
    if (url) { el.classList.remove('blur'); el.style.backgroundImage = 'url("' + String(url).replace(/"/g, '') + '")'; }
    else if (fallback) { el.classList.add('blur'); el.style.backgroundImage = 'url("' + String(fallback).replace(/"/g, '') + '")'; }
  }
  /** Films like this one: same category first (best rated, newest), topped up with new releases. */
  function moreLike(kind, it, n) {
    var sec = S.sec[kind], out = [], seen = {}; seen[it.id] = 1;
    var add = function (x) { if (!seen[x.id] && !sec.hiddenIds.has(x.id)) { seen[x.id] = 1; out.push(x); } };
    var same = it.categoryId ? sec.inCategory(it.categoryId).slice() : [];
    var y = yearOf(it) || new Date().getFullYear();
    same.sort(function (a, b) { return ((b.rating || 0) - Math.abs(yearOf(b) - y) * .3) - ((a.rating || 0) - Math.abs(yearOf(a) - y) * .3); });
    same.slice(0, n || 18).forEach(add);
    if (out.length < 8) newReleases(sec, 30).forEach(function (x) { if (out.length < (n || 18)) add(x); });
    return out;
  }
  function heroPick() {
    var M = S.sec.movie; if (!M || !M.items.length) return null;
    var pool = newReleases(M, 60).filter(function (m) { return m.rating >= 6; }).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); }).slice(0, 8);
    if (!pool.length) pool = M.recentlyAdded(8);
    if (!pool.length) return null;
    var day = Math.floor(Date.now() / 86400e3);
    S.heroTurn = (S.heroTurn == null ? day : S.heroTurn);
    return pool[S.heroTurn % pool.length];
  }
  function heroInfo(m, cb) {
    S.vodInfo = S.vodInfo || {};
    if (S.vodInfo[m.id]) { cb(S.vodInfo[m.id]); return; }
    api('get_vod_info', { vod_id: m.id }).then(function (r) { var d = C.parseVodInfo(r.data); S.vodInfo[m.id] = d; if (d.ext) m.ext = m.ext || d.ext; cb(d); }, function () { cb({}); });
  }

  function renderHome(main) {
    var s = screen(main, '');
    var htitle = s.querySelector('.htitle'); if (htitle) htitle.innerHTML = '<div class="home-brand"><div class="b">' + LOGO + '</div>halo <span>play</span></div>';
    var box = document.createElement('div'); box.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column'; s.appendChild(box);
    var L = S.sec.live, M = S.sec.movie, SE = S.sec.series;
    var rows = [];
    var hero = heroPick();
    if (hero) {
      s.classList.add('has-hero');
      var bg = document.createElement('div'); bg.className = 'hero-bg'; s.insertBefore(bg, s.firstChild);
      var fav = isFav('movie', hero.id);
      var cached = S.vodInfo && S.vodInfo[hero.id];
      var heroBtns = [{ ic: 'play', label: 'Play', play: true }, { ic: 'info', label: 'More info' }, { ic: fav ? 'check' : 'plus', label: fav ? 'In Favourites' : 'Add to Favourites', on: fav }];
      var paintHero = function (d) {
        d = d || {};
        var el = s.querySelector('.hero-txt'); if (!el) return;
        el.innerHTML = heroText({ kicker: (yearOf(hero) >= new Date().getFullYear() ? 'New release' : 'Recently added') + '  ·  ' + greeting(), title: cleanName(hero.name), rating: d.rating || hero.rating, year: yearOf(hero) || d.year,
          extra: [d.duration ? dur(d.duration) : '', (hero.ext || d.ext || '').toUpperCase()].filter(Boolean), genres: genres(d.genre), plot: d.plot || (cached ? '' : 'Loading…') });
        setHeroBg(bg, d.backdrop, hero.poster);
      };
      rows.push({ cls: 'hero-row', head: '<div class="hero-txt"></div>', items: heroBtns, render: roundBtn,
        ok: function (b, i) { if (i === 0) playMovie(hero, true); else if (i === 1) openMovie(hero); else { toggleFav('movie', hero.id, hero.name, hero.poster); render(); focusZone('home'); } } });
      setTimeout(function () { paintHero(cached); if (!cached) heroInfo(hero, function (d) { if (S.section === 'home') paintHero(d); }); }, 0);
    }
    var moreRow = hero && ({ title: 'More like ' + cleanName(hero.name), items: moreLike('movie', hero, 16), render: function (m) { return posterCard(m.poster, m.name, 'movie', m.id, null, m); }, ok: function (m) { openMovie(m); } });
    recRows().forEach(function (r) { rows.push(r); });
    rows.push({ title: 'Browse', items: [
      { go: 'live', ic: 'live', t: 'TV Guide', s: (L.items.length ? L.items.length.toLocaleString() : '…') + ' channels', hl: true },
      { go: 'matches', ic: 'ball', t: 'Match Finder', s: 'Find any game, any channel' },
      { go: 'movies', ic: 'film', t: 'Movies', s: (M.items.length ? M.items.length.toLocaleString() : '…') + ' titles' },
      { go: 'series', ic: 'series', t: 'TV Series', s: (SE.items.length ? SE.items.length.toLocaleString() : '…') + ' shows' },
    ], render: function (t) { return '<div class="tile f' + (t.hl ? ' hl' : '') + '"><div class="ic">' + icon(t.ic) + '</div><div><b>' + t.t + '</b><br><span>' + esc(t.s) + '</span></div></div>'; },
      ok: function (t) { go(t.go); } });
    if (S.teamMatches && S.teamMatches.length) rows.push(matchRow('Your teams', S.teamMatches.slice(0, 12)));
    if (moreRow) rows.push(moreRow);
    // Continue watching: films and episodes part-way through, plus the live channels you've been watching.
    var liveCw = C.Library.recent(S.lib, 'live', 8).filter(function (r) { return Date.now() - (r.updatedAt || 0) < 3 * 86400e3; });
    var cw = C.Library.continueWatching(S.lib).concat(liveCw).sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    if (cw.length) rows.push({ title: 'Continue watching', items: cw, render: function (r) {
      if (r.kind === 'live') {
        var ch = findLive(r.id), now = ch && nowOn(ch);
        return '<div class="card-wide f"><div class="poster live"><div class="art">' + esc(initials(r.name)) + '</div>' + img(r.artwork, 'logo') +
          '<span class="pill">LIVE</span><div class="cap">' + esc(cleanName(r.name)) + (now ? '<br><small>Now: ' + esc(now.title) + '</small>' : '') + '</div></div></div>';
      }
      return '<div class="card-wide f"><div class="poster"><div class="art">' + esc(initials(r.seriesName || r.name)) + '</div>' + img(r.artwork) +
        '<div class="cap">' + esc(cleanName(r.seriesName || r.name)) + (r.kind === 'episode' ? '<br><small>S' + r.season + ' E' + r.episode + '</small>' : '') + '</div>' +
        '<div class="pbar"><i style="width:' + Math.round(100 * r.position / r.duration) + '%"></i></div></div></div>';
    }, ok: resumeRecord, menu: function (r) { C.Library.remove(S.lib, r.kind, r.id); saveLib(); toast('Removed'); render(); focusZone('home'); } });
    var recent = C.Library.recent(S.lib, 'live', 15).filter(function (r) { return liveCw.indexOf(r) < 0; });
    if (recent.length) rows.push({ title: 'Earlier channels', items: recent, render: chanCard, ok: resumeRecord });
    var favs = C.Library.favourites(S.lib, 'live');
    if (favs.length) rows.push({ title: 'Favourite channels', items: favs, render: chanCard, ok: function (f) { resumeRecord({ kind: 'live', id: f.id }); } });
    var relM = newReleases(M, 20);
    if (relM.length) rows.push({ title: 'New releases ' + new Date().getFullYear() + '–' + (new Date().getFullYear() + 1), items: relM, render: function (m) { return posterCard(m.poster, m.name, 'movie', m.id, null, m); }, ok: function (m) { openMovie(m); } });
    var newM = M.recentlyAdded(20);
    if (newM.length) rows.push({ title: 'Recently added movies', items: newM, render: function (m) { return posterCard(m.poster, m.name, 'movie', m.id); }, ok: function (m) { openMovie(m); } });
    var newS = SE.recentlyAdded(20);
    if (newS.length) rows.push({ title: 'Recently updated series', items: newS, render: function (x) { return posterCard(x.cover, x.name, 'series', x.id); }, ok: function (x) { openSeries(x); } });
    // Continue watching sits straight under the hero.
    var cwAt = rows.findIndex(function (r) { return r.title === 'Continue watching'; });
    if (cwAt > 1) rows.splice(hero ? 1 : 0, 0, rows.splice(cwAt, 1)[0]);
    rowsZone('home', box, rows, { exits: { left: 'rail' }, onRow: function (ri) { var bg = s.querySelector('.hero-bg'); if (bg) bg.classList.toggle('dim', ri > 1); } });
    S.contentZone = 'home';
    if (S.settings.teams.length && !S.teamMatches) loadTeamMatches();
  }
  // ───────────── Recommendations ─────────────
  // Worked out here from this profile's history, ratings and favourites (recs.js), a moment after anything changes.
  // TMDB, when this build has a key for it, adds what people who liked the same titles also liked.
  var recT = null;
  S.tmdbCache = loadJSON('tmdbCache', {}) || {}; // 'movie|key|year' → { t, l: [[title, year, vote], …] }
  function planRecs(ms) { if (S.settings.recs === false) return; clearTimeout(recT); recT = setTimeout(makeRecs, ms); }
  function recFind(kind, id) { return (S.sec[kind] && S.sec[kind].get(+id)) || null; }
  function makeRecs() {
    var M = S.sec.movie, SE = S.sec.series;
    if (S.settings.recs === false || !M || !SE || !(M.items.length || SE.items.length)) return;
    var shown = function (sec) { return sec.hiddenIds && sec.hiddenIds.size ? sec.items.filter(function (x) { return !sec.hiddenIds.has(x.id); }) : sec.items; };
    var items = { movie: shown(M), series: shown(SE) };
    var run = function () {
      var was = recSig();
      S.recs = Recs.recommend({ lib: S.lib, items: items, find: recFind, yearOf: yearOf, catName: catName, tmdb: S.recTmdb,
        genre: function (k, it) { if (k === 'series') return it.genre; var v = S.vodInfo && S.vodInfo[it.id]; return v && v.genre; } });
      S.recs.profile = S.profiles.currentId;
      if (recSig() !== was) showRecs();
    };
    run();
    if (!hasTmdb()) return;
    var liked = Recs.seeds(S.lib, recFind).filter(function (s) { return s.w > 0.3; }).slice(0, 10), stamp = liked.map(function (s) { return s.kind + s.id; }).join() + M.items.length + '|' + SE.items.length;
    if (!liked.length || S.recStamp === stamp || S.recBusy) return;
    S.recBusy = true;
    var wanted = {}, i = 0, now = Date.now(), failed = false, prof = S.profiles.currentId;
    (function next() {
      if (i >= liked.length || failed) {
        Object.keys(S.tmdbCache).sort(function (a, b) { return S.tmdbCache[b].t - S.tmdbCache[a].t; }).slice(120).forEach(function (k) { delete S.tmdbCache[k]; });
        save('tmdbCache', S.tmdbCache, 500);
        Recs.matchTitles(wanted, items, yearOf, function (found) { S.recBusy = false; if (S.profiles.currentId !== prof) { planRecs(50); return; } S.recTmdb = found; if (!failed) S.recStamp = stamp; run(); });
        return;
      }
      var s = liked[i++], y = (s.item && yearOf(s.item)) || 0, k = s.kind + '|' + Recs.parseTitle(s.name).key + '|' + y, hit = S.tmdbCache[k], sk = s.kind + '|' + s.id;
      if (hit && now - hit.t < 14 * 86400e3) { wanted[sk] = hit.l; next(); return; }
      Recs.tmdbSimilar(tmdbGet, s.kind, s.name, y).then(function (l) { S.tmdbCache[k] = { t: now, l: l }; wanted[sk] = l; }, function () { failed = true; }).then(next);
    })();
  }
  function hasTmdb() { return !!(A && A.hasTmdb && A.hasTmdb()); }
  function tmdbGet(path) { return nativeCall('tmdb', path).then(function (r) { if (!r || r.status !== 200) throw new Error('TMDB ' + (r && r.status)); return JSON.parse(r.body); }); }
  function recSig() { return S.recs ? S.recs.mix.map(function (x) { return x.kind + x.it.id; }).join() + S.recs.because.map(function (b) { return b.seed.kind + b.seed.id + b.items.length; }).join() : ''; }
  /** Put new picks on Home, but never while someone is part-way down the page: they'll appear next time it's opened. */
  function showRecs() {
    S.recNew = true;
    if (S.section !== 'home' || S.inDetail || S.loginOpen || S.serversOpen || S.syncOpen || S.whoOpen) return;
    if (cur === 'rail') render(); else if (cur === 'home' && Z.home && Z.home.index === 0) { render(); focusZone('home', 0); } else return;
    S.recNew = false;
  }
  function openRec(x) { if (x.kind === 'movie') openMovie(x.it); else openSeries(x.it); }
  function recCard(x) { return posterCard(x.kind === 'movie' ? x.it.poster : x.it.cover, x.it.name, x.kind, x.it.id, null, x.it).replace('<div class="cap">', '<div class="cap"><small>' + (x.kind === 'movie' ? 'Film' : 'Series') + '</small><br>'); }
  function recMenu(x) {
    sheet(cleanName(x.it.name), [
      { l: 'Open', run: function () { openRec(x); } },
      { l: 'Not for me', run: function () {
        Recs.setDismissed(S.lib, x.kind, x.it.id); saveLib(); makeRecs(); toast('Won’t suggest that again');
        if (S.section === 'home') { var i = Z.home ? Z.home.index : 0; render(); focusZone('home', i); }
      } },
      { l: 'Cancel', run: function () {} },
    ]);
  }
  function recRows() {
    var r = S.recs; if (!r || S.settings.recs === false || r.profile !== S.profiles.currentId) return [];
    var row = function (title, items, note) { return { title: title, see: note, items: items, render: recCard, ok: openRec, menu: recMenu }; };
    var out = [];
    if (r.mix.length >= 4) out.push(row(r.personal ? 'Recommended for you' : 'Highly rated', r.mix, r.personal ? '' : 'Watch or rate a few titles and this becomes yours'));
    r.because.forEach(function (b) { out.push(row('Because you ' + (b.seed.stars ? 'rated ' + cleanTitle(b.seed.name) + ' ' + '★'.repeat(b.seed.stars) : 'watched ' + cleanTitle(b.seed.name)), b.items)); });
    return out;
  }
  function cleanTitle(n) { return Recs.parseTitle(n).title || cleanName(n); }

  // ── Star ratings ──
  function rateBtn(kind, id) { var r = Recs.rating(S.lib, kind, id); return { ic: 'star', label: r ? 'Your rating: ' + '★'.repeat(r) : 'Rate this ' + (kind === 'movie' ? 'film' : 'series'), on: !!r, a: 'rate' }; }
  var STAR_WORDS = ['', 'Hated it', 'Not for me', 'It was OK', 'Really good', 'Loved it'];
  function openRate(kind, it, done) {
    var had = Recs.rating(S.lib, kind, it.id), bg = $('#overlay'), box = document.createElement('div'), back = Z[cur] && Z[cur].index, from = cur;
    box.className = 'sheet-bg rate-bg';
    box.innerHTML = '<div class="sheet"><div class="sheet-t"><b>Rate ' + esc(cleanTitle(it.name)) + '</b></div><div class="stars">' + [1, 2, 3, 4, 5].map(function () { return '<div class="st">' + icon('star') + '</div>'; }).join('') + '</div><div class="st-w"></div>' +
      (had ? '<div class="sheet-b">Remove my rating</div>' : '') + '<div class="sheet-p">Press left or right, then OK. Your ratings shape what’s recommended to you.</div></div>';
    bg.appendChild(box);
    function close() { box.remove(); delete Z.stars; delete Z.unrate; focusZone(from, back); }
    S.backStack.push(close);
    function set(n) { Recs.setRating(S.lib, kind, it, n); saveLib(); S.backStack.pop(); close(); done(); toast(n ? 'Rated ' + '★'.repeat(n) + '. ' + (n > 3 ? 'You’ll see more like this.' : n < 3 ? 'You’ll see less like this.' : '') : 'Rating removed'); }
    var st = [].slice.call(box.querySelectorAll('.st')), un = box.querySelector('.sheet-b');
    listZone('stars', st, { horizontal: true, index: (had || 4) - 1, exits: { down: un ? 'unrate' : null },
      onFocus: function (i) { st.forEach(function (e, k) { e.classList.toggle('lit', k <= i); }); box.querySelector('.st-w').textContent = STAR_WORDS[i + 1]; }, ok: function (i) { set(i + 1); } });
    if (un) listZone('unrate', [un], { exits: { up: 'stars' }, ok: function () { set(0); } });
    focusZone('stars');
  }
  function greeting() { var h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
  function accountLine() {
    var a = S.account, p = [];
    if (a && a.expiresAt) p.push('Subscription until ' + new Date(a.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }));
    if (S.refreshing) p.push('Updating library…'); else if (S.raw.live) p.push('Library updated ' + ago(S.raw.live.cachedAt));
    return esc(p.join('  ·  '));
  }
  function chanCard(r) {
    return '<div class="card-ch f"><div class="logo">' + (img(r.artwork) || esc(initials(r.name))) + '</div><div class="nm">' + esc(cleanName(r.name)) + '</div></div>';
  }
  function posterCard(url, name, kind, id, rec, it) {
    var p = rec && rec.duration ? Math.round(100 * rec.position / rec.duration) : 0;
    var meta = it ? [(it.rating > 0 ? '★ ' + (Math.round(it.rating * 10) / 10) : ''), (yearOf(it) || '')].filter(Boolean).join('  ·  ') : '';
    return '<div class="card-post f"><div class="poster"><div class="art">' + esc(initials(name)) + '</div>' + img(url) + (meta ? '<div class="rate">' + esc(meta) + '</div>' : '') +
      (isFav(kind, id) ? '<div class="heart">♥</div>' : '') + '<div class="cap">' + esc(cleanName(name)) + '</div>' +
      (p ? '<div class="pbar"><i style="width:' + p + '%"></i></div>' : '') + '</div></div>';
  }

  // ───────────── TV Guide (tabs → sub-categories → channels → programmes) ─────────────
  function liveCatName(c) {
    if (!S.liveCatNames) { S.liveCatNames = {}; ((S.raw.live && S.raw.live.cats) || []).forEach(function (x) { S.liveCatNames[x.id] = x.name; }); }
    return S.liveCatNames[c.categoryId] || '';
  }
  /** The guide's entry (tidy name, backup copies) for a channel id. */
  function entryFor(id) { return (S.guideMap && S.guideMap[id]) || S.sec.live.get(+id) || findLive(id); }
  function entries(list) { var seen = {}; return list.map(function (x) { return entryFor(x.id); }).filter(function (c) { if (!c || seen[c.id] || S.lib.overrides['live:' + c.id] === 'hide') return false; seen[c.id] = 1; return true; }); }
  function hiddenList() { return S.raw.live ? C.hiddenByUser(S.raw.live.items, S.raw.live.cats, S.lib) : []; }
  /** Press and hold OK (or ☰ Menu) on a channel: watch, favourite, hide. */
  function channelMenu(c, watch, changed) {
    var ids = C.feedIds(c), mine = ids.some(function (id) { return S.lib.overrides['live:' + id] === 'hide'; });
    var items = [
      { l: '▶  Watch', run: watch },
      { l: isFavC(c) ? '♥  Remove from Favourites' : '♡  Add to Favourites', run: function () { toggleFavC(c); changed('fav'); } },
      { l: mine ? 'Show this channel again' : 'Hide channel', run: function () {
        C.Library.hideChannel(S.lib, c, !mine); saveLib();
        toast(mine ? cleanName(c.name) + ' is back in the guide' : cleanName(c.name) + ' hidden. It\'s in the Hidden tab if you want it back.');
        changed(mine ? 'show' : 'hide');
      } },
      { l: 'Cancel', run: function () {} },
    ];
    var ov = openOverlay('<div class="sheet-bg"><div class="sheet"><div class="sheet-t">' + (img(c.logo) ? '<div class="logo">' + img(c.logo) + '</div>' : '') + '<b>' + esc(cleanName(c.name)) + '</b></div>' + items.map(function (x) { return '<div class="sheet-b">' + esc(x.l) + '</div>'; }).join('') + '</div></div>');
    ov.classList.add('clear');
    listZone('sheet', [].slice.call(ov.querySelectorAll('.sheet-b')), { exits: {}, ok: function (i) { closeOverlay(); ov.classList.remove('clear'); items[i].run(); } });
    S.backStack.push((function (prev) { return function () { ov.classList.remove('clear'); prev(); }; })(S.backStack.pop()));
    focusZone('sheet', 0);
  }
  /** A small pop-up list of actions. */
  function sheet(title, items) {
    var ov = openOverlay('<div class="sheet-bg"><div class="sheet"><div class="sheet-t"><b>' + esc(title) + '</b></div>' + items.map(function (x) { return '<div class="sheet-b">' + esc(x.l) + '</div>'; }).join('') + '</div></div>');
    ov.classList.add('clear');
    listZone('sheet', [].slice.call(ov.querySelectorAll('.sheet-b')), { exits: {}, ok: function (i) { closeOverlay(); items[i].run(); } });
    S.backStack.push((function (prev) { return function () { ov.classList.remove('clear'); prev(); }; })(S.backStack.pop()));
    focusZone('sheet', 0);
  }
  // ───────────── App updates ─────────────
  function checkUpdate(loud) {
    if (!A || !A.checkUpdate) { if (loud) toast('Needs the Fire TV app'); return; }
    if (S.upd && S.upd.busy) return;
    S.upd = Object.assign({}, S.upd, { busy: 'Checking…' }); updRow();
    nativeCall('checkUpdate').then(function (r) {
      S.upd = Object.assign({ at: Date.now() }, r); updRow();
      if (r.available) { if (loud || updQuiet(r.latest)) offerUpdate(); }
      else if (loud) toast(r.error ? 'Couldn\'t check for updates. Is the Firestick online?' : 'You have the latest version');
    });
  }
  /** At start-up: only offer when nothing else is open, and not again for a day after "Later". */
  function updQuiet(v) {
    var later = loadJSON('updLater', {}) || {};
    return !S.inDetail && !S.loginOpen && !S.whoOpen && !S.serversOpen && !S.syncOpen && !(later.v === v && Date.now() - later.t < 86400e3);
  }
  function updRow() { if (S.section === 'settings' && cur === 'settings' && !S.inDetail) { var i = Z.settings.index; render(); focusZone('settings', i); } }
  function offerUpdate() {
    var items = ['Update now', 'Later'];
    var ov = openOverlay('<div class="sheet-bg"><div class="sheet"><div class="sheet-t"><b>New version ready</b></div><div class="sheet-p">Version ' + esc(S.upd.latest) + ' takes about a minute. When Fire TV asks, choose <b>Install</b> or <b>Update</b>, then open the app again.</div>' + items.map(function (x) { return '<div class="sheet-b">' + x + '</div>'; }).join('') + '</div></div>');
    ov.classList.add('clear');
    S.backStack.push((function (prev) { return function () { ov.classList.remove('clear'); prev(); }; })(S.backStack.pop()));
    var p = $('.sheet-p', ov), going = false;
    listZone('sheet', [].slice.call(ov.querySelectorAll('.sheet-b')), { exits: {}, ok: function (i) {
      if (going) return;
      if (i === 1) { save('updLater', { v: S.upd.latest, t: Date.now() }); closeOverlay(); return; }
      going = true; p.textContent = 'Downloading…';
      var done = function (msg) { going = false; if (ov.contains(p)) p.textContent = msg; };
      window.tvUpdateProgress = function (x) { if (going) p.textContent = 'Downloading… ' + x.pct + '%'; };
      window.tvUpdateFailed = function () { done('Fire TV wouldn\'t open its install screen. Use Downloader with code 5056820 this time.'); };
      nativeCall('installUpdate').then(function (r) {
        done(r.error ? 'That didn\'t work: ' + r.error : r.installing ? 'Follow the Fire TV screen. If it says installing isn\'t allowed, turn this app on under Install unknown apps, then choose Update now again.' : 'You already have the latest version.');
      });
    } });
    focusZone('sheet', 0);
  }
  function guideTabs() {
    var L = S.sec.live;
    if (S.tabsFor !== L) {
      var genre = S.settings.guideLayout !== 'provider';
      S.guideMap = null;
      if (genre) { S.tabsCache = C.guideTree(L, S.settings.filter.languages, feedHealth()); S.guideMap = C.guideLookup(S.tabsCache); }
      else {
        var groups = C.liveGroups(L, S.settings.filter.languages);
        S.tabsCache = groups.map(function (g) {
          var union = function () { var out = [], seen = {}; g.subs.forEach(function (sb) { if (sb.catId) L.inCategory(sb.catId).forEach(function (c) { if (!seen[c.id]) { seen[c.id] = 1; out.push(c); } }); }); return out; };
          return { id: g.id, title: g.title, subs: [{ id: 'all', title: 'All ' + g.title.toLowerCase(), all: union }].concat(g.subs) };
        });
      }
      S.tabsCache.push({ id: 'all', title: genre ? 'Provider’s groups' : 'All', subs: [{ id: 'all', title: 'All channels', all: function () { return L.items; } }].concat(L.categories.map(function (c) { var p = C.splitCategoryName(c.name); return { id: 'c:' + c.id, catId: c.id, title: p.title, code: p.code, count: c.count }; })) });
      S.tabsFor = L;
    }
    var tabs = [];
    if (C.Library.favourites(S.lib, 'live').length) tabs.push({ id: 'fav', title: 'Favourites', list: function () { return entries(C.Library.favourites(S.lib, 'live')); } });
    if (C.Library.recent(S.lib, 'live', 1).length) tabs.push({ id: 'recent', title: 'Recent', list: function () { return entries(C.Library.recent(S.lib, 'live', 60)); } });
    tabs = tabs.concat(S.tabsCache);
    if (C.Library.hiddenChannels(S.lib).length) tabs.push({ id: 'hidden', title: 'Hidden', list: hiddenList });
    return tabs;
  }
  function subChannels(sub) {
    if (!sub) return [];
    if (sub.channels) return sub.channels;
    if (sub.all) return sub.all();
    return S.sec.live.inCategory(sub.catId);
  }

  function renderLive(main) {
    var s = screen(main, 'TV Guide');
    if (!S.raw.live) { var b = document.createElement('div'); b.style.flex = '1'; b.style.display = 'flex'; s.appendChild(b); emptyMsg(b, '', S.syncing.live ? 'Loading channels…' : 'No channels yet', ''); S.contentZone = null; return; }
    var tabs = guideTabs();
    var tabId = S.settings.liveTab && tabs.some(function (t) { return t.id === S.settings.liveTab; }) ? S.settings.liveTab : (S.settings.guideLayout === 'provider' ? 'sports' : 'ent');
    if (!tabs.some(function (t) { return t.id === tabId; })) tabId = tabs[0].id;
    var tab = tabs.find(function (t) { return t.id === tabId; });
    var subId = S.settings.liveSub;

    var tabsWrap = document.createElement('div'); tabsWrap.className = 'tabs-wrap';
    tabsWrap.innerHTML = '<div class="tabs">' + tabs.map(function (t) { return '<div class="tab' + (t.id === tabId ? ' sel' : '') + '">' + esc(t.title) + '</div>'; }).join('') + '</div>';
    var subsWrap = document.createElement('div'); subsWrap.className = 'subs-wrap';
    var body = document.createElement('div'); body.className = 'gbody';
    body.innerHTML = '<div class="gchans"></div><div class="gprogs"></div>';
    s.appendChild(tabsWrap); s.appendChild(subsWrap); s.appendChild(body);
    var tabsEl = tabsWrap.firstChild, chEl = body.firstChild, progEl = body.lastChild;
    var tabEls = [].slice.call(tabsEl.children);
    var chans = [], curSub = null, schedTimer;

    function slide(el, wrap, item) { var x = item.offsetLeft - wrap.clientWidth * 0.3; el.style.transform = 'translateX(' + (-Math.max(0, Math.min(Math.max(0, el.scrollWidth - wrap.clientWidth), x))) + 'px)'; }

    listZone('tabs', tabEls, {
      horizontal: true, index: Math.max(0, tabs.indexOf(tab)),
      exits: { left: 'rail', down: function () { flushTab(); return Z.subs ? 'subs' : (Z.chans ? 'chans' : null); } },
      onFocus: function (i) { slide(tabsEl, tabsWrap, tabEls[i]); clearTimeout(S.tabT); S.tabT = setTimeout(function () { pickTab(i); }, 220); },
      ok: function (i) { pickTab(i); if (Z.subs) focusZone('subs'); else focusZone('chans'); },
    });
    function flushTab() { clearTimeout(S.tabT); pickTab(Z.tabs.index); }
    function pickTab(i) {
      var t = tabs[i]; if (t === tab && (Z.subs || Z.chans || !t.subs)) return;
      tab = t; S.settings.liveTab = t.id; S.settings.liveSub = null; subId = null; saveSettings();
      tabEls.forEach(function (e, k) { e.classList.toggle('sel', k === i); });
      showSubs();
    }
    function showSubs() {
      delete Z.subs;
      if (!tab.subs) { subsWrap.innerHTML = ''; curSub = null; showChannels(tab.list()); return; }
      var subs = tab.subs;
      var idx = Math.max(0, subs.findIndex(function (x) { return x.id === subId; }));
      curSub = subs[idx];
      subsWrap.innerHTML = '<div class="subs">' + subs.map(function (x, k) {
        return '<div class="subchip' + (k === idx ? ' sel' : '') + '">' + (x.code ? '<span class="code">' + esc(x.code) + '</span>' : '') + esc(x.title) + (x.count ? '<span class="n">' + x.count + '</span>' : '') + '</div>';
      }).join('') + '</div>';
      var subsEl = subsWrap.firstChild, subEls = [].slice.call(subsEl.children);
      slide(subsEl, subsWrap, subEls[idx]);
      listZone('subs', subEls, {
        horizontal: true, index: idx,
        exits: { up: 'tabs', left: 'rail', down: function () { clearTimeout(S.subT); pickSub(Z.subs.index); return Z.chans ? 'chans' : null; } },
        onFocus: function (k) { slide(subsEl, subsWrap, subEls[k]); clearTimeout(S.subT); S.subT = setTimeout(function () { pickSub(k); }, 240); },
        ok: function (k) { pickSub(k); focusZone('chans'); },
      });
      function pickSub(k) {
        if (subs[k] === curSub && Z.chans) return;
        curSub = subs[k]; subId = curSub.id; S.settings.liveSub = subId; saveSettings();
        subEls.forEach(function (e, j) { e.classList.toggle('sel', j === k); });
        showChannels(subChannels(curSub));
      }
      showChannels(subChannels(curSub));
    }
    function showChannels(list) {
      chans = tab.list || (curSub && curSub.folder) ? list : dedupeLive(list);
      delete Z.chans; delete Z.progs; progEl.innerHTML = '';
      if (!chans.length) { emptyMsg(chEl, '', tab.id === 'fav' ? 'No favourites yet' : 'No channels here', tab.id === 'fav' ? 'Press and hold OK on a channel to add it.' : ''); return; }
      var px = remPx() / 10;
      var playing = S.lastPlayed;
      vzone('chans', chEl, {
        items: chans, itemH: 80 * px, gap: 6 * px,
        render: function (c) {
          var now = nowOn(c);
          return '<div class="gch' + (playing === c.id ? ' playing' : '') + '"><div class="logo">' + (img(c.logo) || esc(initials(c.name))) + '</div><div class="tx">' +
            '<div class="nm">' + (c.number != null ? '<span class="no">' + c.number + '</span>' : '') + esc(cleanName(c.name)) + (isFavC(c) ? ' <span class="fav">♥</span>' : '') + '</div>' +
            '<div class="now">' + (c.feeds > 1 ? '<span class="feeds">' + c.feeds + ' feeds</span>' : '') + (now ? esc(hhmm(now.start) + '  ' + now.title) : esc(liveCatName(c) ? C.splitCategoryName(liveCatName(c)).title : '')) + '</div></div></div>';
        },
        exits: { left: 'rail', up: function () { return Z.subs ? 'subs' : 'tabs'; }, right: function () { return Z.progs ? 'progs' : null; } },
        ok: function (i) { playLive(chans, i); },
        menu: function (i) {
          var c = chans[i];
          channelMenu(c, function () { playLive(chans, i); }, function (what) {
            if (what === 'hide') { // take it out of what's built already, so the list updates at once
              var ids = C.feedIds(c), gone = {}, L = S.sec.live; ids.forEach(function (id) { gone[id] = 1; });
              var keep = function (x) { return !gone[x.id]; };
              L.keys = L.keys.filter(function (_, n) { return keep(L.items[n]); }); L.items = L.items.filter(keep);
              L.byCategory.forEach(function (v, k) { if (v.some(function (x) { return gone[x.id]; })) L.byCategory.set(k, v.filter(keep)); });
              ids.forEach(function (id) { L.byId.delete(id); L.hiddenIds.add(id); });
              if (S.settings.guideLayout !== 'provider') { S.tabsCache = C.guideDrop(S.tabsCache, ids); S.guideMap = C.guideLookup(S.tabsCache); }
            } else if (what === 'show') build('live');
            render(); if (!focusZone('chans', i)) focusZone(S.contentZone);
          });
        },
        onFocus: function (i) {
          clearTimeout(schedTimer);
          schedTimer = setTimeout(function () { loadSchedules(chans, i); }, 120);
          paintProgs(chans[i]);
        },
      });
      loadSchedules(chans, 0);
    }
    // Fetch guide data for the channels around the focused one in one request (instant once the guide is cached on the device).
    function loadSchedules(list, i) {
      var wanted = list.slice(Math.max(0, i - 6), i + 14).filter(function (c) { return c.epgId && !freshSched(c.epgId); });
      if (!wanted.length) return;
      var ids = wanted.map(function (c) { return c.epgId.toLowerCase(); });
      fetch('/guide/channels?ids=' + encodeURIComponent(ids.join(',')) + '&n=8&from=' + (Date.now() - 3 * 3600e3)).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ready) { S.guideWaiting = true; setTimeout(function () { if (Z.chans && chans === list) loadSchedules(list, Z.chans.index); }, 3000); return fallbackSchedule(list[i]); }
        S.guideWaiting = false;
        ids.forEach(function (id) { S.sched[id] = { at: Date.now(), list: (j.channels[id] || []).map(function (p) { return { start: p[0], end: p[1], title: p[2] }; }) }; });
        if (chans !== list || !Z.chans) return;
        for (var k = Math.max(0, i - 6); k < Math.min(list.length, i + 14); k++) Z.chans.refreshItem(k);
        if (cur === 'chans' || cur === 'progs') paintProgs(list[Z.chans.index], true);
      }, function () { fallbackSchedule(list[i]); });
    }
    function fallbackSchedule(c) {
      if (!c || freshSched(c.epgId || 'id' + c.id)) return;
      api('get_short_epg', { stream_id: c.id, limit: 6 }).then(function (r) {
        S.sched[(c.epgId || 'id' + c.id).toLowerCase()] = { at: Date.now(), list: C.parseEPG(r.data).map(function (e) { return { start: e.start, end: e.end, title: e.title }; }) };
        if (Z.chans && chans[Z.chans.index] === c) paintProgs(c, true);
      }, function () {});
    }
    var progFor = null;
    function paintProgs(c, refresh) {
      if (!c) return;
      if (progFor === c && !refresh) return;
      progFor = c;
      var key = (c.epgId || 'id' + c.id).toLowerCase();
      var sc = S.sched[key], now = Date.now();
      var list = sc ? sc.list.filter(function (p) { return p.end > now; }).slice(0, 4) : [];
      var archive = c.hasArchive && c.archiveDays > 0;
      var html = list.map(function (p) {
        var on = p.start <= now && p.end > now;
        return '<div class="prog"><div class="tm"><b>' + hhmm(p.start) + '</b><small>' + hhmm(p.end) + '</small></div><div class="bd"><b>' + esc(p.title) + '</b><small>' +
          (on ? Math.max(1, Math.round((p.end - now) / 60000)) + ' min left' : 'Starts in ' + dur((p.start - now) / 1000)) + '</small></div>' +
          (on ? '<span class="pill">LIVE</span><div class="pbar"><i style="width:' + Math.round(100 * (now - p.start) / (p.end - p.start)) + '%"></i></div>' : '') + '</div>';
      }).join('');
      if (!list.length) html = '<div class="prog"><div class="bd"><b>' + esc(cleanName(c.name)) + '</b><small>' + (sc || !c.epgId ? 'No programme information for this channel' : 'Loading guide…') + '</small></div></div>';
      var checkable = c.feeds > 1;
      // Actions sit at the top (Watch, Check feeds, Catch-up) so they're one press away; programmes follow.
      var iCheck = checkable ? 1 : -1, iArch = archive ? (checkable ? 2 : 1) : -1;
      html = '<div class="prog action">▶  Watch ' + esc(cleanName(c.name)) + '</div>' +
        (checkable ? '<div class="prog action">' + (S.checking === c.id ? 'Checking feeds… ' + esc(S.checkProgress || '') : '✓  Check which of the ' + c.feeds + ' feeds work') + '</div>' : '') +
        (archive ? '<div class="prog action">Catch-up · last ' + c.archiveDays + ' days</div>' : '') + html;
      var keep = cur === 'progs' ? Z.progs.index : 0;
      progEl.innerHTML = html;
      var els = [].slice.call(progEl.children);
      listZone('progs', els, {
        index: Math.min(keep, els.length - 1),
        exits: { left: 'chans' },
        ok: function (k) {
          if (k === iCheck) { checkFeeds(c, function () { if (progFor === c) paintProgs(c, true); }); return; }
          if (k === iArch) { openCatchup(c); return; }
          playLive(chans, chans.indexOf(c));
        },
        scroll: function (e) { var top = e.offsetTop, bot = top + e.offsetHeight, h = progEl.clientHeight;
          if (bot > progEl.scrollTop + h) progEl.scrollTop = bot - h + 8; else if (top < progEl.scrollTop) progEl.scrollTop = top - 8; },
      });
      if (cur === 'progs') focusZone('progs');
    }
    showSubs();
    S.contentZone = Z.chans ? 'chans' : 'tabs';
  }
  /** Tests each copy of a channel in turn (one connection at a time) and remembers which ones work. */
  function checkFeeds(c, repaint) {
    if (!A || !A.probeStreams) { toast('Needs the Fire TV app'); return; }
    if (S.checking) { toast('Already checking feeds'); return; }
    var feeds = [c].concat(c.alts || []);
    S.checking = c.id; S.checkProgress = '0/' + feeds.length; repaint();
    window.tvProbeProgress = function (p) { S.checkProgress = p.done + '/' + p.total; repaint(); };
    nativeCall('probeStreams', JSON.stringify(feeds.map(function (f) { return f.id; }))).then(function (r) {
      S.checking = null;
      var ok = [], dead = [];
      Object.keys(r.results || {}).forEach(function (id) { (r.results[id] ? ok : dead).push(id); });
      markFeeds(ok, dead);
      toast(r.error ? r.error : ok.length + ' of ' + feeds.length + ' feeds work' + (dead.length ? ' · broken ones moved to the back' : ''));
      // Re-rank this channel's feeds with what we just learned.
      var regrouped = C.groupChannels(feeds, function (id) { return liveCatName({ categoryId: id }); }, feedHealth())[0];
      Object.assign(c, regrouped);
      repaint();
    });
  }
  function freshSched(id) { var x = S.sched[String(id || '').toLowerCase()]; return x && Date.now() - x.at < 10 * 60e3; }
  function nowOn(c) {
    var x = c.epgId && S.sched[c.epgId.toLowerCase()]; if (!x) return null;
    var now = Date.now();
    for (var i = 0; i < x.list.length; i++) if (x.list[i].start <= now && x.list[i].end > now) return x.list[i];
    return null;
  }
  function openCatchup(c) {
    var ov = openOverlay('<div class="screen"><div class="hdr"><div class="clock">' + clockText() + '</div><div class="htitle">Catch-up</div></div><div class="hsub">' + esc(cleanName(c.name)) + ' — past ' + c.archiveDays + ' days</div><div class="glist" style="margin-top:2rem"></div></div>');
    var box = $('.glist', ov);
    emptyMsg(box, '', 'Loading…', '');
    var now = Date.now(), from = now - c.archiveDays * 86400e3;
    var done = function (list) {
      list = list.filter(function (p) { return p.end <= now && p.start >= from; }).reverse();
      if (!list.length) { emptyMsg(box, '', 'Nothing to catch up on', 'Your provider hasn\'t published past programmes for this channel.'); return; }
      var px = remPx() / 10;
      vzone('catchup', box, { items: list, itemH: 84 * px, gap: 8 * px,
        render: function (p) { return '<div class="prog past"><div class="tm"><b>' + hhmm(p.start) + '</b><small>' + new Date(p.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) + '</small></div><div class="bd"><b>' + esc(p.title) + '</b><small>' + dur((p.end - p.start) / 1000) + '</small></div></div>'; },
        ok: function (i) { playCatchup(c, list[i]); } });
      focusZone('catchup', 0);
    };
    fetch('/guide/channels?ids=' + encodeURIComponent((c.epgId || '').toLowerCase()) + '&n=500&from=' + from + '&to=' + now).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ready && j.channels[(c.epgId || '').toLowerCase()]) done(j.channels[(c.epgId || '').toLowerCase()].map(function (p) { return { start: p[0], end: p[1], title: p[2] }; }));
      else api('get_simple_data_table', { stream_id: c.id }).then(function (r) { done(C.parseEPG(r.data).map(function (e) { return { start: e.start, end: e.end, title: e.title }; })); }, function () { done([]); });
    }, function () { done([]); });
  }
  function langTag(c) {
    var m = /^\s*[|[(]?\s*([A-Z]{2,5})\s*[|:\])-]/.exec(c.name) || /^\s*[|[(]?\s*([A-Z]{2,5})\s*[|:\])-]/.exec(liveCatName(c));
    return m ? m[1] : '';
  }
  var prevT, prevTok = 0;
  function previewChannel(c) {
    clearTimeout(prevT);
    var tok = ++prevTok;
    prevT = setTimeout(function () {
      var cached = S.epg[c.id];
      var p = cached && Date.now() - cached.at < 15 * 60e3 ? Promise.resolve(cached.list) :
        api('get_short_epg', { stream_id: c.id, limit: 3 }).then(function (r) { var l = C.parseEPG(r.data); S.epg[c.id] = { at: Date.now(), list: l }; return l; }, function () { return []; });
      p.then(function (list) {
        if (tok !== prevTok || cur !== 'chans') return;
        var now = Date.now(), n = list.find(function (e) { return e.start <= now && e.end > now; }), nx = list.find(function (e) { return e.start > now; });
        var el = $('#preview');
        if (!n && !nx) { el.classList.add('hidden'); return; }
        el.innerHTML = (n ? '<div class="now">NOW  ·  ' + hhmm(n.start) + ' – ' + hhmm(n.end) + '</div><b>' + esc(n.title) + '</b><div class="bar"><i style="width:' + Math.round(100 * (now - n.start) / (n.end - n.start)) + '%"></i></div>' : '') +
          (nx ? '<div class="next">NEXT  ' + hhmm(nx.start) + '  ' + esc(nx.title) + '</div>' : '');
        el.classList.remove('hidden');
      });
    }, 350);
  }
  function hidePreview() { clearTimeout(prevT); prevTok++; $('#preview').classList.add('hidden'); }

  // ───────────── Movies & Series ─────────────
  // ───────── Sorting and filtering films and series ─────────
  var SORTS = [['added', 'Recently added'], ['year', 'Newest release'], ['rating', 'Top rated'], ['az', 'A–Z']];
  var MIN_RATINGS = [[0, 'Any rating'], [6, 'Rated 6+'], [7, 'Rated 7+'], [8, 'Rated 8+']];
  /** Release year: from the data when the provider gives it, else from the title, e.g. "Heat (1995)". */
  function yearOf(it) {
    if (it._yr !== undefined) return it._yr;
    var y = +it.year || 0;
    if (!y) { var m = /\((19\d\d|20\d\d)\)|\b(19\d\d|20\d\d)\s*$/.exec(it.name || ''); y = m ? +(m[1] || m[2]) : 0; }
    it._yr = y; return y;
  }
  function sortFilter(list, sort, minRating) {
    var out = minRating ? list.filter(function (x) { return (x.rating || 0) >= minRating; }) : list.slice();
    var cmp = {
      added: function (a, b) { return (b.added || 0) - (a.added || 0); },
      year: function (a, b) { return yearOf(b) - yearOf(a) || (b.added || 0) - (a.added || 0); },
      rating: function (a, b) { return (b.rating || 0) - (a.rating || 0) || yearOf(b) - yearOf(a); },
      az: function (a, b) { return cleanName(a.name).localeCompare(cleanName(b.name)); },
    }[sort];
    return cmp ? out.sort(cmp) : out;
  }
  /** This year's and next year's releases, newest first. */
  function newReleases(sec, limit) {
    var from = new Date().getFullYear();
    return sec.items.filter(function (x) { return yearOf(x) >= from && !sec.hiddenIds.has(x.id); })
      .sort(function (a, b) { return yearOf(b) - yearOf(a) || (b.added || 0) - (a.added || 0); }).slice(0, limit || 400);
  }

  function renderVod(main, kind) {
    var label = kind === 'movie' ? 'Movies' : 'TV Series';
    var s = screen(main, label);
    if (!S.raw[kind]) {
      var b = document.createElement('div'); b.style.flex = '1'; s.appendChild(b);
      emptyMsg(b, kind === 'movie' ? 'film' : 'series', S.syncing[kind] ? 'Loading ' + label.toLowerCase() + '…' : 'Nothing loaded yet', '');
      S.contentZone = null;
      if (!S.syncing[kind]) loadKind(kind).then(function () { if (S.section === (kind === 'movie' ? 'movies' : 'series')) { render(); } });
      return;
    }
    var sec = S.sec[kind];
    var cols = document.createElement('div'); cols.className = 'cols'; s.appendChild(cols);
    var catEl = document.createElement('div'); catEl.className = 'catlist';
    var right = document.createElement('div'); right.style.cssText = 'flex:1;display:flex;flex-direction:column;min-height:0';
    var barEl = document.createElement('div'); barEl.className = 'vbar';
    var gridEl = document.createElement('div'); gridEl.style.cssText = 'flex:1;display:flex;min-height:0';
    right.appendChild(barEl); right.appendChild(gridEl);
    cols.appendChild(catEl); cols.appendChild(right);
    var sortKey = kind + 'Sort', rateKey = kind + 'MinRating';
    function paintBar() {
      var so = SORTS.find(function (x) { return x[0] === (S.settings[sortKey] || 'added'); }) || SORTS[0];
      var mr = MIN_RATINGS.find(function (x) { return x[0] === (S.settings[rateKey] || 0); }) || MIN_RATINGS[0];
      barEl.innerHTML = '<div class="vchip f">⇅  ' + esc(so[1]) + '</div><div class="vchip f">★  ' + esc(mr[1]) + '</div><div class="vcount">' + (items.length ? items.length.toLocaleString() + ' titles' : '') + '</div>';
      listZone('vbar', [].slice.call(barEl.querySelectorAll('.vchip')), { horizontal: true, index: Z.vbar ? Z.vbar.index : 0,
        exits: { left: 'cats', down: function () { return Z.grid ? 'grid' : null; } },
        ok: function (k) {
          if (k === 0) { var i = SORTS.indexOf(so); S.settings[sortKey] = SORTS[(i + 1) % SORTS.length][0]; }
          else { var j = MIN_RATINGS.indexOf(mr); S.settings[rateKey] = MIN_RATINGS[(j + 1) % MIN_RATINGS.length][0]; }
          saveSettings(); show(); paintBar(); focusZone('vbar', k);
        } });
    }
    var specials = [{ id: '_new', name: '✦  Recently added' }, { id: '_rel', name: '★  New releases ' + new Date().getFullYear() + '–' + (new Date().getFullYear() + 1) }, { id: '_fav', name: '♥  Favourites' }, { id: '_all', name: '▦  All ' + label.toLowerCase() }];
    if (S.settings.recs !== false && S.recs && S.recs[kind].length >= 4) specials.splice(1, 0, { id: '_rec', name: '✩  ' + (S.recs.personal ? 'Recommended for you' : 'Highly rated') });
    if (kind === 'movie') specials.splice(1, 0, { id: '_watch', name: '⟲  Continue watching' });
    var cats = specials.concat(sec.categories.map(function (c) { return { id: c.id, name: c.name, count: c.count }; }));
    var key = kind + 'Cat';
    var sel = S.settings[key] || '_new';
    if (sel === '_rec' && !specials.some(function (x) { return x.id === '_rec'; })) sel = '_new';
    if (sel === '_new' && !sec.recentlyAdded(2).length) sel = '_all';
    var px = remPx() / 10;
    var catZone = vzone('cats', catEl, {
      items: cats, itemH: 46 * px, gap: 4 * px, index: Math.max(0, cats.findIndex(function (c) { return c.id === sel; })),
      render: function (c) { return '<div class="cat' + (c.id === sel ? ' sel' : '') + '"><span class="nm">' + esc(c.name) + '</span>' + (c.count ? '<span class="n">' + c.count + '</span>' : '') + '</div>'; },
      exits: { left: 'rail', right: function () { clearTimeout(S.catT); pick(cats[catZone.index].id); return Z.grid ? 'grid' : null; } },
      onFocus: function (i) { clearTimeout(S.catT); S.catT = setTimeout(function () { pick(cats[i].id); }, 250); },
      ok: function (i) { pick(cats[i].id); focusZone('grid'); },
    });
    var items = [];
    function list(id) {
      if (id === '_new') return sec.recentlyAdded(400);
      if (id === '_rel') return newReleases(sec);
      if (id === '_rec') return (S.recs && S.recs[kind]) || [];
      if (id === '_fav') return C.Library.favourites(S.lib, kind).map(function (f) { return sec.get(+f.id); }).filter(Boolean);
      if (id === '_watch') return C.Library.continueWatching(S.lib, 60).filter(function (r) { return r.kind === 'movie'; }).map(function (r) { return sec.get(+r.id); }).filter(Boolean);
      if (id === '_all') return sec.items;
      return sec.inCategory(id);
    }
    function pick(id) {
      if (id === sel && Z.grid) return;
      sel = id; S.settings[key] = id; saveSettings();
      for (var i = 0; i < cats.length; i++) catZone.refreshItem(i);
      show();
    }
    function show() {
      var base = list(sel), so = S.settings[sortKey] || 'added', mr = S.settings[rateKey] || 0;
      // Your own lists keep their order unless you pick a sort; everything else uses the chosen sort.
      items = sel === '_watch' || (sel === '_rec' && !mr && so === 'added') ? base : sortFilter(base, sel === '_rel' && so === 'added' ? 'year' : so, mr);
      if (Z.vbar) paintBar();
      if (!items.length) { delete Z.grid; emptyMsg(gridEl, 'heart', 'Nothing here yet', sel === '_fav' ? 'Press and hold OK on a title to add it to Favourites.' : mr ? 'Nothing rated ' + mr + '+ here. Change the rating filter above.' : ''); return; }
      vzone('grid', gridEl, {
        items: items, cols: { compact: 5, binoculars: 3 }[S.settings.size] || 4, gap: 18 * px, ratio: 1.5,
        render: function (it) {
          return posterCard(kind === 'movie' ? it.poster : it.cover, it.name, kind, it.id, kind === 'movie' ? C.Library.record(S.lib, 'movie', it.id) : null, it).replace('card-post f', 'f').replace('<div class="f">', '<div class="f" style="height:100%">').replace('class="poster"', 'class="poster" style="height:100%"');
        },
        exits: { left: 'cats', up: 'vbar' },
        ok: function (i) { if (kind === 'movie') openMovie(items[i]); else openSeries(items[i]); },
        menu: function (i) { var it = items[i]; toggleFav(kind, it.id, it.name, it.poster || it.cover); Z.grid.refreshItem(i); },
      });
    }
    show();
    paintBar();
    S.contentZone = Z.grid ? 'grid' : 'cats';
  }

  function openOverlay(html, onClose) {
    var ov = $('#overlay');
    ov.innerHTML = html; ov.classList.remove('hidden');
    S.inDetail = true;
    var prevZone = cur, prevIdx = Z[cur] && Z[cur].index;
    var saved = {}; for (var k in Z) saved[k] = Z[k];
    S.backStack.push(function () {
      ov.classList.add('hidden'); ov.innerHTML = ''; S.inDetail = false; S.refreshDetail = null;
      Z = saved; if (onClose) onClose();
      if (prevZone && Z[prevZone]) { if (Z[prevZone].refreshItem && prevIdx != null) Z[prevZone].refreshItem(prevIdx); focusZone(prevZone, prevIdx); }
      if (S.recNew) showRecs();
    });
    return ov;
  }
  function closeOverlay() { if (S.backStack.length) S.backStack.pop()(); }

  function openMovie(m) {
    var ov = openOverlay('<div class="hero-bg"></div><div class="detail2"><div class="hero-txt"></div><div class="hero-btns"></div><div class="drows"></div></div>');
    var d = S.vodInfo && S.vodInfo[m.id] || null, bg = $('.hero-bg', ov), first = true;
    delete Z.drows; delete Z.dbtn;
    bg.style.height = '82%';
    var similar = moreLike('movie', m, 18);
    function paint() {
      var rec = C.Library.record(S.lib, 'movie', m.id), pos = C.resumePosition(rec), fav = isFav('movie', m.id);
      $('.hero-txt', ov).innerHTML = heroText({ kicker: catName('movie', m) || 'Movie', title: cleanName(m.name), rating: (d && d.rating) || m.rating, year: yearOf(m) || (d && d.year),
        extra: [d && d.duration ? dur(d.duration) : (d && d.durationText) || '', (m.ext || '').toUpperCase()].filter(Boolean), genres: genres(d && d.genre),
        tags: pos ? [dur(pos) + ' watched'] : [], plot: d ? (d.plot || '') : 'Loading…' });
      setHeroBg(bg, d && d.backdrop, m.poster);
      var btns = pos ? [{ ic: 'play', label: 'Resume ' + dur(pos), play: true, a: 'resume' }, { ic: 'restart', label: 'Start over', a: 'start' }] : [{ ic: 'play', label: 'Play', play: true, a: 'start' }];
      btns.push({ ic: fav ? 'check' : 'plus', label: fav ? 'In Favourites' : 'Add to Favourites', on: fav, a: 'fav' }, rateBtn('movie', m.id));
      var bEl = $('.hero-btns', ov); bEl.innerHTML = btns.map(roundBtn).join('');
      var els = [].slice.call(bEl.children);
      var keep = !first && Z.dbtn ? Math.min(Z.dbtn.index, els.length - 1) : 0;
      listZone('dbtn', els, { horizontal: true, index: keep, exits: { down: similar.length ? 'drows' : null },
        ok: function (i) { var x = btns[i].a; if (x === 'resume') playMovie(m, true); else if (x === 'start') playMovie(m, false); else if (x === 'rate') openRate('movie', m, paint); else { toggleFav('movie', m.id, m.name, m.poster); paint(); } } });
      if (!Z.drows && similar.length) {
        rowsZone('drows', $('.drows', ov), [{ title: 'More Like This', see: similar.length + ' titles', items: similar, render: function (x) { return posterCard(x.poster, x.name, 'movie', x.id, null, x); }, ok: function (x) { openMovie(x); } }],
          { exits: { up: function () { $('.detail2', ov).classList.remove('down'); return 'dbtn'; } }, onRow: function () { $('.detail2', ov).classList.add('down'); } });
      }
      if (first || cur !== 'drows') focusZone('dbtn', keep);
      first = false;
    }
    S.refreshDetail = paint;
    paint();
    if (!d) heroInfo(m, function (x) { d = x; if (S.inDetail && $('.hero-txt', ov)) paint(); });
  }

  function openSeries(s) {
    var ov = openOverlay('<div class="hero-bg"></div><div class="detail2"><div class="hero-txt"></div><div class="hero-btns"></div><div class="drows"></div></div>');
    var d = null, season = null, err = null, bg = $('.hero-bg', ov);
    delete Z.drows; delete Z.dbtn;
    bg.style.height = '70%';
    setHeroBg(bg, s.backdrop, s.cover);
    var similar = moreLike('series', s, 18);
    function paint(keepZone) {
      var fav = isFav('series', s.id);
      var seasons = d ? C.playableSeasons(d) : [];
      var sugg = d && C.Episodes.suggested(d, S.lib);
      if (d && (season == null || seasons.indexOf(season) < 0)) season = (sugg && sugg.season) || seasons[0];
      var eps = d ? d.episodes.filter(function (e) { return e.season === season; }) : [];
      var resume = sugg && C.resumePosition(C.Library.record(S.lib, 'episode', sugg.id));
      $('.hero-txt', ov).innerHTML = heroText({ kicker: catName('series', s) || 'Series', title: cleanName(s.name), rating: s.rating, year: s.year || yearOf(s),
        extra: seasons.length ? [seasons.length + ' season' + (seasons.length > 1 ? 's' : '')] : [], genres: genres((d && d.genre) || s.genre),
        tags: sugg && sugg.id !== d.episodes[0].id ? ['Up next: S' + sugg.season + ' E' + sugg.number] : [], plot: err ? 'Couldn\'t load episodes. ' + (err.message || '') : (d && d.plot) || s.plot || (d ? '' : 'Loading…') });
      if (d && d.backdrop) setHeroBg(bg, d.backdrop, s.cover);
      var btns = [];
      if (sugg) btns.push({ ic: 'play', play: true, a: 'play', label: (resume ? 'Resume' : sugg.id === d.episodes[0].id ? 'Play' : 'Continue') + ' S' + sugg.season + ' E' + sugg.number });
      if (d && seasons.length) btns.push({ ic: 'list', a: 'eps', label: 'Episodes' });
      btns.push({ ic: fav ? 'check' : 'plus', label: fav ? 'In Favourites' : 'Add to Favourites', on: fav, a: 'fav' }, rateBtn('series', s.id));
      var bEl = $('.hero-btns', ov); bEl.innerHTML = btns.map(roundBtn).join('');
      var els = [].slice.call(bEl.children);
      var keepB = Z.dbtn ? Math.min(Z.dbtn.index, els.length - 1) : 0;
      var rows = [];
      if (seasons.length > 1) rows.push({ title: 'Seasons', items: seasons, render: function (n) { return '<div class="chip f' + (n === season ? ' sel' : '') + '">Season ' + n + '</div>'; }, ok: function (n) { season = n; paint(true); focusZone('drows'); } });
      if (eps.length) rows.push({ title: 'Season ' + season + ' episodes', see: eps.length + ' episodes', items: eps, render: function (e) {
        var r = C.Library.record(S.lib, 'episode', e.id), p = r && r.duration ? (r.completed ? 100 : Math.round(100 * r.position / r.duration)) : 0;
        return '<div class="card-ep f"><div class="poster"><div class="art">E' + e.number + '</div>' + img(e.image || s.cover) + (p ? '<div class="pbar"><i style="width:' + p + '%"></i></div>' : '') + '</div>' +
          '<div class="ept">' + e.number + '.  ' + esc(e.title) + (r && r.completed ? '  ✓' : '') + '</div><div class="eps">' + esc(e.duration ? dur(e.duration) : '') + '</div></div>';
      }, ok: function (e) { playEpisodes(s, d, e, true); } });
      if (similar.length) rows.push({ title: 'More Like This', items: similar, render: function (x) { return posterCard(x.cover, x.name, 'series', x.id); }, ok: function (x) { openSeries(x); } });
      var prevRow = Z.drows ? Z.drows.index : 0;
      if (rows.length) rowsZone('drows', $('.drows', ov), rows, { exits: { up: function () { $('.detail2', ov).classList.remove('down'); return 'dbtn'; } }, onRow: function () { $('.detail2', ov).classList.add('down'); } });
      if (keepZone && Z.drows && rows.length) Z.drows.index = Math.min(prevRow, rows.length - 1);
      listZone('dbtn', els, { horizontal: true, index: keepB, exits: { down: rows.length ? 'drows' : null },
        ok: function (i) {
          var x = btns[i].a;
          if (x === 'play') playEpisodes(s, d, sugg, true);
          else if (x === 'eps') { focusZone('drows'); var k = rows.findIndex(function (r) { return /episodes/.test(r.title); }); if (k >= 0) { Z.drows.index = k; focusZone('drows'); } }
          else if (x === 'rate') openRate('series', s, function () { paint(true); focusZone('dbtn'); });
          else { toggleFav('series', s.id, s.name, s.cover); paint(true); focusZone('dbtn'); }
        } });
      if (!keepZone) focusZone('dbtn', 0);
    }
    S.refreshDetail = function () { var z = cur, i = Z[cur] && Z[cur].index; paint(true); focusZone(z, i) || focusZone('dbtn'); };
    paint();
    loadSeries(s.id).then(function (x) { d = x; if (S.inDetail && $('.hero-txt', ov)) paint(); }, function (e) { err = e; if (S.inDetail && $('.hero-txt', ov)) paint(); });
  }

  // ───────────── Match Finder ─────────────
  function streamsByEpg() {
    if (S.epgIndex) return S.epgIndex;
    var idx = {};
    ((S.raw.live && S.raw.live.items) || []).forEach(function (st) { var k = (st.epgId || '').toLowerCase(); if (k) (idx[k] = idx[k] || []).push(st); });
    return (S.epgIndex = idx);
  }
  function channelSearch(q) {
    var items = (S.raw.live && S.raw.live.items) || [];
    return C.searchChannelNames(items, function (id) { return liveCatName({ categoryId: id }); }, q);
  }
  function whenLabel(ev, long) {
    var now = Date.now();
    if (ev.start == null) return ev.timeLabel ? ev.timeLabel : 'Match channel';
    if (ev.start <= now && (ev.stop || ev.start + 7200e3) > now) return null;
    var today = new Date(ev.start).toDateString() === new Date().toDateString();
    var day = today ? 'Today' : new Date(ev.start).toLocaleDateString(undefined, long ? { weekday: 'long', day: 'numeric', month: 'short' } : { weekday: 'short' });
    return day + ' ' + hhmm(ev.start);
  }
  function eventStreams(ev) {
    if (ev.streams) return ev.streams;
    var idx = streamsByEpg(), accepted = new Set((S.settings.filter.languages || []).map(function (x) { return x.toUpperCase(); })), seen = {}, out = [];
    ev.channels.forEach(function (ch) { (idx[ch] || []).forEach(function (st) { if (!seen[st.id]) { seen[st.id] = 1; out.push(st); } }); });
    function score(st) { var t = langTag(st), sc = accepted.has(t) ? 0 : 10; if (/ᴴᴰ|\bHD\b|FHD|4K|ᵁᴴᴰ/i.test(st.name)) sc -= 2; if (uhdFirst() && C.isUHD(st.name)) sc -= 1; if (/\b(SD|LQ)\b/i.test(st.name)) sc += 2; return sc; }
    return out.sort(function (a, b) { return score(a) - score(b) || a.name.localeCompare(b.name); });
  }
  function guideSearch(q, days, matchesOnly, limit) {
    var now = Date.now();
    return fetch('/guide/search?q=' + encodeURIComponent(q) + '&from=' + (now - 3 * 3600e3) + '&to=' + (now + days * 86400e3) + '&mo=' + (matchesOnly ? 1 : 0) + '&limit=' + (limit || 150))
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j.error || { message: 'Guide unavailable' }; return j; }); });
  }
  function matchRow(title, events) {
    return { title: title, items: events, render: function (ev) {
      var w = whenLabel(ev, false);
      var n = eventStreams(ev).length;
      return '<div class="match f"><div class="when">' + (w == null ? '<span class="pill">ON NOW</span>' : esc(w)) + '</div><div class="t">' + esc(ev.title) + '</div><div class="d">' + n + ' channel' + (n === 1 ? '' : 's') + (ev.team ? '  ·  ' + esc(ev.team) : '') + '</div></div>';
    }, ok: function (ev) { var st = eventStreams(ev); if (!st.length) { toast('No linked channels for this listing'); return; } playLive(st, 0); } };
  }
  function loadTeamMatches() {
    S.teamMatches = [];
    var teams = S.settings.teams.slice(0, 5), all = [];
    var i = 0;
    (function next() {
      if (i >= teams.length) {
        var now = Date.now();
        S.teamMatches = all.filter(function (e) { return e.start == null || e.stop > now; }).sort(function (a, b) { return (a.start == null) - (b.start == null) || (a.start || 0) - (b.start || 0); }).slice(0, 30);
        if (S.section === 'home' && !S.inDetail && S.teamMatches.length) { var idx = Z.home && Z.home.index; var wasHome = cur === 'home'; render(); if (wasHome) focusZone('home', idx); }
        return;
      }
      var t = teams[i++];
      channelSearch(t).matches.slice(0, 6).forEach(function (e) { e.team = t; all.push(e); });
      guideSearch(t, 8, true, 6).then(function (r) { r.results.forEach(function (e) { e.team = t; if (!all.some(function (x) { return x.title === e.title && Math.abs(x.start - e.start) < 6e5; })) all.push(e); }); next(); }, next);
    })();
  }
  var M = { q: '', days: 3, results: null, loading: false, err: null };
  function renderMatches(main) {
    var s = screen(main, 'Match Finder', 'Type a team to see every channel showing it — any language. ▲▼ in the player flips between them.');
    var top = document.createElement('div'); top.className = 'mtop'; top.style.cssText = 'display:flex;gap:1.6rem;margin-top:1.6rem;align-items:center;padding:.6rem';
    top.innerHTML = '<div class="searchbox f" style="flex:1">' + icon('ball') + '<input id="mq" placeholder="Team or competition — e.g. Southampton" value="' + esc(M.q) + '"></div>' +
      '<div class="btn f">' + (M.days === 1 ? 'Today' : M.days === 3 ? 'Next 3 days' : 'Next 7 days') + '</div><div class="btn f">★ Save team</div>';
    s.appendChild(top);
    var teamsEl = document.createElement('div'); teamsEl.className = 'strip'; teamsEl.style.cssText = S.settings.teams.length ? 'margin-top:1rem;min-height:6.6rem' : 'display:none';
    teamsEl.innerHTML = S.settings.teams.map(function (t) { return '<div class="chip f">' + esc(t) + '</div>'; }).join('');
    s.appendChild(teamsEl);
    var res = document.createElement('div'); res.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column';
    s.appendChild(res);
    var input = $('#mq', top);
    var topEls = [].slice.call(top.querySelectorAll('.f'));
    var teamEls = [].slice.call(teamsEl.children);
    listZone('mtop', topEls, { horizontal: true, exits: { left: 'rail', down: function () { return teamEls.length ? 'mteams' : 'mres'; } },
      ok: function (i) {
        if (i === 0) { input.focus(); return; }
        if (i === 1) { M.days = M.days === 1 ? 3 : M.days === 3 ? 8 : 1; topEls[1].textContent = M.days === 1 ? 'Today' : M.days === 3 ? 'Next 3 days' : 'Next 7 days'; run(); return; }
        var t = (input.value || '').trim(); if (!t) { toast('Type a team first'); return; }
        if (!S.settings.teams.some(function (x) { return x.toLowerCase() === t.toLowerCase(); })) { S.settings.teams.push(t); saveSettings(); S.teamMatches = null; toast('★ ' + t + ' saved — it\'ll show on Home'); render(); focusZone('mtop', 2); }
      } });
    if (teamEls.length) listZone('mteams', teamEls, { horizontal: true, exits: { up: 'mtop', down: 'mres', left: 'rail' },
      ok: function (i) { M.q = S.settings.teams[i]; input.value = M.q; run(); },
      menu: function (i) { var t = S.settings.teams[i]; S.settings.teams.splice(i, 1); saveSettings(); S.teamMatches = null; toast('Removed ' + t); render(); focusZone('mtop'); } });
    input.onEnterKey = function () { M.q = input.value.trim(); run(); };
    input.oninput = function () { clearTimeout(M.t); M.t = setTimeout(function () { M.q = input.value.trim(); run(); }, 700); };
    function paint() {
      if (M.loading) { res.innerHTML = '<div class="empty"><div class="spinner"></div><div>Searching…</div></div>'; delete Z.mres; return; }
      if (!M.results) { emptyMsg(res, 'ball', 'Find your team', 'Type a club to see every channel showing its matches, including foreign ones. Nicknames work too, like Saints or Spurs.'); delete Z.mres; return; }
      var rows = [];
      var linked = M.results.filter(function (ev) { return eventStreams(ev).length; });
      var named = (M.names && M.names.matches) || [], clubs = (M.names && M.names.clubs) || [];
      function eventRow(ev) {
        var st = eventStreams(ev), w = whenLabel(ev, true);
        return { title: (w == null ? '● ON NOW  ·  ' : w + '  ·  ') + ev.title, count: st.length + ' channel' + (st.length === 1 ? '' : 's'),
          items: st.slice(0, 30),
          render: function (c) { return '<div class="chip f">' + (langTag(c) ? '<span class="tag">' + esc(langTag(c)) + '</span>' : '') + esc(cleanName(c.name)) + '  ▶</div>'; },
          ok: function (c, i) { playLive(st, i); } };
      }
      linked.forEach(function (ev) { rows.push(eventRow(ev)); });
      named.forEach(function (ev) { rows.push(eventRow(ev)); });
      if (clubs.length) rows.push({ title: 'Club channels', count: clubs.length + ' channel' + (clubs.length === 1 ? '' : 's'), items: clubs,
        render: function (c) { return '<div class="chip f">' + esc(cleanName(c.name)) + '  ▶</div>'; }, ok: function (c, i) { playLive(clubs, i); } });
      if (!rows.length) {
        emptyMsg(res, 'ball', 'Nothing found for “' + M.q + '”', M.guideEmpty ? 'Your provider isn\'t publishing TV listings right now, and no channels are named after this team. Try the club\'s full name or a nickname.' : 'Try a wider date range, a different spelling or a nickname.');
        delete Z.mres; return;
      }
      res.innerHTML = '';
      if (M.guideEmpty || M.guideErr) { var n = document.createElement('div'); n.className = 'note'; n.style.cssText = 'padding:0 .6rem .6rem'; n.textContent = 'Your provider\'s TV listings are empty right now, so these are channels named after the match or the club.'; res.appendChild(n); }
      var box = document.createElement('div'); box.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column'; res.appendChild(box);
      rowsZone('mres', box, rows, { exits: { up: function () { return teamEls.length ? 'mteams' : 'mtop'; }, left: 'rail' } });
    }
    function run() {
      if ((M.q || '').length < 2) { M.results = null; paint(); return; }
      var q = M.q;
      M.names = channelSearch(q); M.guideEmpty = false; M.guideErr = null;
      M.loading = true; paint();
      guideSearch(q, M.days, true, 120).then(function (r) {
        if (q !== M.q) return; M.loading = false; M.results = r.results || []; M.guideEmpty = r.programmes === 0; paint();
      }, function (e) { if (q !== M.q) return; M.loading = false; M.results = []; M.guideErr = e; paint(); });
    }
    paint();
    if (M.q && !M.results) run();
    S.contentZone = 'mtop';
  }

  // ───────────── Search ─────────────
  var SQ = { q: '' };
  function renderSearch(main) {
    var s = screen(main, 'Search');
    var box = document.createElement('div'); box.style.cssText = 'margin-top:1.6rem;padding:.6rem';
    box.innerHTML = '<div class="searchbox f">' + icon('search') + '<input id="sq" placeholder="Channel, film or series" value="' + esc(SQ.q) + '"></div>';
    s.appendChild(box);
    var res = document.createElement('div'); res.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column'; s.appendChild(res);
    var input = $('#sq', box);
    listZone('sbox', [box.firstChild], { exits: { left: 'rail', down: 'sres' }, ok: function () { input.focus(); } });
    function run() {
      var q = SQ.q;
      if (q.length < 2) { emptyMsg(res, 'search', 'Search everything', 'Partial names work, and accents don\'t matter.'); delete Z.sres; return; }
      var ch = S.sec.live.search(q, 40), mv = S.sec.movie.search(q, 40), se = S.sec.series.search(q, 40);
      if (!ch.length && !mv.length && !se.length) { emptyMsg(res, 'search', 'No results for “' + q + '”', ''); delete Z.sres; return; }
      rowsZone('sres', res, [
        { title: 'Channels', items: ch, render: function (c) { return chanCard({ name: c.name, artwork: c.logo }); }, ok: function (c, i) { playLive(ch, i); } },
        { title: 'Movies', items: mv, render: function (m) { return posterCard(m.poster, m.name, 'movie', m.id); }, ok: openMovie },
        { title: 'Series', items: se, render: function (x) { return posterCard(x.cover, x.name, 'series', x.id); }, ok: openSeries },
      ], { exits: { up: 'sbox', left: 'rail' } });
    }
    input.oninput = function () { clearTimeout(SQ.t); SQ.t = setTimeout(function () { SQ.q = input.value.trim(); run(); }, 400); };
    input.onEnterKey = function () { SQ.q = input.value.trim(); run(); };
    run();
    S.contentZone = 'sbox';
  }

  // ───────────── Favourites ─────────────
  function renderFavourites(main) {
    var s = screen(main, 'Favourites', 'Press and hold OK (or ☰ Menu) on any channel, film or series to add or remove it.');
    var box = document.createElement('div'); box.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column'; s.appendChild(box);
    var ch = C.Library.favourites(S.lib, 'live'), mv = C.Library.favourites(S.lib, 'movie'), se = C.Library.favourites(S.lib, 'series');
    if (!ch.length && !mv.length && !se.length) { emptyMsg(box, 'heart', 'No favourites yet', 'Press and hold OK on a channel, film or series.'); S.contentZone = null; return; }
    var rm = function (kind) { return function (f) { toggleFav(kind, f.id, f.name, f.artwork); render(); focusZone('favs'); }; };
    rowsZone('favs', box, [
      { title: 'Channels', items: ch, render: chanCard, ok: function (f) { resumeRecord({ kind: 'live', id: f.id }); }, menu: rm('live') },
      { title: 'Movies', items: mv, render: function (f) { return posterCard(f.artwork, f.name, 'movie', f.id); }, ok: function (f) { var m = findIn('movie', f.id); if (m) openMovie(m); else toast('No longer available'); }, menu: rm('movie') },
      { title: 'Series', items: se, render: function (f) { return posterCard(f.artwork, f.name, 'series', f.id); }, ok: function (f) { var x = findIn('series', f.id); if (x) openSeries(x); else toast('No longer available'); }, menu: rm('series') },
    ], { exits: { left: 'rail' } });
    S.contentZone = 'favs';
  }

  // ───────────── Settings ─────────────
  function renderSettings(main) {
    var s = screen(main, 'Settings');
    var f = S.settings.filter;
    refreshSettingsInfo();
    var acc = S.account || {}, conn = A && A.connection() ? JSON.parse(A.connection()) : null;
    var cons = acc.maxConnections ? '  ·  ' + (acc.activeConnections || 0) + ' of ' + acc.maxConnections + ' connection' + (acc.maxConnections === 1 ? '' : 's') + ' in use' : '';
    var nb = S.servers ? S.servers.length - 1 : 0;
    var onOff = function (v) { return v ? 'On' : 'Off'; }, set = S.settings, rated = Recs.ratings(S.lib).length, sticks4k = canUhd();
    var picD = set.picture === 'uhd' ? 'Always plays the 4K copy of a channel first, if there is one' + (sticks4k ? '' : '. This Firestick or TV may not show it') :
      set.picture === 'hd' ? 'Plays HD first. Best if 4K channels buffer' :
      !sticks4k ? 'Plays HD first, because this ' + (S.uhd.decoder ? 'TV' : 'Firestick') + ' doesn’t show 4K' : slowFor4k() ? 'Plays HD first, because your speed test was below 22 Mbps' : 'Your Firestick and TV show 4K, so 4K copies play first. Drops to HD if one keeps stopping';
    var groups = [
      { t: 'Account and login', ic: 'user', items: [
        { k: 'login', l: 'Server, username and password', d: conn ? conn.server.replace(/^https?:\/\//, '') + '  ·  ' + conn.username : 'Not signed in', v: 'Change', act: openLogin },
        { k: 'account', l: 'Account', d: '', v: acc.status || '' },
        { k: 'servers', l: 'Backup server addresses', d: '', v: 'Add', act: openServers },
        { l: 'Sign out', d: 'Removes your login from this Firestick', v: '', act: signOut },
      ] },
      { t: 'Picture and playback', ic: 'live', items: [
        { l: 'Picture quality', d: picD, v: { uhd: '4K first', hd: 'HD first' }[set.picture] || 'Automatic', act: function () { set.picture = { auto: 'uhd', uhd: 'hd' }[set.picture || 'auto'] || 'auto'; saveSettings(); applyPicture(); } },
        { l: 'Buffering protection', d: BUFFERS[bufIdx()].d, v: BUFFERS[bufIdx()].label, act: function () { set.buffer = BUFFERS[(bufIdx() + 1) % BUFFERS.length].id; saveSettings(); } },
        { l: 'Test connection speed', d: S.speed ? S.speed.d : 'Checks how fast your Firestick downloads from your provider. Takes about 10 seconds', v: S.speed ? S.speed.v : 'Run test', act: runSpeedTest },
        { l: 'Autoplay next episode', d: 'Starts the next one when the credits roll', v: onOff(set.autoplayNext), act: function () { set.autoplayNext = !set.autoplayNext; saveSettings(); } },
        { l: 'Live stream format', d: 'If a channel fails, the other format is tried automatically', v: set.liveFormat === 'ts' ? 'MPEG-TS' : 'HLS', act: function () { set.liveFormat = set.liveFormat === 'ts' ? 'm3u8' : 'ts'; saveSettings(); } },
      ] },
      { t: 'Channels and TV guide', ic: 'list', items: [
        { l: 'Guide layout', d: 'Entertainment, News, Sport and so on, or the groups your provider uses', v: set.guideLayout === 'provider' ? 'Provider’s groups' : 'By category', act: function () { set.guideLayout = set.guideLayout === 'provider' ? 'genre' : 'provider'; set.liveTab = set.liveSub = null; S.tabsFor = null; saveSettings(); } },
        { l: 'English only', d: 'Hides channels, films and series labelled as other languages', v: onOff(f.enabled), act: function () { f.enabled = !f.enabled; applyFilter(); } },
        { l: 'Always show sports channels', d: 'Keeps every sports channel, whatever the language', v: onOff(f.alwaysShowSports !== false), act: function () { f.alwaysShowSports = f.alwaysShowSports === false; applyFilter(); } },
        { l: 'Show unlabelled groups', d: 'Such as NETFLIX, DISNEY+ and HBO MAX. Usually English', v: onOff(f.showUnlabelled !== false), act: function () { f.showUnlabelled = f.showUnlabelled === false; applyFilter(); } },
        { l: 'Refresh channels, films and series', d: S.raw.live ? 'Last updated ' + ago(S.raw.live.cachedAt) : '', v: S.refreshing ? 'Updating…' : 'Refresh', act: function () { refreshAll(true); } },
        { l: 'Update TV guide', d: 'Used by Match Finder. Refreshes itself every 6 hours', v: 'Update', act: function () { toast('Updating TV guide…'); fetch('/guide/refresh').then(function (r) { return r.json(); }).then(function (j) { toast(j.error ? (j.error.message || 'Failed') : 'TV guide updated'); S.teamMatches = null; }); } },
        { l: 'Reset hidden and shown channels', d: Object.keys(S.lib.overrides).length + ' changes made by you', v: 'Reset', act: function () { S.lib.overrides = {}; S.lib.overridesAt = Date.now(); saveLib(); rebuildAll(); toast('Reset'); } },
      ] },
      { t: 'Recommendations and history', ic: 'star', items: [
        { l: 'Recommended for you', d: 'Suggests films and series from what this profile watches and rates' + (hasTmdb() ? '. Looks titles up on TMDB' : ''), v: onOff(set.recs !== false), act: function () { set.recs = set.recs === false; saveSettings(); S.recs = null; planRecs(50); } },
        { l: 'Clear my ratings', d: rated ? rated + ' title' + (rated === 1 ? '' : 's') + ' rated' : 'Rate a film or series from its page', v: rated ? 'Clear' : '', act: function () { if (!rated) return; twice('ratings', 'Press OK again to clear your ratings', function () { Recs.clearRatings(S.lib); S.recs = null; saveLib(); toast('Ratings cleared'); }); } },
        { l: 'Clear watch history', d: S.lib.history.length + ' items', v: S.lib.history.length ? 'Clear' : '', act: function () { if (!S.lib.history.length) return; twice('history', 'Press OK again to clear your history', function () { S.lib.removed = S.lib.removed || {}; S.lib.history.forEach(function (r) { S.lib.removed['h|' + r.kind + '|' + r.id] = Date.now(); }); S.lib.history = []; S.lib.lastEpisodeBySeries = {}; S.recs = null; saveLib(); toast('History cleared'); }); } },
      ] },
      { t: 'Accessibility', ic: 'eye', items: [
        { l: 'Text and screen size', d: 'Compact, Standard, Large or Binoculars (extra large)', v: sizeOf(set.size).label, act: function () { var ids = SIZES.map(function (x) { return x.id; }); set.size = ids[(ids.indexOf(sizeOf(set.size).id) + 1) % ids.length]; saveSettings(); applyTheme(); renderRail(); } },
        { l: 'Colours', d: 'Dark, light or greyscale', v: { dark: 'Dark', light: 'Light', grey: 'Greyscale' }[set.theme || 'dark'], act: function () { var order = ['dark', 'light', 'grey']; set.theme = order[(order.indexOf(set.theme || 'dark') + 1) % 3]; saveSettings(); applyTheme(); } },
        { l: 'Bold text', d: 'Heavier, brighter writing that’s easier to read from the sofa', v: onOff(set.bold), act: function () { set.bold = !set.bold; saveSettings(); applyTheme(); } },
        { l: 'Reduce movement', d: 'Turns off sliding and zooming', v: onOff(set.calm), act: function () { set.calm = !set.calm; saveSettings(); applyTheme(); } },
      ] },
      { t: 'Profiles and devices', ic: 'users', items: [
        { l: 'Profiles', d: S.profiles.list.map(function (x) { return x.name; }).join(', ') + '. Each has its own favourites, history and recommendations', v: 'Manage', act: function () { whoIsWatching(true); } },
        { l: 'Ask who’s watching at start', d: 'Only when there’s more than one profile', v: onOff(S.profiles.ask !== false), act: function () { S.profiles.ask = S.profiles.ask === false; saveProfiles(); } },
        { l: 'Sync devices', d: !C.Sync.configured() ? 'Not available in this version' : S.sync2.space ? (S.sync2.error ? S.sync2.error : S.sync2.last ? 'Synced ' + agoText(S.sync2.last) + '. Favourites, history and teams match your other devices' : 'On') : 'Keeps favourites, history and teams the same on all your devices', v: S.sync2.space ? 'On' : 'Set up', plain: true, act: openSync },
      ] },
      { t: 'Updates and about', ic: 'info', items: [
        { l: 'Check for updates', d: S.upd && S.upd.available ? 'Version ' + S.upd.latest + ' is ready to install' : 'You have version ' + (A ? A.version() : '') + '. New versions install from here, no Downloader needed', v: S.upd && S.upd.busy ? S.upd.busy : S.upd && S.upd.available ? 'Update' : 'Check', act: function () { if (S.upd && S.upd.available) setTimeout(offerUpdate, 0); else setTimeout(function () { checkUpdate(true); }, 0); } },
        { l: 'About Halo Play', d: 'A media player only. No channels, films or series are included', v: A ? A.version() : '' },
      ].concat(hasTmdb() ? [{ l: 'Film and series suggestions', d: 'This product uses the TMDB API but is not endorsed or certified by TMDB. themoviedb.org', v: 'TMDB', tmdb: true }] : []) },
    ];
    var items = [], starts = [];
    groups.forEach(function (g, gi) { starts.push(items.length); g.items.forEach(function (it) { it.g = gi; items.push(it); }); });
    var wrap = document.createElement('div'); wrap.className = 'setwrap'; s.appendChild(wrap);
    var value = function (it) { return it.v === 'On' && !it.plain ? '<span class="sw on"><i></i></span><em>On</em>' : it.v === 'Off' && !it.plain ? '<span class="sw"><i></i></span><em>Off</em>' : it.tmdb ? '<img class="tmdb" alt="TMDB" src="' + TMDB_LOGO + '" onerror="this.outerHTML=\'TMDB\'">' : esc(it.v); };
    wrap.innerHTML = '<div class="setnav">' + groups.map(function (g) { return '<div class="sn f">' + icon(g.ic) + '<span>' + esc(g.t) + '</span></div>'; }).join('') + '</div><div class="setlist">' +
      groups.map(function (g) { return '<section><h2>' + esc(g.t) + '</h2><div class="sbox">' + g.items.map(function (it) {
        return '<div class="setting f' + (it.act ? '' : ' info') + '"' + (it.k ? ' data-k="' + it.k + '"' : '') + '><div class="l"><b>' + esc(it.l) + '</b>' + (it.d || it.k ? '<small>' + esc(it.d) + '</small>' : '') + '</div><div class="v">' + value(it) + '</div></div>';
      }).join('') + '</div></section>'; }).join('') + '</div>';
    patchSettingsRows();
    var list = wrap.querySelector('.setlist'), els = [].slice.call(list.querySelectorAll('.setting')), navs = [].slice.call(wrap.querySelectorAll('.sn'));
    function mark(g) { navs.forEach(function (e, k) { e.classList.toggle('sel', k === g); }); }
    listZone('settings', els, { index: Z.settings ? Z.settings.index : 0, exits: { left: function () { if (sizeOf(S.settings.size).id === 'binoculars') return 'rail'; Z.setnav.index = items[Z.settings.index].g; return 'setnav'; } },
      scroll: function (e) { var top = e.offsetTop; list.scrollTop = Math.max(0, top - list.clientHeight * 0.42); mark(items[els.indexOf(e)].g); },
      ok: function (i) { var it = items[i]; if (it.act) { it.act(); if (S.section === 'settings' && !S.serversOpen && !S.syncOpen && !S.whoOpen && !S.loginOpen) { render(); focusZone('settings', i); } } } });
    var into = function (g) { return function () { var g2 = Z.setnav.index; if (items[Z.settings.index].g !== g2) Z.settings.index = starts[g2]; return 'settings'; }; };
    listZone('setnav', navs, { exits: { left: 'rail', right: into() }, ok: function () { focusZone(into()()); },
      onFocus: function (g) { mark(g); var h = els[starts[g]].parentNode.parentNode; list.scrollTop = Math.max(0, h.offsetTop); } });
    mark(items[Math.min(Z.settings.index, items.length - 1)].g);
    S.contentZone = 'settings';
  }
  var TMDB_LOGO = 'https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg';
  /** Things that can't be undone need a second press. */
  function twice(what, msg, run) { if (S.armed === what) { S.armed = null; run(); return; } S.armed = what; toast(msg); setTimeout(function () { if (S.armed === what) S.armed = null; }, 3500); }
  function applyFilter() { saveSettings(); rebuildAll(); renderRail(); toast('Filter updated'); }
  function signOut() {
    if (!confirmSignOut) { confirmSignOut = true; toast('Press OK again to sign out'); setTimeout(function () { confirmSignOut = false; }, 3000); return; }
    if (A) A.signOut();
    localStorage.removeItem('account');
    S.raw = { live: null, movie: null, series: null }; rebuildAll(); S.account = null; S.teamMatches = null; S.epgIndex = null;
    $('#app').classList.add('hidden');
    showLogin();
  }
  var confirmSignOut = false;

  // ───────────── Login ─────────────
  function showLogin(err) {
    S.loginOpen = true;
    resetZones(); delete Z.rail;
    var el = $('#login');
    el.classList.remove('hidden');
    el.innerHTML = '<div class="login-card"><div class="login-brand"><div class="logo-mark">' + LOGO + '</div><b>IPTV PLAYER</b></div><h1>Sign in</h1><div class="sub">Enter the details from your IPTV provider (Xtream Codes).</div>' +
      '<div class="field f"><label>Server URL</label><input id="lserver" placeholder="http://provider.example:8080" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<div class="field f"><label>Username</label><input id="luser" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<div class="field f"><label>Password</label><input id="lpass" type="password"></div>' +
      '<div id="lerr"></div><div><div class="btn primary f" style="width:100%;justify-content:center">Sign in</div></div>' +
      '<div class="note">Select a box and press OK to type. IPTV Player is a player only — it doesn\'t provide any channels. Your password is stored encrypted on this device.</div></div>';
    if (err) $('#lerr').innerHTML = '<div class="err"><b>' + esc(err.message) + '</b>' + esc(err.hint || '') + '</div>';
    var els = [].slice.call(el.querySelectorAll('.f'));
    var inputs = [$('#lserver'), $('#luser'), $('#lpass')];
    inputs.forEach(function (inp, i) { inp.onEnterKey = function () { if (i === 2) submit(); }; });
    listZone('login', els, { ok: function (i) { if (i < 3) inputs[i].focus(); else submit(); } });
    focusZone('login', 0);
    function submit() {
      var server = inputs[0].value.trim(), user = inputs[1].value.trim(), pass = inputs[2].value;
      if (!server || !user || !pass) { $('#lerr').innerHTML = '<div class="err"><b>Please fill in all three boxes.</b></div>'; return; }
      els[3].textContent = 'Signing in…';
      nativeCall('connect', server, user, pass).then(function (r) {
        if (r.error) { els[3].textContent = 'Sign in'; $('#lerr').innerHTML = '<div class="err"><b>' + esc(r.error.message) + '</b>' + esc(r.error.hint || '') + '</div>'; return; }
        S.account = r.account; save('account', r.account, 0);
        if (r.changed) { S.lib.overrides = {}; S.seriesCache = {}; localStorage.removeItem('seriesCache'); }
        loadKind('live').catch(function () {});
        pickSize(el, function () { el.classList.add('hidden'); el.innerHTML = ''; S.loginOpen = false; startApp(true); });
      });
    }
  }

  var BUFFERS = [
    { id: 'fast', label: 'Fast start', d: 'Channels open quickest. Best on a fast, wired connection.' },
    { id: 'balanced', label: 'Balanced', d: 'Recommended. Holds a few seconds in hand before playing.' },
    { id: 'max', label: 'Maximum', d: 'Fewest stutters: waits longer to start and keeps more in hand. Best on busy Wi-Fi.' },
  ];
  function bufIdx() { var i = BUFFERS.map(function (b) { return b.id; }).indexOf(S.settings.buffer); return i < 0 ? 1 : i; }

  function runSpeedTest() {
    if (!A || !A.speedTest) { toast('Speed test needs the Fire TV app'); return; }
    if (S.speedBusy) return;
    var movies = (S.raw.movie && S.raw.movie.items) || [];
    var film = movies.filter(function (m) { return m.ext; })[0];
    var live = ((S.raw.live && S.raw.live.items) || [])[0];
    if (!film && !live) { toast('Load your channels first'); return; }
    S.speedBusy = true; S.speed = { v: 'Testing…', d: 'Downloading from your provider for about 10 seconds' };
    if (S.section === 'settings') { var i0 = Z.settings && Z.settings.index; render(); focusZone('settings', i0); }
    nativeCall('speedTest', film ? 'movie' : 'live', String(film ? film.id : live.id), film ? film.ext : '').then(function (r) {
      S.speedBusy = false;
      if (!r || r.error) { S.speed = { v: 'Failed', d: (r && r.error && r.error.message) || 'Couldn’t reach your provider. Try again.' }; }
      else {
        var m = r.mbps, v = (m >= 10 ? Math.round(m) : m.toFixed(1)) + ' Mbps', d;
        if (r.kind !== 'movie') d = 'Measured on a live channel, so this is only that channel’s bitrate. Load Movies and test again for a true figure.';
        else if (m < 8) d = 'Too slow for smooth HD. Buffering is likely from your connection: try an Ethernet adapter, 5 GHz Wi-Fi, or move the router closer. Set Buffering protection to Maximum.';
        else if (m < 20) d = 'OK for HD, tight for 4K or busy evenings. Buffering protection: Maximum will help.';
        else d = 'Plenty for HD and 4K. Any buffering is most likely your provider’s server, especially at busy times.';
        S.speed = { v: v, d: d };
        if (r.kind === 'movie') { S.settings.mbps = Math.round(m * 10) / 10; saveSettings(); applyPicture(); }
      }
      if (S.section === 'settings') { var i = Z.settings && Z.settings.index; render(); focusZone('settings', i); }
    });
  }

  function agoText(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }

  /** Sync devices: join with a code from the Mac, start a new sync, show a code for another device, or turn off. */
  function openSync() {
    if (!C.Sync.configured()) { toast('Sync isn’t available in this version'); return; }
    var el = $('#login'), back = Z.settings ? Z.settings.index : 0, msg = '', code = null, busy = false;
    S.syncOpen = true; el.classList.remove('hidden');
    function close() { S.syncOpen = false; S.syncPanel = null; el.classList.add('hidden'); el.innerHTML = ''; delete Z.sync; render(); focusZone('settings', back); }
    S.backStack.push(close);
    function client() { return new C.Sync.Client(C.Sync.CONFIG, syncFetch); }
    function paint(fi) {
      var st = S.sync2, on = !!st.space, html = '<div class="login-card srv-card"><div class="login-brand"><div class="logo-mark">' + LOGO + '</div><b>SYNC DEVICES</b></div>';
      var acts = [];
      if (!on) {
        html += '<div class="sub">Keep favourites, Continue Watching and your teams the same on this Firestick and your Mac. On the Mac, open Settings → Sync devices and choose Show a code, then type it here.</div>' +
          '<div class="field f"><label>Code from your Mac</label><input id="synccode" placeholder="K7Q2-9XMB" maxlength="9" autocapitalize="characters" autocorrect="off" spellcheck="false"></div>';
        acts = ['input', 'join', 'start', 'done'];
        html += '<div id="srverr">' + msg + '</div><div class="sync-btns"><div class="btn primary f">' + (busy === 'join' ? 'Joining…' : 'Join with this code') + '</div>' +
          '<div class="btn f">' + (busy === 'start' ? 'Starting…' : 'Start a new sync on this Firestick') + '</div><div class="btn f">Done</div></div>';
      } else {
        html += '<div class="sub">' + (st.error ? esc(st.error) : st.busy ? 'Syncing…' : st.last ? 'Last synced ' + agoText(st.last) + '.' : 'Not synced yet.') + ' Your IPTV login and password are never synced.</div>' +
          (code ? '<div class="sub" style="margin-top:1rem">On the other device, choose Join and enter this code (works for 15 minutes):</div><div style="font-size:4.4rem;font-weight:800;letter-spacing:.6rem;color:var(--accent);margin:.6rem 0 1rem">' + esc(C.Sync.formatCode(code)) + '</div>' : '') +
          '<div id="srverr">' + msg + '</div><div class="sync-btns">' +
          '<div class="btn primary f">Sync now</div><div class="btn f">' + (busy === 'code' ? 'Making a code…' : 'Show a code for another device') + '</div>' +
          '<div class="btn f">Turn off sync on this Firestick</div><div class="btn f">Done</div></div>';
        acts = ['now', 'code', 'off', 'done'];
      }
      el.innerHTML = html + '</div>';
      var els = [].slice.call(el.querySelectorAll('.f')), inp = $('#synccode');
      if (inp) inp.onEnterKey = join;
      listZone('sync', els, { index: Math.min(fi || 0, els.length - 1), ok: function (i) {
        var a = acts[i];
        if (a === 'input') inp.focus(); else if (a === 'join') join(); else if (a === 'start') start(); else if (a === 'done') close();
        else if (a === 'now') { syncNow(true); paint(i); }
        else if (a === 'code') makeCode();
        else if (a === 'off') { S.sync2 = { space: null, last: 0 }; localStorage.setItem('sync', JSON.stringify(S.sync2)); code = null; msg = ''; toast('Sync turned off on this Firestick'); paint(0); }
      } });
      focusZone('sync', Math.min(fi || 0, els.length - 1));
    }
    function join() {
      var v = ($('#synccode') || {}).value || ''; if (busy) return;
      if (C.Sync.cleanCode(v).length !== 8) { msg = '<div class="err"><b>Codes have 8 letters and numbers, like K7Q2-9XMB.</b></div>'; paint(0); return; }
      busy = 'join'; msg = ''; paint(1);
      client().redeemCode(v).then(function (space) {
        busy = false;
        if (!space) { msg = '<div class="err"><b>That code is wrong or has expired.</b>Make a new one on your Mac.</div>'; paint(0); return; }
        S.sync2 = { space: space, last: 0 }; localStorage.setItem('sync', JSON.stringify(S.sync2));
        return syncNow(true).then(function () { toast('Synced with your Mac'); paint(0); });
      }, function (e) { busy = false; msg = '<div class="err"><b>Couldn’t reach the sync service.</b>' + esc((e && e.message) || '') + '</div>'; paint(1); });
    }
    function start() {
      if (busy) return; busy = 'start'; paint(2);
      S.sync2 = { space: C.Sync.newSpace(), last: 0 }; localStorage.setItem('sync', JSON.stringify(S.sync2));
      syncNow(true).then(function () { busy = false; paint(1); makeCode(); });
    }
    function makeCode() {
      if (busy) return; busy = 'code'; paint(1);
      client().createCode(S.sync2.space).then(function (c) { busy = false; code = c; msg = ''; paint(1); }, function (e) { busy = false; msg = '<div class="err"><b>Couldn’t make a code.</b>' + esc((e && e.message) || '') + '</div>'; paint(1); });
    }
    S.syncPanel = function () { if (S.syncOpen && !busy) paint(Z.sync ? Z.sync.index : 0); };
    paint(0);
  }

  /** Fresh account (connections in use) and server list for Settings, at most every 30 seconds. */
  function refreshSettingsInfo() {
    if (!A || !A.servers || (S.infoAt && Date.now() - S.infoAt < 30000)) return;
    S.infoAt = Date.now();
    Promise.all([nativeCall('account'), nativeCall('servers')]).then(function (r) {
      if (r[0] && r[0].account) { S.account = r[0].account; save('account', r[0].account, 0); }
      if (r[1] && r[1].servers) S.servers = r[1].servers;
      if (S.section === 'settings' && !S.serversOpen) patchSettingsRows();
    });
  }

  /** Updates the Account and Server rows in place, so focus doesn't jump while you're moving through Settings. */
  function patchSettingsRows() {
    var acc = S.account || {}, conn = A && A.connection() ? JSON.parse(A.connection()) : null, nb = S.servers ? S.servers.length - 1 : 0;
    var put = function (k, d, v) { var row = document.querySelector('.setting[data-k="' + k + '"]'); if (!row) return; row.querySelector('small').textContent = d; row.querySelector('.v').textContent = v; };
    var until = acc.expiresAt ? 'Runs until ' + new Date(acc.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    put('account', [until, acc.maxConnections ? (acc.activeConnections || 0) + ' of ' + acc.maxConnections + ' connection' + (acc.maxConnections === 1 ? '' : 's') + ' in use' : ''].filter(Boolean).join('  ·  ') || (conn ? conn.username : ''), acc.status || '');
    put('servers', nb > 0 ? 'Switches to a backup by itself if your main address fails' : 'The app switches to a backup if your main address is slow or down', nb > 0 ? nb + ' backup' + (nb === 1 ? '' : 's') : 'Add');
  }

  // ───────────── Profiles ("Who's watching?") ─────────────
  function pav(x, big) { return '<span class="pav' + (big ? ' big' : '') + '" style="background:' + esc(x.color || '#C70000') + '">' + esc(C.Profiles.initial(x)) + '</span>'; }
  function switchProfile(id) {
    if (id === S.profiles.currentId) return;
    try { localStorage.setItem(libKey(), JSON.stringify(S.lib)); } catch (e) {}
    S.profiles.currentId = id; saveProfiles();
    S.lib = C.Library.normalize(loadJSON(libKey(), null));
    SHARED_PREFS.forEach(function (k) { var p = S.lib.prefs && S.lib.prefs[k]; if (p) S.settings[k] = p.v; });
    save('settings', S.settings, 200); applyTheme();
    S.teamMatches = null; if (typeof rebuildAll === 'function') rebuildAll();
    toast('Switched to ' + C.Profiles.current(S.profiles).name);
    scheduleSync(300);
  }
  /** Full-screen profile picker. manage = edit mode (OK opens a profile's settings). */
  function whoIsWatching(manage) {
    var el = $('#login'), backZone = cur, backIdx = Z[cur] && Z[cur].index;
    S.whoOpen = true; el.classList.remove('hidden');
    var pinFor = null, pinMsg = '';
    function close(switched) {
      S.whoOpen = false; el.classList.add('hidden'); el.innerHTML = ''; delete Z.who; delete Z.whob;
      renderRail(); render();
      if (switched) { focusZone(S.contentZone) || focusZone('rail'); } else { focusZone(backZone, backIdx) || focusZone(S.contentZone) || focusZone('rail'); }
    }
    var onBack = function () { if (pinFor) { pinFor = null; paint(0); S.backStack.push(onBack); return; } close(false); };
    S.backStack.push(onBack);
    function paint(fi) {
      var list = S.profiles.list;
      if (pinFor) {
        el.innerHTML = '<div class="login-card who-card"><div class="who-grid">' + '<div class="who-p">' + pav(pinFor, true) + '<b>' + esc(pinFor.name) + '</b></div></div>' +
          '<h1 style="text-align:center">Enter PIN</h1><div class="field f"><label>PIN</label><input id="wpin" type="password" inputmode="numeric" maxlength="8"></div><div id="werr">' + pinMsg + '</div>' +
          '<div style="display:flex;gap:1.2rem"><div class="btn primary f" style="flex:1;justify-content:center">Open profile</div><div class="btn f" style="flex:1;justify-content:center">Cancel</div></div></div>';
        var els = [].slice.call(el.querySelectorAll('.f')), inp = $('#wpin');
        var tryPin = function () { if (C.Profiles.checkPin(pinFor, inp.value)) { var id = pinFor.id; pinFor = null; switchProfile(id); S.backStack.pop(); close(true); } else { pinMsg = '<div class="err"><b>That PIN isn\'t right.</b></div>'; paint(0); } };
        inp.onEnterKey = tryPin;
        listZone('who', els, { ok: function (i) { if (i === 0) inp.focus(); else if (i === 1) tryPin(); else { pinFor = null; pinMsg = ''; paint(0); } } });
        focusZone('who', 0); return;
      }
      el.innerHTML = '<div class="who-wrap"><div class="logo-mark" style="margin:0 auto 2.4rem">' + LOGO + '</div><h1>' + (manage ? 'Manage profiles' : 'Who\'s watching?') + '</h1>' +
        '<div class="who-grid">' + list.map(function (x) { return '<div class="who-p f' + (manage ? ' edit' : '') + '">' + pav(x, true) + (manage ? '<span class="who-edit">✎</span>' : '') + '<b>' + esc(x.name) + '</b>' + (x.pin ? '<small>🔒 PIN</small>' : '<small>&nbsp;</small>') + '</div>'; }).join('') +
        (list.length < 8 ? '<div class="who-p f add"><span class="pav big add">+</span><b>Add profile</b><small>&nbsp;</small></div>' : '') + '</div>' +
        '<div class="who-actions"><div class="btn f">' + (manage ? 'Done' : 'Manage profiles') + '</div></div></div>';
      var els = [].slice.call(el.querySelectorAll('.f')), n = list.length, hasAdd = n < 8;
      var tiles = els.slice(0, n + (hasAdd ? 1 : 0)), btn = els[els.length - 1];
      listZone('who', tiles, { horizontal: true, index: Math.min(fi || 0, tiles.length - 1), exits: { down: 'whob' }, ok: function (i) {
        if (i === n) { editProfile(null); return; }
        var x = list[i];
        if (manage) { editProfile(x); return; }
        if (x.pin) { pinFor = x; pinMsg = ''; paint(0); return; }
        switchProfile(x.id); S.backStack.pop(); close(true);
      } });
      listZone('whob', [btn], { exits: { up: 'who' }, ok: function () { manage = !manage; paint(0); } });
      focusZone('who', fi || Math.max(0, list.findIndex(function (x) { return x.id === S.profiles.currentId; })));
    }
    /** Add (x = null) or edit a profile on the TV: name, colour, picture, PIN, delete. */
    function editProfile(x) {
      var isNew = !x, st = { name: x ? x.name : '', color: x ? x.color : C.Profiles.COLORS[S.profiles.list.length % C.Profiles.COLORS.length], emoji: x ? x.emoji || '' : '', pinOff: false }, armed = false, msg = '';
      var EM = [''].concat(C.Profiles.EMOJI);
      function draw(fi) {
        var prev = { name: st.name || '?', color: st.color, emoji: st.emoji };
        el.innerHTML = '<div class="login-card who-card"><div style="display:flex;align-items:center;gap:2rem">' + pav(prev, true) + '<h1>' + (isNew ? 'Add a profile' : 'Edit profile') + '</h1></div>' +
          '<div class="field f"><label>Name</label><input id="wname" maxlength="20" value="' + esc(st.name) + '"></div>' +
          '<div class="setting f"><div class="l"><b>Colour</b><small>OK to change</small></div><div class="v"><span class="pav" style="background:' + st.color + ';width:3.2rem;height:3.2rem"></span></div></div>' +
          '<div class="setting f"><div class="l"><b>Picture</b><small>OK to change</small></div><div class="v" style="font-size:2.6rem">' + (st.emoji || 'Initial') + '</div></div>' +
          (x && x.pin && !st.pinOff ? '<div class="setting f"><div class="l"><b>PIN lock is on</b><small>OK to remove</small></div><div class="v">Remove</div></div>'
            : '<div class="field f"><label>PIN lock (optional, 4–8 digits)</label><input id="wpin1" type="password" inputmode="numeric" maxlength="8"></div>') +
          '<div id="werr">' + msg + '</div><div style="display:flex;gap:1.2rem"><div class="btn primary f" style="flex:1;justify-content:center">' + (isNew ? 'Add profile' : 'Save') + '</div>' +
          (!isNew && S.profiles.list.length > 1 ? '<div class="btn f" style="flex:1;justify-content:center">' + (armed ? 'Press OK again to delete' : 'Delete profile') + '</div>' : '') +
          '<div class="btn f" style="flex:1;justify-content:center">Cancel</div></div></div>';
        var els = [].slice.call(el.querySelectorAll('.f')), name = $('#wname'), p1 = $('#wpin1');
        name.oninput = function () { st.name = name.value; };
        listZone('who', els, { index: fi || 0, ok: function (i) {
          st.name = name.value;
          if (i === 0) { name.focus(); return; }
          if (i === 1) { var c = C.Profiles.COLORS; st.color = c[(c.indexOf(st.color) + 1) % c.length]; draw(1); return; }
          if (i === 2) { st.emoji = EM[(EM.indexOf(st.emoji) + 1) % EM.length]; draw(2); return; }
          if (i === 3) { if (p1) p1.focus(); else { st.pinOff = true; draw(3); } return; }
          var b = els[i].textContent;
          if (/Cancel/.test(b)) { paint(0); return; }
          if (/delete/i.test(b)) {
            if (!armed) { armed = true; draw(i); return; }
            var wasCur = x.id === S.profiles.currentId;
            C.Profiles.remove(S.profiles, x.id); saveProfiles(); localStorage.removeItem(C.Profiles.libKey(x.id));
            if (wasCur) { S.lib = C.Library.normalize(loadJSON(libKey(), null)); rebuildAll(); }
            scheduleSync(300); toast('Profile deleted'); paint(0); return;
          }
          var nm = String(st.name || '').trim(); if (!nm) { msg = '<div class="err"><b>Please type a name.</b></div>'; draw(0); return; }
          var pin = p1 && p1.value;
          if (pin && !/^\d{4,8}$/.test(pin)) { msg = '<div class="err"><b>PIN must be 4–8 digits.</b></div>'; draw(3); return; }
          var fields = { name: nm, color: st.color, emoji: st.emoji };
          if (pin) fields.pin = C.Profiles.hashPin(pin); else if (st.pinOff) fields.pin = null;
          if (isNew) { var nx = C.Profiles.add(S.profiles, nm, st.color, st.emoji); if (fields.pin) C.Profiles.update(S.profiles, nx.id, { pin: fields.pin }); }
          else C.Profiles.update(S.profiles, x.id, fields);
          saveProfiles(); scheduleSync(300); toast(isNew ? 'Profile added' : 'Saved'); paint(0);
        } });
        focusZone('who', fi || 0);
      }
      draw(0);
    }
    paint(0);
  }

  /** Server addresses: the main one plus up to 3 backups; times them and switches to the fastest on request. */
  /**
   * Change the server address, username or password without signing out. The provider has to accept the new details
   * before anything is replaced, so a typo never locks you out.
   */
  function openLogin() {
    if (!A || !A.changeLogin) { toast('Needs the Fire TV app'); return; }
    var conn = A.connection() ? JSON.parse(A.connection()) : { server: '', username: '' };
    var el = $('#login'), back = Z.settings ? Z.settings.index : 0, busy = false, open = true;
    S.serversOpen = true; el.classList.remove('hidden');
    el.innerHTML = '<div class="login-card clogin"><h1>Change your login</h1><div id="cerr"></div><div class="sub">Change only what’s different. Your current login keeps working until the new one is accepted.</div>' +
      '<div class="field f"><label>Server address</label><input id="cserver" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<div class="field f"><label>Username</label><input id="cuser" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<div class="field f"><label>Password</label><input id="cpass" type="password" placeholder="Leave empty to keep the same one" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<div class="setting f"><div class="l"><b>Show password as I type</b></div><div class="v"></div></div>' +
      '<div class="cbtns"><div class="btn primary f">Save</div><div class="btn f">Cancel</div></div></div>';
    var ins = [$('#cserver'), $('#cuser'), $('#cpass')], els = [].slice.call(el.querySelectorAll('.f')), top = els.slice(0, 4), btns = els.slice(4), err = $('#cerr'), show = false;
    ins[0].value = conn.server; ins[1].value = conn.username;
    var sw = function () { top[3].querySelector('.v').innerHTML = '<span class="sw' + (show ? ' on' : '') + '"><i></i></span><em>' + (show ? 'On' : 'Off') + '</em>'; ins[2].type = show ? 'text' : 'password'; }; sw();
    ins[1].addEventListener('input', function () { ins[2].placeholder = ins[1].value.trim() === conn.username ? 'Leave empty to keep the same one' : 'Password for this username'; });
    function close() { open = false; S.serversOpen = false; el.classList.add('hidden'); el.innerHTML = ''; delete Z.clog; delete Z.cbtn; S.infoAt = 0; render(); focusZone('settings', back); }
    function leave() { if (S.backStack[S.backStack.length - 1] === close) S.backStack.pop(); close(); }
    S.backStack.push(close);
    listZone('clog', top, { exits: { down: 'cbtn' }, ok: function (i) { if (busy) return; if (i < 3) ins[i].focus(); else { show = !show; sw(); } } });
    listZone('cbtn', btns, { horizontal: true, exits: { up: 'clog' }, ok: function (i) { if (i === 1) leave(); else submit(); } });
    focusZone('clog', 0);
    function fail(t, h) { $('.sub', el).classList.add('hidden'); err.innerHTML = '<div class="err"><b>' + esc(t) + '</b>' + esc(h || '') + '</div>'; }
    function submit() {
      if (busy) return;
      var server = ins[0].value.trim(), user = ins[1].value.trim(), pass = ins[2].value;
      if (!server || !user) { fail('Fill in the server address and username.'); return; }
      if (!pass && user !== conn.username) { fail('Enter the password for this username.'); return; }
      if (!pass && server === conn.server) { leave(); toast('Nothing was changed'); return; }
      busy = true; err.innerHTML = ''; btns[0].textContent = 'Checking…';
      nativeCall('changeLogin', server, user, pass).then(function (r) {
        busy = false;
        if (r.error) { if (open) { btns[0].textContent = 'Save'; fail(r.error.message, (r.error.hint ? r.error.hint + ' ' : '') + 'Your current login hasn’t changed.'); } else toast('Login not changed: ' + r.error.message); return; }
        S.account = r.account; save('account', r.account, 0); S.servers = null;
        if (!r.sameUser) S.lib.overrides = {};
        if (r.changed) { S.seriesCache = {}; localStorage.removeItem('seriesCache'); S.vodInfo = {}; S.feedHealth = {}; save('feedHealth', {}, 0); S.recs = null; saveLib(); }
        if (open) leave();
        if (r.changed) { S.refreshing = false; refreshAll(true); toast('Login saved. Loading your channels…'); } else toast('Login saved');
      });
    }
  }

  function openServers() {
    if (!A || !A.servers) { toast('Needs the Fire TV app'); return; }
    var el = $('#login'), back = Z.settings ? Z.settings.index : 0, armed = -1, busy = false, msg = '';
    S.serversOpen = true; el.classList.remove('hidden');
    function close() { S.serversOpen = false; el.classList.add('hidden'); el.innerHTML = ''; delete Z.srv; S.infoAt = 0; render(); focusZone('settings', back); }
    S.backStack.push(close);
    function backups() { return (S.servers || []).filter(function (x) { return !x.main; }); }
    function paint(focusIdx) {
      var list = S.servers || [];
      el.innerHTML = '<div class="login-card srv-card"><h1>Server addresses</h1>' +
        '<div class="sub">Providers often give two or three addresses for the same login. Add the spares here: if one is slow or down, the app moves to the next by itself.</div>' +
        list.map(function (x, i) {
          var t = x.ms != null ? x.ms + ' ms' : (x.ms === null ? 'Not responding' : '');
          return '<div class="setting f"><div class="l"><b>' + esc(x.url) + '</b><small>' + (x.main ? 'Main address' : 'Backup') + (t ? '  ·  ' + t : '') +
            (!x.main ? (armed === i ? '  ·  Press OK again to remove' : '  ·  OK to remove') : '') + '</small></div><div class="v">' + (x.active ? 'In use' : '') + '</div></div>';
        }).join('') +
        (backups().length < 3 ? '<div class="field f"><label>Add backup</label><input id="srvnew" placeholder="http://backup.example:8080" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' : '') +
        '<div id="srverr">' + msg + '</div>' +
        '<div style="display:flex;gap:1.2rem"><div class="btn primary f" style="flex:1;justify-content:center">' + (busy === 'rank' ? 'Testing…' : 'Find the fastest') + '</div><div class="btn f" style="flex:1;justify-content:center">Done</div></div></div>';
      var els = [].slice.call(el.querySelectorAll('.f'));
      var inp = $('#srvnew'), nRows = list.length, hasInput = !!inp;
      if (inp) inp.onEnterKey = add;
      listZone('srv', els, { index: Math.min(focusIdx || 0, els.length - 1), ok: function (i) {
        if (i < nRows) {
          var x = list[i]; if (x.main) return;
          if (armed !== i) { armed = i; paint(i); return; }
          armed = -1; nativeCall('removeServer', x.url).then(function (r) { S.servers = r.servers; msg = ''; paint(Math.max(0, i - 1)); toast('Backup removed'); });
          return;
        }
        if (hasInput && i === nRows) { inp.focus(); return; }
        var b = i - nRows - (hasInput ? 1 : 0);
        if (b === 0) rank(); else close();
      } });
      focusZone('srv', Math.min(focusIdx || 0, els.length - 1));
    }
    function add() {
      var v = ($('#srvnew') || {}).value; v = (v || '').trim(); if (!v || busy) return;
      busy = 'add'; msg = '<div class="note">Checking ' + esc(v) + '…</div>'; paint((S.servers || []).length);
      nativeCall('addServer', v).then(function (r) {
        busy = false;
        if (r.error) { msg = '<div class="err"><b>' + esc(r.error.message) + '</b>' + esc(r.error.hint || '') + '</div>'; paint((S.servers || []).length); return; }
        S.servers = r.servers; msg = ''; toast('Backup added'); paint((S.servers || []).length);
      });
    }
    function rank() {
      if (busy) return; var idx = Z.srv ? Z.srv.index : 0; busy = 'rank'; paint(idx);
      nativeCall('rankServers').then(function (r) {
        busy = false; S.servers = r.servers || S.servers;
        var act = (S.servers || []).filter(function (x) { return x.active; })[0];
        msg = act ? '<div class="note">Now using ' + esc(act.url) + '</div>' : '<div class="err"><b>None of the addresses responded.</b>Check your internet connection.</div>';
        paint(idx);
      });
    }
    nativeCall('servers').then(function (r) { S.servers = r.servers; paint(0); });
  }

  /** Asked once you sign in: how big should everything be? Moving between choices previews them live. */
  function pickSize(el, done) {
    var cur = SIZES.map(function (x) { return x.id; }).indexOf(sizeOf(S.settings.size).id);
    el.innerHTML = '<div class="login-card size-card"><div class="login-brand"><div class="logo-mark">' + LOGO + '</div><b>IPTV PLAYER</b></div>' +
      '<h1>How big do you want things?</h1><div class="sub">Move left and right to preview, then press OK. You can change this any time in Settings.</div>' +
      '<div class="size-pick">' + SIZES.map(function (x) { return '<div class="sz f"><div class="aa" style="font-size:calc(100vw / ' + x.div + ' * 2.6)">Aa</div><b>' + x.label + '</b><small>' + x.d + '</small></div>'; }).join('') + '</div></div>';
    var els = [].slice.call(el.querySelectorAll('.sz'));
    listZone('size', els, { horizontal: true, index: cur,
      onFocus: function (i) { applyTheme(SIZES[i].id); },
      ok: function (i) { S.settings.size = SIZES[i].id; saveSettings(); applyTheme(); done(); } });
    focusZone('size', cur);
  }

  // ───────────── Start-up ─────────────
  function startApp(firstRun) {
    if (firstRun) loader(true, 'Loading your channels…');
    // Live TV first: it's what you want fastest. Films and series load straight after.
    loadKind('live').then(function () {
      $('#app').classList.remove('hidden');
      renderRail();
      render();
      focusZone(S.contentZone) || focusZone('rail');
      loader(false);
      if (S.profiles.list.length > 1 && S.profiles.ask !== false) whoIsWatching(false);
      return loadKind('movie').catch(function () {}).then(function () { return loadKind('series').catch(function () {}); });
    }, function (e) {
      loader(false);
      if (e && e.code === 'invalidCredentials') { showLogin(e); return; }
      $('#app').classList.remove('hidden'); renderRail(); render(); focusZone('rail');
      toast((e && e.message) || 'Couldn\'t load your channels');
    }).then(function () {
      renderRail();
      if (S.section === 'home' && !S.inDetail && cur === 'home') { var i = Z.home.index; render(); focusZone('home', i); }
      if (A && A.warmGuide) A.warmGuide();
      if (!S.updTimer) { setTimeout(checkUpdate, 6000); S.updTimer = setInterval(checkUpdate, 6 * 3600e3); }
      scheduleSync(1500);
      if (['live', 'movie', 'series'].some(stale)) setTimeout(function () { refreshAll(false); }, 4000);
      if (A) nativeCall('account').then(function (r) { if (r.account) { S.account = r.account; save('account', r.account, 0); } });
    });
  }

  function boot() {
    applyTheme();
    if (A) A.ready();
    var conn = A ? A.connection() : '';
    if (!conn) { loader(false); showLogin(); return; }
    if (!('size' in loadJSON('settings', {}))) {
      // Already signed in from an older version: ask about screen size once.
      loader(false);
      var el = $('#login'); el.classList.remove('hidden'); S.loginOpen = true;
      loadKind('live').catch(function () {});
      pickSize(el, function () { el.classList.add('hidden'); el.innerHTML = ''; S.loginOpen = false; loader(true, 'Loading…'); startApp(false); });
      return;
    }
    loader(true, 'Loading…');
    startApp(false);
  }
  boot();
})();
