'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('native', {
  info: () => invoke('app:info'),
  testConfig: () => invoke('conn:testConfig'),
  currentConnection: () => invoke('conn:current'),
  connect: (c) => invoke('conn:connect', c),
  removeConnection: (clearPersonal) => invoke('conn:remove', { clearPersonal }),
  account: () => invoke('api:account'),
  sync: () => invoke('api:sync'),
  movieDetails: (id) => invoke('api:movieDetails', id),
  seriesDetails: (id) => invoke('api:seriesDetails', id),
  epg: (id, full) => invoke('api:epg', { id, full }),
  urls: (req) => invoke('api:urls', req),
  guideSearch: (query, opts) => invoke('guide:search', { query, opts }),
  guideRefresh: () => invoke('guide:refresh'),
  guideStatus: () => invoke('guide:status'),
  read: (name) => invoke('store:read', name),
  write: (name, data) => invoke('store:write', name, data),
  remove: (name) => invoke('store:remove', name),
  sizes: () => invoke('store:sizes'),
  clearCache: () => invoke('store:clearCache'),
  reveal: () => invoke('store:reveal'),
  externalPlayers: () => invoke('ext:players'),
  openExternal: (url, player) => invoke('ext:open', { url, player }),
  fullscreen: (on) => invoke('win:fullscreen', on),
  keepAwake: (on) => invoke('win:keepAwake', on),
  setTheme: (t) => invoke('win:theme', t),
  setZoom: (f) => invoke('win:zoom', f),
  servers: () => invoke('servers:list'),
  addServer: (url) => invoke('servers:add', url),
  removeServer: (url) => invoke('servers:remove', url),
  rankServers: () => invoke('servers:rank'),
  nextServer: () => invoke('servers:next'),
  connections: () => invoke('api:connections'),
  speedTest: (kind, id, ext) => invoke('net:speedTest', { kind, id, ext }),
  probeStreams: (ids) => invoke('net:probeStreams', ids),
  tvStatus: () => invoke('tv:status'),
  tvMove: (toTv) => invoke('tv:move', toTv),
  tvSettings: () => invoke('tv:settings'),
  onProbeProgress: (fn) => { ipcRenderer.removeAllListeners('probe:progress'); ipcRenderer.on('probe:progress', (_e, p) => fn(p)); },
  syncHttp: (method, url, body) => invoke('net:syncHttp', { method, url, body }),
  updateCheck: () => invoke('update:check'),
  updateInstall: () => invoke('update:install'),
  diagnostics: (extra) => invoke('diag:report', extra),
  log: (level, msg) => ipcRenderer.send('log', level, msg),
  on: (channel, fn) => {
    const allowed = ['sync:progress', 'menu', 'fullscreen', 'guide:progress', 'displays'];
    if (!allowed.includes(channel)) return () => {};
    const h = (_e, ...a) => fn(...a);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
