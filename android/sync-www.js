'use strict';
// Copies the shared phone interface from the iPhone app and changes only what's different on Android.
// Usage: node sync-www.js. It stops if the iPhone app's code has changed in a way it doesn't recognise.
const fs = require('fs'), path = require('path');
const IOS = path.join(__dirname, '..', 'ios', 'www'), OUT = path.join(__dirname, 'app/src/main/assets/www');
const W = (f, s) => fs.writeFileSync(path.join(OUT, f), s); let s;
const load = (f) => { s = fs.readFileSync(path.join(IOS, f), 'utf8'); };
const swap = (a, b) => { if (!s.includes(a)) throw new Error('Not found in the iPhone app: ' + a.slice(0, 90)); s = s.split(a).join(b); };

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true }); fs.cpSync(path.join(IOS, 'demo'), path.join(OUT, 'demo'), { recursive: true });
for (const f of ['core.js', 'player-engine.js', 'styles.css']) fs.copyFileSync(path.join(IOS, f), path.join(OUT, f));
fs.appendFileSync(path.join(OUT, 'styles.css'), '\n/* Android keeps the app clear of the status and navigation bars itself. */\nbody.mobile { --top: 10px; --tabh: 60px; font-family: Roboto, "Google Sans", sans-serif; }\n');
load('ios-demo.js'); W('demo.js', s);
load('index.html'); swap('ios-demo.js', 'demo.js'); swap('ios-bridge.js', 'android-bridge.js'); s = s.replace(/ app:/g, ''); W('index.html', s);

load('app.js');
swap("N.platform === 'ios'", "N.platform === 'android'");
swap("'kept in the Keychain on this device'", "'encrypted on this device'");
swap("'Kept in the Keychain on this device'", "'Encrypted on this device'");
swap("'Takes a few seconds. The app restarts by itself.'", "'Downloads here, then Android asks you to tap Update.'");
swap('Update and restart', 'Update');
swap('if (r.restarting) {', "if (r.opened) { S.update.busy = null; paintUpdate(); toast('Tap Update to finish'); return; }\n    if (r.restarting) {");
swap('    if (loud) toast(r.error', "    if (!loud && r.available) toast('Halo Play ' + r.latest + ' is ready. Go to More, Settings, Application.');\n    if (loud) toast(r.error");
W('app.js', s);

load('ios-bridge.js');
swap("Halo Play for iPhone — the \"native\" API", "Halo Play for Android — the \"native\" API");
swap('asks the Swift app', 'asks the Kotlin app');
swap('Keychain, files, network without browser restrictions', 'the saved login, files, network without browser restrictions');
swap("HaloPlay/1.0 (iPhone)", 'HaloPlay/1.0 (Android)');
swap("  const bridge = (op, args) => window.webkit.messageHandlers.bridge.postMessage(Object.assign({ op }, args || {}));",
`  let jobs = 0; const waiting = {};
  window.__reply = (id, v) => { const f = waiting[id]; delete waiting[id]; if (f) f(v); };
  const bridge = (op, args) => new Promise((done) => { const id = ++jobs; waiting[id] = done; window.HaloApp.post(id, op, JSON.stringify(args || {})); });`);
swap('/** Swift calls this', '/** The app calls this'); swap('(app://local/__proxy)', '(/__proxy)');
swap("return fetch(u, { method: 'GET', signal: opts.signal, cache: 'no-store' });", "return fetch(u, { method: 'GET', signal: opts.signal, cache: 'no-store' }).then((r) => { const why = r.headers.get('X-Failed'); if (why) throw new Error(why); return r; });");
swap("const storeRead = async (name) => { const s = await bridge('read', { name });", "const storeRead = async (name) => { const s = await (await fetch('/__store?name=' + encodeURIComponent(name), { cache: 'no-store' })).text();");
swap("  const storeWrite = (name, data) => bridge('write', { name, data: JSON.stringify(data) }).then(() => true);", `  // A big provider's library is tens of megabytes. Handing that over in one go runs Android out of memory, so it goes in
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
  };`);
swap("        await storeWrite('catalog', r.catalog);\n        return r;", "        // If it can't be saved (a full phone, say) the library still shows; it just downloads again next time.\n        try { await storeWrite('catalog', r.catalog); } catch (e) { bridge('log', { msg: String(e.message) }); }\n        return r;");
swap('(password kept in the iOS Keychain)', '(password encrypted with a key held by Android)');
swap("platform: 'ios',\n", "platform: 'android',\n"); swap("platform: 'ios', arch: 'arm64'", "platform: 'android', arch: ''");
swap('open in Safari', 'open in the browser');
swap('iPhones play HLS natively, so live TV prefers .m3u8 and falls back to .ts (played by VLC).', 'The same order as the iPhone app: .m3u8 first, then .ts.');
swap("· iOS\\n", '· Android\\n'); swap('full-screen iPhone player', 'full-screen player');
swap("    /** Opens the full-screen", "    updateCheck: () => bridge('updateCheck'),\n    updateInstall: () => bridge('updateInstall'),\n    /** Opens the full-screen");
swap('  // ── Development builds only:', `  // ── The phone's Back button or gesture: closes what's on top, then goes back a step, then to Home, then leaves the app ──
  window.__back = () => {
    const q = (x) => document.querySelector(x), seen = (e) => !!e && e.getClientRects().length > 0;
    if (q('.ctx-bg')) { q('.ctx-bg').click(); return 'ok'; }
    if (q('#modal-root').firstElementChild) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 'ok'; }
    const who = q('.who'); if (who) { const c = [...who.querySelectorAll('button')].find((b) => /^\\s*(close|done|cancel)\\s*$/i.test(b.textContent)); if (c) { c.click(); return 'ok'; } return 'exit'; }
    if (q('#connect-root').firstElementChild) return 'exit';
    const up = [...document.querySelectorAll('#main .back, #main .mback')].find(seen); if (up) { up.click(); return 'ok'; }
    const home = q('[data-nav="home"]'); if (home && !home.classList.contains('active')) { home.click(); return 'ok'; }
    return 'exit';
  };

  // ── Development builds only:`);
swap('for the App Store pictures (see .github/workflows/ios.yml)', 'for pictures (see .github/workflows/android.yml)');
if (/iPhone|iOS\b|Swift|Keychain|webkit\./.test(s.replace('The same order as the iPhone app', ''))) throw new Error('Still iPhone wording: ' + s.match(/.*(iPhone|iOS\b|Swift|Keychain|webkit\.).*/)[0]);
W('android-bridge.js', s);
console.log('Android interface updated from the iPhone app.');
