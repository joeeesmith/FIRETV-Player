'use strict';
// "Check for updates": asks GitHub for the latest version, downloads its code (about 1 MB), checks it, and restarts into it.
const { app, net } = require('electron');
const path = require('path');
const fs = require('original-fs');
const crypto = require('crypto');
const { newer } = require('./update-lib.js');

const BASE = (!app.isPackaged && process.env.IPTV_TEST_UPDATE) || 'https://raw.githubusercontent.com/joeeesmith/FIRETV-Player/windows-updates/';
const VERSION = require('../package.json').version;
const dir = () => path.join(app.getPath('userData'), 'Updates');

async function latest() {
  const r = await net.fetch(BASE + 'latest.json?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store' });
  if (!r.ok) throw new Error('The update server answered ' + r.status);
  return r.json();
}
async function check() {
  const l = await latest();
  const available = newer(l.version, VERSION);
  return { current: VERSION, latest: l.version, available, notes: l.notes || '', full: available && Number(l.electron) > Number(process.versions.electron.split('.')[0]) };
}
async function install() {
  const l = await latest();
  if (!newer(l.version, VERSION)) return { current: VERSION, available: false };
  if (!/^[\w.-]+\.asar$/.test(l.file)) throw new Error('The update details look wrong');
  const r = await net.fetch(BASE + l.file, { cache: 'no-store' });
  if (!r.ok) throw new Error('The download answered ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (crypto.createHash('sha256').update(buf).digest('hex') !== l.sha256) throw new Error('The download was incomplete. Please try again.');
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = path.join(dir(), l.file + '.part'), out = path.join(dir(), l.file);
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, out);
  fs.writeFileSync(path.join(dir(), 'current.json'), JSON.stringify({ version: l.version, file: l.file, tries: 0 }));
  for (const f of fs.readdirSync(dir())) if (/\.asar(\.part)?$/.test(f) && f !== l.file) { try { fs.unlinkSync(path.join(dir(), f)); } catch (e) {} }
  setTimeout(() => { app.relaunch(); app.quit(); }, 600);
  return { restarting: true, latest: l.version };
}
module.exports = { check, install, VERSION };
