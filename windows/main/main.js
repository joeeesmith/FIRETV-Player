'use strict';
const { app, BrowserWindow, ipcMain, safeStorage, session, Menu, shell, dialog, clipboard, nativeTheme, powerSaveBlocker, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { spawn } = require('child_process');
const Core = require('../core/core.js');
const Update = require('./update.js');

const UA = `IPTVPlayer/${Update.VERSION} (Windows)`;
const DATA_DIR = () => path.join(app.getPath('userData'), 'Data');
const CRED_FILE = () => path.join(app.getPath('userData'), 'connection.bin');
let win = null;
let creds = null;
let blockerId = null;
const logLines = [];

// ───────────── Logging (always redacted) ─────────────
function log(level, msg) {
  const line = `${new Date().toISOString()} [${level}] ${Core.redact(msg, creds ? [creds.username, creds.password] : [])}`;
  logLines.push(line);
  if (logLines.length > 300) logLines.shift();
  if (!app.isPackaged) console.log(line);
}

// ───────────── Credentials: encrypted for this Windows user (DPAPI) via safeStorage ─────────────
function saveCreds(c) {
  const json = JSON.stringify(c);
  if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(CRED_FILE(), safeStorage.encryptString(json), { mode: 0o600 });
  } else {
    throw new Error('Windows could not store the login securely.');
  }
}
function loadCreds() {
  try {
    if (!fs.existsSync(CRED_FILE()) || !safeStorage.isEncryptionAvailable()) return null;
    return JSON.parse(safeStorage.decryptString(fs.readFileSync(CRED_FILE())));
  } catch (e) { log('warn', 'Could not read saved connection: ' + e.message); return null; }
}
function clearCreds() { try { fs.rmSync(CRED_FILE(), { force: true }); } catch {} }

/** Development/test connection read from a local, untracked file. Never bundled in the app. */
function loadTestConfig() {
  const candidates = [];
  if (process.env.IPTV_TEST_CONFIG) candidates.push(process.env.IPTV_TEST_CONFIG);
  if (!app.isPackaged) candidates.push(path.join(__dirname, '..', 'LocalTestConfig.json'));
  for (const p of candidates) {
    try {
      const j = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (j.host && j.username && j.password) return { server: j.host, username: j.username, password: j.password, source: path.basename(p) };
    } catch {}
  }
  return null;
}

// ───────────── Backup server addresses ─────────────
// The signed-in address is the "main" one. Up to 3 backups for the same login live in servers.json, plus
// whichever address last worked. Requests move to the next address when one is down.
const SERVERS_FILE = () => path.join(app.getPath('userData'), 'servers.json');
const normUrl = (u) => String(u || '').trim().replace(/\/+$/, '');
function readServers() { try { return JSON.parse(fs.readFileSync(SERVERS_FILE(), 'utf8')); } catch { return { backups: [], active: null }; } }
function writeServers(v) { try { fs.writeFileSync(SERVERS_FILE(), JSON.stringify(v)); } catch {} }
function allServers() { return creds ? [...new Set([normUrl(creds.server), ...(readServers().backups || []).map(normUrl)])] : []; }
function activeServer() {
  if (!creds) return null;
  const a = normUrl(readServers().active);
  return a && allServers().includes(a) ? a : normUrl(creds.server);
}
function setActiveServer(u) { const v = readServers(); v.active = normUrl(u); writeServers(v); }
function describeServers(times) {
  const act = activeServer();
  return allServers().map((url, i) => ({ url, main: i === 0, active: url === act, ...(times ? { ms: times[i] } : {}) }));
}
/**
 * fetch that tries the server in use first, then each backup in turn when a request can't connect or gets a 5xx.
 * URLs are rewritten from one address to the next; the one that answers becomes the server in use.
 */
async function failoverFetch(url, opts) {
  const list = allServers(), act = activeServer();
  if (!act || list.length < 2 || !url.startsWith(act)) return fetch(url, opts);
  const order = [act, ...list.filter((u) => u !== act)];
  let lastErr;
  for (const base of order) {
    try {
      const res = await fetch(base + url.slice(act.length), opts);
      if (res.status >= 500) { lastErr = new Core.XtreamError('httpStatus', null, res.status); continue; }
      if (base !== act) { setActiveServer(base); log('info', 'Switched to a backup server address'); }
      return res;
    } catch (e) { lastErr = e; if (opts && opts.signal && opts.signal.aborted) break; }
  }
  throw lastErr;
}

// ───────────── JSON store ─────────────
const safeName = (n) => String(n).replace(/[^a-z0-9_-]/gi, '');
async function storeRead(name) {
  try { return JSON.parse(await fsp.readFile(path.join(DATA_DIR(), safeName(name) + '.json'), 'utf8')); } catch { return null; }
}
async function storeWrite(name, data) {
  await fsp.mkdir(DATA_DIR(), { recursive: true });
  const file = path.join(DATA_DIR(), safeName(name) + '.json');
  const tmp = file + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data));
  await fsp.rename(tmp, file);
}
async function dirSize(dir) {
  let total = 0;
  try {
    for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      total += e.isDirectory() ? await dirSize(p) : (await fsp.stat(p)).size;
    }
  } catch {}
  return total;
}

// ───────────── Full TV guide (XMLTV) for the Match Finder ─────────────
const GUIDE_MAX_AGE = 6 * 3600 * 1000;
let guide = null;
let guideLoading = null;
const guideAge = (g) => (g.progs.length ? GUIDE_MAX_AGE : 20 * 60 * 1000);
async function getGuide(force, sender) {
  if (!force && guide && Date.now() - guide.fetchedAt < guideAge(guide)) return guide;
  if (!force && !guide) {
    const disk = await storeRead('guide');
    if (disk && disk.progs) { guide = disk; if (Date.now() - disk.fetchedAt < guideAge(disk)) return guide; }
  }
  if (guideLoading) return guideLoading;
  const c = client();
  if (!c) throw new Core.XtreamError('invalidCredentials');
  const notify = (m) => { if (sender && !sender.isDestroyed()) sender.send('guide:progress', m); };
  guideLoading = (async () => {
    notify('Downloading TV guide…');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 240000);
    try {
      const res = await failoverFetch(c.xmltvURL(), { signal: ctrl.signal, headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Core.XtreamError('httpStatus', null, res.status);
      const xml = await res.text();
      notify('Indexing programmes…');
      const parsed = Core.parseXMLTV(xml);
      // Providers sometimes publish channels with no programmes: keep that as an empty guide, re-checked sooner.
      guide = parsed;
      storeWrite('guide', parsed).catch(() => {});
      log('info', `Guide loaded: ${parsed.channels.length} channels, ${parsed.progs.length} programmes`);
      return guide;
    } catch (e) {
      if (guide) return guide; // keep using the older copy
      throw Core.mapError(e);
    } finally { clearTimeout(t); notify(null); }
  })().finally(() => { guideLoading = null; });
  return guideLoading;
}

// ───────────── VLC, if it's installed ─────────────
function vlcPath() {
  return [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432].filter(Boolean)
    .map((d) => path.join(d, 'VideoLAN', 'VLC', 'vlc.exe')).find((p) => fs.existsSync(p)) || null;
}

// ───────────── Xtream API bridge ─────────────
const client = () => (creds ? new Core.XtreamClient({ ...creds, server: activeServer() }, failoverFetch, UA) : null);
const errOut = (e) => { const x = Core.mapError(e); return { error: x.toJSON() }; };

function registerIPC() {
  ipcMain.handle('app:info', () => (global.__updateStarted && global.__updateStarted(), {
    version: Update.VERSION, platform: process.platform, arch: process.arch, electron: process.versions.electron,
    hasConnection: !!creds, connection: creds ? { server: creds.server, username: creds.username } : null,
  }));
  ipcMain.handle('update:check', async () => { try { return await Update.check(); } catch (e) { log('warn', 'Update check: ' + e.message); return { error: e.message }; } });
  ipcMain.handle('update:install', async () => { try { return await Update.install(); } catch (e) { log('warn', 'Update: ' + e.message); return { error: e.message }; } });
  ipcMain.handle('conn:testConfig', () => loadTestConfig());
  ipcMain.handle('conn:current', () => (creds ? { server: creds.server, username: creds.username, password: creds.password } : null));
  ipcMain.handle('conn:connect', async (_e, { server, username, password }) => {
    try {
      const { creds: c, account } = await Core.connect(server, username, password, fetch, UA);
      saveCreds(c);
      const changed = !creds || creds.server !== c.server || creds.username !== c.username;
      if (changed) writeServers({ backups: [], active: null });
      creds = c;
      log('info', `Connected to ${c.server}`);
      return { account, changed, server: c.server };
    } catch (e) { log('warn', 'Connect failed: ' + (e && e.message)); return errOut(e); }
  });
  ipcMain.handle('conn:remove', async (_e, { clearPersonal }) => {
    clearCreds();
    writeServers({ backups: [], active: null });
    creds = null;
    guide = null;
    for (const n of ['catalog', 'account', 'seriesDetails', 'guide']) await fsp.rm(path.join(DATA_DIR(), n + '.json'), { force: true });
    if (clearPersonal) await fsp.rm(path.join(DATA_DIR(), 'library.json'), { force: true });
    return true;
  });

  ipcMain.handle('api:account', async () => {
    try { return { account: await client().authenticate() }; } catch (e) { return errOut(e); }
  });
  ipcMain.handle('api:sync', async (e) => {
    if (!creds) return errOut(new Core.XtreamError('invalidCredentials'));
    const previous = await storeRead('catalog');
    try {
      const r = await Core.syncLibrary(client(), previous, (p) => { if (!e.sender.isDestroyed()) e.sender.send('sync:progress', p); });
      await storeWrite('catalog', r.catalog);
      log('info', `Synced: ${r.catalog.live.length} live, ${r.catalog.movies.length} movies, ${r.catalog.series.length} series; ${r.warnings.length} warnings`);
      return r;
    } catch (err) { log('warn', 'Sync failed: ' + err.message); return errOut(err); }
  });
  ipcMain.handle('api:movieDetails', async (_e, id) => { try { return { data: await client().movieDetails(id) }; } catch (e) { return errOut(e); } });
  ipcMain.handle('api:seriesDetails', async (_e, id) => { try { return { data: await client().seriesDetails(id) }; } catch (e) { return errOut(e); } });
  ipcMain.handle('api:epg', async (_e, { id, full }) => {
    const c = client();
    if (!c) return { data: [] };
    return { data: full ? await c.fullEPG(id) : await c.shortEPG(id, 12) };
  });
  ipcMain.handle('api:urls', (_e, req) => {
    const c = client();
    if (!c) return null;
    switch (req.type) {
      case 'live': return { primary: c.liveURL(req.id, req.format), fallback: c.liveURL(req.id, req.format === 'm3u8' ? 'ts' : 'm3u8') };
      case 'movie': return { primary: c.movieURL(req.id, req.ext) };
      case 'episode': return { primary: c.episodeURL(req.id, req.ext) };
      case 'catchup': return { primary: c.catchupURL(req.id, req.programme, req.tz, 'ts'), fallback: c.catchupURL(req.id, req.programme, req.tz, 'm3u8') };
      default: return null;
    }
  });

  ipcMain.handle('guide:search', async (e, { query, opts }) => {
    try {
      const g = await getGuide(false, e.sender);
      return { fetchedAt: g.fetchedAt, programmes: g.progs.length, results: g.progs.length ? Core.searchGuide(g, query, opts || {}) : [] };
    } catch (err) { return errOut(err); }
  });
  ipcMain.handle('guide:refresh', async (e) => {
    try { const g = await getGuide(true, e.sender); return { fetchedAt: g.fetchedAt, programmes: g.progs.length }; } catch (err) { return errOut(err); }
  });
  ipcMain.handle('guide:status', () => (guide ? { fetchedAt: guide.fetchedAt, programmes: guide.progs.length } : null));
  ipcMain.handle('store:read', (_e, name) => storeRead(name));
  ipcMain.handle('store:write', (_e, name, data) => storeWrite(name, data).then(() => true));
  ipcMain.handle('store:remove', (_e, name) => fsp.rm(path.join(DATA_DIR(), safeName(name) + '.json'), { force: true }).then(() => true));
  ipcMain.handle('store:sizes', async () => ({ data: await dirSize(DATA_DIR()), cache: await dirSize(path.join(app.getPath('userData'), 'Cache')) }));
  ipcMain.handle('store:clearCache', async () => { await session.defaultSession.clearCache(); return true; });
  ipcMain.handle('store:reveal', () => { shell.openPath(DATA_DIR()); return true; });

  // ── Backup servers ──
  ipcMain.handle('servers:list', () => ({ servers: describeServers() }));
  ipcMain.handle('servers:add', async (_e, url) => {
    try {
      if (!creds) throw new Core.XtreamError('invalidCredentials');
      const v = readServers(); v.backups = v.backups || [];
      if (v.backups.length >= 3) return { error: { code: 'tooMany', message: 'You can save up to 3 backup addresses.', hint: 'Remove one first.' } };
      const { creds: c } = await Core.connect(url, creds.username, creds.password, fetch, UA);
      const u = normUrl(c.server);
      if (allServers().includes(u)) return { error: { code: 'duplicate', message: 'That address is already saved.', hint: '' } };
      v.backups.push(u); writeServers(v);
      return { added: u, servers: describeServers() };
    } catch (e) { return errOut(e); }
  });
  ipcMain.handle('servers:remove', (_e, url) => {
    const v = readServers(); v.backups = (v.backups || []).filter((x) => normUrl(x) !== normUrl(url));
    if (normUrl(v.active) === normUrl(url)) v.active = null;
    writeServers(v); return { servers: describeServers() };
  });
  /** Times a login check against every address at once and switches to the fastest that answers. */
  ipcMain.handle('servers:rank', async () => {
    const list = allServers();
    const times = await Promise.all(list.map(async (url) => {
      const t0 = Date.now(); const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(new Core.XtreamClient({ ...creds, server: url }, fetch, UA).apiURL(), { signal: ctrl.signal, headers: { 'User-Agent': UA } });
        const ok = res.ok && (await res.text()).length > 0;
        return ok ? Date.now() - t0 : null;
      } catch { return null; } finally { clearTimeout(t); }
    }));
    let best = -1; times.forEach((ms, i) => { if (ms != null && (best < 0 || ms < times[best])) best = i; });
    if (best >= 0) setActiveServer(list[best]);
    return { servers: describeServers(times) };
  });
  /** Moves to the next address (used by the player when a stream is refused or the server is unreachable). */
  ipcMain.handle('servers:next', () => {
    const list = allServers(), act = activeServer();
    if (list.length < 2) return null;
    const next = list[(list.indexOf(act) + 1) % list.length];
    setActiveServer(next); return { server: next };
  });
  /** Connections in use / allowed, straight from the provider. */
  ipcMain.handle('api:connections', async () => {
    try { const a = await client().authenticate(); return { active: a.activeConnections, max: a.maxConnections }; } catch (e) { return errOut(e); }
  });
  /** Downloads from the provider for about 7 seconds (a film, so it measures the line, not a channel's bitrate). */
  ipcMain.handle('net:speedTest', async (_e, { kind, id, ext }) => {
    const c = client(); if (!c) return errOut(new Core.XtreamError('invalidCredentials'));
    const url = kind === 'movie' ? c.movieURL(id, ext) : c.liveURL(id, 'ts');
    const ctrl = new AbortController(); const stop = setTimeout(() => ctrl.abort(), 9000);
    const t0 = Date.now(); let total = 0, markAt = 0, markBytes = 0, last = t0;
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Core.XtreamError('httpStatus', null, res.status);
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        total += value.length; last = Date.now();
        if (!markAt && last - t0 > 1000) { markAt = last; markBytes = total; }
        if (last - t0 > 7000 || total > 120 * 1024 * 1024) { ctrl.abort(); break; }
      }
    } catch (e) { if (!total) { clearTimeout(stop); return errOut(e); } }
    clearTimeout(stop);
    const secs = markAt && last > markAt ? (last - markAt) / 1000 : (last - t0) / 1000;
    const bytes = markAt && last > markAt ? total - markBytes : total;
    return { mbps: secs > 0 ? bytes * 8 / secs / 1e6 : 0, kind };
  });
  /** Tests copies of one channel, one at a time (so we never use more than one connection), and reports which ones actually stream. */
  ipcMain.handle('net:probeStreams', async (_e, ids) => {
    const c = client(); if (!c) return errOut(new Core.XtreamError('invalidCredentials'));
    const list = (Array.isArray(ids) ? ids : []).slice(0, 25), results = {};
    for (let i = 0; i < list.length; i++) {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
      let got = 0;
      try {
        const res = await fetch(c.liveURL(list[i], 'ts'), { signal: ctrl.signal, headers: { 'User-Agent': UA } });
        if (res.ok) { const rd = res.body.getReader(); while (got < 48 * 1024) { const { done, value } = await rd.read(); if (done) break; got += value.length; } ctrl.abort(); }
      } catch (e) { /* counts as not working */ }
      clearTimeout(t);
      results[list[i]] = got >= 48 * 1024;
      if (win) win.webContents.send('probe:progress', { done: i + 1, total: list.length });
    }
    return { results };
  });
  /** Device sync: requests go out from here (not the web page), so browser security rules can't block them. */
  ipcMain.handle('net:syncHttp', async (_e, { method, url, body }) => {
    if (!/^https:\/\/firestore\.googleapis\.com\//.test(String(url))) return { status: 0, error: 'Not allowed' };
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(url, { method, signal: ctrl.signal, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' || method === 'DELETE' ? undefined : body });
      return { status: res.status, body: await res.text() };
    } catch (e) { return { status: 0, error: (e && (e.cause && e.cause.code || e.message)) || 'network error' }; }
    finally { clearTimeout(t); }
  });
  ipcMain.handle('win:zoom', (_e, f) => { if (win && f >= 0.5 && f <= 2) { win.webContents.setZoomFactor(f); zoom = f; titleBar(); } return true; });

  // ── Watching on a TV: wireless displays and HDMI TVs show up as extra screens once "Extend" is on.
  const otherDisplay = () => { if (!win) return null; const here = screen.getDisplayMatching(win.getBounds()); return screen.getAllDisplays().find((d) => d.id !== here.id) || null; };
  ipcMain.handle('tv:status', () => {
    const all = screen.getAllDisplays(), here = win ? screen.getDisplayMatching(win.getBounds()) : null;
    return { displays: all.length, onExternal: !!(here && here.id !== screen.getPrimaryDisplay().id) };
  });
  ipcMain.handle('tv:move', (_e, toTv) => {
    if (!win) return false;
    const target = toTv ? otherDisplay() : screen.getPrimaryDisplay();
    if (!target) return false;
    const go = () => { const b = target.workArea; win.setBounds({ x: b.x + 40, y: b.y + 40, width: Math.min(1360, b.width - 80), height: Math.min(860, b.height - 80) }); if (toTv) setTimeout(() => win.setFullScreen(true), 350); };
    if (win.isFullScreen()) { win.once('leave-full-screen', () => setTimeout(go, 300)); win.setFullScreen(false); } else go();
    return true;
  });
  ipcMain.handle('tv:settings', () => { shell.openExternal('ms-settings-connectabledevices:devicediscovery'); return true; });
  ipcMain.handle('ext:players', () => {
    return vlcPath() ? ['VLC'] : [];
  });
  ipcMain.handle('ext:open', (_e, { url, player }) => {
    const exe = vlcPath();
    if (player !== 'VLC' || !exe || !/^https?:\/\//.test(url)) return false;
    spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref();
    return true;
  });

  ipcMain.handle('win:fullscreen', (_e, on) => { if (win) win.setFullScreen(on === undefined ? !win.isFullScreen() : !!on); return win && win.isFullScreen(); });
  ipcMain.handle('win:theme', (_e, t) => { nativeTheme.themeSource = t === 'light' ? 'light' : 'dark'; theme = t; titleBar(); if (win) win.setBackgroundColor(t === 'light' ? '#eef0ff' : '#050d18'); return true; });
  ipcMain.handle('win:keepAwake', (_e, on) => {
    if (on && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
    if (!on && blockerId !== null) { powerSaveBlocker.stop(blockerId); blockerId = null; }
    return true;
  });
  ipcMain.handle('diag:report', (_e, extra) => {
    const text = [`Halo Play ${Update.VERSION} · Electron ${process.versions.electron} · ${process.platform}/${process.arch}`,
      `Server: ${creds ? creds.server : 'none'}`, extra || '', '--- log ---', ...logLines.slice(-100)].join('\n');
    const out = Core.redact(text, creds ? [creds.username, creds.password] : []);
    clipboard.writeText(out);
    return out;
  });
  ipcMain.on('log', (_e, level, msg) => log(level, msg));
}

// ───────────── Network: CORS + UA for media requests ─────────────
function configureSession() {
  const ses = session.defaultSession;
  ses.setUserAgent(UA);
  // Stream servers rarely send CORS headers; hls.js/mpegts.js fetch segments via XHR/fetch from the
  // local page, so allow cross-origin reads for media responses.
  ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
    const h = details.responseHeaders || {};
    for (const k of Object.keys(h)) if (/^access-control-allow-/i.test(k)) delete h[k];
    h['Access-Control-Allow-Origin'] = ['*'];
    h['Access-Control-Allow-Headers'] = ['*'];
    h['Access-Control-Allow-Methods'] = ['GET, POST, PATCH, PUT, DELETE, OPTIONS'];
    h['Access-Control-Expose-Headers'] = ['*'];
    cb({ responseHeaders: h });
  });
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));
}

// ───────────── Window & menu ─────────────
// The app draws its own 34 px title bar; Windows only adds the minimise, maximise and close buttons, in matching colours.
let zoom = 1, theme = 'dark';
const BAR = { light: ['#eef0ff', '#071a2e'], grey: ['#0b0b0b', '#e4e4e4'], dark: ['#050d18', '#f3f4ff'] };
const barStyle = () => { const [color, symbolColor] = BAR[theme] || BAR.dark; return { color, symbolColor, height: Math.round(34 * zoom) }; };
function titleBar() { try { if (win && !win.isDestroyed()) win.setTitleBarOverlay(barStyle()); } catch (e) { /* not on this version of Windows */ } }
function send(cmd, arg) { if (win && !win.isDestroyed()) win.webContents.send('menu', cmd, arg); }

function buildMenu() {
  const tpl = [
    { label: 'Halo Play', submenu: [
      { label: 'Check for updates', click: () => send('update') },
      { label: 'Settings', accelerator: 'Ctrl+,', click: () => send('section', 'settings') },
      { type: 'separator' }, { role: 'quit', label: 'Quit Halo Play' },
    ] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'Library', submenu: [
      { label: 'Refresh Library', accelerator: 'Ctrl+R', click: () => send('refresh') },
      { type: 'separator' },
      { label: 'Home', accelerator: 'Ctrl+1', click: () => send('section', 'home') },
      { label: 'Live TV', accelerator: 'Ctrl+2', click: () => send('section', 'live') },
      { label: 'Movies', accelerator: 'Ctrl+3', click: () => send('section', 'movies') },
      { label: 'TV Series', accelerator: 'Ctrl+4', click: () => send('section', 'series') },
      { label: 'Match Finder', accelerator: 'Ctrl+5', click: () => send('section', 'matches') },
      { label: 'Favourites', accelerator: 'Ctrl+6', click: () => send('section', 'favourites') },
      { label: 'Search', accelerator: 'Ctrl+F', click: () => send('section', 'search') },
    ] },
    { label: 'Playback', submenu: [
      { label: 'Play / Pause', accelerator: 'Space', registerAccelerator: false, click: () => send('player', 'toggle') },
      { label: 'Channel Up', accelerator: 'Ctrl+Up', click: () => send('player', 'chUp') },
      { label: 'Channel Down', accelerator: 'Ctrl+Down', click: () => send('player', 'chDown') },
      { label: 'Previous Channel', accelerator: 'Ctrl+L', click: () => send('player', 'chPrev') },
      { label: 'Next Episode', accelerator: 'Ctrl+Shift+N', click: () => send('player', 'nextEp') },
      { type: 'separator' },
      { label: 'Cycle Aspect Ratio', accelerator: 'Ctrl+Alt+A', click: () => send('player', 'aspect') },
      { label: 'Toggle Favourite', accelerator: 'Ctrl+D', click: () => send('player', 'fav') },
      { label: 'Close Player', accelerator: 'Escape', registerAccelerator: false, click: () => send('player', 'close') },
    ] },
    { label: 'View', submenu: [
      { role: 'togglefullscreen' }, { type: 'separator' },
      { label: 'Bigger', accelerator: 'Ctrl+=', click: () => send('size', 1) },
      { label: 'Smaller', accelerator: 'Ctrl+-', click: () => send('size', -1) },
      { label: 'Standard Size', accelerator: 'Ctrl+0', click: () => send('size', 0) },
      ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools' }, { role: 'reload' }]),
    ] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

function createWindow() {
  nativeTheme.themeSource = 'dark';
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1040, minHeight: 660,
    backgroundColor: '#050d18', show: false, title: 'Halo Play',
    titleBarStyle: 'hidden', titleBarOverlay: barStyle(), icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('enter-full-screen', () => send('fullscreen', true));
  win.on('leave-full-screen', () => send('fullscreen', false));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
  const displaysChanged = () => { if (win && !win.isDestroyed()) win.webContents.send('displays', screen.getAllDisplays().length); };
  screen.on('display-added', displaysChanged); screen.on('display-removed', displaysChanged);
}

app.setName('Halo Play');
app.setAppUserModelId('com.joeeesmith.haloplay.windows');
// Opening it again brings the open window forward instead of starting a second copy.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
// Lets the player see and switch the audio languages inside film and series files.
app.commandLine.appendSwitch('enable-blink-features', 'AudioVideoTracks');
app.whenReady().then(() => {
  creds = loadCreds();
  configureSession();
  registerIPC();
  buildMenu();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => send('quitting'));
process.on('unhandledRejection', (e) => log('error', 'Unhandled: ' + (e && e.message)));
