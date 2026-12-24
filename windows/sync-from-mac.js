'use strict';
// Copies the shared interface and core from the Mac app and changes only what's different on Windows:
// the wording, the Ctrl key, casting instead of AirPlay, and the title bar. Usage: node sync-from-mac.js
// It stops if the Mac app's text has changed in a way it doesn't recognise, so Mac wording can't slip through.
const fs = require('fs'), path = require('path');
const MAC = path.join(__dirname, '..', 'mac'), R = (f) => fs.readFileSync(path.join(MAC, f), 'utf8'), W = (f, s) => fs.writeFileSync(path.join(__dirname, f), s);
let s = R('renderer/app.js');
const swap = (a, b) => { if (!s.includes(a)) throw new Error('Not found in the Mac app: ' + a.slice(0, 90)); s = s.split(a).join(b); };
const cut = (a, z, b) => { const i = s.indexOf(a), j = s.indexOf(z, i); if (i < 0 || j < 0) throw new Error('Not found in the Mac app: ' + a.slice(0, 90)); s = s.slice(0, i) + b + s.slice(j); };

swap("with ⌘+ and ⌘−.", 'by holding Ctrl and pressing + or −.');
swap("Shortcuts: ⌘+ bigger, ⌘− smaller, ⌘0 standard.", 'Shortcuts: hold Ctrl and press + for bigger, − for smaller, 0 for standard.');
swap("'encrypted with your Mac\\'s Keychain'", "'encrypted by Windows on this PC'");
swap("'Encrypted with your Mac\\'s Keychain'", "'Encrypted by Windows on this PC'");
swap("↑ / ↓  or ⌘↑ / ⌘↓", '↑ / ↓  or Ctrl+↑ / Ctrl+↓');
swap("'device' : 'Mac'}", "'device' : 'PC'}");
swap('Show in Finder', 'Show in File Explorer');
swap('Installing IINA or VLC lets you', 'Installing VLC lets you');
cut('  // ── Watch on a TV (AirPlay)', '  function qtCompatible', '  // ── Watch on a TV: Windows\' own Cast panel adds the TV as a second screen, then the player moves onto it.\n');
cut('  function qtCompatible(s) {', '  function tvMenuHTML', '  function qtCompatible() { return false; } // AirPlay through QuickTime is Mac only\n');
cut('<div class="tv-help">', '<button data-tv="settings">', '<div class="tv-help">1. Press the <b>Windows key + K</b> and pick your TV. Or plug it in with an HDMI cable.<br>2. Press the <b>Windows key + P</b> and choose <b>Extend</b>.<br>3. Come back here and press <b>Move the player to the TV screen</b>.<br><span class="muted">Works with smart TVs and sticks that support Miracast (screen mirroring).</span></div>\n           ');
swap("${icon('gear')}Open display settings", "${icon('gear')}Find a TV");
swap('Watch on your TV (AirPlay)', 'Watch on your TV');
swap('// ── App updates (Mac)', '// ── App updates (Windows)');
s = s.replace(/⌥⌘/g, 'Ctrl+Alt+').replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/e\.metaKey/g, 'e.ctrlKey');
s = s.replace(/\b([Tt]his|[Yy]our|another|whole) Mac\b/g, '$1 PC').replace("written for the Mac;", 'written for the PC;');
// The iPhone-only lines keep their wording: they never run here. Everything else must be free of Mac terms.
const left = s.split('\n').filter((l) => /\bMac\b|⌘|AirPlay\b|Finder\b(?<!Match Finder)|QuickTime|IINA|Keychain/.test(l.replace(/kept in the Keychain on this device/i, '')) && !/'your other device'/.test(l) && !/qt'|qtCompatible|openExternal\(url, 'QuickTime|Opening in QuickTime/.test(l));
if (left.length) throw new Error('Still Mac wording:\n' + left.map((l) => l.trim().slice(0, 200)).join('\n'));
W('renderer/app.js', s);

W('renderer/styles.css', R('renderer/styles.css').replace('"SF Pro Text"', '"Segoe UI Variable Text", "Segoe UI", "SF Pro Text"') + `
/* ═════════════ Windows: our own title bar, 34 px high ═════════════ */
#winbar { position: fixed; inset: 0 0 auto; height: 34px; z-index: 300; -webkit-app-region: drag; display: flex; align-items: center; gap: 8px; padding-left: 12px; font-size: 12px; color: var(--text-2); background: var(--bg); }
#winbar img { width: 16px; height: 16px; filter: none; }
#app { height: calc(100vh - 34px); margin-top: 34px; }
:root { --top: 34px; }
.connect-wrap, .who { top: 34px; }
.gref { top: 42px; }
#player .top { padding-left: 24px; }
body:has(#player:not(.hidden)):not(.full) #player { top: 34px; }
body.full #winbar { display: none; }
body.full #app { height: 100vh; margin-top: 0; }
body.full .connect-wrap, body.full .who { top: 0; }
body.full .gref { top: 10px; }
`);
W('renderer/player-engine.js', R('renderer/player-engine.js'));
W('core/core.js', R('core/core.js'));
W('renderer/index.html', R('renderer/index.html').replace('<body>', '<body>\n  <div id="winbar"><img src="../main/icon.png" alt="">Halo Play</div>').replace('<script src="app.js">', '<script src="windows.js"></script>\n  <script src="app.js">'));
console.log('Windows interface updated from the Mac app.');
