'use strict';
// Starts the newest version on this Mac: the one inside the app, or a later one the app downloaded for itself.
// The app bundle is never changed, so macOS doesn't ask for permissions again. If a downloaded version can't start
// twice in a row, it is ignored and the built-in one runs.
const { app } = require('electron');
const path = require('path');
const fs = require('original-fs'); // plain file access: Electron's own fs looks inside .asar files
const { newer } = require('./update-lib.js');

const dir = path.join(app.getPath('userData'), 'Updates');
const stateFile = path.join(dir, 'current.json');
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (e) { return null; } };
const write = (s) => { try { fs.writeFileSync(stateFile, JSON.stringify(s)); } catch (e) {} };

let started = false;
if (app.isPackaged || process.env.IPTV_TEST_UPDATE) {
  const s = read(), own = require('../package.json').version;
  const file = s && /^[\w.-]+\.asar$/.test(s.file || '') ? path.join(dir, s.file) : null;
  if (file && newer(s.version, own) && !s.bad && fs.existsSync(file)) {
    if ((s.tries || 0) >= 2) write(Object.assign(s, { bad: true }));
    else {
      write(Object.assign(s, { tries: (s.tries || 0) + 1 }));
      global.__updateStarted = () => write(Object.assign(s, { tries: 0 }));
      try { require(path.join(file, 'main', 'main.js')); started = true; } catch (e) { write(Object.assign(s, { bad: true })); app.relaunch(); app.exit(0); started = true; }
    }
  }
}
if (!started) require('./main.js');
