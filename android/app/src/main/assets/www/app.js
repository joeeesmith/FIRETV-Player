/* IPTV Player — renderer (UI). Shared product logic lives in core/core.js (window.IPTVCore). */
(function () {
  'use strict';
  const N = window.native;
  /** iPhone/iPad build: touch layout with a tab bar, one pane at a time, and the native video player. */
  const MOBILE = N.platform === 'android';
  if (MOBILE) document.body.classList.add('mobile');
  const APP = MOBILE ? 'Halo Play' : 'IPTV Player';
  /** Settings are written for the Mac; on iPhone and iPad say the right device. */
  const devText = (h) => (MOBILE ? h.replace(/On your Firestick go to/g, 'On your other device, go to').replace(/your Firestick \(or another Mac\)/g, 'your other device').replace(/this Mac and your Firestick/g, 'all your devices')
    .replace(/your Firestick/g, 'your other device').replace(/\b(This|this|Your|your) Mac\b/g, (_m, w) => w + ' device').replace(/\bClick\b/g, 'Tap') : h);
  const C = window.IPTVCore;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ───────────────────────────── Icons ─────────────────────────────
  const P = {
    home: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    live: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
    tv: '<rect x="2" y="7" width="20" height="13" rx="2"/><path d="m17 2-5 5-5-5"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    play: '<path d="M7 4v16l13-8z"/>', pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    back: '<path d="m15 18-6-6 6-6"/>', up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    prevch: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>',
    rew: '<path d="M11 19 2 12l9-7zM22 19l-9-7 9-7z"/>', fwd: '<path d="m13 19 9-7-9-7zM2 19l9-7-9-7z"/>',
    skipb: '<path d="M19 20 9 12l10-8zM5 19V5"/>', skipf: '<path d="m5 4 10 8-10 8zM19 5v14"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    aspect: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9v-1h3M18 15v1h-3"/>',
    cc: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>',
    vol: '<path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    mute: '<path d="M11 5 6 9H2v6h4l5 4zM23 9l-6 6M17 9l6 6"/>',
    clock: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M17.9 17.9A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2M1 1l22 22"/>',
    airplay: '<path d="M5 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1"/><path d="m12 15 5 6H7z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    arrow: '<path d="M7 17 17 7M7 7h10v10"/>', warn: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>', lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>', server: '<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5z"/>', calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    ball: '<circle cx="12" cy="12" r="10"/><path d="m12 7 4.5 3.3-1.7 5.2H9.2L7.5 10.3z"/><path d="M12 2v5M16.5 10.3 21.5 9M14.8 15.5l3 4.8M9.2 15.5l-3 4.8M7.5 10.3 2.5 9"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  };
  const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${P[n] || ''}</svg>`;
  const ficon = (n) => `<svg class="i fill" viewBox="0 0 24 24">${P[n] || ''}</svg>`;

  // ───────────────────────────── State ─────────────────────────────
  const DEFAULT_SETTINGS = {
    filter: Object.assign({}, C.DEFAULT_FILTER), autoplayNext: true, autoplayCountdown: 10, liveFormat: 'ts', defaultAspect: 'auto',
    openFullscreen: false, audioLang: 'en', subtitleLang: '', subtitleSize: 100, scale: 1, autoRefreshHours: 24, epgMinutes: 60,
    pinHash: null, lockedCategories: [], lockSettings: false, teams: [],
    theme: 'dark', size: 'standard', buffer: 'balanced', guideLayout: 'genre',
  };
  const LOGO = '<svg viewBox="0 0 120 120"><rect x="6" y="6" width="108" height="108" rx="26" fill="#D71920"/><ellipse cx="60" cy="30" rx="22" ry="6" fill="none" stroke="#fff" stroke-width="4"/><path d="M48 46 L84 66 L48 86 Z" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/></svg>';
  const THEMES = [['dark', 'Dark'], ['light', 'Light'], ['grey', 'Greyscale']];
  const SIZES = [
    { id: 'compact', label: 'Compact', d: 'Fits the most on screen', zoom: 0.9 },
    { id: 'standard', label: 'Standard', d: 'Recommended', zoom: 1 },
    { id: 'large', label: 'Large', d: 'Bigger text and buttons', zoom: 1.2 },
    { id: 'binoculars', label: 'Binoculars', d: 'Extra large, easy to read from across the room', zoom: 1.45 },
  ];
  const BUFFERS = [
    ['fast', 'Fast start', 'Channels open quickest. Best on a fast, wired connection.'],
    ['balanced', 'Balanced', 'Recommended. Holds a few seconds in hand before playing.'],
    ['max', 'Maximum', 'Fewest stutters: waits longer and keeps more in hand. Best on busy Wi-Fi.'],
  ];
  const sizeOf = (id) => SIZES.find((x) => x.id === id) || SIZES[1];
  const S = {
    info: null, account: null, accountWarning: null, catalog: null,
    sections: {}, settings: null, lib: null,
    sync: { busy: false, progress: null, warnings: [], error: null },
    showHidden: new Set(), unlocked: false,
    section: 'home', seriesCache: {}, movieCache: {}, epg: {}, lastEPG: null,
    live: { cat: 'g:ent:bbc', sel: null, q: '', scroll: 0 },
    movies: { cat: '_all', sort: localStorage.getItem('movieSort') || 'newest', minRating: +(localStorage.getItem('movieMinRating') || 0), q: '', detail: null },
    series: { cat: '_all', sort: localStorage.getItem('seriesSort') || 'newest', minRating: +(localStorage.getItem('seriesMinRating') || 0), q: '', detail: null, season: null },
    favKind: 'live', search: { q: '', results: null }, pane: 'account',
    matches: { q: '', days: 3, matchesOnly: true, results: null, loading: false, error: null, fetchedAt: null, expanded: {} },
    teamMatches: null,
    liveQueue: [], prevChannel: null, player: null,
  };
  const emptySection = (kind) => C.buildSection(kind, [], [], { filter: new C.ContentFilter() });
  for (const k of ['live', 'movie', 'series']) S.sections[k] = emptySection(k);

  // ───────────────────────────── Utilities ─────────────────────────────
  const fmt = {
    dur(s) { if (!isFinite(s) || s < 0) return '--:--'; s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; },
    runtime(s) { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; },
    time(t) { return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); },
    dayTime(t) { return new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); },
    date(t) { return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }); },
    ago(t) {
      const d = (Date.now() - t) / 1000;
      if (d < 60) return 'just now';
      if (d < 3600) return `${Math.floor(d / 60)} min ago`;
      if (d < 86400) return `${Math.floor(d / 3600)} hour${d >= 7200 ? 's' : ''} ago`;
      return `${Math.floor(d / 86400)} day${d >= 172800 ? 's' : ''} ago`;
    },
    n(x) { return Number(x || 0).toLocaleString(); },
    bytes(b) { const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return `${b.toFixed(i ? 1 : 0)} ${u[i]}`; },
  };
  function initials(title) {
    const t = String(title || '').replace(/^\s*[|[(]?\s*[A-Za-z]{2,4}\s*[|\]):-]\s*/, '');
    return t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  }
  function art(url, title, opts = {}) {
    const ph = `<div class="ph">${icon(opts.icon || 'film')}${opts.noText ? '' : `<span>${esc(initials(title))}</span>`}</div>`;
    const img = url && /^(https?:\/\/|demo\/)/i.test(url) ? `<img src="${esc(url)}" loading="lazy" decoding="async" class="${opts.fit ? 'fit' : ''}" alt="">` : '';
    return `<div class="art"${opts.style ? ` style="${opts.style}"` : ''}>${ph}${img}${opts.extra || ''}</div>`;
  }
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('loaded'); }, true);
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  // Teams, theme and buffering are shared with your other devices when sync is on.
  const SHARED_PREFS = ['teams', 'theme', 'buffer'];
  const writeSettings = debounce(() => N.write('settings', S.settings), 300);
  const saveSettings = () => {
    writeSettings();
    if (!S.lib) return;
    let changed = false;
    for (const k of SHARED_PREFS) {
      const cur = S.lib.prefs && S.lib.prefs[k];
      if (S.settings[k] !== undefined && (!cur || JSON.stringify(cur.v) !== JSON.stringify(S.settings[k]))) { C.Library.setPref(S.lib, k, S.settings[k]); changed = true; }
    }
    if (changed) saveLib();
  };
  const writeLib = debounce(() => N.write(C.Profiles.libKey(S.profiles.currentId), S.lib), 800);
  const saveLib = () => { writeLib(); scheduleSync(); };

  // ───────────── Sync with your other devices ─────────────
  /** Sync requests go through the app's main process, so browser security rules (CORS) can't block them. */
  async function syncFetch(u, o = {}) {
    if (!N.syncHttp) return fetch(u, o);
    const r = await N.syncHttp(o.method || 'GET', u, o.body || '');
    if (!r || !r.status) throw new Error(`No connection to the sync service (${(r && r.error) || 'unknown'})`);
    return { status: r.status, json: async () => (r.body ? JSON.parse(r.body) : null) };
  }
  let syncTimer = null;
  function scheduleSync(ms) { if (!S.sync2 || !S.sync2.space) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), ms || 4000); }
  async function syncNow(manual) {
    const st = S.sync2;
    if (!st || !st.space || !C.Sync.configured() || st.busy) return;
    st.busy = true; st.error = null;
    if (manual && S.section === 'settings') renderMain();
    try {
      const before = JSON.stringify([S.lib.overrides, S.settings.teams, S.settings.theme]);
      const client = new C.Sync.Client(C.Sync.CONFIG, syncFetch);
      try {
        const pr = await C.Profiles.sync(client, st.space, S.profiles);
        if (pr.changed) { N.write('profiles', S.profiles); if (!S.player) renderSidebar(); }
      } catch (e) { N.log('warn', 'Profile sync failed: ' + e.message); }
      const r = await C.Sync.run(client, C.Profiles.spaceFor(st.space, S.profiles.currentId), S.lib);
      st.last = Date.now(); N.write('sync', { space: st.space, last: st.last });
      if (r.changedLocal) {
        for (const k of SHARED_PREFS) { const p = S.lib.prefs && S.lib.prefs[k]; if (p && JSON.stringify(p.v) !== JSON.stringify(S.settings[k])) S.settings[k] = p.v; }
        writeSettings(); writeLib(); S.teamMatches = null; applyLook();
        if (before !== JSON.stringify([S.lib.overrides, S.settings.teams, S.settings.theme])) rebuildSections();
        if (!S.player) { renderSidebar(); if (S.section !== 'settings' || manual) renderMain(); }
      }
    } catch (e) { st.error = e.message || 'Sync failed'; N.log('warn', 'Sync failed: ' + st.error); }
    st.busy = false;
    if (S.section === 'settings' && S.pane === 'sync' && !S.player) renderMain();
  }
  window.addEventListener('focus', () => scheduleSync(500));
  setInterval(() => { if (!document.hidden) syncNow(); }, 120000);
  const saveSeriesCache = debounce(() => {
    const entries = Object.values(S.seriesCache).sort((a, b) => b.fetchedAt - a.fetchedAt).slice(0, 300);
    N.write('seriesDetails', Object.fromEntries(entries.map((d) => [d.seriesId, d])));
  }, 1500);
  async function sha256(text) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
  }

  // Context menu
  function contextMenu(e, items, title) {
    e.preventDefault();
    closeContextMenu();
    const m = document.createElement('div');
    m.className = 'ctx';
    if (MOBILE) { // a sheet from the bottom of the screen, with thumb-sized buttons
      const bg = document.createElement('div');
      bg.className = 'ctx ctx-bg';
      bg.onclick = closeContextMenu;
      document.body.appendChild(bg);
      items = items.concat(['-', { label: 'Cancel', run: () => {} }]);
      m.classList.add('ctx-sheet');
    }
    m.innerHTML = (title ? `<div class="ctx-h">${esc(title)}</div>` : '') + items.map((it, i) => (it === '-' ? '<hr>' : `<button data-i="${i}">${esc(it.label)}</button>`)).join('');
    document.body.appendChild(m);
    m.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { closeContextMenu(); items[+b.dataset.i].run(); } });
    if (MOBILE) return;
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
    setTimeout(() => document.addEventListener('mousedown', onDocDown), 0);
  }
  function onDocDown(e) { if (!e.target.closest('.ctx')) closeContextMenu(); }
  function closeContextMenu() { $$('.ctx').forEach((x) => x.remove()); document.removeEventListener('mousedown', onDocDown); }

  // Press and hold works like a right-click everywhere a menu exists (channels, films, series, groups, favourites).
  {
    let t = null, x = 0, y = 0, held = false;
    const stop = () => { clearTimeout(t); t = null; };
    document.addEventListener('pointerdown', (e) => {
      stop(); held = false;
      if (e.button !== 0 || !e.isPrimary || e.target.closest('input,select,textarea,.ctx,#player')) return;
      x = e.clientX; y = e.clientY;
      const el = e.target;
      t = setTimeout(() => {
        t = null;
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y });
        el.dispatchEvent(ev);
        held = ev.defaultPrevented; // a menu opened, so letting go must not also count as a click
      }, 500);
    }, true);
    document.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x, e.clientY - y) > 10) stop(); }, true);
    document.addEventListener('scroll', stop, true);
    ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, stop, true));
    document.addEventListener('touchend', (e) => { if (held) { e.preventDefault(); held = false; } }, { capture: true, passive: false });
    document.addEventListener('click', (e) => { if (held) { held = false; e.stopPropagation(); e.preventDefault(); } }, true);
  }

  function modal(html, onMount) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-bg"><div class="modal">${html}</div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.firstElementChild.addEventListener('mousedown', (e) => { if (e.target === root.firstElementChild) close(); });
    onMount && onMount(root.querySelector('.modal'), close);
    return close;
  }

  // ───────────────────────────── Virtual grid / list ─────────────────────────────
  class VGrid {
    /** opts: {list, rowHeight, minWidth, ratio, extra, gap, pad, render(item, i), onClick(item, i, e), onDblClick, onContext} */
    constructor(el, opts) {
      this.el = el; this.o = Object.assign({ gap: 18, gapY: 24, pad: 24, extra: 48 }, opts);
      this.items = []; this.nodes = new Map();
      el.classList.add('vscroll');
      this.inner = document.createElement('div'); this.inner.className = 'vinner';
      el.appendChild(this.inner);
      el.addEventListener('scroll', () => this.draw(), { passive: true });
      this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(el);
      const hit = (e) => { const n = e.target.closest('.vitem'); return n ? [this.items[+n.dataset.i], +n.dataset.i] : [null]; };
      el.addEventListener('click', (e) => { const [it, i] = hit(e); if (it && this.o.onClick) this.o.onClick(it, i, e); });
      el.addEventListener('dblclick', (e) => { const [it, i] = hit(e); if (it && this.o.onDblClick) this.o.onDblClick(it, i, e); });
      el.addEventListener('contextmenu', (e) => { const [it, i] = hit(e); if (it && this.o.onContext) this.o.onContext(it, i, e); });
    }
    setItems(items, keepScroll) {
      this.items = items;
      for (const n of this.nodes.values()) n.remove();
      this.nodes.clear();
      if (!keepScroll) this.el.scrollTop = 0;
      this.layout();
    }
    refresh() { for (const n of this.nodes.values()) n.remove(); this.nodes.clear(); this.draw(true); }
    layout() {
      const o = this.o;
      const w = this.el.clientWidth - o.pad * 2;
      if (w <= 0) return;
      if (o.list) { this.cols = 1; this.colW = w; this.rowH = o.rowHeight; this.gapY = 2; }
      else {
        this.cols = Math.max(1, Math.floor((w + o.gap) / (o.minWidth + o.gap)));
        this.colW = (w - (this.cols - 1) * o.gap) / this.cols;
        this.rowH = this.colW * o.ratio + o.extra; this.gapY = o.gapY;
      }
      this.rows = Math.ceil(this.items.length / this.cols);
      this.inner.style.height = (this.rows * (this.rowH + this.gapY) + o.pad * 2) + 'px';
      for (const n of this.nodes.values()) n.remove();
      this.nodes.clear();
      this.draw(true);
    }
    draw() {
      if (!this.rows && this.rows !== 0) return;
      const o = this.o, top = this.el.scrollTop, h = this.el.clientHeight, step = this.rowH + this.gapY;
      const r0 = Math.max(0, Math.floor((top - o.pad) / step) - 2);
      const r1 = Math.min(this.rows - 1, Math.ceil((top + h - o.pad) / step) + 2);
      const want = new Set();
      for (let r = r0; r <= r1; r++) for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        if (i >= this.items.length) break;
        want.add(i);
        if (!this.nodes.has(i)) {
          const n = document.createElement('div');
          n.className = 'vitem'; n.dataset.i = i;
          n.style.cssText = `transform:translate(${o.pad + c * (this.colW + o.gap)}px,${o.pad + r * step}px);width:${this.colW}px;height:${this.rowH}px`;
          n.innerHTML = o.render(this.items[i], i);
          this.inner.appendChild(n);
          this.nodes.set(i, n);
        }
      }
      for (const [i, n] of this.nodes) if (!want.has(i)) { n.remove(); this.nodes.delete(i); }
    }
    scrollToIndex(i) {
      const r = Math.floor(i / this.cols), step = this.rowH + this.gapY;
      const y = this.o.pad + r * step;
      if (y < this.el.scrollTop || y + step > this.el.scrollTop + this.el.clientHeight) this.el.scrollTop = Math.max(0, y - this.el.clientHeight / 3);
    }
    destroy() { this.ro.disconnect(); }
  }
  let activeGrids = [];
  function trackGrid(g) { activeGrids.push(g); return g; }
  function destroyGrids() { activeGrids.forEach((g) => g.destroy()); activeGrids = []; }

  // ───────────────────────────── Sections & filtering ─────────────────────────────
  function lockedIds(kind) {
    if (!S.settings.pinHash) return new Set();
    const p = kind + ':';
    return new Set(S.settings.lockedCategories.filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)));
  }
  function rebuildSections() {
    const cat = S.catalog || {};
    const f = new C.ContentFilter(S.settings.filter);
    const unlocked = S.unlocked || !S.settings.pinHash;
    const t0 = performance.now();
    const map = { live: ['live', 'liveCategories'], movie: ['movies', 'movieCategories'], series: ['series', 'seriesCategories'] };
    for (const kind of Object.keys(map)) {
      const [items, cats] = map[kind];
      S.sections[kind] = C.buildSection(kind, cat[items] || [], cat[cats] || [], {
        filter: f, overrides: C.Library.overridesFor(S.lib, kind), categoryOverrides: C.Library.categoryOverridesFor(S.lib, kind), includeHidden: S.showHidden.has(kind),
        lockedCategoryIds: lockedIds(kind), includeLocked: unlocked,
      });
    }
    N.log('info', `Sections built in ${Math.round(performance.now() - t0)} ms`);
  }
  const L = () => S.sections.live, M = () => S.sections.movie, SE = () => S.sections.series;
  /** Release year from the provider's field or the "(2026)" in the title. */
  function yearOf(it) {
    if (it._yr !== undefined) return it._yr;
    let y = +it.year || 0;
    if (!y) { const m = String(it.name || '').match(/[\(\[ ](19[5-9]\d|20[0-4]\d)[\)\] ]*$/) || String(it.name || '').match(/\((19[5-9]\d|20[0-4]\d)\)/); y = m ? +m[1] : 0; }
    return (it._yr = y);
  }
  const THIS_YEAR = new Date().getFullYear();
  const newReleases = (sec, n) => sec.items.filter((x) => yearOf(x) >= THIS_YEAR).sort((a, b) => yearOf(b) - yearOf(a) || (b.added || 0) - (a.added || 0)).slice(0, n || 500);
  // ── Hero (Home + film/series pages): big backdrop, title, pills, round buttons.
  const genresOf = (g) => String(g || '').split(/\s*[,/|]\s*/).map((x) => x.trim()).filter((x) => x && x.length < 22).slice(0, 3);
  const heroTitle = (n) => String(n || '').replace(/^[A-Z]{2,4}\s*[-|:]\s+/, '').replace(/\s*[\(\[](19|20)\d\d[\)\]]\s*$/, '').trim();
  function heroHTML(o) {
    const meta = [];
    if (o.rating > 0) meta.push(`<span class="star">★ ${(Math.round(o.rating * 10) / 10)}</span>`);
    if (o.year) meta.push(`<span>${esc(o.year)}</span>`);
    (o.extra || []).filter(Boolean).forEach((x) => meta.push(`<span>${esc(x)}</span>`));
    (o.genres || []).forEach((g) => meta.push(`<span class="gp">${esc(g)}</span>`));
    (o.tags || []).forEach((g) => meta.push(`<span class="gp teal">${esc(g)}</span>`));
    const bg = o.backdrop || o.poster;
    return `<div class="mhero ${o.tall ? 'tall' : ''}"><div class="mbg ${o.backdrop ? '' : 'blur'}">${bg ? `<img src="${esc(bg)}" alt="">` : ''}</div>
      <div class="mhero-in">${o.kicker ? `<div class="kick"><i></i>${esc(o.kicker)}</div>` : ''}<h1 class="mt">${esc(heroTitle(o.title))}</h1>
      <div class="mmeta">${meta.join('')}</div>${o.plot ? `<p class="mplot">${esc(o.plot)}</p>` : ''}
      <div class="rbs">${(o.buttons || []).map((b) => `<button class="rb ${b.play ? 'play' : ''} ${b.on ? 'on' : ''}" data-a="${b.a}" title="${esc(b.label)}">${b.play ? ficon('play') : icon(b.ic)}<span class="lb">${esc(b.label)}</span></button>`).join('')}</div>
      ${o.after || ''}</div></div>`;
  }
  /** Titles like this one: same category first (best rated, closest year), topped up with new releases. */
  function moreLike(kind, it, n = 18) {
    const sec = S.sections[kind]; if (!sec) return [];
    const out = [], seen = new Set([it.id]);
    const add = (x) => { if (!seen.has(x.id) && !sec.hiddenIds.has(x.id)) { seen.add(x.id); out.push(x); } };
    const y = yearOf(it) || THIS_YEAR;
    const score = (x) => (x.rating || 0) - Math.abs((yearOf(x) || y) - y) * 0.3;
    (it.categoryId ? sec.inCategory(it.categoryId).slice() : []).sort((a, b) => score(b) - score(a)).slice(0, n).forEach(add);
    if (out.length < 8) newReleases(sec, 30).forEach((x) => { if (out.length < n) add(x); });
    return out;
  }
  const likeRow = (kind, list) => list.length ? `<div class="mrow"><div class="section-h"><h2>More Like This</h2><span class="muted">${list.length} titles</span></div><div class="hrow">${list.map((x) => `
    <div class="card" style="width:150px" data-like="${kind}:${x.id}"><div style="position:relative">${art(kind === 'movie' ? x.poster : x.cover, x.name, { icon: kind === 'movie' ? 'film' : 'tv' })}</div><div class="t">${esc(x.name)}</div><div class="s">${esc(ratingLine(x))}</div></div>`).join('')}</div></div>` : '';
  const ratingLine = (it) => [it.rating ? `★ ${it.rating.toFixed(1)}` : '', yearOf(it) || ''].filter(Boolean).join(' · ');

  // ── Duplicate channels: one row per channel, with the other copies kept as automatic backups.
  let feedHealthCache = null;
  function feedHealth() {
    if (feedHealthCache) return feedHealthCache;
    let h = {}; try { h = JSON.parse(localStorage.getItem('feedHealth') || '{}'); } catch (e) { h = {}; }
    const now = Date.now(), out = {};
    for (const k in h) { const v = h[k]; if (v && ((v.ok && now - v.at < 7 * 86400000) || (!v.ok && now - v.at < 86400000))) out[k] = v.ok ? 'ok' : 'dead'; }
    return (feedHealthCache = out);
  }
  function markFeeds(ok, dead) {
    let h = {}; try { h = JSON.parse(localStorage.getItem('feedHealth') || '{}'); } catch (e) { h = {}; }
    const now = Date.now();
    (ok || []).forEach((id) => { h[id] = { ok: true, at: now }; });
    (dead || []).forEach((id) => { h[id] = { ok: false, at: now }; });
    try { localStorage.setItem('feedHealth', JSON.stringify(h)); } catch (e) {}
    feedHealthCache = null; S._dd = null; S._gt = null;
  }
  function dedupeLive(list) {
    if (S.settings && S.settings.groupDupes === false) return list;
    if (S._dd && S._dd.src === list) return S._dd.out;
    const sec = L();
    const catName = (id) => { const c = sec.categories.find((x) => x.id === id); return c ? c.name : ''; };
    const out = C.groupChannels(list, catName, feedHealth());
    S._dd = { src: list, out };
    return out;
  }
  const isFav = (kind, id) => C.Library.isFavourite(S.lib, kind, id);
  function toggleFav(kind, id, name, artwork) {
    const on = C.Library.toggleFavourite(S.lib, kind, id, name, artwork);
    saveLib();
    toast(on ? 'Added to Favourites' : 'Removed from Favourites');
    return on;
  }
  // A channel entry stands for all its copies, so favourites and hiding always cover every one of them.
  const isFavC = (c) => C.Library.isFavouriteChannel(S.lib, c);
  function toggleFavC(c) {
    const on = C.Library.toggleFavouriteChannel(S.lib, c);
    saveLib();
    toast(on ? `${c.name} added to Favourites` : `${c.name} removed from Favourites`);
    return on;
  }
  function hideChannel(c, hide) {
    C.Library.hideChannel(S.lib, c, hide);
    saveLib();
    rebuildSections();
    const y = [$('.chlist .vscroll'), $('.catcol .list')].map((x) => (x ? x.scrollTop : 0));
    renderMain();
    [$('.chlist .vscroll'), $('.catcol .list')].forEach((x, i) => { if (x) x.scrollTop = y[i]; });
    toast(hide ? `${c.name} hidden. It's in “Hidden channels” if you want it back.` : `${c.name} is back in the guide`);
  }
  const hiddenChannels = () => (S.catalog ? C.hiddenByUser(S.catalog.live || [], S.catalog.liveCategories || [], S.lib) : []);
  function setOverride(kind, id, value) {
    C.Library.setOverride(S.lib, kind, id, value);
    saveLib();
    rebuildSections();
    renderMain();
  }
  function setCategoryOverride(kind, id, value) {
    C.Library.setCategoryOverride(S.lib, kind, id, value);
    saveLib();
    rebuildSections();
    renderSidebar();
    renderMain();
    toast(value === 'hide' ? 'Category hidden' : value === 'show' ? 'Category will always be shown' : 'Category reset');
  }
  function overrideItems(kind, id) {
    const sec = S.sections[kind];
    const hidden = sec.hiddenIds.has(id);
    const cur = S.lib.overrides[`${kind}:${id}`];
    const out = [];
    if (hidden || cur === 'hide') out.push({ label: 'Always show this item', run: () => setOverride(kind, id, 'show') });
    if (!hidden || cur === 'show') out.push({ label: 'Hide this item', run: () => setOverride(kind, id, 'hide') });
    if (cur) out.push({ label: 'Reset filter for this item', run: () => setOverride(kind, id, null) });
    return out;
  }

  // ───────────────────────────── Boot ─────────────────────────────
  async function boot() {
    const saved = (await N.read('settings')) || {};
    S.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
    S.settings.filter = Object.assign({}, JSON.parse(JSON.stringify(C.DEFAULT_FILTER)), saved.filter || {});
    if (!saved.filter || !saved.filter.mode) { S.settings.filter.mode = 'smart'; S.settings.filter.languages = [...C.DEFAULT_FILTER.languages]; }
    S.profiles = C.Profiles.normalize(await N.read('profiles'));
    S.lib = C.Library.normalize(await N.read(C.Profiles.libKey(S.profiles.currentId)));
    loadProfilePrefs();
    S.sync2 = Object.assign({ space: null, last: 0 }, (await N.read('sync')) || {});
    S.info = await N.info();
    applyLook();
    $('#boot').remove();
    N.on('menu', onMenu);
    N.on('sync:progress', (p) => { S.sync.progress = p; renderSyncBox(); });
    N.on('guide:progress', (m) => { const st = $('#mstatus'); if (st && m) st.textContent = m; });
    if (!S.info.hasConnection) { showConnect(false); return; }
    S.account = await N.read('account');
    S.catalog = await N.read('catalog');
    S.seriesCache = (await N.read('seriesDetails')) || {};
    S.section = localStorage.getItem('section') || 'home';
    if (S.section === 'settings') S.section = 'home';
    { // v2 = the category → broadcaster → channel guide; anyone coming from an older version starts on it.
      const ls = JSON.parse(localStorage.getItem('liveState') || '{}');
      if (ls.v === 2 && ls.cat) S.live.cat = ls.cat;
    }
    enterApp();
    if (N.updateCheck) { setTimeout(checkUpdate, 4000); setInterval(checkUpdate, 6 * 3600e3); }
    revalidate();
    if (!S.catalog || C.needsRefresh(S.catalog.syncedAt, S.settings.autoRefreshHours)) refresh();
    if (!('size' in saved)) setTimeout(() => sizeModal(), 600);
    else if (S.profiles.list.length > 1 && S.profiles.ask !== false) whoIsWatching();
    scheduleSync(1500);
  }

  // ───────────────────────────── Profiles ("Who's watching?") ─────────────────────────────
  const avatar = (x, size) => `<span class="pav" style="background:${esc(x.color || '#C70000')};${size ? `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px` : ''}">${esc(C.Profiles.initial(x))}</span>`;
  /** Each person's teams, theme and buffering come with their profile. */
  function loadProfilePrefs() {
    for (const k of SHARED_PREFS) { const p = S.lib.prefs && S.lib.prefs[k]; if (p) S.settings[k] = p.v; }
  }
  const saveProfiles = () => N.write('profiles', S.profiles);
  async function switchProfile(id) {
    if (id === S.profiles.currentId) return;
    if (S.player) closePlayer();
    await N.write(C.Profiles.libKey(S.profiles.currentId), S.lib);
    S.profiles.currentId = id; await saveProfiles();
    S.lib = C.Library.normalize(await N.read(C.Profiles.libKey(id)));
    loadProfilePrefs(); writeSettings(); applyLook();
    S.teamMatches = null; S._dd = null;
    rebuildSections(); renderSidebar(); renderMain();
    toast(`Switched to ${C.Profiles.current(S.profiles).name}`);
    scheduleSync(300);
  }
  function askPin(x, done) {
    if (!x.pin) { done(); return; }
    modal(`<div class="row" style="gap:12px">${avatar(x, 40)}<h2>Enter ${esc(x.name)}'s PIN</h2></div>
      <input type="password" inputmode="numeric" class="input" id="ppin" placeholder="PIN" maxlength="8" style="font-size:1.4em;letter-spacing:.3em;text-align:center">
      <div class="muted tiny" id="perr"></div><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-x>Cancel</button><button class="btn primary" data-ok>Open profile</button></div>`, (m, close) => {
      const inp = $('#ppin', m); inp.focus();
      const ok = () => { if (C.Profiles.checkPin(x, inp.value)) { close(); done(); } else { $('#perr', m).textContent = 'That PIN isn\'t right.'; inp.value = ''; inp.focus(); } };
      inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
      $('[data-ok]', m).onclick = ok; $('[data-x]', m).onclick = close;
    });
  }
  function whoIsWatching(manage) {
    const root = document.createElement('div'); root.id = 'who'; root.className = 'who no-drag';
    const paint = () => {
      root.innerHTML = `<div class="who-in"><div class="brand-logo" style="width:54px;height:54px;margin:0 auto 18px">${LOGO}</div>
        <h1>${manage ? 'Manage profiles' : 'Who\'s watching?'}</h1>
        <div class="who-grid">${S.profiles.list.map((x) => `<button class="who-p ${manage ? 'edit' : ''}" data-p="${esc(x.id)}">${avatar(x, 110)}${manage ? '<span class="who-edit">✎</span>' : ''}<b>${esc(x.name)}</b>${x.pin ? `<small>${icon('lock')} PIN</small>` : ''}</button>`).join('')}
          ${S.profiles.list.length < 8 ? `<button class="who-p add" data-add>${'<span class="pav add">+</span>'}<b>Add profile</b></button>` : ''}</div>
        <div class="row" style="justify-content:center;margin-top:30px;gap:12px">
          <button class="btn ghost" data-manage>${manage ? 'Done' : 'Manage profiles'}</button>
          ${!manage ? `<button class="btn ghost" data-close>Close</button>` : ''}</div></div>`;
    };
    paint();
    document.body.appendChild(root);
    const close = () => root.remove();
    root.onclick = (e) => {
      if (e.target.closest('[data-close]')) { close(); return; }
      if (e.target.closest('[data-manage]')) { manage = !manage; paint(); return; }
      if (e.target.closest('[data-add]')) { editProfile(null, () => paint()); return; }
      const b = e.target.closest('[data-p]'); if (!b) return;
      const x = C.Profiles.get(S.profiles, b.dataset.p);
      if (manage) { editProfile(x, () => paint()); return; }
      askPin(x, () => { close(); switchProfile(x.id); });
    };
  }
  /** Add (x = null) or edit a profile: name, colour, emoji, PIN, delete. */
  function editProfile(x, after) {
    const isNew = !x;
    const st = { name: x ? x.name : '', color: x ? x.color : C.Profiles.COLORS[S.profiles.list.length % C.Profiles.COLORS.length], emoji: x ? x.emoji || '' : '', pin: undefined };
    modal(`<div class="row" style="gap:14px"><span id="pprev"></span><h2>${isNew ? 'Add a profile' : 'Edit profile'}</h2></div>
      <input class="input" id="pname" placeholder="Name" maxlength="20" value="${esc(st.name)}">
      <div class="muted tiny">Colour</div><div class="swatches">${C.Profiles.COLORS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
      <div class="muted tiny">Picture (optional)</div><div class="swatches">${['', ...C.Profiles.EMOJI].map((e) => `<button class="sw em" data-e="${e}">${e || 'Aa'}</button>`).join('')}</div>
      <div class="muted tiny">PIN lock (optional)</div>
      <div class="row">${x && x.pin ? `<span class="muted grow">PIN is on</span><button class="btn ghost small" data-pinoff>Remove PIN</button>` : `<input type="password" inputmode="numeric" class="input" id="ppin1" placeholder="4–8 digits" maxlength="8">`}</div>
      <div class="row" style="margin-top:6px">${!isNew && S.profiles.list.length > 1 ? `<button class="btn ghost small danger" data-del>Delete profile</button>` : ''}<span class="spacer"></span>
        <button class="btn ghost" data-x>Cancel</button><button class="btn primary" data-save>${isNew ? 'Add profile' : 'Save'}</button></div>`, (m, close) => {
      const prev = () => { $('#pprev', m).innerHTML = avatar({ name: $('#pname', m).value || 'A', color: st.color, emoji: st.emoji }, 44); $$('[data-c]', m).forEach((b) => b.classList.toggle('on', b.dataset.c === st.color)); $$('[data-e]', m).forEach((b) => b.classList.toggle('on', b.dataset.e === st.emoji)); };
      prev(); $('#pname', m).focus(); $('#pname', m).oninput = prev;
      m.onclick = async (e) => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.c) { st.color = t.dataset.c; prev(); }
        else if (t.dataset.e !== undefined && t.classList.contains('em')) { st.emoji = t.dataset.e; prev(); }
        else if (t.hasAttribute('data-pinoff')) { st.pin = null; t.parentElement.innerHTML = '<span class="muted grow">PIN will be removed when you save</span>'; }
        else if (t.hasAttribute('data-x')) close();
        else if (t.hasAttribute('data-del')) {
          if (!confirm(`Delete ${x.name}'s profile? Their favourites and history will be removed from all your devices.`)) return;
          const wasCurrent = x.id === S.profiles.currentId;
          C.Profiles.remove(S.profiles, x.id); await saveProfiles(); N.remove(C.Profiles.libKey(x.id));
          close(); if (wasCurrent) { S.lib = C.Library.normalize(await N.read(C.Profiles.libKey(S.profiles.currentId))); loadProfilePrefs(); rebuildSections(); renderMain(); }
          renderSidebar(); scheduleSync(300); after && after();
        } else if (t.hasAttribute('data-save')) {
          const name = $('#pname', m).value.trim(); if (!name) { $('#pname', m).focus(); return; }
          const p1 = $('#ppin1', m);
          if (p1 && p1.value && !/^\d{4,8}$/.test(p1.value)) { toast('PIN must be 4–8 digits'); return; }
          const fields = { name, color: st.color, emoji: st.emoji };
          if (p1 && p1.value) fields.pin = C.Profiles.hashPin(p1.value); else if (st.pin === null) fields.pin = null;
          if (isNew) { const nx = C.Profiles.add(S.profiles, name, st.color, st.emoji); if (fields.pin) C.Profiles.update(S.profiles, nx.id, { pin: fields.pin }); }
          else C.Profiles.update(S.profiles, x.id, fields);
          await saveProfiles(); close(); renderSidebar(); if (S.section === 'settings') renderMain(); scheduleSync(300); after && after();
        }
      };
    });
  }
  /** Theme and screen size. Size zooms the whole window, so layout and text scale together. */
  function applyLook(previewSize) {
    const t = S.settings.theme || 'dark';
    document.documentElement.className = 'theme-' + t;
    document.documentElement.style.setProperty('--scale', 1);
    N.setTheme && N.setTheme(t);
    N.setZoom && N.setZoom(sizeOf(previewSize || S.settings.size).zoom);
  }
  /** "How big do you want things?" — asked after you first connect (and once after updating). */
  function sizeModal(done) {
    if (MOBILE) { if (!('size' in S.settings) || !S.settings.size) { S.settings.size = 'standard'; saveSettings(); } done && done(); return; }
    let cur = sizeOf(S.settings.size).id;
    modal(`<div class="row" style="gap:12px"><div class="brand-logo" style="width:40px;height:40px">${LOGO}</div><h2>How big do you want things?</h2></div>
      <p class="muted" style="margin:0">Click to preview. You can change this any time in Settings → Appearance, or with ⌘+ and ⌘−.</p>
      <div class="size-pick">${SIZES.map((x) => `<button data-sz="${x.id}" class="${x.id === cur ? 'on' : ''}"><span class="aa" style="font-size:${Math.round(26 * x.zoom)}px">Aa</span><b>${x.label}</b><small>${x.d}</small></button>`).join('')}</div>
      <div class="row"><span class="spacer"></span><button class="btn primary" id="szok">Use this size</button></div>`, (m, close) => {
      m.onclick = (e) => {
        const b = e.target.closest('[data-sz]');
        if (b) { cur = b.dataset.sz; $$('[data-sz]', m).forEach((x) => x.classList.toggle('on', x === b)); applyLook(cur); return; }
        if (e.target.closest('#szok')) { setSetting('size', cur); applyLook(); close(); done && done(); }
      };
    });
  }
  function stepSize(d) {
    const ids = SIZES.map((x) => x.id), i = ids.indexOf(sizeOf(S.settings.size).id);
    const next = d === 0 ? 'standard' : ids[Math.max(0, Math.min(ids.length - 1, i + d))];
    setSetting('size', next); applyLook(); toast(`Screen size: ${sizeOf(next).label}`);
    if (S.section === 'settings') renderMain();
  }

  async function revalidate() {
    const r = await N.account();
    if (r.account) { S.account = r.account; S.accountWarning = null; N.write('account', r.account); }
    else if (r.error && (r.error.code === 'invalidCredentials' || r.error.code === 'accountInactive')) S.accountWarning = `${r.error.message} ${r.error.hint || ''}`;
    if (S.section === 'home' || S.section === 'settings') renderMain();
    renderSyncBox();
  }

  async function refresh() {
    if (S.sync.busy) return;
    S.sync.busy = true; S.sync.error = null; S.sync.progress = { done: 0, total: 6, message: 'Starting…' };
    renderSyncBox();
    if (S.section === 'home') renderMain();
    const r = await N.sync();
    S.sync.busy = false; S.sync.progress = null;
    if (r.error) {
      S.sync.error = `${r.error.message} ${r.error.hint || ''}`;
      if (r.error.code === 'invalidCredentials') S.accountWarning = r.error.message;
    } else {
      S.catalog = r.catalog;
      S.sync.warnings = r.warnings;
      S.teamMatches = null;
      rebuildSections();
    }
    renderSidebar();
    renderMain();
  }

  // ───────────────────────────── Connect screen ─────────────────────────────
  async function showConnect(isEdit) {
    const root = $('#connect-root');
    let pre = isEdit ? await N.currentConnection() : null;
    let fromTest = false;
    if (!pre) { const t = await N.testConfig(); if (t) { pre = t; fromTest = true; } }
    pre = pre || { server: '', username: '', password: '' };
    root.innerHTML = `
      <div class="connect-wrap"${isEdit ? ' style="background:rgba(0,0,0,.7)"' : ''}>
        <form class="connect" autocomplete="off">
          <div class="logo">${LOGO}</div>
          <div><h1 style="font-size:1.75em">${isEdit ? 'Edit connection' : 'Connect your service'}</h1>
          <div class="muted" style="margin-top:6px">Enter the Xtream Codes details from your IPTV provider.</div></div>
          <label class="f">Server URL<div class="field">${icon('server')}<input name="server" placeholder="https://provider.example:8080" value="${esc(pre.server)}" spellcheck="false"></div></label>
          <label class="f">Username<div class="field">${icon('user')}<input name="username" placeholder="Username" value="${esc(pre.username)}" spellcheck="false"></div></label>
          <label class="f">Password<div class="field">${icon('key')}<input name="password" type="password" placeholder="Password" value="${esc(pre.password)}"><button type="button" class="reveal muted" title="Show password">${icon('eye')}</button></div></label>
          <div class="err-slot"></div>
          ${fromTest ? `<div class="tiny" style="color:var(--text-3)">Test account loaded from ${esc(pre.source || 'LocalTestConfig.json')}</div>` : ''}
          <div class="row">${isEdit ? '<button type="button" class="btn ghost cancel">Cancel</button>' : ''}<span class="spacer"></span>
            <button class="btn primary go" type="submit">${isEdit ? 'Save &amp; reconnect' : 'Connect'}</button></div>
          ${MOBILE && N.demo && !isEdit ? `<div class="demo-row"><div><b>Just having a look?</b><div class="muted tiny">Made-up channels and free films. No login needed.</div></div><button type="button" class="btn ghost try-demo">${icon('play')} Try the demo</button></div>` : ''}
          <div class="tiny muted">${APP} is a media player only. It doesn't provide channels or content — connect a service you're authorised to use. Your password is ${MOBILE ? 'encrypted on this device' : 'encrypted with your Mac\'s Keychain'}.</div>
        </form>
      </div>`;
    const form = $('form', root);
    const pw = form.password;
    $('.reveal', form).onclick = () => { pw.type = pw.type === 'password' ? 'text' : 'password'; };
    const demo = $('.try-demo', form); if (demo) demo.onclick = () => { form.server.value = N.demo.server; form.username.value = N.demo.username; form.password.value = N.demo.password; form.requestSubmit(); };
    const cancel = $('.cancel', form); if (cancel) cancel.onclick = () => { root.innerHTML = ''; };
    if (!MOBILE) (form.server.value ? (form.password.value ? $('.go', form) : form.password) : form.server).focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const go = $('.go', form);
      const server = form.server.value.trim(), username = form.username.value.trim(), password = form.password.value;
      if (!server || !username || !password) return;
      go.disabled = true; go.innerHTML = '<span class="spinner small" style="border-top-color:#000"></span> Connecting…';
      $('.err-slot', form).innerHTML = '';
      const r = await N.connect({ server, username, password });
      if (r.error) {
        $('.err-slot', form).innerHTML = `<div class="err-box">${icon('warn')}<div><b>${esc(r.error.message)}</b><span class="muted">${esc(r.error.hint || '')}</span></div></div>`;
        go.disabled = false; go.textContent = isEdit ? 'Save & reconnect' : 'Connect';
        return;
      }
      S.account = r.account; S.accountWarning = null;
      N.write('account', r.account);
      S.info = await N.info();
      if (r.changed) { S.catalog = null; S.seriesCache = {}; S.movieCache = {}; S.epg = {}; N.remove('catalog'); N.remove('seriesDetails'); rebuildSections(); }
      root.innerHTML = '';
      enterApp();
      if (r.changed || !S.catalog) refresh();
      if (!isEdit) sizeModal();
    };
  }

  // ───────────────────────────── Shell ─────────────────────────────
  const NAV = [
    ['home', 'Home', 'home'], ['live', 'Live TV', 'live'], ['movies', 'Movies', 'film'], ['series', 'TV Series', 'tv'], ['matches', 'Match Finder', 'ball'],
    ['favourites', 'Favourites', 'heart'], ['search', 'Search', 'search'], ['settings', 'Settings', 'gear'],
  ];
  function enterApp() {
    $('#app').classList.remove('hidden');
    rebuildSections();
    renderSidebar();
    renderMain();
  }
  function go(section) {
    if (S.player) closePlayer();
    S.section = section;
    localStorage.setItem('section', section);
    renderSidebar();
    renderMain();
  }
  function counts(id) {
    switch (id) {
      case 'live': return L().items.length; case 'movies': return M().items.length; case 'series': return SE().items.length;
      case 'favourites': return S.lib.favourites.length; default: return null;
    }
  }
  const TABS = [['home', 'Home', 'home'], ['live', 'Live TV', 'live'], ['movies', 'Movies', 'film'], ['series', 'Series', 'tv']];
  function renderTabBar() {
    const me = C.Profiles.current(S.profiles);
    const more = !TABS.some((t) => t[0] === S.section);
    $('#sidebar').innerHTML = TABS.map(([id, l, ic]) => `<button class="tab ${S.section === id ? 'active' : ''}" data-nav="${id}">${icon(ic)}<span>${l}</span></button>`).join('')
      + `<button class="tab ${more ? 'active' : ''}" data-more>${avatar(me, 26)}<span>More</span></button>`;
    $$('[data-nav]', $('#sidebar')).forEach((b) => { b.onclick = () => { S.movies.detail = b.dataset.nav === 'movies' && S.section === 'movies' ? null : S.movies.detail; S.series.detail = b.dataset.nav === 'series' && S.section === 'series' ? null : S.series.detail; go(b.dataset.nav); }; });
    $('[data-more]', $('#sidebar')).onclick = moreSheet;
  }
  /** "More" on the iPhone tab bar: everything that isn't a main tab. */
  function moreSheet() {
    const me = C.Profiles.current(S.profiles);
    const items = [['matches', 'Match Finder', 'ball'], ['search', 'Search', 'search'], ['favourites', 'Favourites', 'heart'], ['settings', 'Settings', 'gear']];
    modal(`<div class="sheet-h">${avatar(me, 44)}<div class="grow"><b>${esc(me.name)}</b><div class="muted tiny">${S.catalog && S.catalog.syncedAt ? 'Library updated ' + fmt.ago(S.catalog.syncedAt) : ''}</div></div><button class="btn ghost small" data-sw>Switch profile</button></div>
      <div class="sheet-list">${items.map(([id, l, ic]) => `<button class="nav-item" data-go="${id}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>`, (m, close) => {
      m.classList.add('sheet');
      m.onclick = (e) => {
        if (e.target.closest('[data-sw]')) { close(); whoIsWatching(); return; }
        const g = e.target.closest('[data-go]'); if (g) { close(); go(g.dataset.go); }
      };
    });
  }
  function renderSidebar() {
    if (MOBILE) { renderTabBar(); return; }
    const item = ([id, label, ic]) => {
      const n = counts(id);
      return `<button class="nav-item no-drag ${S.section === id ? 'active' : ''}" data-nav="${id}">${icon(ic)}<span>${label}</span>${n != null && S.catalog ? `<span class="count">${fmt.n(n)}</span>` : ''}</button>`;
    };
    $('#sidebar').innerHTML = `
      <div class="brand"><div class="logo">${LOGO}</div>${APP}</div>
      <div class="nav-label">Browse</div>${NAV.slice(0, 5).map(item).join('')}
      <div class="nav-label">Library</div>${NAV.slice(5, 7).map(item).join('')}
      <div class="sep"></div>${item(NAV[7])}
      <button class="prof-chip no-drag" id="prof-chip" title="Switch profile">${avatar(C.Profiles.current(S.profiles), 30)}<span><b>${esc(C.Profiles.current(S.profiles).name)}</b><small>Switch profile</small></span></button>
      <div class="sync-box no-drag" id="sync-box"></div>`;
    $('#prof-chip').onclick = () => whoIsWatching();
    $$('[data-nav]', $('#sidebar')).forEach((b) => { b.onclick = () => go(b.dataset.nav); });
    renderSyncBox();
  }
  // ── App updates (Mac): checked at start and every few hours; one click downloads and restarts.
  async function checkUpdate(loud) {
    if (!N.updateCheck || (S.update && S.update.busy)) return;
    S.update = Object.assign({}, S.update, { busy: 'Checking…' }); paintUpdate();
    const r = await N.updateCheck();
    S.update = Object.assign({}, r, { at: Date.now() });
    paintUpdate();
    if (!loud && r.available) toast('Halo Play ' + r.latest + ' is ready. Go to More, Settings, Application.');
    if (loud) toast(r.error ? 'Couldn\'t check for updates. Are you online?' : r.available ? `Version ${r.latest} is ready to install` : 'You have the latest version');
  }
  async function installUpdate() {
    if (!S.update || !S.update.available || S.update.busy) return;
    S.update.busy = 'Downloading…'; paintUpdate();
    const r = await N.updateInstall();
    if (r.opened) { S.update.busy = null; paintUpdate(); toast('Tap Update to finish'); return; }
    if (r.restarting) { S.update.busy = 'Restarting…'; paintUpdate(); return; }
    S.update.busy = null; paintUpdate();
    toast(r.error ? 'Update failed: ' + r.error : 'You have the latest version');
  }
  function paintUpdate() {
    renderSyncBox();
    if (S.section === 'settings' && S.pane === 'application' && $('#pane')) paintPane($('#pane'));
  }
  function updateCard() {
    const u = S.update || {};
    return card('App updates', srow(u.available ? `Version ${u.latest} is available` : 'Version ' + S.info.version, u.full ? 'This one needs a fresh copy of the app. Ask for the latest download.' : u.available ? u.notes || 'Downloads here, then Android asks you to tap Update.' : u.error ? 'Couldn\'t check. Are you online?' : u.at ? 'You have the latest version.' : 'New versions install from here. No downloads to unzip.',
      u.busy ? `<span class="row"><span class="spinner small"></span>${esc(u.busy)}</span>` : u.available && !u.full ? '<button class="btn primary small" data-act="update-install">Update</button>' : '<button class="btn ghost small" data-act="update-check">Check for updates</button>'));
  }
  function renderSyncBox() {
    const u = S.update;
    let ub = $('#update-box');
    if (u && u.available && !u.full) {
      if (!ub) { ub = document.createElement('button'); ub.id = 'update-box'; ub.className = 'btn primary small'; ub.style.cssText = 'margin:0 12px 10px;justify-content:center'; ub.onclick = installUpdate; const sb = $('#sync-box'); if (sb) sb.before(ub); }
      ub.innerHTML = u.busy ? `<span class="spinner small"></span> ${esc(u.busy)}` : `Update to ${esc(u.latest)}`;
    } else if (ub) ub.remove();
    const box = $('#sync-box');
    if (!box) return;
    if (S.sync.busy) {
      const p = S.sync.progress || { done: 0, total: 6, message: 'Syncing…' };
      box.innerHTML = `<div class="row"><span class="spinner small"></span><span class="muted" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.message)}</span></div>
        <div class="progress" style="margin-top:8px"><div style="width:${Math.round((p.done / p.total) * 100)}%"></div></div>`;
      return;
    }
    const bad = S.accountWarning || S.sync.error;
    const text = S.accountWarning ? 'Account needs attention' : S.sync.error ? 'Last refresh failed' : S.catalog && S.catalog.syncedAt ? `Updated ${fmt.ago(S.catalog.syncedAt)}` : 'Not synced yet';
    box.innerHTML = `<div class="row"><span class="dot ${bad ? 'err' : S.sync.warnings.length ? 'warn' : ''}"></span><span class="muted" style="flex:1">${esc(text)}</span>
      <button class="icon-btn" style="width:28px;height:28px" title="Refresh library (⌘R)">${icon('refresh')}</button></div>`;
    $('button', box).onclick = refresh;
  }

  function renderMain() {
    destroyGrids();
    const main = $('#main');
    const fn = { home: renderHome, live: renderLive, movies: () => renderVod('movies'), series: () => renderVod('series'), favourites: renderFavourites, search: renderSearch, settings: renderSettings, matches: renderMatches }[S.section] || renderHome;
    main.innerHTML = '';
    main.onclick = null;
    main.oncontextmenu = null;
    document.body.dataset.sec = S.section;
    document.body.classList.remove('scrolled');
    fn(main);
    paintRefreshBtn();
  }
  // Phones: the refresh button steps aside once you scroll down the Home page.
  if (MOBILE) document.addEventListener('scroll', (e) => { if (e.target.matches && e.target.matches('.heroed > .page')) document.body.classList.toggle('scrolled', e.target.scrollTop > 40); }, { capture: true, passive: true });

  // ── Refresh button (top-right corner, on every screen): reloads channels and the TV guide, with a running timer.
  const RF = { start: 0, done: 0, took: 0, timer: null };
  function refreshLabel() {
    if (RF.start) { const sec = Math.floor((Date.now() - RF.start) / 1000); return `Refreshing… ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
    if (RF.done) return `Refreshed ${fmt.ago(RF.done)} (took ${RF.took}s)`;
    return 'Refresh guide';
  }
  function paintRefreshBtn() {
    let b = $('#gref');
    if (!b) {
      b = document.createElement('button');
      b.id = 'gref'; b.className = 'gref no-drag';
      b.title = 'Refresh channels and the TV guide';
      b.onclick = refreshGuideNow;
      document.body.appendChild(b);
    }
    b.classList.toggle('hidden', !S.catalog && !S.sync.busy);
    b.classList.toggle('busy', !!RF.start);
    b.innerHTML = `${icon('refresh')}<span>${esc(refreshLabel())}</span>`;
  }
  async function refreshGuideNow() {
    if (RF.start) return;
    RF.start = Date.now();
    RF.timer = setInterval(paintRefreshBtn, 1000);
    paintRefreshBtn();
    S.epg = {}; S.lastEPG = null; S.teamMatches = null; S._dd = null;
    try { await refresh(); } catch (e) {}
    RF.took = Math.max(1, Math.round((Date.now() - RF.start) / 1000));
    RF.done = Date.now(); RF.start = 0;
    clearInterval(RF.timer);
    toast(`TV guide and channels refreshed in ${RF.took}s`);
    renderMain();
  }
  setInterval(() => { if (!RF.start) paintRefreshBtn(); }, 30000);

  /** Phone layout: which column of a multi-column screen is showing. */
  function mpane(cols, p, state) { if (!MOBILE || !cols) return; cols.dataset.mp = p; if (state) state.mp = p; else if (cols.closest('.view') && S.section === 'live') S.live.mp = p; }
  function categoryColumn(sec, state, specials, onPick) {
    const col = document.createElement('div');
    col.className = 'catcol';
    col.innerHTML = `<div style="padding:var(--top) 12px 8px" class="drag"><div class="field no-drag">${icon('search')}<input placeholder="Find category" class="catq"></div></div><div class="list"></div>`;
    const list = $('.list', col);
    const draw = (q) => {
      const fq = C.fold(q || '');
      if (sec.kind === 'live' && !fq && sec.categories.length) { drawGrouped(); return; }
      const cats = sec.categories.filter((c) => !fq || C.fold(c.name).includes(fq));
      list.innerHTML = specials.map((s) => `<button class="cat ${state.cat === s.id ? 'active' : ''}" data-cat="${s.id}">${icon(s.icon)}<span class="name">${esc(s.name)}</span>${s.count != null ? `<span class="n">${fmt.n(s.count)}</span>` : ''}</button>`).join('')
        + '<div class="sep"></div>'
        + cats.map((c) => `<button class="cat ${c.isHidden ? 'is-hidden' : ''} ${state.cat === c.id ? 'active' : ''}" data-cat="${esc(c.id)}"><span class="name">${esc(c.name)}</span>${c.isHidden ? `<span style="color:var(--warning)">${icon('eyeoff')}</span>` : ''}<span class="n">${fmt.n(c.count)}</span></button>`).join('')
        + (!sec.categories.length && S.catalog ? '<div class="muted tiny" style="padding:10px">No categories</div>' : '');
    };
    /** Live TV: Sports (Sky Sports, TNT, DAZN…), News, Kids… each opening to its sub-groups. */
    function drawGrouped() {
      const genre = genreLayout();
      const groups = genre ? guideFor(sec).slice() : liveGroupsFor(sec).slice();
      state.open = state.open || (genre ? { [(String(state.cat).match(/^g:(\w+)/) || [])[1] || 'ent']: true } : { sports: true });
      if (genre) groups.push({ id: 'provider', title: 'Provider’s own groups', subs: sec.categories.map((c) => { const p_ = C.splitCategoryName(c.name); return { id: 'c:' + c.id, catId: c.id, title: p_.title, code: p_.code, count: c.count }; }) });
      const sp = (s_) => `<button class="cat ${state.cat === s_.id ? 'active' : ''}" data-cat="${s_.id}">${icon(s_.icon)}<span class="name">${esc(s_.name)}</span>${s_.count != null ? `<span class="n">${fmt.n(s_.count)}</span>` : ''}</button>`;
      list.innerHTML = specials.map(sp).join('') + '<div class="sep"></div>'
        + groups.map((g) => {
          const open = !!state.open[g.id];
          const n = g.subs.reduce((a, x) => a + (x.count || 0), 0);
          return `<button class="cat grp ${open ? 'open' : ''}" data-grp="${g.id}">${g.code ? `<span class="code">${g.code}</span>` : ''}<span class="name">${esc(g.title)}</span><span class="n">${fmt.n(n)}</span><span class="chev">›</span></button>`
            + (open ? g.subs.map((x) => {
              const id = x.brand || x.folder ? x.id : x.catId;
              return `<button class="cat sub ${state.cat === id ? 'active' : ''}" data-cat="${esc(id)}">${x.code ? `<span class="code">${esc(x.code)}</span>` : ''}<span class="name">${esc(x.title)}</span><span class="n">${fmt.n(x.count || 0)}</span></button>`;
            }).join('') : '');
        }).join('');
    }
    draw('');
    $('.catq', col).oninput = (e) => draw(e.target.value);
    list.onclick = (e) => {
      const g = e.target.closest('[data-grp]');
      if (g) { state.open = state.open || {}; state.open[g.dataset.grp] = !state.open[g.dataset.grp]; draw($('.catq', col).value); return; }
      const b = e.target.closest('[data-cat]'); if (b) { state.cat = b.dataset.cat; $$('.cat', list).forEach((x) => x.classList.toggle('active', x === b)); onPick(); } };
    list.oncontextmenu = (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b || b.dataset.cat.startsWith('_')) return;
      const id = b.dataset.cat, kind = sec.kind, cur = S.lib.overrides[`cat:${kind}:${id}`];
      const c = sec.categories.find((x) => x.id === id);
      if (!c) return;
      const items = [];
      if (cur !== 'hide') items.push({ label: 'Hide this category', run: () => setCategoryOverride(kind, id, 'hide') });
      if (cur !== 'show' && c && c.isHidden) items.push({ label: 'Always show this category', run: () => setCategoryOverride(kind, id, 'show') });
      if (cur) items.push({ label: 'Reset this category to the language filter', run: () => setCategoryOverride(kind, id, null) });
      if (items.length) contextMenu(e, items);
    };
    return col;
  }
  function hiddenToggle(kind) {
    const on = S.showHidden.has(kind);
    const n = S.sections[kind].hiddenCount;
    if (MOBILE && !on && !n) return ''; // nothing hidden, and room is tight
    return `<button class="btn ghost small" data-hidden-toggle="${kind}" ${!on && !n ? 'disabled' : ''} title="Items without an accepted language marker are hidden. Show them to review or restore false positives.">${icon(on ? 'eyeoff' : 'eye')} ${on ? 'Hide filtered' : `Show hidden (${fmt.n(n)})`}</button>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hidden-toggle]');
    if (!b) return;
    const k = b.dataset.hiddenToggle;
    if (S.showHidden.has(k)) S.showHidden.delete(k); else S.showHidden.add(k);
    rebuildSections();
    renderMain();
  });
  const loadingHTML = (msg) => `<div class="empty"><div class="spinner"></div><div>${esc(msg)}</div></div>`;
  const emptyHTML = (ic, title, msg, btn) => `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3>${msg ? `<p>${esc(msg)}</p>` : ''}${btn || ''}</div>`;

  // ───────────────────────────── Home ─────────────────────────────
  function renderHome(main) {
    const h = new Date().getHours();
    const greet = h >= 5 && h < 12 ? 'Good morning' : h < 18 && h >= 12 ? 'Good afternoon' : 'Good evening';
    const a = S.account;
    const cwVod = C.Library.continueWatching(S.lib);
    // Live channels watched in the last 3 days sit in Continue watching too, newest first.
    const cwLive = C.Library.recent(S.lib, 'live', 8).filter((r) => Date.now() - (r.updatedAt || 0) < 3 * 86400000);
    const cw = cwVod.concat(cwLive).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const liveIn = new Set(cwLive.map((r) => String(r.id)));
    const rc = C.Library.recent(S.lib, 'live', 12).filter((r) => !liveIn.has(String(r.id)));
    const relM = newReleases(M(), 20);
    // Featured film for the hero: a well-rated new release, changes daily.
    let pool = newReleases(M(), 60).filter((m) => m.rating >= 6).sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 8);
    if (!pool.length) pool = M().recentlyAdded(8);
    const hero = pool.length ? pool[Math.floor(Date.now() / 86400000) % pool.length] : null;
    const hd = hero && S.movieCache[hero.id];
    if (hero && !hd && !S._heroLoading) { S._heroLoading = true; N.movieDetails(hero.id).then((r) => { S._heroLoading = false; if (r && r.data) { S.movieCache[hero.id] = r.data; if (S.section === 'home' && !S.player) renderMain(); } }); }
    const heroFav = hero && isFav('movie', hero.id);
    const heroBlock = hero ? heroHTML({ tall: true, kicker: `${yearOf(hero) >= THIS_YEAR ? 'New release' : 'Recently added'} · ${greet}`, title: hero.name, rating: (hd && hd.rating) || hero.rating, year: yearOf(hero),
      extra: [hd && hd.duration ? fmt.runtime(hd.duration) : '', MOBILE ? '' : (hero.ext || '').toUpperCase()], genres: genresOf(hd && hd.genre), plot: hd ? hd.plot : '', backdrop: hd && hd.backdrop, poster: hero.poster,
      buttons: [{ a: 'hero-play', play: true, label: 'Play' }, { a: 'hero-info', ic: 'info', label: 'More info' }, { a: 'hero-fav', ic: heroFav ? 'check' : 'plus', on: heroFav, label: heroFav ? 'In Favourites' : 'Add to Favourites' }] }) : '';
    const favs = S.lib.favourites.slice(0, 20);
    const newM = M().recentlyAdded(20), newS = SE().recentlyAdded(20);
    const banners = [];
    if (S.accountWarning) banners.push(`<div class="banner error">${icon('warn')}<span class="grow">${esc(S.accountWarning)}</span><button class="btn ghost small" data-act="edit-conn">Edit connection</button></div>`);
    if (S.sync.error) banners.push(`<div class="banner error">${icon('warn')}<span class="grow">${esc(S.sync.error)}</span><button class="btn ghost small" data-act="refresh">Retry</button></div>`);
    if (S.sync.warnings.length) banners.push(`<div class="banner warning">${icon('warn')}<span class="grow">Some content couldn't be refreshed and is showing cached data: ${esc(S.sync.warnings.join('; '))}</span><button class="btn ghost small" data-act="refresh">Retry</button></div>`);
    if (S.catalog && !L().items.length && !M().items.length && !SE().items.length && (S.catalog.live || []).length)
      banners.push(`<div class="banner info">${icon('info')}<span class="grow">Your language filter is hiding everything. Adjust the accepted keywords in Settings.</span><button class="btn ghost small" data-act="settings-filter">Open Settings</button></div>`);
    const tile = (id, label, ic, n, sub, hl) => `<button class="tile ${hl ? 'hl' : ''}" data-nav-go="${id}"><div class="row"><div class="ic">${icon(ic)}</div><span class="spacer"></span><div class="arrow">${icon('arrow')}</div></div><div class="big">${fmt.n(n)}</div><div class="lbl"><span>${label}</span><span>${sub}</span></div></button>`;
    const poster = (kind, it, sub) => `<div class="card" style="width:140px" data-open="${kind}:${it.id}"><div style="position:relative">${art(kind === 'movie' ? it.poster : it.cover, it.name, { icon: kind === 'movie' ? 'film' : 'tv' })}${isFav(kind, it.id) ? `<div class="badges"><span class="heart">${ficon('heart')}</span></div>` : ''}</div><div class="t">${esc(it.name)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div>`;
    main.innerHTML = `<div class="view${hero ? ' heroed' : ''}"><div class="topbar drag"></div><div class="scroll page" style="flex:1">${heroBlock}
      <div class="row libhead" style="align-items:flex-end;margin-top:${hero ? 26 : 0}px">
        <div><h1 style="${hero ? 'font-size:1.4em' : ''}">${hero ? 'Your library' : greet}</h1><div class="muted row" style="margin-top:6px;gap:8px">
          ${a ? `<span class="pill ${a.auth && (!a.status || a.status.toLowerCase() === 'active') ? '' : 'warn'}">${esc((a.status || 'Active').toUpperCase())}</span>` : ''}
          ${a && a.expiresAt ? `<span>Expires ${fmt.date(a.expiresAt)}</span>` : ''}
          ${a && a.maxConnections ? `<span>· ${a.maxConnections} connection${a.maxConnections === 1 ? '' : 's'}</span>` : ''}
          <span>· ${S.sync.busy ? esc((S.sync.progress || {}).message || 'Refreshing…') : S.catalog && S.catalog.syncedAt ? `Library updated ${fmt.ago(S.catalog.syncedAt)}` : 'Library not synced yet'}</span></div></div>
        <span class="spacer"></span>
        <button class="btn ghost" data-nav-go="search">${icon('search')} Search</button>
        <button class="btn primary" data-act="refresh" ${S.sync.busy ? 'disabled' : ''}>${S.sync.busy ? '<span class="spinner small" style="border-top-color:#000"></span> Refreshing…' : icon('refresh') + ' Refresh library'}</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:${banners.length ? 18 : 0}px">${banners.join('')}</div>
      ${!S.catalog && S.sync.busy ? `<div style="height:300px">${loadingHTML('Loading your library for the first time — large providers can take a minute…')}</div>` : `
      <div class="tiles">
        ${tile('live', 'Live TV', 'live', L().items.length, `${L().categories.length} groups`, true)}
        ${tile('movies', 'Movies', 'film', M().items.length, `${M().categories.length} categories`)}
        ${tile('series', 'TV Series', 'tv', SE().items.length, `${SE().categories.length} categories`)}
      </div>`}
      ${S.settings.teams.length && S.teamMatches && S.teamMatches.length ? `<div class="section-h"><h2>Your teams</h2><button class="btn ghost small" data-nav-go="matches">Match Finder</button></div><div class="hrow">${S.teamMatches.slice(0, 12).map((ev) => {
        const on = ev.start != null && ev.start <= Date.now() && ev.stop > Date.now();
        return `<div class="panel" style="width:280px;cursor:pointer;display:flex;flex-direction:column;gap:6px" data-team-ev="${esc(ev.team)}"><div class="row">${on ? '<span class="pill red">ON NOW</span>' : `<span class="mono" style="color:var(--accent);font-weight:700">${esc(whenLabel(ev))}</span>`}<span class="spacer"></span><span class="muted tiny">${ev.channels.length} ch</span></div>
          <b style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(ev.title)}</b></div>`;
      }).join('')}</div>` : ''}
 ${cw.length ? `<div class="section-h"><h2>Continue watching</h2></div><div class="hrow">${cw.map((r) => r.kind === 'live' ? `
        <div class="card wide live-cw" style="width:260px" data-resume="live:${esc(r.id)}"><div style="position:relative">${art(r.artwork, r.name, { fit: true, icon: 'tv' })}<div class="badges"><span class="pill red">LIVE</span></div></div>
        <div class="t">${esc(r.name)}</div><div class="s">Watched ${fmt.ago(r.updatedAt)}</div></div>` : `
        <div class="card wide" style="width:260px" data-resume="${r.kind}:${esc(r.id)}"><div style="position:relative">${art(r.wide || r.artwork, r.seriesName || r.name, { icon: r.kind === 'episode' ? 'tv' : 'film' })}<div class="bar"><div class="progress"><div style="width:${Math.round((r.position / r.duration) * 100)}%"></div></div></div></div>
        <div class="t">${esc(r.seriesName || r.name)}</div><div class="s">${r.kind === 'episode' ? `S${r.season} E${r.episode} · ` : ''}${fmt.dur(r.duration - r.position)} left</div></div>`).join('')}</div>` : ''}
      ${hero ? `<div class="section-h"><h2>More like ${esc(heroTitle(hero.name))}</h2></div><div class="hrow">${moreLike('movie', hero, 14).map((m) => poster('movie', m, ratingLine(m))).join('')}</div>` : ''}
      ${rc.length ? `<div class="section-h"><h2>${cw.length ? 'Earlier channels' : 'Recently watched channels'}</h2></div><div class="hrow">${rc.map((r) => `
        <div class="chan-tile" data-resume="live:${esc(r.id)}">${art(r.artwork, r.name, { fit: true, icon: 'tv' })}<div class="t">${esc(r.name)}</div></div>`).join('')}</div>` : ''}
      ${favs.length ? `<div class="section-h"><h2>Favourites</h2><button class="btn ghost small" data-nav-go="favourites">See all</button></div><div class="hrow">${favs.map((f) => `
        <div class="card ${f.kind === 'live' ? 'logo' : ''}" style="width:${f.kind === 'live' ? 200 : 140}px" data-fav="${f.kind}:${esc(f.id)}"><div style="position:relative">${art(f.artwork, f.name, { fit: f.kind === 'live', icon: f.kind === 'live' ? 'tv' : 'film' })}</div><div class="t">${esc(f.name)}</div><div class="s">${{ live: 'Channel', movie: 'Movie', series: 'Series' }[f.kind] || ''}</div></div>`).join('')}</div>` : ''}
      ${relM.length ? `<div class="section-h"><h2>New releases ${THIS_YEAR}–${THIS_YEAR + 1}</h2><button class="btn ghost small" data-rel="1">See all</button></div><div class="hrow">${relM.map((m) => poster('movie', m, ratingLine(m))).join('')}</div>` : ''}
      ${newM.length ? `<div class="section-h"><h2>Recently added movies</h2></div><div class="hrow">${newM.map((m) => poster('movie', m, ratingLine(m))).join('')}</div>` : ''}
      ${newS.length ? `<div class="section-h"><h2>Recently updated series</h2></div><div class="hrow">${newS.map((s) => poster('series', s, s.year)).join('')}</div>` : ''}
    </div></div>`;
    if (S.settings.teams.length && !S.teamMatches && S.catalog) loadTeamMatches();
    main.onclick = (e) => {
      const ha = e.target.closest('[data-a^="hero-"]');
      if (ha && hero) { const a = ha.dataset.a; if (a === 'hero-play') playMovie(hero, true); else if (a === 'hero-info') openDetail('movie', hero.id); else { toggleFav('movie', hero.id, hero.name, hero.poster); renderMain(); } return; }
      if (e.target.closest('[data-rel]')) { S.movies.cat = '_rel'; S.movies.detail = null; go('movies'); return; }
      const tm = e.target.closest('[data-team-ev]');
      if (tm) { S.matches.q = tm.dataset.teamEv; S.matches.results = null; go('matches'); return; }
      const t = e.target.closest('[data-nav-go],[data-act],[data-resume],[data-open],[data-fav]');
      if (!t) return;
      if (t.dataset.navGo) go(t.dataset.navGo);
      else if (t.dataset.act === 'refresh') refresh();
      else if (t.dataset.act === 'edit-conn') showConnect(true);
      else if (t.dataset.act === 'settings-filter') { S.pane = 'filtering'; go('settings'); }
      else if (t.dataset.resume) { const [k, id] = t.dataset.resume.split(':'); const r = C.Library.record(S.lib, k, id); if (r) resumeRecord(r); }
      else if (t.dataset.open) { const [k, id] = t.dataset.open.split(':'); openDetail(k, +id); }
      else if (t.dataset.fav) { const [k, id] = t.dataset.fav.split(':'); openFavourite(k, id); }
    };
    main.oncontextmenu = (e) => {
      const t = e.target.closest('[data-resume]');
      if (!t) return;
      const [k, id] = t.dataset.resume.split(':');
      contextMenu(e, [{ label: 'Remove from history', run: () => { C.Library.remove(S.lib, k, id); saveLib(); renderMain(); } }]);
    };
  }
  function openDetail(kind, id) {
    if (kind === 'movie') { const m = M().get(id) || (S.catalog.movies || []).find((x) => x.id === id); if (m) { S.movies.detail = m; go('movies'); } }
    else { const s = SE().get(id) || (S.catalog.series || []).find((x) => x.id === id); if (s) { S.series.detail = s; S.series.season = null; go('series'); } }
  }
  function findInCatalog(kind, id) {
    const key = { live: 'live', movie: 'movies', series: 'series' }[kind];
    const sec = S.sections[kind];
    return (sec && sec.get(+id)) || ((S.catalog && S.catalog[key]) || []).find((x) => String(x.id) === String(id)) || null;
  }
  function openFavourite(kind, id) {
    const it = (kind === 'live' && entryFor(id)) || findInCatalog(kind, id);
    if (!it) { toast('This item is no longer supplied by your provider'); return; }
    if (kind === 'live') playLive(it); else openDetail(kind, it.id);
  }

  // ───────────────────────────── Live TV ─────────────────────────────
  function liveGroupsFor(sec) {
    if (S._lg && S._lgFor === sec) return S._lg;
    S._lg = C.liveGroups(sec, S.settings.filter.languages || []); S._lgFor = sec;
    return S._lg;
  }
  // Default guide: category → broadcaster → channel. The provider's own groups are one setting (or one tap) away.
  const genreLayout = () => S.settings.guideLayout !== 'provider';
  function guideFor(sec) {
    if (S._gt && S._gtFor === sec) return S._gt;
    S._gt = C.guideTree(sec, S.settings.filter.languages || [], feedHealth()); S._gtFor = sec; S._gl = null;
    return S._gt;
  }
  function folder(id) {
    let first = null;
    for (const g of guideFor(L())) for (const x of g.subs) { if (x.id === id) return x; first = first || x; }
    return first;
  }
  /** The guide's entry (tidy name, backups) for a channel id. */
  function entryFor(id) {
    if (genreLayout()) { guideFor(L()); if (!S._gl) S._gl = C.guideLookup(S._gt); if (S._gl[id]) return S._gl[id]; }
    return L().get(+id);
  }
  const entriesFor = (list) => { const seen = new Set(); return list.map((x) => entryFor(x.id)).filter((c) => c && !seen.has(c.id) && seen.add(c.id)); };
  function brandSub(id) {
    for (const g of liveGroupsFor(L())) for (const x of g.subs) if (x.brand && x.id === id) return x;
    return null;
  }
  function liveChannels() {
    const st = S.live, sec = L();
    let list;
    if (String(st.cat).startsWith('g:')) list = (folder(st.cat) || { channels: [] }).channels;
    else if (st.cat === '_hidden') list = hiddenChannels();
    else if (st.cat === '_all') list = sec.items;
    else if (String(st.cat).startsWith('b:')) list = (brandSub(st.cat) || { channels: [] }).channels;
    else if (st.cat === '_fav') list = entriesFor(C.Library.favourites(S.lib, 'live'));
    else if (st.cat === '_recent') list = entriesFor(C.Library.recent(S.lib, 'live', 50));
    else list = sec.inCategory(st.cat);
    if (!/^(_fav|_recent|_hidden|g:)/.test(st.cat)) list = dedupeLive(list);
    const q = C.fold(st.q.trim());
    if (q) { const terms = q.split(/\s+/); list = list.filter((c) => { const n = C.fold(c.name); return terms.every((t) => n.includes(t)) || String(c.number) === st.q.trim(); }); }
    return list;
  }
  function liveTitle() {
    const st = S.live;
    if (String(st.cat).startsWith('b:')) return (brandSub(st.cat) || {}).title || 'Channels';
    if (String(st.cat).startsWith('g:')) {
      const f = folder(st.cat), g = f && guideFor(L()).find((x) => x.subs.includes(f));
      return !f ? 'Channels' : /^(epl|champ|l1|l2)$/.test(g.id) ? `${g.title}: ${f.title}` : f.title;
    }
    return { _hidden: 'Hidden channels', _all: 'All channels', _fav: 'Favourite channels', _recent: 'Recently watched' }[st.cat] || (L().categories.find((c) => c.id === st.cat) || {}).name || 'Channels';
  }
  function renderLive(main) {
    const sec = L(), hid = C.Library.hiddenChannels(S.lib).length ? hiddenChannels().length : 0;
    // Keep the highlighted folder real: switched layout, or a folder that's gone, falls back to the first one.
    if (genreLayout() && String(S.live.cat).startsWith('g:')) { const f = folder(S.live.cat); if (f) S.live.cat = f.id; }
    if ((!genreLayout() && String(S.live.cat).startsWith('g:')) || (S.live.cat === '_hidden' && !hid)) S.live.cat = genreLayout() ? (folder('') || { id: '_all' }).id : '_all';
    main.innerHTML = '<div class="view"><div class="cols"></div></div>';
    const cols = $('.cols', main);
    const specials = [
      { id: '_all', name: 'All channels', icon: 'grid', count: sec.items.length },
      { id: '_fav', name: 'Favourites', icon: 'heart', count: C.Library.favourites(S.lib, 'live').length },
      { id: '_recent', name: 'Recently watched', icon: 'clock' },
    ];
    if (hid) specials.push({ id: '_hidden', name: 'Hidden channels', icon: 'eyeoff', count: hid });
    const mid = document.createElement('div');
    mid.style.cssText = 'width:var(--midw);flex:none;display:flex;flex-direction:column;border-right:1px solid var(--border);background:var(--pane)';
    const detail = document.createElement('div');
    detail.className = 'live-detail';
    cols.append(categoryColumn(sec, S.live, specials, () => { localStorage.setItem('liveState', JSON.stringify({ cat: S.live.cat, v: 2 })); drawList(); mpane(cols, 'chans'); }), mid, detail);
    if (MOBILE) {
      cols.dataset.mp = S.live.mp || 'cats';
      cols.insertAdjacentHTML('beforeend', `<button class="mback to-cats" data-mp="cats">${icon('back')} Groups</button><button class="mback to-chans" data-mp="chans">${icon('back')} Channels</button>`);
      $$('.mback', cols).forEach((b) => { b.onclick = () => mpane(cols, b.dataset.mp, S.live); });
    }
    mid.innerHTML = `<div class="drag" style="padding:var(--top) 14px 10px;display:flex;flex-direction:column;gap:10px">
      <div class="row no-drag"><h2 class="lt" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></h2>${hiddenToggle('live')}</div>
      <div class="field no-drag">${icon('search')}<input class="chq" placeholder="Search channels or number" value="${esc(S.live.q)}"></div></div><div class="chlist" style="flex:1;min-height:0;display:flex;flex-direction:column"></div>`;
    const listBox = $('.chlist', mid);
    let grid = null, list = [], detailToken = 0;
    const row = (c) => {
      const playing = S.player && S.player.channel && S.player.channel.id === c.id;
      return `<div class="ch ${S.live.sel === c.id ? 'sel' : ''} ${playing ? 'playing' : ''} ${sec.hiddenIds.has(c.id) ? 'hid' : ''}">
        <span class="num mono">${c.number != null ? c.number : ''}</span>
        <span class="logo-box">${c.logo ? `<img src="${esc(c.logo)}" loading="lazy" alt="">` : `<span class="muted tiny">${esc(initials(c.name))}</span>`}</span>
        <span class="nm">${esc(c.name)}</span>${c.feeds > 1 ? `<span class="feeds" title="${c.feeds} copies of this channel — the best one plays, the others are automatic backups">${c.feeds} feeds</span>` : ''}
        <span class="flags">${c.hasArchive ? `<span title="Catch-up available">${icon('clock')}</span>` : ''}${sec.hiddenIds.has(c.id) ? `<span style="color:var(--warning)">${icon('eyeoff')}</span>` : ''}${isFavC(c) ? `<span class="fav">${ficon('heart')}</span>` : ''}</span><button class="chinfo" title="What's on" aria-label="What's on">${icon('info')}</button></div>`;
    };
    function drawList() {
      $('.lt', mid).textContent = liveTitle();
      list = liveChannels();
      if (!S.catalog) { listBox.innerHTML = S.sync.busy ? loadingHTML('Loading channels…') : emptyHTML('live', 'No library yet', 'Refresh to load your channels.'); grid = null; return; }
      if (!list.length) {
        grid = null;
        const msg = S.live.q ? 'Try a different name or channel number.' : S.live.cat === '_fav' ? 'Press and hold a channel, then choose Add to Favourites.'
          : sec.hiddenCount ? `${fmt.n(sec.hiddenCount)} channels are hidden by your language filter. Use “Show hidden” to review them.` : 'Your provider didn\'t supply channels for this group.';
        listBox.innerHTML = emptyHTML('tv', S.live.q ? 'No matches' : 'No channels here', msg);
        return;
      }
      if (!grid) {
        listBox.innerHTML = '';
        const el = document.createElement('div'); listBox.appendChild(el);
        grid = trackGrid(new VGrid(el, {
          list: true, rowHeight: 52, pad: 8, render: row,
          onClick: (c, i, e) => { // choosing a channel opens it; the ⓘ button shows what's on
            S.live.sel = c.id;
            if (e.target.closest('.chinfo')) { grid.refresh(); drawDetail(c); mpane(cols, 'detail', S.live); return; }
            if (e.detail > 1) return; // second half of a double-click
            grid.refresh(); drawDetail(c); playLive(c, list);
          },
          onContext: (c, i, e) => {
            const mine = C.feedIds(c).some((id) => S.lib.overrides[`live:${id}`] === 'hide');
            contextMenu(e, [
              { label: 'Watch', run: () => playLive(c, list) },
              { label: 'What\'s on', run: () => { S.live.sel = c.id; grid && grid.refresh(); drawDetail(c); mpane(cols, 'detail', S.live); } },
              { label: isFavC(c) ? 'Remove from Favourites' : 'Add to Favourites', run: () => { toggleFavC(c); if (S.live.cat === '_fav') drawList(); else grid && grid.refresh(); } },
              '-',
              mine ? { label: 'Show this channel again', run: () => hideChannel(c, false) } : { label: 'Hide channel', run: () => hideChannel(c, true) },
              ...(!mine && sec.hiddenIds.has(c.id) ? overrideItems('live', c.id).slice(0, 1) : []),
            ], c.name);
          },
        }));
      }
      grid.setItems(list);
      const i = list.findIndex((c) => c.id === S.live.sel);
      if (i >= 0) grid.scrollToIndex(i);
    }
    const onQ = debounce((v) => { S.live.q = v; drawList(); }, 120);
    $('.chq', mid).oninput = (e) => onQ(e.target.value);
    $('.chq', mid).onkeydown = (e) => {
      if (e.key === 'Enter' && list.length) { const c = list.find((x) => x.id === S.live.sel) || list[0]; playLive(c, list); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        let i = list.findIndex((x) => x.id === S.live.sel);
        i = Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
        if (list[i]) { S.live.sel = list[i].id; grid && grid.refresh(); grid && grid.scrollToIndex(i); drawDetail(list[i]); }
      }
    };
    drawList();
    const sel = S.live.sel && (list.find((x) => x.id === S.live.sel || (x.alts || []).some((a) => a.id === S.live.sel)) || sec.get(S.live.sel));
    if (sel) drawDetail(sel); else detail.innerHTML = emptyHTML('live', 'Select a channel', 'Click a channel to watch it, or press ⓘ to see what\'s on. Press and hold for favourites and hiding.');

    async function drawDetail(c) {
      const token = ++detailToken;
      let tab = 'upcoming';
      const archive = c.hasArchive && c.archiveDays > 0;
      const head = () => `
        <div class="row" style="gap:18px;margin-top:24px">${art(c.logo, c.name, { fit: true, icon: 'tv', style: 'width:140px;height:92px;border-radius:16px;border:1px solid var(--border);flex:none' })}
          <div style="min-width:0"><h2 style="font-size:1.6em">${esc(c.name)}</h2><div class="muted" style="margin-top:4px">${[c.number != null ? `Ch ${c.number}` : '', sec.categoryName(c) || '', archive ? `${c.archiveDays}-day catch-up` : ''].filter(Boolean).map(esc).join(' · ')}</div></div></div>
        <div class="row"><button class="btn primary" data-a="watch">${ficon('play')} Watch live</button>
          <button class="btn ghost" data-a="fav">${isFavC(c) ? ficon('heart') + ' Favourited' : icon('heart') + ' Favourite'}</button>
          ${c.feeds > 1 ? `<button class="btn ghost" data-a="check" ${S.checking ? 'disabled' : ''}>${S.checking === c.id ? `<span class="spinner small"></span> Checking… ${esc(S.checkProgress || '')}` : `${icon('check')} Check the ${c.feeds} feeds`}</button>` : ''}</div>
        ${c.feeds > 1 ? `<div class="muted tiny">Best of ${c.feeds} copies of this channel. If one stops working, the player switches to the next automatically.</div>` : ''}`;
      detail.innerHTML = head() + loadingHTML('Loading guide…');
      const wire = () => {
        detail.onclick = (e) => {
          const b = e.target.closest('[data-a],[data-tab],[data-catchup]');
          if (!b) return;
          if (b.dataset.a === 'watch') playLive(c, list.length ? list : [c]);
          if (b.dataset.a === 'fav') { toggleFavC(c); drawDetail(c); grid && grid.refresh(); }
          if (b.dataset.a === 'epg') drawDetail(c, true);
          if (b.dataset.a === 'check') checkFeeds(c, () => { if (S.live.sel === c.id) { drawDetail(c); grid && grid.refresh(); } });
          if (b.dataset.tab) { tab = b.dataset.tab; paint(); }
          if (b.dataset.catchup) { const p = past.find((x) => x.id === b.dataset.catchup); if (p) playCatchup(c, p); }
        };
      };
      wire();
      const all = await getEPG(c, arguments[1]);
      if (token !== detailToken) return;
      const now = Date.now();
      const upcoming = all.filter((e) => e.end > now);
      const past = archive ? all.filter((e) => e.end <= now && e.start >= now - c.archiveDays * 86400000).reverse() : [];
      const cur = upcoming.find((e) => e.start <= now);
      function paint() {
        detail.innerHTML = head()
          + (cur ? `<div class="panel now-card"><div class="row"><span class="pill">NOW</span><span class="muted">${fmt.time(cur.start)} – ${fmt.time(cur.end)}</span><span class="spacer"></span><span class="muted">${Math.max(0, Math.round((cur.end - now) / 60000))} min left</span></div>
            <h3>${esc(cur.title)}</h3>${cur.description ? `<div class="muted">${esc(cur.description)}</div>` : ''}<div class="progress"><div style="width:${Math.round(((now - cur.start) / (cur.end - cur.start)) * 100)}%"></div></div></div>` : '')
          + (archive ? `<div><div class="seg"><button data-tab="upcoming" class="${tab === 'upcoming' ? 'on' : ''}">Upcoming</button><button data-tab="catchup" class="${tab === 'catchup' ? 'on' : ''}">Catch-up</button></div></div>` : '')
          + (tab === 'upcoming'
            ? `<div><h3 style="margin-bottom:6px">Up next</h3>${upcoming.filter((e) => e !== cur).slice(0, 12).map((e) => `<div class="epg-row"><span class="tm mono">${fmt.time(e.start)}</span><div><div>${esc(e.title)}</div>${e.description ? `<p>${esc(e.description)}</p>` : ''}</div></div>`).join('') || '<div class="muted">No programme information is available for this channel.</div>'}</div>`
            : `<div><h3>Catch-up</h3><div class="muted tiny" style="margin-bottom:6px">Programmes from the last ${c.archiveDays} days</div>${past.slice(0, 200).map((e) => `<div class="epg-row catch" data-catchup="${esc(e.id)}"><span class="tm">${fmt.dayTime(e.start)}</span><span style="flex:1">${esc(e.title)}</span>${icon('play')}</div>`).join('') || '<div class="muted">Your provider hasn\'t published past programmes for this channel.</div>'}</div>`)
          + `<div class="row muted tiny"><span>${S.lastEPG ? `Guide updated ${fmt.ago(S.lastEPG)}` : ''}</span><span class="spacer"></span><button class="btn ghost small" data-a="epg">${icon('refresh')} Refresh guide</button></div>`;
      }
      paint();
    }
  }
  /** Tests each copy of a channel in turn (one connection at a time) and remembers which ones work. */
  async function checkFeeds(c, repaint) {
    if (!N.probeStreams || S.checking) return;
    const feeds = [c].concat(c.alts || []);
    S.checking = c.id; S.checkProgress = `0/${feeds.length}`; repaint();
    N.onProbeProgress((p) => { S.checkProgress = `${p.done}/${p.total}`; repaint(); });
    const r = await N.probeStreams(feeds.map((f) => f.id));
    S.checking = null;
    const ok = [], dead = [];
    Object.keys((r && r.results) || {}).forEach((id) => (r.results[id] ? ok : dead).push(id));
    markFeeds(ok, dead);
    const sec = L(), catName = (id) => { const x = sec.categories.find((k) => k.id === id); return x ? x.name : ''; };
    const re = C.groupChannels(feeds, catName, feedHealth())[0];
    if (re) Object.assign(c, { id: re.id, logo: re.logo, epgId: re.epgId, categoryId: re.categoryId, alts: re.alts, feeds: re.feeds });
    S.live.sel = c.id;
    toast(r && r.error ? (r.error.message || 'Couldn\'t check feeds') : `${ok.length} of ${feeds.length} feeds work${dead.length ? ' · broken ones moved to the back' : ''}`);
    repaint();
  }
  async function getEPG(ch, force) {
    const max = Math.max(5, S.settings.epgMinutes) * 60000;
    const c = S.epg[ch.id];
    if (!force && c && Date.now() - c.at < max) return c.list;
    const r = await N.epg(ch.id, !!(ch.hasArchive && ch.archiveDays > 0));
    const list = (r && r.data) || [];
    S.epg[ch.id] = { at: Date.now(), list };
    S.lastEPG = Date.now();
    return list;
  }

  // ───────────────────────────── Movies & Series ─────────────────────────────
  function vodItems(key) {
    const kind = key === 'movies' ? 'movie' : 'series';
    const st = S[key], sec = S.sections[kind];
    let list;
    if (st.cat === '_all') list = sec.items;
    else if (st.cat === '_new') list = sec.recentlyAdded(300);
    else if (st.cat === '_rel') list = newReleases(sec);
    else if (st.cat === '_watched') {
      if (kind === 'movie') list = C.Library.recent(S.lib, 'movie', 80).map((r) => sec.get(+r.id)).filter(Boolean);
      else { const seen = new Set(); list = S.lib.history.filter((r) => r.seriesId != null && !seen.has(r.seriesId) && seen.add(r.seriesId)).map((r) => sec.get(+r.seriesId)).filter(Boolean); }
    } else if (st.cat === '_fav') list = C.Library.favourites(S.lib, kind).map((f) => sec.get(+f.id)).filter(Boolean);
    else list = sec.inCategory(st.cat);
    const q = C.fold(st.q.trim());
    if (q) { const terms = q.split(/\s+/); list = list.filter((x) => { const n = C.fold(x.name); return terms.every((t) => n.includes(t)); }); }
    if (st.minRating) list = list.filter((x) => (x.rating || 0) >= st.minRating);
    if (st.cat === '_watched') return list;
    if (st.cat === '_new' && st.sort === 'newest') return list;
    const by = {
      title: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      newest: (a, b) => (b.added || 0) - (a.added || 0), rating: (a, b) => (b.rating || 0) - (a.rating || 0) || yearOf(b) - yearOf(a),
      year: (a, b) => yearOf(b) - yearOf(a) || (b.added || 0) - (a.added || 0),
    }[st.sort];
    return by ? list.slice().sort(by) : list;
  }
  function renderVod(key) {
    const main = $('#main');
    const st = S[key];
    if (st.detail) { (key === 'movies' ? renderMovieDetail : renderSeriesDetail)(main, st.detail); return; }
    const kind = key === 'movies' ? 'movie' : 'series';
    const sec = S.sections[kind];
    const label = key === 'movies' ? 'movies' : 'series';
    main.innerHTML = '<div class="view"><div class="cols"></div></div>';
    const cols = $('.cols', main);
    const specials = [
      { id: '_all', name: `All ${label}`, icon: 'grid', count: sec.items.length },
      { id: '_new', name: key === 'movies' ? 'Recently added' : 'Recently updated', icon: 'sparkle' },
      { id: '_rel', name: `New releases ${THIS_YEAR}–${THIS_YEAR + 1}`, icon: 'star' },
      { id: '_watched', name: key === 'movies' ? 'Recently watched' : 'Watching', icon: 'clock' },
      { id: '_fav', name: 'Favourites', icon: 'heart', count: C.Library.favourites(S.lib, kind).length },
    ];
    const right = document.createElement('div');
    right.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column';
    cols.append(categoryColumn(sec, st, specials, () => { draw(); mpane(cols, 'grid'); }), right);
    if (MOBILE) cols.dataset.mp = 'grid';
    right.innerHTML = `<div class="toolbar drag" style="padding-top:var(--top)">
      ${MOBILE ? `<button class="btn ghost small mcats no-drag">${icon('grid')} Categories</button>` : ''}<h2 class="vt" style="min-width:0"></h2><span class="muted vn"></span><span class="spacer"></span>
      <div class="field no-drag" style="width:220px">${icon('search')}<input class="vq" placeholder="Filter ${label}" value="${esc(st.q)}"></div>
      <select class="no-drag vs" title="Sort">${[['newest', 'Recently added'], ['year', 'Newest releases'], ['rating', 'Top rated'], ['title', 'A–Z'], ['provider', 'Provider order']].map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select class="no-drag vr" title="Minimum rating">${[[0, 'Any rating'], [6, 'Rated 6+'], [7, 'Rated 7+'], [8, 'Rated 8+']].map(([v, l]) => `<option value="${v}" ${(st.minRating || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span class="no-drag">${hiddenToggle(kind)}</span></div><div class="vbox" style="flex:1;min-height:0;display:flex;flex-direction:column"></div>`;
    const box = $('.vbox', right);
    if (MOBILE) $('.mcats', right).onclick = () => mpane(cols, 'cats');
    let grid = null;
    const card = (it) => {
      const rec = kind === 'movie' ? C.Library.record(S.lib, 'movie', it.id) : null;
      const pos = rec && C.resumePosition(rec);
      const hidden = sec.hiddenIds.has(it.id);
      const sub = ratingLine(it);
      return `<div class="card ${hidden ? 'dim' : ''}"><div style="position:relative">${art(kind === 'movie' ? it.poster : it.cover, it.name, { icon: kind === 'movie' ? 'film' : 'tv' })}
        <div class="badges">${hidden ? '<span class="pill warn">Hidden</span>' : ''}${isFav(kind, it.id) ? `<span class="heart">${ficon('heart')}</span>` : ''}</div>
        ${pos ? `<div class="bar"><div class="progress"><div style="width:${Math.round((rec.position / rec.duration) * 100)}%"></div></div></div>` : ''}</div>
        <div class="t">${esc(it.name)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div>`;
    };
    function draw() {
      const title = { _rel: `New releases ${THIS_YEAR}–${THIS_YEAR + 1}`, _all: `All ${label}`, _new: key === 'movies' ? 'Recently added' : 'Recently updated', _watched: key === 'movies' ? 'Recently watched' : 'Watching', _fav: `Favourite ${label}` }[st.cat]
        || (sec.categories.find((c) => c.id === st.cat) || {}).name || label;
      $('.vt', right).textContent = title;
      const items = vodItems(key);
      $('.vn', right).textContent = fmt.n(items.length);
      if (!S.catalog) { grid = null; box.innerHTML = S.sync.busy ? loadingHTML(`Loading ${label}…`) : emptyHTML(kind === 'movie' ? 'film' : 'tv', 'No library yet', 'Refresh to load your content.'); return; }
      if (!items.length) {
        grid = null;
        box.innerHTML = emptyHTML(kind === 'movie' ? 'film' : 'tv', 'Nothing to show', sec.hiddenCount && !st.q ? `${fmt.n(sec.hiddenCount)} ${label} are hidden by your language filter.` : 'Try another category or search.');
        return;
      }
      if (!grid) {
        box.innerHTML = '';
        const el = document.createElement('div'); box.appendChild(el);
        grid = trackGrid(new VGrid(el, {
          minWidth: 150, ratio: 1.5, extra: 52, render: card,
          onClick: (it) => { st.detail = it; if (key === 'series') S.series.season = null; renderMain(); },
          onContext: (it, i, e) => contextMenu(e, [
            ...(kind === 'movie' ? [{ label: 'Play', run: () => playMovie(it, true) }] : []),
            { label: isFav(kind, it.id) ? 'Remove from Favourites' : 'Add to Favourites', run: () => { toggleFav(kind, it.id, it.name, it.poster || it.cover); grid.refresh(); } },
            '-', ...overrideItems(kind, it.id),
          ]),
        }));
      }
      grid.setItems(items);
    }
    const onQ = debounce((v) => { st.q = v; draw(); }, 150);
    $('.vq', right).oninput = (e) => onQ(e.target.value);
    $('.vs', right).onchange = (e) => { st.sort = e.target.value; localStorage.setItem(key === 'movies' ? 'movieSort' : 'seriesSort', st.sort); draw(); };
    $('.vr', right).onchange = (e) => { st.minRating = +e.target.value; localStorage.setItem(key === 'movies' ? 'movieMinRating' : 'seriesMinRating', st.minRating); draw(); };
    draw();
  }

  async function renderMovieDetail(main, m) {
    const rec = () => C.Library.record(S.lib, 'movie', m.id);
    let d = S.movieCache[m.id] || null;
    const paint = () => {
      const r = rec(), pos = C.resumePosition(r), fav = isFav('movie', m.id);
      const ext = (d && d.ext) || m.ext;
      const buttons = pos ? [{ a: 'resume', play: true, label: `Resume from ${fmt.dur(pos)}` }, { a: 'start', ic: 'refresh', label: 'Start over' }] : [{ a: 'start', play: true, label: 'Play' }];
      buttons.push({ a: 'fav', ic: fav ? 'check' : 'plus', on: fav, label: fav ? 'In Favourites' : 'Add to Favourites' });
      if (r && r.position > 0) buttons.push({ a: 'clear', ic: 'x', label: 'Clear progress' });
      main.innerHTML = `<div class="view scroll"><button class="icon-btn back" data-a="back" title="Back">${icon('back')}</button>
        ${heroHTML({ tall: true, kicker: M().categoryName(m) || 'Movie', title: m.name, rating: (d && d.rating) || m.rating, year: yearOf(m) || (d && d.year),
          extra: [d && d.duration ? fmt.runtime(d.duration) : d && d.durationText, ext && !MOBILE ? ext.toUpperCase() : ''], genres: genresOf(d && d.genre), tags: pos ? [`${fmt.dur(pos)} watched`] : [],
          plot: d ? d.plot || (d.error ? 'More details aren\'t available right now.' : '') : 'Loading…', backdrop: d && d.backdrop, poster: (d && d.poster) || m.poster, buttons,
          after: (d && d.cast ? `<div class="credit"><b>Cast</b><span>${esc(d.cast)}</span></div>` : '') + (d && d.director ? `<div class="credit"><b>Director</b><span>${esc(d.director)}</span></div>` : '') })}
        ${likeRow('movie', moreLike('movie', m))}</div>`;
      $('.view', main).addEventListener('click', (e) => { const c = e.target.closest('[data-like]'); if (c) { const it = M().get(+c.dataset.like.split(':')[1]); if (it) { S.movies.detail = it; renderMain(); } } });
      $('.view', main).onclick = (e) => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'back') { S.movies.detail = null; renderMain(); }
        if (a === 'resume') playMovie(m, true, ext);
        if (a === 'start') playMovie(m, false, ext);
        if (a === 'fav') { toggleFav('movie', m.id, m.name, m.poster); paint(); }
        if (a === 'clear') { C.Library.remove(S.lib, 'movie', m.id); saveLib(); paint(); }
      };
    };
    paint();
    if (!d) {
      const r = await N.movieDetails(m.id);
      d = r.data || { error: true };
      if (r.data) S.movieCache[m.id] = r.data;
      if (S.section === 'movies' && S.movies.detail === m) paint();
    }
  }

  async function loadSeries(id, force) {
    const c = S.seriesCache[id];
    if (!force && c && Date.now() - c.fetchedAt < 6 * 3600000) return c;
    const r = await N.seriesDetails(id);
    if (r.data) { S.seriesCache[id] = r.data; saveSeriesCache(); return r.data; }
    if (c) return c;
    throw r.error;
  }
  async function renderSeriesDetail(main, s, force) {
    let d = S.seriesCache[s.id] || null, err = null;
    const paint = () => {
      const fav = isFav('series', s.id);
      const seasons = d ? C.playableSeasons(d) : [];
      const sugg = d && C.Episodes.suggested(d, S.lib);
      if (d && (S.series.season == null || !seasons.includes(S.series.season))) S.series.season = (sugg && sugg.season) || seasons[0];
      const eps = d ? d.episodes.filter((e) => e.season === S.series.season) : [];
      const sname = (n) => { const x = d.seasons.find((z) => z.number === n); return x && x.name && x.name.toLowerCase() !== `season ${n}` ? x.name : `Season ${n}`; };
      let playLabel = '';
      if (sugg) { const rp = C.resumePosition(C.Library.record(S.lib, 'episode', sugg.id)); playLabel = `${rp ? 'Resume' : sugg.id === d.episodes[0].id ? 'Play' : 'Continue'} S${sugg.season} E${sugg.number}`; }
      const sbtns = [];
      if (sugg) sbtns.push({ a: 'play-sugg', play: true, label: playLabel });
      sbtns.push({ a: 'fav', ic: fav ? 'check' : 'plus', on: fav, label: fav ? 'In Favourites' : 'Add to Favourites' }, { a: 'reload', ic: 'refresh', label: 'Refresh episodes' });
      main.innerHTML = `<div class="view scroll"><button class="icon-btn back" data-a="back" title="Back">${icon('back')}</button>
        ${heroHTML({ kicker: SE().categoryName(s) || 'Series', title: s.name, rating: s.rating, year: s.year || yearOf(s), extra: [d ? `${seasons.length} season${seasons.length === 1 ? '' : 's'}` : ''],
          genres: genresOf((d && d.genre) || s.genre), tags: sugg && d && sugg.id !== d.episodes[0].id ? [`Up next: S${sugg.season} E${sugg.number}`] : [],
          plot: (d && d.plot) || s.plot || (d ? '' : 'Loading…'), backdrop: (d && d.backdrop) || s.backdrop, poster: s.cover, buttons: sbtns })}
        <div style="padding:10px 36px 40px">
          ${err ? emptyHTML('warn', 'Couldn\'t load episodes', `${err.message || ''} ${err.hint || ''}`, '<button class="btn primary" data-a="reload">Try again</button>')
            : !d ? loadingHTML('Loading episodes…')
            : !seasons.length ? emptyHTML('tv', 'No episodes yet', 'Your provider hasn\'t published episodes for this series.')
            : `<div class="seasons">${seasons.map((n) => `<button class="season ${n === S.series.season ? 'active' : ''}" data-season="${n}">${esc(sname(n))}</button>`).join('')}</div>
               <div>${eps.map((e) => {
                 const r = C.Library.record(S.lib, 'episode', e.id);
                 return `<div class="ep" data-ep="${esc(e.id)}">${art(e.image || s.cover, e.title, { icon: 'tv', extra: `<div class="play">${ficon('play')}</div>${r && r.duration ? `<div class="bar" style="position:absolute;left:6px;right:6px;bottom:6px;z-index:3"><div class="progress"><div style="width:${r.completed ? 100 : Math.round((r.position / r.duration) * 100)}%"></div></div></div>` : ''}` })}
                   <div class="body"><div class="row"><span><span class="e">E${e.number}</span><b>${esc(e.title)}</b></span><span class="spacer"></span>${r && r.completed ? `<span class="muted tiny">${icon('check')} Watched</span>` : ''}${e.duration ? `<span class="muted tiny">${fmt.runtime(e.duration)}</span>` : ''}</div>${e.plot ? `<p>${esc(e.plot)}</p>` : ''}</div></div>`;
               }).join('')}</div>`}
        </div>${likeRow('series', moreLike('series', s))}</div>`;
      $('.view', main).onclick = (ev) => {
        const lk = ev.target.closest('[data-like]'); if (lk) { const it = SE().get(+lk.dataset.like.split(':')[1]); if (it) { S.series.detail = it; S.series.season = null; renderMain(); } return; }
        const b = ev.target.closest('[data-a],[data-season],[data-ep]'); if (!b) return;
        if (b.dataset.season) { S.series.season = +b.dataset.season; paint(); return; }
        if (b.dataset.ep) { const e = d.episodes.find((x) => x.id === b.dataset.ep); if (e) playEpisode(e, s); return; }
        const a = b.dataset.a;
        if (a === 'back') { S.series.detail = null; renderMain(); }
        if (a === 'fav') { toggleFav('series', s.id, s.name, s.cover); paint(); }
        if (a === 'play-sugg' && sugg) playEpisode(sugg, s);
        if (a === 'reload') { renderSeriesDetail(main, s, true); }
      };
    };
    paint();
    if (!d || force) {
      try { d = await loadSeries(s.id, force); err = null; } catch (e) { err = e || { message: 'Unknown error' }; }
      if (S.section === 'series' && S.series.detail === s) paint();
    }
  }

  // ───────────────────────────── Match Finder ─────────────────────────────
  let epgIndex = null, epgIndexFor = null;
  /** epg id (lowercase) → live streams, across the WHOLE catalogue (foreign channels included). */
  function streamsByEpg() {
    if (epgIndex && epgIndexFor === S.catalog) return epgIndex;
    epgIndex = new Map();
    for (const st of (S.catalog && S.catalog.live) || []) {
      const k = (st.epgId || '').toLowerCase();
      if (!k) continue;
      if (!epgIndex.has(k)) epgIndex.set(k, []);
      epgIndex.get(k).push(st);
    }
    epgIndexFor = S.catalog;
    return epgIndex;
  }
  const liveCatName = (st) => {
    if (!S.catalog) return '';
    if (!S._liveCatMap || S._liveCatMapFor !== S.catalog) { S._liveCatMap = new Map((S.catalog.liveCategories || []).map((c) => [c.id, c.name])); S._liveCatMapFor = S.catalog; }
    return S._liveCatMap.get(st.categoryId) || '';
  };
  function langTag(st) {
    const src = `${st.name} ${liveCatName(st)}`;
    const m = /^\s*[|[(]?\s*([A-Z]{2,5})\s*[|:\])-]/.exec(st.name) || /^\s*[|[(]?\s*([A-Z]{2,5})\s*[|:\])-]/.exec(liveCatName(st));
    return m ? m[1] : (/[؀-ۿ]/.test(src) ? 'AR' : '');
  }
  /** Fixture channels and club channels found by name: works even when the provider publishes no listings. */
  function channelSearch(q) {
    const items = (S.catalog && S.catalog.live) || [];
    const locked = S.unlocked || !S.settings.pinHash ? new Set() : lockedIds('live');
    const r = C.searchChannelNames(items.filter((st) => !locked.has(st.categoryId)), (id) => liveCatName({ categoryId: id }), q);
    return r;
  }
  function whenLabel(ev) {
    if (ev.start == null) return ev.timeLabel || 'Match channel';
    const d = new Date(ev.start), today = d.toDateString() === new Date().toDateString();
    return (today ? 'Today' : d.toLocaleDateString([], { weekday: 'short' })) + ' ' + fmt.time(ev.start);
  }
  /** Channels for one guide event, best first: your languages, then HD, then the rest. */
  function eventStreams(ev) {
    if (ev.streams) return ev.streams;
    const idx = streamsByEpg();
    const accepted = new Set((S.settings.filter.languages || []).map((x) => x.toUpperCase()));
    const locked = S.unlocked || !S.settings.pinHash ? new Set() : lockedIds('live');
    const out = [], seen = new Set();
    for (const ch of ev.channels) for (const st of idx.get(ch) || []) {
      if (seen.has(st.id) || locked.has(st.categoryId)) continue;
      seen.add(st.id);
      out.push(st);
    }
    const score = (st) => {
      const tag = langTag(st);
      let sc = accepted.has(tag) ? 0 : 10;
      if (/ᴴᴰ|\bHD\b|FHD|4K|ᵁᴴᴰ/i.test(st.name)) sc -= 2;
      if (/\b(SD|LQ)\b/i.test(st.name)) sc += 2;
      return sc;
    };
    return out.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
  }
  async function runMatchSearch() {
    const M_ = S.matches, q = M_.q.trim();
    if (q.length < 2) { M_.results = null; paintMatches(); return; }
    M_.names = channelSearch(q); M_.guideEmpty = false;
    M_.loading = true; M_.error = null; paintMatches();
    const now = Date.now();
    const r = await N.guideSearch(q, { matchesOnly: M_.matchesOnly, from: now - 3 * 3600000, to: now + M_.days * 86400000, limit: 300 });
    if (q !== S.matches.q.trim()) return;
    M_.loading = false;
    if (r.error) { M_.error = r.error; M_.results = []; }
    else { M_.results = r.results; M_.fetchedAt = r.fetchedAt; M_.guideEmpty = r.programmes === 0; }
    paintMatches();
  }
  function renderMatches(main) {
    const M_ = S.matches;
    main.innerHTML = `<div class="view mf"><div class="drag" style="height:44px"></div>
      <div class="no-drag mf-top" style="padding:0 32px">
        <div class="row" style="align-items:flex-end"><div><h1>Match Finder</h1><div class="muted" style="margin-top:4px">Type a club or competition to see every channel showing it — in any language.</div></div></div>
        <div class="searchbar">${icon('ball')}<input id="mq" placeholder="e.g. Barcelona, Arsenal, Champions League" value="${esc(M_.q)}" spellcheck="false">
          <button class="btn ghost small" id="msave" title="Save as one of your teams">${icon('star')} Save team</button></div>
        <div class="row" style="flex-wrap:wrap;gap:8px" id="mteams"></div>
        <div class="row mf-tools" style="margin:12px 0 4px;gap:14px">
          <div class="seg">${[[1, 'Today'], [3, 'Next 3 days'], [8, 'Next 7 days']].map(([d, l]) => `<button data-days="${d}" class="${M_.days === d ? 'on' : ''}">${l}</button>`).join('')}</div>
          <label class="check"><input type="checkbox" id="monly" ${M_.matchesOnly ? 'checked' : ''}>Matches only</label>
          <span class="spacer"></span><span class="muted tiny" id="mstatus"></span>
          <button class="btn ghost small" id="mrefresh">${icon('refresh')} Update guide</button>
        </div>
      </div>
      <div class="scroll" id="mres" style="flex:1;padding:8px 32px 32px"></div></div>`;
    const input = $('#mq');
    input.oninput = debounce(() => { M_.q = input.value; runMatchSearch(); }, 250);
    input.onkeydown = (e) => { if (e.key === 'Enter') { M_.q = input.value; runMatchSearch(); } };
    $('#msave').onclick = () => {
      const t = input.value.trim();
      if (!t) return;
      if (!S.settings.teams.some((x) => x.toLowerCase() === t.toLowerCase())) { S.settings.teams = S.settings.teams.concat(t); saveSettings(); S.teamMatches = null; toast(`${t} saved to your teams`); }
      paintTeams();
    };
    $$('[data-days]', main).forEach((b) => { b.onclick = () => { M_.days = +b.dataset.days; $$('[data-days]', main).forEach((x) => x.classList.toggle('on', x === b)); runMatchSearch(); }; });
    $('#monly').onchange = (e) => { M_.matchesOnly = e.target.checked; runMatchSearch(); };
    $('#mrefresh').onclick = async () => {
      M_.loading = true; paintMatches();
      const r = await N.guideRefresh();
      M_.loading = false;
      if (r.error) { M_.error = r.error; paintMatches(); } else { toast('TV guide updated'); S.teamMatches = null; runMatchSearch(); }
    };
    paintTeams();
    input.focus();
    if (M_.q && !M_.results) runMatchSearch(); else paintMatches();
  }
  function paintTeams() {
    const box = $('#mteams'); if (!box) return;
    box.innerHTML = S.settings.teams.length ? `<span class="muted tiny">Your teams:</span>` + S.settings.teams.map((t, i) => `<span class="chip" style="cursor:pointer" data-team="${esc(t)}">${esc(t)}<button data-team-del="${i}" title="Remove">${icon('x')}</button></span>`).join('') : '';
    box.onclick = (e) => {
      const d = e.target.closest('[data-team-del]');
      if (d) { e.stopPropagation(); S.settings.teams = S.settings.teams.filter((_, i) => i !== +d.dataset.teamDel); saveSettings(); S.teamMatches = null; paintTeams(); return; }
      const t = e.target.closest('[data-team]');
      if (t) { S.matches.q = t.dataset.team; $('#mq').value = t.dataset.team; runMatchSearch(); }
    };
  }
  function paintMatches() {
    const res = $('#mres'), status = $('#mstatus');
    if (!res) return;
    const M_ = S.matches;
    if (status) status.textContent = M_.fetchedAt ? `Guide updated ${fmt.ago(M_.fetchedAt)}` : '';
    if (M_.loading) { res.innerHTML = loadingHTML(M_.results ? 'Searching…' : 'Loading the TV guide — the first time takes a few seconds…'); return; }
    if (!M_.results) { res.innerHTML = emptyHTML('ball', 'Find your team', 'Searches your provider\'s TV guide and channel names across every channel, including foreign ones. Nicknames work too — “Saints” finds Southampton.'); return; }
    const named = (M_.names && M_.names.matches) || [], clubs = (M_.names && M_.names.clubs) || [];
    if (!M_.results.length && !named.length && !clubs.length) {
      res.innerHTML = M_.error ? emptyHTML('warn', 'Couldn\'t load the TV guide', `${M_.error.message} ${M_.error.hint || ''}`, '<button class="btn primary" id="mretry">Try again</button>')
        : emptyHTML('ball', `Nothing found for “${M_.q}”`, M_.guideEmpty ? 'Your provider isn\'t publishing TV listings right now, and no channels are named after this team. Try the club\'s full name or a nickname.' : `Nothing in your provider's guide for the selected days. Try a wider range${M_.matchesOnly ? ', untick “Matches only”' : ''}, or check the spelling.`);
      if (M_.error) $('#mretry').onclick = runMatchSearch;
      return;
    }
    const now = Date.now();
    const days = new Map();
    for (const ev of M_.results) {
      const d = new Date(ev.start);
      const key = d.toDateString();
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(ev);
    }
    const dayLabel = (k) => { const d = new Date(k); const t = new Date(); const tm = new Date(Date.now() + 86400000); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === tm.toDateString() ? 'Tomorrow' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }); };
    let html = '', idx = 0;
    const evs = [];
    if (M_.guideEmpty || M_.error) html += `<div class="note-bar">${icon('info')}<span>Your provider's TV listings are empty right now, so these are channels named after the match or the club.</span></div>`;
    const chipsFor = (i, streams, show) => `<div class="chips mf-chips" style="padding-left:106px">${show.map((st) => {
        const tag = langTag(st);
        return `<button class="btn ghost small" data-play="${i}:${st.id}" title="${esc(liveCatName(st))}">${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${esc(st.name.replace(/^\s*[A-Z0-9]{2,5}\s*[:|-]\s*/, ''))}<span style="color:var(--accent)">${ficon('play')}</span></button>`;
      }).join('')}${streams.length > show.length ? `<button class="btn ghost small" data-more="${i}">+${streams.length - show.length} more</button>` : ''}</div>`;
    if (named.length) {
      html += `<div class="section-h"><h2>Match channels</h2></div>`;
      for (const ev of named) {
        const streams = ev.streams, i = idx++;
        evs.push({ ev, streams });
        const show = M_.expanded[i] ? streams : streams.slice(0, 8);
        html += `<div class="panel mf-ev" style="margin-bottom:12px;display:flex;flex-direction:column;gap:10px">
          <div class="row mf-row" style="align-items:flex-start">
            <div class="mf-time" style="width:96px;flex:none;white-space:nowrap"><div class="mono" style="font-size:1.2em;font-weight:700;color:var(--accent)">${esc(ev.start != null ? fmt.time(ev.start) : ev.timeLabel || '—')}</div><div class="muted tiny">${ev.start != null ? esc(whenLabel(ev).split(' ')[0]) : 'Kick-off'}</div></div>
            <div class="mf-text" style="flex:1;min-width:0"><h3 style="font-size:1.05em">${esc(ev.title)}</h3><div class="muted tiny" style="margin-top:4px">Found in channel names</div></div>
            <div class="muted tiny mf-count" style="flex:none">${streams.length} channel${streams.length === 1 ? '' : 's'}</div></div>
          ${chipsFor(i, streams, show)}</div>`;
      }
    }
    if (clubs.length) {
      const i = idx++; evs.push({ ev: null, streams: clubs });
      const show = M_.expanded[i] ? clubs : clubs.slice(0, 12);
      html += `<div class="section-h"><h2>Club channels</h2></div><div class="panel" style="margin-bottom:12px">${chipsFor(i, clubs, show).replace('padding-left:106px', 'padding-left:0')}</div>`;
    }
    if (M_.results.length && (named.length || clubs.length)) html += `<div class="section-h"><h2>In the TV guide</h2></div>`;
    for (const [k, list] of days) {
      html += `<div class="section-h"><h2>${esc(dayLabel(k))}</h2></div>`;
      for (const ev of list) {
        const streams = eventStreams(ev);
        const i = idx++;
        evs.push({ ev, streams });
        const liveNow = ev.start <= now && ev.stop > now;
        const ended = ev.stop <= now;
        const show = M_.expanded[i] ? streams : streams.slice(0, 8);
        html += `<div class="panel mf-ev" style="margin-bottom:12px;display:flex;flex-direction:column;gap:10px;${ended ? 'opacity:.6' : ''}">
          <div class="row mf-row" style="align-items:flex-start">
            <div class="mf-time" style="width:96px;flex:none;white-space:nowrap"><div class="mono" style="font-size:1.2em;font-weight:700;color:var(--accent)">${fmt.time(ev.start)}</div><div class="muted tiny">${fmt.time(ev.stop)}</div></div>
            <div class="mf-text" style="flex:1;min-width:0"><div class="row" style="gap:8px">${liveNow ? '<span class="pill red">ON NOW</span>' : ended ? '<span class="pill warn">ENDED</span>' : ''}<h3 style="font-size:1.05em">${esc(ev.title)}</h3></div>
              ${ev.desc ? `<div class="muted tiny" style="margin-top:4px">${esc(ev.desc)}</div>` : ''}</div>
            <div class="muted tiny mf-count" style="flex:none">${streams.length} channel${streams.length === 1 ? '' : 's'}</div></div>
          ${streams.length ? chipsFor(i, streams, show)
            : '<div class="muted tiny" style="padding-left:106px">Listed in the guide, but none of your channels are linked to it.</div>'}
        </div>`;
      }
    }
    res.innerHTML = html;
    res.onclick = (e) => {
      const more = e.target.closest('[data-more]');
      if (more) { M_.expanded[+more.dataset.more] = true; paintMatches(); return; }
      const p = e.target.closest('[data-play]');
      if (!p) return;
      const [i, id] = p.dataset.play.split(':');
      const { streams } = evs[+i];
      const st = streams.find((x) => String(x.id) === id);
      if (st) playLive(st, streams);
    };
  }
  /** Upcoming matches for saved teams (home screen). */
  async function loadTeamMatches() {
    if (!S.settings.teams.length || S.teamMatches) return;
    S.teamMatches = [];
    const now = Date.now();
    for (const t of S.settings.teams.slice(0, 6)) {
      for (const ev of channelSearch(t).matches.slice(0, 6)) S.teamMatches.push(Object.assign({ team: t, channels: ev.streams }, ev));
      const r = await N.guideSearch(t, { matchesOnly: true, from: now - 2 * 3600000, to: now + 8 * 86400000, limit: 6 });
      if (r.results) for (const ev of r.results) if (ev.stop > now && !S.teamMatches.some((x) => x.title === ev.title && Math.abs(x.start - ev.start) < 600000)) S.teamMatches.push(Object.assign({ team: t }, ev));
    }
    S.teamMatches = S.teamMatches.filter((e) => e.start == null || (e.stop || e.start + 7200000) > now);
    S.teamMatches.sort((a, b) => (a.start == null) - (b.start == null) || (a.start || 0) - (b.start || 0));
    if (S.section === 'home' && !S.player) renderMain();
  }

  // ───────────────────────────── Favourites ─────────────────────────────
  function renderFavourites(main) {
    const k = S.favKind;
    const favs = C.Library.favourites(S.lib, k);
    const cnt = (x) => C.Library.favourites(S.lib, x).length;
    main.innerHTML = `<div class="view"><div class="toolbar drag" style="padding:var(--top) 32px 12px"><h1>Favourites</h1><span class="spacer"></span>
      <div class="seg no-drag">${[['live', 'Channels'], ['movie', 'Movies'], ['series', 'Series']].map(([v, l]) => `<button data-k="${v}" class="${k === v ? 'on' : ''}">${l} (${cnt(v)})</button>`).join('')}</div></div>
      <div class="scroll" style="flex:1;padding:12px 32px 32px">${favs.length ? `<div class="grid" style="${k === 'live' ? 'grid-template-columns:repeat(auto-fill,minmax(200px,1fr))' : ''}">${favs.map((f) => {
        const ok = !!findInCatalog(f.kind, f.id);
        return `<div class="card ${k === 'live' ? 'logo' : ''} ${ok ? '' : 'dim'}" data-fav="${f.kind}:${esc(f.id)}"><div style="position:relative">${art(f.artwork, f.name, { fit: k === 'live', icon: k === 'live' ? 'tv' : 'film' })}<div class="badges"><span class="heart">${ficon('heart')}</span></div></div>
          <div class="t">${esc(f.name)}</div>${ok ? '' : '<div class="s">No longer available from your provider</div>'}</div>`;
      }).join('')}</div>` : emptyHTML('heart', 'No favourites yet', 'Use the heart button on any channel, movie or series to keep it here.')}</div></div>`;
    main.onclick = (e) => {
      const s = e.target.closest('[data-k]'); if (s) { S.favKind = s.dataset.k; renderMain(); return; }
      const f = e.target.closest('[data-fav]'); if (f) { const [kk, id] = f.dataset.fav.split(':'); openFavourite(kk, id); }
    };
    main.oncontextmenu = (e) => {
      const f = e.target.closest('[data-fav]'); if (!f) return;
      const [kk, id] = f.dataset.fav.split(':');
      const fav = S.lib.favourites.find((x) => x.kind === kk && x.id === id);
      contextMenu(e, [{ label: 'Remove from Favourites', run: () => { toggleFav(kk, id, fav.name, fav.artwork); renderMain(); } }]);
    };
  }

  // ───────────────────────────── Search ─────────────────────────────
  function renderSearch(main) {
    main.innerHTML = `<div class="view"><div class="drag" style="height:44px"></div><div style="padding:0 32px" class="no-drag">
      <div class="searchbar">${icon('search')}<input id="sq" placeholder="Search channels, movies, series and episodes" value="${esc(S.search.q)}" spellcheck="false"></div></div>
      <div class="scroll" id="sres" style="flex:1;padding:8px 32px 32px"></div></div>`;
    const input = $('#sq'), res = $('#sres');
    const run = () => {
      const q = S.search.q.trim();
      if (q.length < 2) { res.innerHTML = emptyHTML('search', 'Search your library', 'Matches partial titles, ignoring case and accents. Content hidden by your language filter isn\'t included. Episodes are searchable for series you\'ve opened.'); return; }
      const ch = L().search(q, 60), mv = M().search(q, 120), se = SE().search(q, 120);
      const terms = C.fold(q).split(/\s+/);
      const eps = [];
      for (const d of Object.values(S.seriesCache)) {
        const s = SE().get(d.seriesId);
        if (!s || SE().hiddenIds.has(s.id)) continue;
        for (const e of d.episodes) if (terms.every((t) => C.fold(e.title).includes(t))) { eps.push([s, e]); if (eps.length >= 60) break; }
        if (eps.length >= 60) break;
      }
      if (!ch.length && !mv.length && !se.length && !eps.length) { res.innerHTML = emptyHTML('search', `No results for “${q}”`, 'Check the spelling, or review hidden content from the Movies, Series or Live TV sections.'); return; }
      const posterCard = (kind, it) => `<div class="card" data-open="${kind}:${it.id}"><div style="position:relative">${art(kind === 'movie' ? it.poster : it.cover, it.name, { icon: kind === 'movie' ? 'film' : 'tv' })}${isFav(kind, it.id) ? `<div class="badges"><span class="heart">${ficon('heart')}</span></div>` : ''}</div><div class="t">${esc(it.name)}</div><div class="s">${kind === 'movie' ? 'Movie' : 'Series'}</div></div>`;
      res.innerHTML = (ch.length ? `<div class="section-h"><h2>Live channels</h2><span class="muted">${ch.length} found</span></div><div class="grid rows">${ch.map((c) => `
          <div class="result-row" data-live="${c.id}">${art(c.logo, c.name, { fit: true, icon: 'tv', style: 'width:56px;height:38px;border-radius:8px;flex:none' })}<div style="flex:1;min-width:0"><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</div><div class="muted tiny">${esc(L().categoryName(c) || 'Live')}</div></div><span style="color:var(--accent)">${ficon('play')}</span></div>`).join('')}</div>` : '')
        + (mv.length ? `<div class="section-h"><h2>Movies</h2><span class="muted">${mv.length} found</span></div><div class="grid">${mv.map((m) => posterCard('movie', m)).join('')}</div>` : '')
        + (se.length ? `<div class="section-h"><h2>Series</h2><span class="muted">${se.length} found</span></div><div class="grid">${se.map((s) => posterCard('series', s)).join('')}</div>` : '')
        + (eps.length ? `<div class="section-h"><h2>Episodes</h2><span class="muted">${eps.length} found in series you've opened</span></div><div class="grid rows">${eps.map(([s, e], i) => `
          <div class="result-row" data-ep="${i}">${art(e.image || s.cover, e.title, { icon: 'tv', style: 'width:110px;height:62px;border-radius:8px;flex:none' })}<div style="flex:1;min-width:0"><div>${esc(e.title)}</div><div class="muted tiny">${esc(s.name)} · S${e.season} E${e.number}</div></div><span style="color:var(--accent)">${ficon('play')}</span></div>`).join('')}</div>` : '');
      res.onclick = (ev) => {
        const t = ev.target.closest('[data-live],[data-open],[data-ep]'); if (!t) return;
        if (t.dataset.live) { const c = ch.find((x) => x.id === +t.dataset.live); playLive(c, ch); }
        else if (t.dataset.open) { const [k, id] = t.dataset.open.split(':'); openDetail(k, +id); }
        else { const [s, e] = eps[+t.dataset.ep]; playEpisode(e, s); }
      };
    };
    input.oninput = debounce(() => { S.search.q = input.value; run(); }, 160);
    input.focus();
    run();
  }

  // ───────────────────────────── Settings ─────────────────────────────
  const PANES = [
    ['account', 'Account', 'user'], ['profiles', 'Profiles', 'user'], ['sync', 'Sync devices', 'refresh'], ['appearance', 'Appearance', 'eye'], ['filtering', 'Content filtering', 'filter'], ['playback', 'Playback & display', 'play'],
    ['subtitles', 'Subtitles & audio', 'cc'], ['epg', 'TV guide', 'calendar'], ['favourites', 'Favourites & history', 'heart'],
    ['parental', 'Parental controls', 'shield'], ['library', 'Library', 'refresh'], ['application', 'Application', 'info'],
  ];
  let settingsUnlocked = false;
  function setSetting(path, value, rebuild) {
    const parts = path.split('.');
    let o = S.settings;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = value;
    saveSettings();
    if (rebuild) { rebuildSections(); renderSidebar(); }
  }
  const card = (h, body, foot) => `<div class="s-card"><div class="h">${esc(h)}</div><div class="panel">${body}</div>${foot ? `<div class="foot">${esc(foot)}</div>` : ''}</div>`;
  const srow = (label, sub, right) => `<div class="s-row"><div class="lbl">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>${right || ''}</div>`;
  const check = (path, label, sub, val) => `<label class="check"><input type="checkbox" data-set="${path}" ${val ? 'checked' : ''}><span>${esc(label)}${sub ? `<br><small class="muted">${esc(sub)}</small>` : ''}</span></label>`;
  const select = (path, val, opts) => `<select data-set="${path}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const chips = (path, words, sugg) => `<div class="chips" data-chips="${path}">${words.map((w, i) => `<span class="chip">${esc(w)}<button data-chip-del="${i}">${icon('x')}</button></span>`).join('')}
      <span class="chip-input"><input placeholder="Add…" data-chip-add><button data-chip-plus>${icon('plus')}</button></span></div>
      ${(() => { const left = (sugg || []).filter((s) => !words.some((w) => w.toUpperCase() === s)); return left.length ? `<div class="row tiny muted">Suggestions: ${left.map((s) => `<button class="btn ghost small" data-chip-sugg="${s}">${s}</button>`).join('')}</div>` : ''; })()}`;

  function renderSettings(main) {
    if (S.settings.lockSettings && S.settings.pinHash && !settingsUnlocked) {
      main.innerHTML = `<div class="view">${emptyHTML('lock', 'Settings are locked', 'Enter your parental PIN to change settings.', '<div class="row"><input type="password" class="input" id="pin" placeholder="PIN" style="width:140px"><button class="btn primary" id="pinok">Unlock</button></div>')}</div>`;
      const ok = async () => { if (await sha256('iptv:' + $('#pin').value) === S.settings.pinHash) { settingsUnlocked = true; renderMain(); } else toast('Incorrect PIN'); };
      $('#pinok').onclick = ok; $('#pin').onkeydown = (e) => { if (e.key === 'Enter') ok(); };
      $('#pin').focus();
      return;
    }
    main.innerHTML = `<div class="view"><div class="settings"><nav><div class="drag" style="height:44px"></div>${PANES.map(([id, l, ic]) => `<button class="nav-item ${S.pane === id ? 'active' : ''}" data-pane="${id}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>
      <div class="content"><div class="drag" style="height:44px"></div><h1 style="font-size:1.6em">${esc(PANES.find((p) => p[0] === S.pane)[1])}</h1><div id="pane"></div></div></div></div>`;
    $('nav', main).onclick = (e) => { const b = e.target.closest('[data-pane]'); if (b) { S.pane = b.dataset.pane; renderMain(); } };
    const pane = $('#pane', main);
    if (MOBILE) { const n = $('.settings nav', main), on = $('.nav-item.active', n); if (on) n.scrollLeft = on.offsetLeft - (n.clientWidth - on.offsetWidth) / 2; }
    paintPane(pane);
    pane.addEventListener('change', (e) => {
      const t = e.target;
      if (!t.dataset.set) return;
      let v = t.type === 'checkbox' ? t.checked : t.type === 'range' || t.dataset.num ? Number(t.value) : t.value;
      if (t.tagName === 'SELECT' && /^\d+$/.test(t.value) && t.dataset.num !== undefined) v = Number(t.value);
      const rebuild = t.dataset.set.startsWith('filter.');
      setSetting(t.dataset.set, v, rebuild);
      if (t.dataset.set === 'guideLayout') { S.live.cat = v === 'genre' ? 'g:ent:bbc' : '_all'; S.live.open = null; localStorage.setItem('liveState', JSON.stringify({ cat: S.live.cat, v: 2 })); }
      if (t.dataset.set === 'theme' || t.dataset.set === 'size') applyLook();
      paintPane(pane);
    });
    pane.addEventListener('input', (e) => {
      const t = e.target;
      if (t.type === 'range' && t.dataset.set) { const lbl = t.parentElement.querySelector('.rv'); if (lbl) lbl.textContent = t.value + (t.dataset.unit || ''); }
    });
    pane.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-chip-add]')) addChip(e.target); });
    pane.addEventListener('click', (e) => {
      const t = e.target;
      const box = t.closest('[data-chips]');
      if (box) {
        const path = box.dataset.chips;
        const get = () => path.split('.').reduce((o, k) => o[k], S.settings);
        const del = t.closest('[data-chip-del]');
        if (del) { const arr = get().slice(); arr.splice(+del.dataset.chipDel, 1); setSetting(path, arr, true); paintPane(pane); return; }
        if (t.closest('[data-chip-plus]')) { addChip($('[data-chip-add]', box)); return; }
      }
      const sg = t.closest('[data-chip-sugg]');
      if (sg) { const path = sg.closest('.panel').querySelector('[data-chips]').dataset.chips; const arr = path.split('.').reduce((o, k) => o[k], S.settings).concat(sg.dataset.chipSugg); setSetting(path, arr, true); paintPane(pane); return; }
      const a = t.closest('[data-act]');
      if (a) settingsAction(a.dataset.act, a, pane);
    });
    function addChip(input) {
      const box = input.closest('[data-chips]');
      const path = box.dataset.chips;
      const cur = path.split('.').reduce((o, k) => o[k], S.settings);
      const add = input.value.split(',').map((x) => x.trim()).filter((x) => x && !cur.some((w) => w.toUpperCase() === x.toUpperCase()));
      if (!add.length) return;
      setSetting(path, cur.concat(add), true);
      paintPane(pane);
      const ni = $(`[data-chips="${path}"] [data-chip-add]`, pane); ni && ni.focus();
    }
  }

  async function paintPane(pane) {
    const s = S.settings, f = s.filter, a = S.account;
    let html = '';
    switch (S.pane) {
      case 'account':
        html = card('Connection', srow('Server', S.info.connection ? S.info.connection.server : 'Not connected') + srow('Username', S.info.connection ? S.info.connection.username : '—')
          + srow('Password', MOBILE ? 'Encrypted on this device' : 'Encrypted with your Mac\'s Keychain')
          + `<div class="row"><button class="btn primary small" data-act="edit-conn">Edit or replace connection…</button><button class="btn ghost small" data-act="check">Check status</button><span class="spacer"></span><button class="btn ghost small danger" data-act="remove-conn">Remove connection…</button></div>`)
          + (S.accountWarning ? `<div class="banner error" style="margin-top:14px">${icon('warn')}<span class="grow">${esc(S.accountWarning)}</span></div>` : '')
          + card('Subscription', a ? [srow('Status', null, `<span style="color:${a.status && a.status.toLowerCase() !== 'active' ? 'var(--warning)' : 'var(--success, #00E07E)'}">${esc(a.status || 'Active')}</span>`),
            a.expiresAt ? srow('Expires', null, fmt.date(a.expiresAt)) : '', a.maxConnections ? srow('Connections', null, `${a.activeConnections || 0} active of ${a.maxConnections}`) : '',
            a.isTrial ? srow('Trial account', null, icon('check')) : '', a.allowedFormats.length ? srow('Stream formats', null, esc(a.allowedFormats.join(', '))) : ''].join('') : '<div class="muted">No account information yet.</div>',
          'Shown only when your provider reports it.')
          + await serversCard();
        break;
      case 'profiles':
        html = card('Profiles', S.profiles.list.map((x) => `<div class="s-row"><div class="row grow" style="gap:12px">${avatar(x, 34)}<div><b>${esc(x.name)}</b>${x.id === S.profiles.currentId ? ' <span class="pill">Watching now</span>' : ''}<div class="muted tiny">${x.pin ? 'PIN lock on' : 'No PIN'}</div></div></div>
            <div class="row">${x.id !== S.profiles.currentId ? `<button class="btn ghost small" data-act="prof-use" data-id="${esc(x.id)}">Switch to</button>` : ''}<button class="btn ghost small" data-act="prof-edit" data-id="${esc(x.id)}">Edit…</button></div></div>`).join('')
          + `<div><button class="btn primary small" data-act="prof-add" ${S.profiles.list.length >= 8 ? 'disabled' : ''}>${icon('plus')} Add profile</button></div>`,
          'Everyone shares your IPTV login, but each profile keeps its own favourites, continue watching, teams and theme. Profiles sync to your other devices when Sync is on.')
          + card('When the app opens', `<label class="s-row"><span class="grow">Ask "Who's watching?"</span><input type="checkbox" data-act="prof-ask" ${S.profiles.ask !== false ? 'checked' : ''}></label>`, 'Only shown when there\'s more than one profile.');
        break;
      case 'sync': {
        const st = S.sync2 || {};
        if (!C.Sync.configured()) { html = card('Sync', '<div class="muted">Sync isn\'t set up in this version yet.</div>'); break; }
        html = st.space
          ? card('This Mac is synced', srow('Status', st.error ? esc(st.error) : st.busy ? 'Syncing…' : st.last ? `Last synced ${fmt.ago(st.last)}` : 'Not synced yet', `<button class="btn ghost small" data-act="sync-now" ${st.busy ? 'disabled' : ''}>Sync now</button>`)
              + srow('Add another device', S.pairCode ? `On your Firestick go to Settings → Sync devices → Enter a code. This code works for 15 minutes.` : 'Shows a code to type on your Firestick (or another Mac).',
                S.pairCode ? `<b class="mono" style="font-size:1.6em;letter-spacing:.12em;color:var(--accent)">${esc(C.Sync.formatCode(S.pairCode))}</b>` : `<button class="btn primary small" data-act="sync-code">Show a code</button>`)
              + srow('Stop syncing on this Mac', 'Your favourites and history stay on this Mac; they just stop updating from your other devices.', '<button class="btn ghost small danger" data-act="sync-off">Turn off</button>')
              + srow('Delete synced data', 'Erases the copy held by the sync service and turns sync off here. Turn sync off on your other devices first.', '<button class="btn ghost small danger" data-act="sync-wipe">Delete…</button>'),
            'Syncs favourites, Continue Watching and resume points, recent channels, your teams, theme and buffering setting. Your IPTV login and password are never synced.')
          : card('Sync your devices', `<div class="muted">Keep favourites, Continue Watching and your teams the same on this Mac and your Firestick.</div>
              <div class="row" style="gap:10px;flex-wrap:wrap"><button class="btn primary small" data-act="sync-start">Start syncing from this Mac</button>
              <span class="muted tiny">or, if another device is already syncing:</span>
              <div class="field" style="width:190px">${icon('key')}<input id="synccode" placeholder="Code, e.g. K7Q2-9XMB" spellcheck="false" maxlength="9" style="text-transform:uppercase"></div>
              <button class="btn ghost small" data-act="sync-join">Join</button></div>${st.error ? `<div class="banner error">${icon('warn')}<span class="grow">${esc(st.error)}</span></div>` : ''}`,
            'Your IPTV login and password are never synced. Each device keeps its own.');
        break;
      }
      case 'appearance':
        html = card('TV guide', srow('Layout', 'By category sorts channels into Entertainment, News, Sport and so on, then by broadcaster.', select('guideLayout', s.guideLayout || 'genre', [['genre', 'By category (recommended)'], ['provider', 'Provider’s own groups']]))) + card('Theme', `<div class="seg">${THEMES.map(([id, l]) => `<button data-act="theme:${id}" class="${(s.theme || 'dark') === id ? 'on' : ''}">${l}</button>`).join('')}</div>`, 'Greyscale also shows artwork in black and white.')
          + (MOBILE ? '' : card('Screen size', `<div class="size-pick">${SIZES.map((x) => `<button data-act="size:${x.id}" class="${sizeOf(s.size).id === x.id ? 'on' : ''}"><span class="aa" style="font-size:${Math.round(26 * x.zoom)}px">Aa</span><b>${x.label}</b><small>${x.d}</small></button>`).join('')}</div>`, 'Shortcuts: ⌘+ bigger, ⌘− smaller, ⌘0 standard.'));
        break;
      case 'filtering': {
        const smart = f.mode !== 'keywords';
        html = card('Language filter', check('filter.enabled', 'Only show content in my language', null, f.enabled)
          + srow('How to decide', null, select('filter.mode', f.mode || 'smart', [['smart', 'Smart English (recommended)'], ['keywords', 'Keyword rule (advanced)']]))
          + (smart
            ? `<div><div style="margin-bottom:8px">Accepted language / country codes</div>${chips('filter.languages', f.languages || C.DEFAULT_FILTER.languages, ['EN', 'ENG', 'UK', 'US', 'CA', 'AU', 'IE', 'NZ'])}</div>
               <div class="muted tiny">Reads labels such as “EN - Title”, “UK| News”, “ENGLISH SERIES”, and hides labels such as “DE -”, “FR|”, “TURKISH …”, “NORDIC …” or non-Latin script.</div>`
              + check('filter.showUnlabelled', 'Show categories with no language label', 'e.g. “NEW FILMS” or “BOX SETS”. These are usually in English.', f.showUnlabelled !== false)
            : `<div><div style="margin-bottom:8px">Show items whose name contains</div>${chips('filter.include', f.include, ['ALL', 'ENG', 'EN', 'ENGLISH', 'UK', 'US'])}</div>`
              + srow('Matching', null, select('filter.matchMode', f.matchMode, [['contains', 'Name contains keyword'], ['wholeWord', 'Keyword is a separate word or tag']]))
              + check('filter.inheritFromCategory', 'Also show items in categories that carry a marker', 'e.g. “Inception” inside the “ENG | Movies” category', f.inheritFromCategory))
          + check('filter.alwaysShowSports', 'Always show sports channels in Live TV, in any language', 'So you never miss a match that\'s only on a foreign channel', f.alwaysShowSports !== false)
          + `<div class="row"><span>Apply to</span>${[['live', 'Live TV'], ['movie', 'Movies'], ['series', 'TV Series']].map(([k, l]) => `<label class="check"><input type="checkbox" data-applies="${k}" ${f.appliesTo.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div>`,
          `Tip: press and hold${MOBILE ? '' : ' (or right-click)'} any category in Live TV, Movies or Series to hide it or always show it. Nothing is deleted, and you can bring hidden items back at any time.`)
          + card('Exclusions', `<div><div style="margin-bottom:8px">Always hide items or categories containing</div>${chips('filter.exclude', f.exclude, MOBILE ? ['ADULT', '4K', 'PPV'] : ['XXX', 'ADULT', '4K', 'PPV'])}</div>`)
          + card('Review hidden content', [['live', 'Live channels', 'live'], ['movie', 'Movies', 'movies'], ['series', 'Series', 'series']].map(([k, l, sec]) => srow(l, `${fmt.n(S.sections[k].hiddenCount)} hidden`, `<button class="btn ghost small" data-act="review" data-kind="${k}" data-sec="${sec}">Review</button>`)).join('')
            + srow('Manual corrections', `${Object.keys(S.lib.overrides).length} items or categories always shown or hidden by you`, `<button class="btn ghost small" data-act="reset-overrides" ${Object.keys(S.lib.overrides).length ? '' : 'disabled'}>Reset all</button>`)
            + '<div><button class="btn ghost small" data-act="reset-filter">Restore default filter</button></div>');
        break;
      }
      case 'playback':
        html = card('Series', check('autoplayNext', 'Automatically play the next episode', null, s.autoplayNext)
          + (MOBILE ? '' : srow('Countdown before next episode', null, select('autoplayCountdown', s.autoplayCountdown, [[5, '5 seconds'], [10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']]).replace('<select', '<select data-num'))))
          + (MOBILE ? '' : card('Live TV', srow('Live stream format', 'If a stream fails, the other format is tried automatically.', select('liveFormat', s.liveFormat, [['ts', 'MPEG-TS (.ts) – most compatible'], ['m3u8', 'HLS (.m3u8)']]))
            + (a && a.allowedFormats.length ? `<div class="muted tiny">Your provider allows: ${esc(a.allowedFormats.join(', '))}</div>` : ''))
          + card('Display', srow('Default aspect ratio', null, select('defaultAspect', s.defaultAspect, [['auto', 'Auto'], ['16:9', '16:9'], ['4:3', '4:3'], ['fit', 'Fit'], ['fill', 'Fill']]))
            + check('openFullscreen', 'Open the player in full screen', null, s.openFullscreen)))
          + card('Buffering', srow('Buffering protection', (BUFFERS.find((b) => b[0] === s.buffer) || BUFFERS[1])[2], select('buffer', s.buffer || 'balanced', BUFFERS.map((b) => [b[0], b[1]])))
            + srow('Test connection speed', S.speed ? S.speed.d : 'Checks how fast this Mac can download from your provider (about 10 seconds).', `<span class="row" style="gap:10px">${S.speed ? `<b class="mono">${esc(S.speed.v)}</b>` : ''}<button class="btn ghost small" data-act="speed" ${S.speedBusy ? 'disabled' : ''}>${S.speedBusy ? 'Testing…' : 'Run test'}</button></span>`),
            'If a live channel keeps stalling, the player switches it to a steadier stream format by itself.')
          + (MOBILE ? '' : card('Keyboard shortcuts', [['Space', 'Play / pause'], ['← / →', 'Back 10 s / forward 30 s'], ['↑ / ↓  or ⌘↑ / ⌘↓', 'Channel up / down (live)'], ['⌘L', 'Previous channel'], ['⇧⌘N', 'Next episode'],
            ['A or ⌥⌘A', 'Cycle aspect ratio'], ['⌘D', 'Favourite'], ['F or double-click', 'Full screen'], ['M', 'Mute'], ['Esc', 'Exit full screen / close player'], ['⌘1–6', 'Switch section (⌘5 Match Finder)'], ['⌘F', 'Search'], ['⌘R', 'Refresh library']]
            .map(([k, l]) => `<div class="row"><kbd style="width:170px">${k}</kbd><span>${l}</span></div>`).join('')));
        break;
      case 'subtitles': {
        const langs = [['', 'Off / provider default'], ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['ar', 'Arabic'], ['tr', 'Turkish'], ['pl', 'Polish'], ['nl', 'Dutch'], ['hi', 'Hindi']];
        html = card('Audio', srow('Preferred audio language', null, select('audioLang', s.audioLang, langs)), 'Used when a film or channel has more than one language.')
          + (MOBILE ? card('Subtitles', '<div class="muted">Pick subtitles with the speech bubble button while you\'re watching.</div>', 'They\'re there when the film or channel has them.') : card('Subtitles', srow('Preferred subtitles', null, select('subtitleLang', s.subtitleLang, langs))
            + srow('Size', null, select('subtitleSize', s.subtitleSize, [[75, 'Small'], [100, 'Medium'], [130, 'Large'], [165, 'Extra large']]).replace('<select', '<select data-num')),
          'Subtitles are available only when the stream contains them (common for HLS and MP4, rare for live TV).'));
        break;
      }
      case 'epg':
        html = card('Programme guide', srow('Source', null, 'Provider (Xtream Codes EPG)')
          + srow('Refresh guide every', null, select('epgMinutes', s.epgMinutes, [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [180, '3 hours'], [360, '6 hours']]).replace('<select', '<select data-num'))
          + srow('Last updated', S.lastEPG ? fmt.ago(S.lastEPG) : 'Not loaded yet', '<button class="btn ghost small" data-act="clear-epg">Clear guide cache</button>'),
        'Guide data loads per channel when you open it, so large guides don\'t slow the app down.');
        break;
      case 'favourites':
        html = card('Favourites', [['live', 'Channels'], ['movie', 'Movies'], ['series', 'Series']].map(([k, l]) => srow(l, `${C.Library.favourites(S.lib, k).length} saved`, `<button class="btn ghost small" data-act="clear-fav" data-kind="${k}">Clear</button>`)).join('')
          + '<div><button class="btn ghost small" data-act="goto-fav">Manage favourites…</button></div>')
          + card('Viewing history', srow('Watched items', `${S.lib.history.length} entries`, '<button class="btn ghost small" data-act="clear-history">Clear history</button>'), 'History and resume points stay on this Mac unless you turn on sync.');
        break;
      case 'parental':
        html = card('PIN', s.pinHash
          ? srow('Parental PIN is on', null, '<button class="btn ghost small" data-act="pin-off">Turn off</button>')
            + check('lockSettings', 'Require PIN to open Settings', null, s.lockSettings)
            + srow('Locked categories', `${s.lockedCategories.length} locked`, '<button class="btn ghost small" data-act="lock-cats">Choose…</button>')
            + srow('This session', S.unlocked ? 'Locked content is visible' : 'Locked content is hidden', S.unlocked ? '<button class="btn primary small" data-act="relock">Lock now</button>' : '<button class="btn ghost small" data-act="unlock">Unlock…</button>')
          : `<div class="row"><input type="password" class="input" id="pin1" placeholder="New 4–8 digit PIN"><input type="password" class="input" id="pin2" placeholder="Confirm PIN"><button class="btn primary small" data-act="pin-set">Set PIN</button></div>`,
        'Locked categories are hidden everywhere — browsing, search and favourites — until unlocked with the PIN for this session.');
        break;
      case 'library': {
        const c = S.catalog || {};
        html = card('Sync', srow('Last successful refresh', c.syncedAt ? `${new Date(c.syncedAt).toLocaleString()} (${fmt.ago(c.syncedAt)})` : 'Never', `<button class="btn primary small" data-act="refresh" ${S.sync.busy ? 'disabled' : ''}>${S.sync.busy ? 'Refreshing…' : 'Refresh now'}</button>`)
          + srow('Refresh automatically', null, select('autoRefreshHours', s.autoRefreshHours, [[6, 'Every 6 hours'], [12, 'Every 12 hours'], [24, 'Daily'], [72, 'Every 3 days'], [0, 'Only manually']]).replace('<select', '<select data-num'))
          + (S.sync.error ? `<div class="banner error">${icon('warn')}<span class="grow">${esc(S.sync.error)}</span></div>` : '')
          + S.sync.warnings.map((w) => `<div class="banner warning">${icon('warn')}<span class="grow">${esc(w)}</span></div>`).join(''))
          + card('Catalogue', [['Live channels', c.live, L()], ['Movies', c.movies, M()], ['Series', c.series, SE()]].map(([l, arr, sec]) => srow(l, `${fmt.n((arr || []).length)} from provider · ${fmt.n(sec.items.length)} shown`)).join(''));
        break;
      }
      case 'application': {
        const sz = await N.sizes();
        html = (N.updateCheck ? updateCard() : '') + card('About', srow('Version', null, `${esc(S.info.version)}${MOBILE ? '' : ` (Electron ${esc(S.info.electron)})`}`) + '<div class="muted tiny">' + APP + ' is a neutral media player. It does not supply channels, playlists or streams.</div>')
          + (MOBILE && N.links ? card('Help and privacy', srow('Help and support', 'Common questions, and how to get in touch.', `<a class="btn ghost small" href="${esc(N.links.support)}">Open</a>`)
            + srow('Privacy policy', 'What stays on your device and what sync stores.', `<a class="btn ghost small" href="${esc(N.links.privacy)}">Open</a>`)) : '')
          + card('Storage', srow('Artwork & media cache', fmt.bytes(sz.cache), '<button class="btn ghost small" data-act="clear-cache">Clear cache</button>')
            + srow('Library data', fmt.bytes(sz.data), MOBILE ? '' : '<button class="btn ghost small" data-act="reveal">Show in Finder</button>'))
          + card('Diagnostics', srow('Copy diagnostic report', 'Useful when reporting a playback or sync problem.', '<button class="btn ghost small" data-act="diag">Copy</button>'), 'Diagnostics never include your password or full stream URLs.');
        break;
      }
    }
    pane.innerHTML = devText(html);
    $$('[data-applies]', pane).forEach((cb) => { cb.onchange = () => {
      const set = new Set(S.settings.filter.appliesTo); if (cb.checked) set.add(cb.dataset.applies); else set.delete(cb.dataset.applies);
      setSetting('filter.appliesTo', [...set], true);
    }; });
  }

  /** Account pane: main address + backups; times them and switches to the fastest on request. */
  async function serversCard() {
    const r = N.servers ? await N.servers() : { servers: [] };
    const list = (r && r.servers) || S.servers || []; S.servers = list;
    const nb = list.filter((x) => !x.main).length;
    return card('Server addresses', list.map((x) => `<div class="srv-row">${icon('server')}<span class="u">${esc(x.url)}</span><span class="muted tiny">${x.main ? 'Main' : 'Backup'}${x.ms != null ? ` · ${x.ms} ms` : x.ms === null ? ' · not responding' : ''}</span>
        ${x.active ? '<b class="tiny" style="color:var(--accent)">IN USE</b>' : ''}${x.main ? '' : `<button class="btn ghost small danger" data-act="srv-del" data-url="${esc(x.url)}">Remove</button>`}</div>`).join('')
      + (nb < 3 ? `<div class="row"><div class="field" style="flex:1">${icon('server')}<input id="srvnew" placeholder="Backup address, e.g. http://backup.example:8080" spellcheck="false"></div><button class="btn primary small" data-act="srv-add">Add backup</button></div>` : '')
      + `<div class="row"><button class="btn ghost small" data-act="srv-rank" ${S.srvBusy ? 'disabled' : ''}>${S.srvBusy ? 'Testing…' : 'Find the fastest'}</button><span class="muted tiny">${S.srvMsg ? esc(S.srvMsg) : ''}</span></div>`,
      'Providers often give two or three addresses for the same login. If one is slow or down, the app moves to the next by itself.');
  }
  async function runSpeedTest(pane) {
    if (S.speedBusy) return;
    const film = ((S.catalog && S.catalog.movies) || []).find((m) => m.ext);
    const live = ((S.catalog && S.catalog.live) || [])[0];
    if (!film && !live) { toast('Refresh your library first'); return; }
    S.speedBusy = true; paintPane(pane);
    const r = await N.speedTest(film ? 'movie' : 'live', film ? film.id : live.id, film ? film.ext : '');
    S.speedBusy = false;
    if (!r || r.error) S.speed = { v: 'Failed', d: (r && r.error && r.error.message) || 'Couldn\'t reach your provider. Try again.' };
    else {
      const m = r.mbps, v = (m >= 10 ? Math.round(m) : m.toFixed(1)) + ' Mbps';
      const d = r.kind !== 'movie' ? 'Measured on a live channel, so this is only that channel\'s bitrate.'
        : m < 8 ? 'Too slow for smooth HD: buffering is likely from your connection. Try a cable, 5 GHz Wi-Fi, or set Buffering protection to Maximum.'
        : m < 20 ? 'OK for HD, tight for 4K or busy evenings. Buffering protection: Maximum will help.'
        : 'Plenty for HD and 4K. Any buffering is most likely your provider\'s server, especially at busy times.';
      S.speed = { v, d };
    }
    if (S.section === 'settings') paintPane(pane);
  }

  async function settingsAction(act, el, pane) {
    if (act.startsWith('theme:')) { setSetting('theme', act.slice(6)); applyLook(); paintPane(pane); return; }
    if (act.startsWith('size:')) { setSetting('size', act.slice(5)); applyLook(); paintPane(pane); return; }
    switch (act) {
      case 'sync-start': {
        S.sync2 = { space: C.Sync.newSpace(), last: 0 }; await N.write('sync', S.sync2);
        await syncNow(true); paintPane(pane); toast('Sync is on'); break;
      }
      case 'sync-join': {
        const code = ($('#synccode') || {}).value || '';
        el.disabled = true;
        try {
          const space = await new C.Sync.Client(C.Sync.CONFIG, syncFetch).redeemCode(code);
          if (!space) { S.sync2 = Object.assign(S.sync2 || {}, { error: 'That code is wrong or has expired. Make a new one on the other device.' }); paintPane(pane); break; }
          S.sync2 = { space, last: 0 }; await N.write('sync', S.sync2);
          await syncNow(true); toast('Synced with your other device');
        } catch (e) { S.sync2 = Object.assign(S.sync2 || {}, { error: 'Couldn\'t reach the sync service: ' + (e.message || 'unknown error') }); }
        paintPane(pane); break;
      }
      case 'sync-now': syncNow(true); setTimeout(() => paintPane(pane), 50); break;
      case 'sync-code': {
        try { S.pairCode = await new C.Sync.Client(C.Sync.CONFIG, syncFetch).createCode(S.sync2.space); setTimeout(() => { S.pairCode = null; if (S.pane === 'sync') paintPane(pane); }, 15 * 60000); }
        catch (e) { toast('Couldn\'t make a code: ' + (e.message || 'unknown error')); }
        paintPane(pane); break;
      }
      case 'sync-wipe': {
        if (!confirm('Delete the synced copy of your favourites, history and profiles? What is saved on this device stays.')) break;
        el.disabled = true;
        try {
          clearTimeout(syncTimer);
          await C.Profiles.wipe(new C.Sync.Client(C.Sync.CONFIG, syncFetch), S.sync2.space, S.profiles);
          S.sync2 = { space: null, last: 0 }; S.pairCode = null; await N.write('sync', S.sync2); toast('Synced data deleted');
        } catch (e) { toast('Couldn\'t delete it: ' + (e.message || 'unknown error')); }
        paintPane(pane); break;
      }
      case 'sync-off': S.sync2 = { space: null, last: 0 }; S.pairCode = null; await N.write('sync', S.sync2); toast(devText('Sync turned off on this Mac')); paintPane(pane); break;
      case 'speed': runSpeedTest(pane); break;
      case 'update-check': checkUpdate(true); break;
      case 'update-install': installUpdate(); break;
      case 'srv-add': {
        const v = ($('#srvnew') || {}).value; if (!v || !v.trim()) return;
        S.srvMsg = 'Checking ' + v.trim() + '…'; el.disabled = true;
        const r = await N.addServer(v.trim());
        S.srvMsg = r.error ? `${r.error.message} ${r.error.hint || ''}` : ''; if (!r.error) toast('Backup added');
        paintPane(pane); break;
      }
      case 'srv-del': await N.removeServer(el.dataset.url); toast('Backup removed'); paintPane(pane); break;
      case 'srv-rank': {
        S.srvBusy = true; paintPane(pane);
        const r = await N.rankServers(); S.srvBusy = false;
        const act2 = (r.servers || []).find((x) => x.active);
        S.srvMsg = act2 ? `Now using ${act2.url}` : 'None of the addresses responded.';
        paintPane(pane); break;
      }
      case 'edit-conn': showConnect(true); break;
      case 'check': toast('Checking…'); await revalidate(); paintPane(pane); toast(S.accountWarning ? 'Account needs attention' : 'Account is active'); break;
      case 'remove-conn':
        modal(`<h2>Remove this connection?</h2><p class="muted" style="margin:0">The saved password is deleted from this ${MOBILE ? 'device' : 'Mac'} and the cached catalogue is removed.</p>
          <button class="btn ghost danger" data-r="keep">Remove connection, keep favourites &amp; history</button>
          <button class="btn ghost danger" data-r="all">Remove connection and all local data</button><button class="btn ghost" data-r="cancel">Cancel</button>`, (m, close) => {
          m.onclick = async (e) => {
            const b = e.target.closest('[data-r]'); if (!b) return;
            close();
            if (b.dataset.r === 'cancel') return;
            await N.removeConnection(b.dataset.r === 'all');
            if (b.dataset.r === 'all') S.lib = C.emptyLibrary();
            S.catalog = null; S.account = null; S.seriesCache = {}; S.movieCache = {}; S.epg = {};
            S.info = await N.info();
            rebuildSections();
            $('#app').classList.add('hidden');
            showConnect(false);
          };
        });
        break;
      case 'review': S.showHidden.add(el.dataset.kind); rebuildSections(); go(el.dataset.sec); break;
      case 'reset-overrides': S.lib.overrides = {}; saveLib(); rebuildSections(); paintPane(pane); break;
      case 'reset-filter': setSetting('filter', JSON.parse(JSON.stringify(C.DEFAULT_FILTER)), true); paintPane(pane); break;
      case 'clear-epg': S.epg = {}; S.lastEPG = null; paintPane(pane); break;
      case 'clear-fav': S.lib.removed = S.lib.removed || {}; S.lib.favourites.filter((f) => f.kind === el.dataset.kind).forEach((f) => { S.lib.removed['f|' + f.kind + '|' + f.id] = Date.now(); });
        S.lib.favourites = S.lib.favourites.filter((f) => f.kind !== el.dataset.kind); saveLib(); paintPane(pane); renderSidebar(); break;
      case 'goto-fav': go('favourites'); break;
      case 'prof-add': editProfile(null, () => paintPane(pane)); break;
      case 'prof-edit': editProfile(C.Profiles.get(S.profiles, el.dataset.id), () => paintPane(pane)); break;
      case 'prof-use': { const x = C.Profiles.get(S.profiles, el.dataset.id); askPin(x, () => switchProfile(x.id)); break; }
      case 'prof-ask': S.profiles.ask = el.checked; saveProfiles(); break;
      case 'clear-history': S.lib.removed = S.lib.removed || {}; S.lib.history.forEach((r) => { S.lib.removed['h|' + r.kind + '|' + r.id] = Date.now(); });
        S.lib.history = []; S.lib.lastEpisodeBySeries = {}; saveLib(); paintPane(pane); break;
      case 'pin-set': {
        const p1 = $('#pin1').value, p2 = $('#pin2').value;
        if (!/^\d{4,8}$/.test(p1)) { toast('Use 4 to 8 digits'); return; }
        if (p1 !== p2) { toast('The PINs don\'t match'); return; }
        setSetting('pinHash', await sha256('iptv:' + p1)); settingsUnlocked = true; paintPane(pane); toast('Parental PIN set');
        break;
      }
      case 'pin-off': setSetting('pinHash', null); setSetting('lockSettings', false); S.unlocked = false; rebuildSections(); renderSidebar(); paintPane(pane); break;
      case 'relock': S.unlocked = false; rebuildSections(); renderSidebar(); paintPane(pane); break;
      case 'unlock':
        modal(`<h2>Unlock restricted content</h2><p class="muted" style="margin:0">Locked categories stay visible until the app quits.</p><input type="password" class="input" id="upin" placeholder="PIN"><button class="btn primary" id="upok">Unlock</button>`, (m, close) => {
          const ok = async () => { if (await sha256('iptv:' + $('#upin').value) === S.settings.pinHash) { S.unlocked = true; close(); rebuildSections(); renderSidebar(); paintPane(pane); } else toast('Incorrect PIN'); };
          $('#upok').onclick = ok; $('#upin').onkeydown = (e) => { if (e.key === 'Enter') ok(); }; $('#upin').focus();
        });
        break;
      case 'lock-cats': lockCategoriesModal(() => paintPane(pane)); break;
      case 'refresh': refresh(); setTimeout(() => paintPane(pane), 50); break;
      case 'clear-cache': await N.clearCache(); toast('Cache cleared'); paintPane(pane); break;
      case 'reveal': N.reveal(); break;
      case 'diag': {
        const extra = `Catalogue: ${(S.catalog && S.catalog.live || []).length} live / ${(S.catalog && S.catalog.movies || []).length} movies / ${(S.catalog && S.catalog.series || []).length} series\n`
          + `Visible: ${L().items.length} / ${M().items.length} / ${SE().items.length}\nFilter: ${JSON.stringify(S.settings.filter)}\nLive format: ${S.settings.liveFormat}`;
        await N.diagnostics(extra); toast('Diagnostic report copied');
        break;
      }
    }
  }
  function lockCategoriesModal(done) {
    let kind = 'live';
    const close = modal('<div id="lc"></div>', (m) => {
      const paint = (q = '') => {
        const cats = ((S.catalog || {})[{ live: 'liveCategories', movie: 'movieCategories', series: 'seriesCategories' }[kind]] || []).filter((c) => !q || C.fold(c.name).includes(C.fold(q)));
        $('#lc', m).innerHTML = `<h2>Lock categories</h2><div class="seg">${[['live', 'Live TV'], ['movie', 'Movies'], ['series', 'Series']].map(([k, l]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="field">${icon('search')}<input id="lcq" placeholder="Find category" value="${esc(q)}"></div>
          <div style="max-height:46vh;overflow:auto;display:flex;flex-direction:column;gap:6px">${cats.map((c) => `<label class="check"><input type="checkbox" data-lk="${esc(kind + ':' + c.id)}" ${S.settings.lockedCategories.includes(kind + ':' + c.id) ? 'checked' : ''}>${esc(c.name)}</label>`).join('')}</div>
          <div class="row"><span class="spacer"></span><button class="btn primary" id="lcdone">Done</button></div>`;
        $('#lcq', m).oninput = debounce((e) => { paint(e.target.value); const i = $('#lcq', m); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200);
      };
      paint();
      m.onclick = (e) => {
        const k = e.target.closest('[data-k]'); if (k) { kind = k.dataset.k; paint(); }
        if (e.target.id === 'lcdone') { close(); rebuildSections(); renderSidebar(); done(); }
      };
      m.onchange = (e) => {
        const key = e.target.dataset.lk; if (!key) return;
        const set = new Set(S.settings.lockedCategories); if (e.target.checked) set.add(key); else set.delete(key);
        setSetting('lockedCategories', [...set]);
      };
    });
  }

  // ───────────────────────────── Playback ─────────────────────────────
  async function playLive(ch, queue) {
    const urlReq = { type: 'live', id: ch.id, format: S.settings.liveFormat };
    const u = await N.urls(urlReq);
    if (!u) return;
    if (queue && queue.length) S.liveQueue = queue;
    else if (!S.liveQueue.some((c) => c.id === ch.id)) S.liveQueue = ch.categoryId ? L().inCategory(ch.categoryId) : L().items;
    if (S.player && S.player.channel && S.player.channel.id !== ch.id) S.prevChannel = S.player.channel;
    C.Library.upsert(S.lib, { kind: 'live', id: ch.id, name: ch.name, artwork: ch.logo });
    saveLib();
    openPlayer({ kind: 'live', urlReq, channel: ch, alts: (ch.alts || []).slice(0, 10), url: u.primary, fallback: u.fallback, live: true, title: ch.name, subtitle: L().categoryName(ch), artwork: ch.logo });
  }
  /** Live only: this copy of the channel isn't working, so switch to the next copy. */
  async function tryAltFeed() {
    const s = S.player;
    if (!s || s.kind !== 'live' || !s.alts || !s.alts.length) return false;
    markFeeds([], [s.channel.id]);
    const nx = s.alts[0], urlReq = { type: 'live', id: nx.id, format: S.settings.liveFormat };
    const u = await N.urls(urlReq);
    if (!u || S.player !== s) return false;
    openPlayer(Object.assign({}, s, { urlReq, channel: Object.assign({}, s.channel, { id: nx.id }), alts: s.alts.slice(1), url: u.primary, fallback: u.fallback, retrying: true }));
    PL.note = 'That feed isn\'t working — trying another copy of this channel…'; paintCenter();
    return true;
  }
  async function playCatchup(ch, prog) {
    const urlReq = { type: 'catchup', id: ch.id, programme: { start: prog.start, end: prog.end }, tz: S.account && S.account.serverTimezone };
    const u = await N.urls(urlReq);
    if (!u) return;
    openPlayer({ kind: 'catchup', urlReq, channel: ch, programme: prog, url: u.primary, fallback: u.fallback, live: false, title: prog.title, subtitle: `${ch.name} · Catch-up from ${fmt.dayTime(prog.start)}`, artwork: ch.logo });
  }
  async function playMovie(m, resume, ext) {
    const urlReq = { type: 'movie', id: m.id, ext: ext || m.ext };
    const u = await N.urls(urlReq);
    if (!u) return;
    const rec = C.Library.record(S.lib, 'movie', m.id);
    const wide = (S.movieCache[m.id] || {}).backdrop;
    if (!rec || (wide && !rec.wide)) { C.Library.upsert(S.lib, Object.assign({ position: 0, duration: 0 }, rec || {}, { kind: 'movie', id: m.id, name: m.name, artwork: m.poster, wide: wide || undefined, ext: ext || m.ext })); saveLib(); }
    openPlayer({ kind: 'movie', urlReq, movie: m, url: u.primary, live: false, title: m.name, subtitle: M().categoryName(m), artwork: m.poster, startAt: resume ? C.resumePosition(rec) || 0 : 0 });
  }
  async function playEpisode(ep, s, resume = true) {
    const urlReq = { type: 'episode', id: ep.id, ext: ep.ext };
    const u = await N.urls(urlReq);
    if (!u) return;
    const rec = C.Library.record(S.lib, 'episode', ep.id);
    C.Library.upsert(S.lib, Object.assign({ position: 0, duration: 0 }, rec || {}, { kind: 'episode', id: ep.id, name: ep.title, artwork: ep.image || s.cover, seriesId: s.id, seriesName: s.name, season: ep.season, episode: ep.number, ext: ep.ext, cover: s.cover }));
    saveLib();
    if (!S.seriesCache[s.id]) loadSeries(s.id).catch(() => {});
    openPlayer({ kind: 'episode', urlReq, episode: ep, series: s, url: u.primary, live: false, title: ep.title, subtitle: `${s.name} · S${ep.season} E${ep.number}`, artwork: ep.image || s.cover, startAt: resume ? C.resumePosition(rec) || 0 : 0 });
  }
  function resumeRecord(r) {
    if (r.kind === 'movie') { const m = findInCatalog('movie', r.id) || { id: +r.id, name: r.name, poster: r.artwork, ext: r.ext }; playMovie(m, true); }
    else if (r.kind === 'episode') {
      const s = findInCatalog('series', r.seriesId) || { id: r.seriesId, name: r.seriesName, cover: r.cover || r.artwork };
      const d = S.seriesCache[r.seriesId];
      const ep = (d && d.episodes.find((e) => e.id === r.id)) || { id: r.id, season: r.season, number: r.episode, title: r.name, ext: r.ext, image: r.artwork };
      playEpisode(ep, s, true);
    } else if (r.kind === 'live') { const c = entryFor(r.id) || findInCatalog('live', r.id) || { id: +r.id, name: r.name, logo: r.artwork }; playLive(c); }
  }

  // ── Player UI
  const video = $('#video');
  const engine = new PlayerEngine(video);
  const PL = { state: 'idle', retry: 0, idleTimer: null, aspect: 'auto', menu: null, nowNext: [], countdown: null, countdownTimer: null, lastSave: 0, error: null, scrubbing: false, fs: false };

  /** iPhone: hand the whole session to the native player (AVPlayer / VLC) and record progress when it closes. */
  async function nativeOpen(session) {
    const items = [], alts = [];
    const add = async (o) => items.push(o);
    if (session.kind === 'episode') {
      const d = S.seriesCache[session.series.id] || await loadSeries(session.series.id).catch(() => null);
      const eps = d ? d.episodes : [session.episode];
      let i = eps.findIndex((e) => e.id === session.episode.id); if (i < 0) { eps.unshift(session.episode); i = 0; }
      for (const e of eps.slice(i, i + 40)) {
        const u = e.id === session.episode.id ? { primary: session.url } : await N.urls({ type: 'episode', id: e.id, ext: e.ext });
        await add({ id: String(e.id), title: e.title, subtitle: `${session.series.name} · S${e.season} E${e.number}`, url: u.primary, startAt: e.id === session.episode.id ? session.startAt || 0 : 0, ep: { season: e.season, number: e.number, ext: e.ext, image: e.image } });
      }
    } else {
      await add({ id: String(session.kind === 'movie' ? session.movie.id : session.channel.id), title: session.title, subtitle: session.subtitle || '', url: session.url, fallback: session.fallback || null, startAt: session.startAt || 0 });
      if (session.kind === 'live') for (const a of session.alts || []) { const u = await N.urls({ type: 'live', id: a.id }); if (u) alts.push({ id: String(a.id), url: u.primary, fallback: u.fallback }); }
    }
    const res = await N.nativePlay({ kind: session.kind, live: !!session.live, artwork: session.artwork || null, items, alts, autoplayNext: S.settings.autoplayNext !== false, buffer: S.settings.buffer || 'balanced', audioLang: S.settings.audioLang == null ? 'en' : S.settings.audioLang });
    for (const p of (res && res.progress) || []) {
      if (!(p.duration > 0) || session.kind === 'live' || session.kind === 'catchup') continue;
      if (session.kind === 'movie') { const prev = C.Library.record(S.lib, 'movie', p.id) || {}; C.Library.upsert(S.lib, Object.assign({}, prev, { kind: 'movie', id: p.id, name: session.movie.name, artwork: session.movie.poster, position: p.position, duration: p.duration })); }
      else {
        const it = items.find((x) => x.id === p.id); if (!it) continue;
        const prev = C.Library.record(S.lib, 'episode', p.id) || {};
        C.Library.upsert(S.lib, Object.assign({}, prev, { kind: 'episode', id: p.id, name: it.title, artwork: it.ep.image || session.series.cover, seriesId: session.series.id, seriesName: session.series.name, season: it.ep.season, episode: it.ep.number, ext: it.ep.ext, cover: session.series.cover, position: p.position, duration: p.duration }));
      }
    }
    if (res && (res.okIds || res.deadIds)) markFeeds(res.okIds || [], res.deadIds || []);
    saveLib();
    if (['live', 'home', 'movies', 'series'].includes(S.section)) renderMain();
  }
  function openPlayer(session) {
    if (N.nativePlay) { nativeOpen(session); return; }
    const wasOpen = !!S.player;
    saveProgress();
    S.player = session;
    clearCountdown();
    PL.error = null; PL.menu = null; PL.nowNext = []; PL.aspect = S.settings.defaultAspect; PL.state = 'loading';
    PL.note = null; PL.limit = null; PL.limitChecked = false; if (!session.retrying) PL.serversTried = 0;
    const sk = $('#p-skip'); if (sk) sk.remove();
    $('#player').classList.remove('hidden');
    applyAspect();
    video.style.setProperty('--sub-size', S.settings.subtitleSize + '%');
    engine.load({ url: session.url, fallback: session.fallback, live: session.live, startAt: session.startAt || 0, buffer: S.settings.buffer || 'balanced' });
    N.keepAwake(true);
    if (!wasOpen && S.settings.openFullscreen) N.fullscreen(true);
    paintChrome(); paintCenter(); wake();
    if (session.kind === 'live') getEPG(session.channel).then((list) => { if (S.player === session) { const now = Date.now(); PL.nowNext = list.filter((e) => e.end > now).slice(0, 2); paintChrome(); } });
    if (S.section === 'live') { const g = activeGrids[0]; g && g.refresh(); }
  }
  function closePlayer() {
    if (!S.player) return;
    saveProgress();
    clearCountdown();
    engine.stop();
    S.player = null;
    const sk = $('#p-skip'); if (sk) sk.remove();
    $('#player').classList.add('hidden');
    N.keepAwake(false);
    if (PL.fs) N.fullscreen(false);
    if (S.section === 'live' || S.section === 'home' || S.section === 'movies' || S.section === 'series') renderMain();
  }
  function saveProgress(force) {
    const s = S.player;
    if (!s || (s.kind !== 'movie' && s.kind !== 'episode')) return;
    const pos = engine.currentTime(), dur = engine.duration();
    if (!(pos > 0) || !(dur > 0)) return;
    if (!force && Date.now() - PL.lastSave < C.Resume.saveIntervalMs) return;
    PL.lastSave = Date.now();
    const kind = s.kind, id = s.kind === 'movie' ? s.movie.id : s.episode.id;
    const prev = C.Library.record(S.lib, kind, id) || {};
    C.Library.upsert(S.lib, Object.assign({}, prev, { kind, id, position: pos, duration: dur }));
    saveLib();
  }
  const caps = () => {
    const s = S.player;
    if (!s) return { canPause: false, canSeek: false };
    if (s.kind === 'live') return C.liveCapabilities(s.channel, false, engine.seekableWindow());
    return { canPause: true, canSeek: engine.duration() > 0 || s.kind === 'catchup' };
  };
  const nextEpisode = () => { const s = S.player; if (!s || s.kind !== 'episode') return null; const d = S.seriesCache[s.series.id]; return d ? C.Episodes.next(d, s.episode) : null; };
  const prevEpisode = () => { const s = S.player; if (!s || s.kind !== 'episode') return null; const d = S.seriesCache[s.series.id]; return d ? C.Episodes.previous(d, s.episode) : null; };

  function applyAspect() {
    const p = $('#player');
    p.classList.remove('aspect-fill', 'aspect-forced');
    video.style.cssText = '';
    if (PL.aspect === 'fill') p.classList.add('aspect-fill');
    if (PL.aspect === '16:9' || PL.aspect === '4:3') {
      p.classList.add('aspect-forced');
      const r = PL.aspect === '16:9' ? 16 / 9 : 4 / 3;
      let w = innerWidth, h = w / r;
      if (h > innerHeight) { h = innerHeight; w = h * r; }
      video.style.cssText = `width:${w}px;height:${h}px;left:${(innerWidth - w) / 2}px;top:${(innerHeight - h) / 2}px`;
    }
    video.style.setProperty('--sub-size', S.settings.subtitleSize + '%');
  }
  window.addEventListener('resize', () => { if (S.player) applyAspect(); });
  function cycleAspect() {
    const all = ['auto', '16:9', '4:3', 'fit', 'fill'];
    PL.aspect = all[(all.indexOf(PL.aspect) + 1) % all.length];
    applyAspect(); toast(`Aspect: ${PL.aspect === 'auto' ? 'Auto' : PL.aspect === 'fit' ? 'Fit' : PL.aspect === 'fill' ? 'Fill' : PL.aspect}`); paintChrome();
  }

  engine.on('state', (st, n) => {
    PL.state = st; PL.retry = n || 0;
    if (st === 'playing') { PL.error = null; const s = S.player; if (s && s.kind === 'live' && s.alts && s.alts.length) markFeeds([s.channel.id], []); }
    paintCenter(); paintPlayButton();
    if (st === 'paused') saveProgress(true);
  });
  engine.on('time', () => { saveProgress(); paintTime(); });
  engine.on('tracks', () => { engine.applyLanguagePrefs(S.settings.audioLang, S.settings.subtitleLang); if (PL.menu) paintChrome(); });
  engine.on('meta', () => paintChrome());
  engine.on('note', (t) => { PL.note = t; paintCenter(); setTimeout(() => { if (PL.note === t) { PL.note = null; paintCenter(); } }, 6000); });
  engine.on('reconnect', async (n) => { if (n === 2) { checkConnections(false); if (!(await tryNextServer())) tryAltFeed(); } });
  engine.on('error', async (e) => {
    if ((e.kind === 'refused' || e.kind === 'network') && await tryNextServer()) return;
    if (e.kind !== 'offline' && await tryAltFeed()) return;
    PL.state = 'failed'; PL.error = e; paintCenter(); paintChrome();
    if (e.kind === 'refused' || e.kind === 'network') checkConnections(e.kind === 'refused');
  });
  /** Moves to the next backup address (if any are saved) and carries on from the same point. */
  async function tryNextServer() {
    const s = S.player;
    if (!s || !s.urlReq || !N.nextServer) return false;
    const list = ((await N.servers()) || {}).servers || [];
    if (list.length < 2 || (PL.serversTried || 0) >= list.length - 1) return false;
    const nx = await N.nextServer();
    if (!nx || S.player !== s) return false;
    PL.serversTried = (PL.serversTried || 0) + 1;
    const u = await N.urls(s.urlReq);
    if (!u || S.player !== s) return false;
    const at = s.live ? 0 : engine.currentTime();
    openPlayer(Object.assign({}, s, { url: u.primary, fallback: u.fallback, startAt: at, retrying: true }));
    PL.note = `Trying backup server ${PL.serversTried}…`; paintCenter();
    return true;
  }
  /** If another device is using the login's connections, say so — it's the usual cause of refused or stuttering streams. */
  async function checkConnections(refused) {
    if (PL.limitChecked) return; PL.limitChecked = true;
    const s = S.player, r = N.connections ? await N.connections() : null;
    if (!r || r.error || !r.max || S.player !== s) return;
    const others = refused ? r.active : r.active - 1;
    if (others >= r.max) { PL.limit = r; paintCenter(); }
  }
  engine.on('ended', () => {
    saveProgress(true);
    PL.state = 'ended';
    const s = S.player;
    if (s && s.kind === 'episode' && S.settings.autoplayNext && nextEpisode()) startCountdown();
    paintCenter(); paintChrome();
  });

  function startCountdown() {
    clearCountdown();
    PL.countdown = Math.max(3, S.settings.autoplayCountdown);
    PL.countdownTimer = setInterval(() => {
      PL.countdown--;
      if (PL.countdown <= 0) { clearCountdown(); playAdjacent(true); } else paintCenter();
    }, 1000);
  }
  function clearCountdown() { clearInterval(PL.countdownTimer); PL.countdownTimer = null; PL.countdown = null; }
  function playAdjacent(fwd) { const s = S.player; const ep = fwd ? nextEpisode() : prevEpisode(); if (ep) playEpisode(ep, s.series, true); }
  function stepChannel(d) {
    const s = S.player; if (!s || s.kind !== 'live' || !S.liveQueue.length) return;
    let i = S.liveQueue.findIndex((c) => c.id === s.channel.id); if (i < 0) i = 0;
    playLive(S.liveQueue[(i + d + S.liveQueue.length) % S.liveQueue.length]);
  }
  function togglePlay() {
    if (!S.player) return;
    if (PL.state === 'ended') { engine.seek(0); engine.play(); return; }
    if (!engine.paused) {
      const c = caps();
      if (!c.canPause) { toast(c.reason || 'Pausing isn\'t available for this stream'); return; }
      engine.pause();
    } else engine.play();
  }
  function skip(sec) {
    const c = caps(); if (!c.canSeek) return;
    if (S.player.kind === 'live') { const t = Math.min(engine.liveEdge() - 2, Math.max(engine.liveStart(), engine.currentTime() + sec)); video.currentTime = t; }
    else engine.seek(engine.currentTime() + sec);
    wake();
  }
  function toggleFavCurrent() {
    const s = S.player; if (!s) return;
    if (s.kind === 'live' || s.kind === 'catchup') toggleFavC(s.channel);
    else if (s.kind === 'movie') toggleFav('movie', s.movie.id, s.movie.name, s.movie.poster);
    else toggleFav('series', s.series.id, s.series.name, s.series.cover);
    paintChrome();
  }
  function currentFav() {
    const s = S.player; if (!s) return false;
    if (s.kind === 'live' || s.kind === 'catchup') return isFavC(s.channel);
    if (s.kind === 'movie') return isFav('movie', s.movie.id);
    return isFav('series', s.series.id);
  }

  function wake() {
    const p = $('#player');
    p.classList.remove('idle');
    clearTimeout(PL.idleTimer);
    PL.idleTimer = setTimeout(() => { if (PL.state === 'playing' && !PL.menu && !PL.scrubbing) p.classList.add('idle'); }, 3000);
  }
  $('#player').addEventListener('mousemove', wake);
  video.addEventListener('dblclick', () => N.fullscreen());
  video.addEventListener('click', () => { if (PL.menu) { PL.menu = null; paintChrome(); } wake(); });

  function limitHTML() {
    if (!PL.limit) return '';
    return `<div class="muted" style="max-width:420px;text-align:center;margin-top:8px">Your login is in use on another device (${PL.limit.active} of ${PL.limit.max} connection${PL.limit.max === 1 ? '' : 's'}). That can make streams stutter or get refused.</div>`;
  }
  function paintCenter() {
    const c = $('#p-center');
    const s = S.player; if (!s) { c.innerHTML = ''; return; }
    if (PL.state === 'loading' || PL.state === 'buffering' || PL.state === 'reconnecting') {
      c.innerHTML = `<div class="status"><div class="spinner"></div><div>${PL.note ? esc(PL.note) : PL.state === 'loading' ? 'Opening stream…' : PL.state === 'reconnecting' ? `Reconnecting… (attempt ${PL.retry})` : 'Buffering…'}</div>${limitHTML()}</div>`;
    } else if (PL.state === 'failed' && PL.error) {
      const e = PL.error;
      const fmtErr = e.kind === 'format';
      N.externalPlayers().then((apps) => {
        if (!S.player || PL.state !== 'failed') return;
        c.innerHTML = `<div class="fail"><div class="row">${icon(fmtErr ? 'film' : 'warn')}<h2>${fmtErr ? 'Format not supported' : 'Playback problem'}</h2></div>
          <div class="muted">${fmtErr ? 'This stream uses a format or codec the built-in player can\'t decode.'
            : PL.limit ? `Your login is in use on another device (${PL.limit.active} of ${PL.limit.max} connection${PL.limit.max === 1 ? '' : 's'}). Stop watching there, or ask your provider for more connections.`
            : e.kind === 'refused' ? 'The provider refused this stream. The item may be unavailable right now.'
            : e.kind === 'offline' ? 'You appear to be offline. Playback will resume when the connection returns.'
            : 'The stream was interrupted and couldn\'t be restored.'}</div>
          ${fmtErr && !apps.length ? '<div class="muted tiny">Installing IINA or VLC lets you open formats like this.</div>' : ''}
          <div class="row">${apps.map((a) => `<button class="btn primary" data-ext="${a}">Open in ${a}</button>`).join('')}
            <button class="btn ${apps.length ? 'ghost' : 'primary'}" data-p="retry">Try again</button><button class="btn ghost" data-p="close">Close</button></div></div>`;
      });
    } else if (PL.state === 'ended' && s.kind !== 'live') {
      const nx = nextEpisode();
      if (PL.countdown != null && nx) {
        c.innerHTML = `<div class="next-card" style="position:static">${art(nx.image || s.series.cover, nx.title, { icon: 'tv' })}<div style="display:flex;flex-direction:column;gap:6px">
          <div style="color:var(--accent)">Next episode in ${PL.countdown}s</div><b>S${nx.season} E${nx.number} · ${esc(nx.title)}</b>
          <div class="row"><button class="btn primary small" data-p="next">Play now</button><button class="btn ghost small" data-p="cancel-next">Cancel</button></div></div></div>`;
      } else {
        c.innerHTML = `<div class="fail" style="align-items:center;text-align:center"><span style="color:var(--accent)">${icon('check')}</span><h2>Finished</h2>
          <div class="row"><button class="btn ghost" data-p="again">Watch again</button>${nx ? '<button class="btn primary" data-p="next">Next episode</button>' : ''}<button class="btn ghost" data-p="close">Close</button></div></div>`;
      }
    } else c.innerHTML = PL.note || PL.limit ? `<div class="status">${PL.note ? `<div>${esc(PL.note)}</div>` : ''}${limitHTML()}</div>` : '';
  }
  $('#p-center').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p],[data-ext]'); if (!b) return;
    if (b.dataset.ext) { N.openExternal(S.player.url, b.dataset.ext); closePlayer(); return; }
    ({ retry: () => engine.retryNow(), close: closePlayer, next: () => { clearCountdown(); playAdjacent(true); }, 'cancel-next': () => { clearCountdown(); paintCenter(); }, again: () => { engine.seek(0); engine.play(); } })[b.dataset.p]();
  });

  // ── Watch on a TV (AirPlay). Chrome-based apps can't AirPlay a video directly, so: move the player onto the
  // AirPlay screen (mirroring / "Use As Separate Display"), or hand HLS/MP4 streams to QuickTime, which can AirPlay them.
  function qtCompatible(s) {
    if (s.kind === 'live' || s.kind === 'catchup') return true;
    const ext = String((s.urlReq && s.urlReq.ext) || '').toLowerCase();
    return ['mp4', 'm4v', 'mov', 'm3u8'].includes(ext);
  }
  function tvMenuHTML() {
    const t = PL.tv || { displays: 1 }, s = S.player;
    return `<div class="menu-pop tv-pop"><h4>Watch on your TV</h4>
      ${t.displays > 1
        ? `<button data-tv="${t.onExternal ? 'back' : 'move'}">${icon('airplay')}${t.onExternal ? 'Bring the player back to this Mac' : 'Move the player to the TV screen'}</button>`
        : `<div class="tv-help">1. Click <b>Control Centre</b> in the top-right of your menu bar.<br>2. Click <b>Screen Mirroring</b> and pick your Apple TV or AirPlay TV.<br>3. Choose <b>Use As Separate Display</b>, then come back here and press <b>Move to TV</b>.<br><span class="muted">Or just mirror: the whole Mac screen shows on the TV — press F for full screen.</span></div>
           <button data-tv="settings">${icon('gear')}Open display settings</button>`}
      ${s && qtCompatible(s) ? `<button data-tv="qt">${icon('play')}AirPlay this ${s.kind === 'live' ? 'channel' : 'video'} with QuickTime</button><div class="muted tiny" style="padding:0 10px 6px">Opens it in QuickTime — click the AirPlay button there. Best picture, and your Mac stays free.</div>` : ''}
    </div>`;
  }
  async function tvAction(a) {
    const s = S.player; if (!s) return;
    if (a === 'move' || a === 'back') { PL.menu = null; paintChrome(); await N.tvMove(a === 'move'); return; }
    if (a === 'settings') { N.tvSettings(); return; }
    if (a === 'qt') {
      let url = s.url;
      if (s.kind === 'live') { const u = await N.urls({ type: 'live', id: s.channel.id, format: 'm3u8' }); if (u) url = u.primary; }
      else if (s.kind === 'catchup') { const u = await N.urls(Object.assign({}, s.urlReq)); if (u && u.fallback && /m3u8/.test(u.fallback)) url = u.fallback; }
      saveProgress(true);
      N.openExternal(url, 'QuickTime Player');
      toast('Opening in QuickTime — click its AirPlay button to choose your TV');
      closePlayer();
    }
  }
  $('#player').addEventListener('click', (e) => { const b = e.target.closest('[data-tv]'); if (b) { e.stopPropagation(); tvAction(b.dataset.tv); } }, true);
  if (N.on) N.on('displays', () => { if (S.player && PL.menu === 'tv') N.tvStatus().then((t) => { PL.tv = t; paintChrome(); }); });
  function paintChrome() {
    const s = S.player, el = $('#p-chrome');
    if (!s) { el.innerHTML = ''; return; }
    const c = caps();
    const live = s.kind === 'live', ep = s.kind === 'episode';
    const fav = currentFav();
    const now = PL.nowNext[0], nxt = PL.nowNext[1];
    const showScrub = c.canSeek;
    const audio = engine.audioTracks(), subs = engine.subtitleTracks();
    el.innerHTML = `
      <div class="top drag"><button class="icon-btn lg no-drag" data-c="close" title="Back (Esc)">${icon('back')}</button>
        ${live && s.artwork ? art(s.artwork, s.title, { fit: true, icon: 'tv', style: 'width:54px;height:36px;border-radius:6px;flex:none;background:transparent' }) : ''}
        <div style="flex:1;min-width:0"><div class="row" style="gap:8px">${live ? '<span class="pill red">LIVE</span>' : ''}${s.kind === 'catchup' ? '<span class="pill warn">CATCH-UP</span>' : ''}<span class="ttl" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.title)}</span></div>
        ${s.subtitle ? `<div class="sub">${esc(s.subtitle)}</div>` : ''}</div>
        <button class="icon-btn lg no-drag ${fav ? 'active' : ''}" data-c="fav" title="Favourite (⌘D)">${fav ? ficon('heart') : icon('heart')}</button>
        <button class="icon-btn lg no-drag" data-c="fs" title="Full screen (F)">${icon('expand')}</button></div>
      <div class="bottom">
        ${live && now ? `<div class="nowline"><div class="row"><b style="color:var(--accent);font-size:.8em">NOW</b><b>${esc(now.title)}</b><span class="muted tiny">${fmt.time(now.start)}–${fmt.time(now.end)}</span></div>
          <div class="progress" style="height:3px;max-width:420px"><div style="width:${Math.round(((Date.now() - now.start) / (now.end - now.start)) * 100)}%"></div></div>
          ${nxt ? `<div class="tiny" style="color:rgba(255,255,255,.7)"><b style="opacity:.6">NEXT</b> ${fmt.time(nxt.start)} ${esc(nxt.title)}</div>` : ''}</div>` : ''}
        ${showScrub ? `<div class="scrub"><span class="time mono" id="t-cur"></span><input type="range" id="scrub" min="0" max="1000" value="0"><span class="time mono" id="t-dur" style="text-align:right"></span>${live ? '<button class="btn ghost small" data-c="golive">LIVE</button>' : ''}</div>` : ''}
        <div class="ctrls">
          ${live ? `<button class="icon-btn lg" data-c="chup" title="Channel up (↑)">${icon('up')}</button><button class="icon-btn lg" data-c="chdown" title="Channel down (↓)">${icon('down')}</button>
            <button class="icon-btn lg" data-c="chprev" title="Previous channel (⌘L)" ${S.prevChannel ? '' : 'disabled'}>${icon('prevch')}</button>` : ''}
          ${ep ? `<button class="icon-btn lg" data-c="prevep" title="Previous episode" ${prevEpisode() ? '' : 'disabled'}>${icon('skipb')}</button>` : ''}
          ${c.canSeek ? `<button class="icon-btn lg" data-c="back10" title="Back 10 seconds (←)">${icon('rew')}</button>` : ''}
          <button class="play" id="pp"></button>
          ${c.canSeek ? `<button class="icon-btn lg" data-c="fwd30" title="Forward 30 seconds (→)">${icon('fwd')}</button>` : ''}
          ${ep ? `<button class="icon-btn lg" data-c="nextep" title="Next episode (⇧⌘N)" ${nextEpisode() ? '' : 'disabled'}>${icon('skipf')}</button>` : ''}
          ${live && !c.canPause ? `<span class="tiny" style="color:rgba(255,255,255,.55)" title="${esc(c.reason || '')}">${icon('info')} Live stream — pause and rewind aren't available</span>` : ''}
          <span class="spacer"></span>
          ${N.tvStatus ? `<button class="icon-btn lg ${PL.menu === 'tv' ? 'active' : ''}" data-c="tv" title="Watch on your TV (AirPlay)">${icon('airplay')}</button>` : ''}
          <button class="icon-btn lg" data-c="aspect" title="Aspect ratio (A)">${icon('aspect')}</button>
          <button class="icon-btn lg ${subs.some((t) => t.on) ? 'active' : ''}" data-c="tracks" title="Audio & subtitles">${icon('cc')}</button>
          <button class="icon-btn lg" data-c="mute" title="Mute (M)">${icon(video.muted ? 'mute' : 'vol')}</button>
          <input type="range" class="vol" id="vol" min="0" max="1" step="0.05" value="${video.volume}">
        </div>
      </div>
      ${PL.menu === 'tv' ? tvMenuHTML() : ''}
      ${PL.menu === 'tracks' ? `<div class="menu-pop">
        <h4>Audio</h4>${audio.length > 1 ? audio.map((t) => `<button class="${t.on ? 'on' : ''}" data-audio="${t.id}">${t.on ? icon('check') : '<span style="width:1.15em"></span>'}${esc(t.label)}</button>`).join('') : `<div class="muted tiny" style="padding:4px 10px">${audio.length ? 'Only one audio track' : 'Default audio'}</div>`}
        <h4>Subtitles</h4>${subs.length ? [{ id: -1, label: 'Off', on: !subs.some((t) => t.on) }].concat(subs).map((t) => `<button class="${t.on ? 'on' : ''}" data-sub="${t.id}">${t.on ? icon('check') : '<span style="width:1.15em"></span>'}${esc(t.label)}</button>`).join('') : '<div class="muted tiny" style="padding:4px 10px">No subtitles in this stream</div>'}
        <h4>Aspect ratio</h4>${['auto', '16:9', '4:3', 'fit', 'fill'].map((a) => `<button class="${PL.aspect === a ? 'on' : ''}" data-asp="${a}">${PL.aspect === a ? icon('check') : '<span style="width:1.15em"></span>'}${{ auto: 'Auto', fit: 'Fit', fill: 'Fill' }[a] || a}</button>`).join('')}
      </div>` : ''}`;
    $('#player').classList.toggle('fs', PL.fs);
    paintPlayButton();
    paintTime();
    const sc = $('#scrub');
    if (sc) {
      sc.oninput = () => { PL.scrubbing = true; const [lo, hi] = scrubRange(); $('#t-cur').textContent = fmt.dur((live ? hi - (lo + (sc.value / 1000) * (hi - lo)) : lo + (sc.value / 1000) * (hi - lo))); };
      sc.onchange = () => { const [lo, hi] = scrubRange(); const t = lo + (sc.value / 1000) * (hi - lo); if (live) video.currentTime = t; else engine.seek(t); PL.scrubbing = false; wake(); };
    }
    $('#vol').oninput = (e) => { video.volume = +e.target.value; video.muted = false; };
  }
  function scrubRange() { return S.player && S.player.kind === 'live' ? [engine.liveStart(), engine.liveEdge()] : [0, engine.duration() || 1]; }
  function paintPlayButton() {
    const b = $('#pp'); if (!b) return;
    const c = caps();
    const playing = PL.state === 'playing' || PL.state === 'buffering';
    b.innerHTML = ficon(playing ? (c.canPause ? 'pause' : 'stop') : 'play');
    b.classList.toggle('limited', playing && !c.canPause);
    b.title = c.canPause ? 'Play / Pause (Space)' : (c.reason || '');
  }
  let lastCapsKey = '';
  /** Near the end of an episode, offer to skip the credits and go straight to the next one. */
  function checkCredits() {
    const s = S.player;
    let el = $('#p-skip');
    const show = () => {
      if (!s || s.kind !== 'episode' || PL.skipDismissed === s || PL.state === 'ended') return false;
      const d = engine.duration(), t = engine.currentTime();
      return d > 0 && t > 60 && d - t <= Math.max(120, d / 20) && !!nextEpisode();
    };
    if (!show()) { if (el) el.remove(); return; }
    if (el) return;
    const nx = nextEpisode();
    el = document.createElement('div');
    el.id = 'p-skip'; el.className = 'skip-credits';
    el.innerHTML = `<div class="tiny muted">Up next · S${nx.season} E${nx.number} · ${esc(nx.title)}</div>
      <div class="row"><button class="btn ghost small" data-k="keep">Keep watching</button><button class="btn primary" data-k="next">${icon('skipf')} Skip to next episode</button></div>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      el.remove();
      if (b.dataset.k === 'next') { const cur = S.player; if (cur && cur.kind === 'episode') { const r = C.Library.record(S.lib, 'episode', cur.episode.id); if (r) { C.Library.upsert(S.lib, Object.assign({}, r, { completed: true, position: r.duration || r.position })); saveLib(); } } playAdjacent(true); }
      else PL.skipDismissed = s;
    };
    $('#player').appendChild(el);
  }
  function paintTime() {
    checkCredits();
    const s = S.player; if (!s) return;
    const c = caps();
    const key = `${c.canSeek}|${c.canPause}`;
    if (key !== lastCapsKey) { lastCapsKey = key; paintChrome(); return; }
    const sc = $('#scrub'); if (!sc || PL.scrubbing) return;
    const [lo, hi] = scrubRange(), t = engine.currentTime();
    sc.value = hi > lo ? Math.round(((t - lo) / (hi - lo)) * 1000) : 0;
    if (s.kind === 'live') { $('#t-cur').textContent = '-' + fmt.dur(Math.max(0, hi - t)); $('#t-dur').textContent = ''; }
    else { $('#t-cur').textContent = fmt.dur(t); $('#t-dur').textContent = fmt.dur(engine.duration()); }
  }
  $('#p-chrome').addEventListener('click', (e) => {
    const b = e.target.closest('[data-c],[data-audio],[data-sub],[data-asp],#pp');
    if (!b) return;
    wake();
    if (b.id === 'pp') { togglePlay(); return; }
    if (b.dataset.audio != null) { engine.setAudio(+b.dataset.audio); setTimeout(paintChrome, 200); return; }
    if (b.dataset.sub != null) { engine.setSubtitle(+b.dataset.sub); setTimeout(paintChrome, 200); return; }
    if (b.dataset.asp) { PL.aspect = b.dataset.asp; applyAspect(); paintChrome(); return; }
    ({
      close: closePlayer, fav: toggleFavCurrent, fs: () => N.fullscreen(), chup: () => stepChannel(-1), chdown: () => stepChannel(1),
      chprev: () => S.prevChannel && playLive(S.prevChannel), prevep: () => playAdjacent(false), nextep: () => playAdjacent(true),
      back10: () => skip(-10), fwd30: () => skip(30), aspect: cycleAspect, golive: () => { video.currentTime = engine.liveEdge(); engine.play(); },
      tracks: () => { PL.menu = PL.menu ? null : 'tracks'; paintChrome(); },
      tv: async () => { if (PL.menu === 'tv') { PL.menu = null; paintChrome(); return; } PL.tv = await N.tvStatus(); PL.menu = 'tv'; paintChrome(); }, mute: () => { video.muted = !video.muted; paintChrome(); },
    })[b.dataset.c]();
  });

  // ───────────────────────────── Keyboard & menu ─────────────────────────────
  document.addEventListener('keydown', (e) => {
    const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), textarea, select');
    if (S.player) {
      if (typing) return;
      const k = e.key;
      if (k === ' ') { e.preventDefault(); togglePlay(); }
      else if (k === 'ArrowLeft') { e.preventDefault(); skip(-10); }
      else if (k === 'ArrowRight') { e.preventDefault(); skip(30); }
      else if ((k === 'ArrowUp' || k === 'ArrowDown') && !e.metaKey && S.player.kind === 'live') { e.preventDefault(); stepChannel(k === 'ArrowUp' ? -1 : 1); }
      else if (k === 'ArrowUp' && S.player.kind !== 'live') { video.volume = Math.min(1, video.volume + 0.1); toast(`Volume ${Math.round(video.volume * 100)}%`); }
      else if (k === 'ArrowDown' && S.player.kind !== 'live') { video.volume = Math.max(0, video.volume - 0.1); toast(`Volume ${Math.round(video.volume * 100)}%`); }
      else if (k === 'Escape') { e.preventDefault(); if (PL.menu) { PL.menu = null; paintChrome(); } else if (PL.fs) N.fullscreen(false); else closePlayer(); }
      else if (k === 'f' || k === 'F') N.fullscreen();
      else if (k === 'm' || k === 'M') { video.muted = !video.muted; paintChrome(); }
      else if ((k === 'a' || k === 'A') && !e.metaKey) cycleAspect();
      wake();
      return;
    }
    if (e.key === 'Escape') { if ($('#modal-root').innerHTML) { $('#modal-root').innerHTML = ''; return; } if (S.movies.detail && S.section === 'movies') { S.movies.detail = null; renderMain(); } else if (S.series.detail && S.section === 'series') { S.series.detail = null; renderMain(); } }
  });
  function onMenu(cmd, arg) {
    if (cmd === 'section') { if (arg === 'search') S.search.q = S.search.q || ''; go(arg); }
    else if (cmd === 'refresh') refresh();
    else if (cmd === 'update') checkUpdate(true);
    else if (cmd === 'fullscreen') { PL.fs = !!arg; $('#player').classList.toggle('fs', PL.fs); if (S.player) applyAspect(); }
    else if (cmd === 'quitting') saveProgress(true);
    else if (cmd === 'size') stepSize(arg);
    else if (cmd === 'player' && S.player) {
      ({ toggle: togglePlay, chUp: () => stepChannel(-1), chDown: () => stepChannel(1), chPrev: () => S.prevChannel && playLive(S.prevChannel),
        nextEp: () => playAdjacent(true), aspect: cycleAspect, fav: toggleFavCurrent, close: closePlayer })[arg]();
    }
  }
  window.addEventListener('beforeunload', () => { saveProgress(true); N.write(C.Profiles.libKey(S.profiles.currentId), S.lib); });

  boot().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<div class="connect-wrap"><div class="connect"><h2>Something went wrong starting the app</h2><div class="muted">${esc(e.message)}</div></div></div>`); });
})();
