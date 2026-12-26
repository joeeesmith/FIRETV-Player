'use strict';
// Uses the app in an emulator the way a person would, against the made-up provider in tools/fake-provider.
const { execSync } = require('child_process'), fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 64e6 }), ID = 'com.joeeesmith.haloplay';
const shot = (n) => { fs.mkdirSync('shots', { recursive: true }); execSync(`adb exec-out screencap -p > shots/${n}.png`); };
const log = () => sh('adb logcat -d -s HaloPlay:I AndroidRuntime:E');
const log2 = () => sh('adb logcat -d -s HaloPlay:W');
async function connect() {
  for (let i = 0; i < 60; i++, await wait(1000)) {
    try {
      const pid = sh(`adb shell pidof ${ID}`).trim(); if (!pid) continue;
      sh(`adb forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
      const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'); if (!page) continue;
      const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; }); let id = 0; const jobs = {}; ws.onclose = () => { for (const k in jobs) jobs[k]({ exceptionDetails: { exception: 'the app went away' } }); };
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (jobs[d.id]) jobs[d.id](d.result); };
      return async (expression) => { const r = await new Promise((f) => { const n = ++id; jobs[n] = (d) => { delete jobs[n]; f(d); }; if (ws.readyState !== 1) return jobs[n]({ exceptionDetails: { exception: 'the app went away' } }); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); }); if (r.exceptionDetails) throw new Error(expression.slice(0, 80) + ': ' + JSON.stringify(r.exceptionDetails.exception)); return r.result.value; };
    } catch (e) { /* still starting */ }
  }
  throw new Error('The app never opened');
}
let bad = 0;
(async () => {
  const start = async (extra = '') => { sh(`adb shell am force-stop ${ID}`); sh(`adb shell am start -n ${ID}/.MainActivity ${extra}`); return connect(); };
  let js = await start();
  const until = async (what, f, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(400)) if (await f()) { console.log('ok   ' + what); return true; } console.log('FAIL ' + what); shot('failed-' + what.replace(/\W+/g, '-')); bad++; return false; };
  const page = (what, ex, ms) => until(what, () => js(ex), ms);
  const named = (q, t) => js(`[...document.querySelectorAll(${JSON.stringify(q)})].find(e=>e.textContent.includes(${JSON.stringify(t)})).click()`);
  const plays = async (what, re, ms = 45000) => { const r = await until(what, () => re.test(log()), ms); await wait(2500); return r; };
  const back = async () => { sh('adb shell input keyevent 4'); await wait(1500); };

  if (!await page('sign-in screen', `!!document.querySelector('#connect-root form')`)) throw new Error('no sign-in screen');
  await wait(4000); shot('01-signin');
  await js(`(()=>{const f=document.querySelector('#connect-root form');f.server.value='http://10.0.2.2:9';f.username.value='x';f.password.value='x';f.requestSubmit()})()`);
await page('a wrong address gives a message', `!!document.querySelector('.err-slot .err-box')`, 40000); console.log('     ' + await js(`document.querySelector('.err-slot').textContent`)); shot('02-wrong');
  await js(`(()=>{const f=document.querySelector('#connect-root form');f.server.value='http://10.0.2.2:8765';f.username.value='demo';f.password.value='demo';f.requestSubmit()})()`);
  if (!await page('signed in', `!!document.querySelector('[data-nav=movies]')&&!document.querySelector('#connect-root form')`)) throw new Error('could not sign in');
  await wait(2500); shot('03-home');

  await js(`document.querySelector('[data-nav=movies]').click()`); await page('films listed', `!!document.querySelector('.vbox .card')`); await wait(800); shot('04-films');
  await named('.vbox .card', 'MP4'); await page('film page', `!!document.querySelector('.rb.play')`); await wait(800); shot('05-film');
  sh('adb logcat -c'); await js(`document.querySelector('.rb.play').click()`);
  await plays('film plays (MP4)', /PLAYER playing exo .*mp4/); shot('06-playing');
  sh('adb shell settings put system font_scale 1.15'); await wait(2500); sh('adb shell settings put system font_scale 1.0'); await wait(2500);
  await until('still playing after the text size changes', () => !/PLAYER closed/.test(log()));
  // New theme colours make Android rebuild every open screen. The film and the page behind it both have to survive.
  await js('window.stillHere=1'); sh(`adb shell "settings put secure theme_customization_overlay_packages '{\\"android.theme.customization.system_palette\\":\\"B1611C\\",\\"android.theme.customization.accent_color\\":\\"B1611C\\",\\"android.theme.customization.color_source\\":\\"preset\\"}'"`);
  await wait(8000); console.log('     rebuilt: ' + ((log().match(/PLAYER rebuilt.*|MAIN rebuilt.*/g) || []).join(' | ') || 'not this time'));
  await until('still playing after the theme colours change', () => !/PLAYER closed/.test(log()) && (log().match(/PLAYER (load|playing|rebuilt)/g) || []).pop() === 'PLAYER playing'); await back();
  await page('the page behind it did not reload', 'window.stillHere===1');
  await until('Back closes the player', () => /PLAYER closed/.test(log()));
  await page('how far you got is saved', `native.read('library').then(l=>l.history.some(h=>h.id==='101'&&h.position>2))`);
  sh('adb shell input keyevent 4'); await page('Back leaves the film page', `!document.querySelector('.rb.play')`);

  await named('.vbox .card', 'MKV'); await page('second film page', `!!document.querySelector('.rb.play')`);
  sh('adb logcat -c'); await js(`document.querySelector('.rb.play').click()`);
  await plays('film plays (MKV, Dolby sound)', /PLAYER playing (exo|vlc) .*mkv/); console.log('     ' + (log().match(/PLAYER playing.*/g) || []).join(' | ')); shot('07-mkv'); await back();

  await js(`document.querySelector('[data-nav=live]').click()`); await page('channel groups listed', `!!document.querySelector('.cat')`); await wait(800); shot('08-guide');
  await js(`(()=>{const g=document.querySelector('[data-grp=sports]')||document.querySelector('.cat');g.click()})()`); await wait(700);
  await js(`(()=>{const g=document.querySelector('[data-cat]:not([data-cat=all])');if(!document.querySelector('.ch')||!document.querySelector('.ch').getClientRects().length)g.click()})()`); await wait(1000); shot('09-channels');
  sh('adb logcat -c'); await js(`document.querySelector('.ch').click()`);
  await plays('channel plays (switches to the format that works)', /PLAYER playing exo .*\.ts/); shot('10-live');
  sh('adb shell input tap 600 300'); await wait(5500); shot('11-live-clean');
  await until('reconnects when the channel drops', () => /PLAYER load[\s\S]*PLAYER playing[\s\S]*PLAYER load[\s\S]*PLAYER playing/.test(log().replace(/failed/g, '')), 40000); await back();

  sh('adb logcat -c'); // VLC on its own, for formats Android can't open
  js(`native.nativePlay({kind:'movie',live:false,items:[{id:'1',title:'Old film',subtitle:'AVI',url:'http://10.0.2.2:8765/movie/old.avi',startAt:0}]})`);
  await plays('VLC plays the odd formats', /PLAYER playing vlc .*avi/); shot('12-vlc'); await back();

  await js(`document.querySelector('[data-more]').click()`); await wait(700); shot('13-more'); sh('adb shell input keyevent 4'); await page('Back closes the menu', `!document.querySelector('#modal-root').firstElementChild`);
  console.log('update check: ' + JSON.stringify(await js('native.updateCheck()')));
  js = await start(); await page('still signed in after a restart', `!!document.querySelector('[data-nav=movies]')&&!document.querySelector('#connect-root form')`);
  // A huge library: this is what broke 1.1.6.
  await js(`native.connect({server:'http://10.0.2.2:8765',username:'big',password:'demo'}).then(r=>JSON.stringify(r.error||'ok'))`);
  js = await start(); await page('home opens with the huge library', `!!document.querySelector('[data-nav=movies]')`); await js(`(()=>{const b=document.querySelector('.gref');b&&b.click()})()`);
  await page('huge library downloads and shows', `/40,008/.test((document.querySelector('#main')||document.body).textContent)&&!document.querySelector('.banner.error')`, 150000); await wait(3000); shot('14-huge');
  console.log('     saved: ' + await js(`native.read('catalog').then(c=>[c.live.length,c.movies.length,c.series.length,c.movies.some(m=>m.name.includes('\u{1F3AC}'))].join(' '))`) + '  ' + sh(`adb shell run-as ${ID} ls -l files/Data | grep catalog`).trim());
  await js(`native.read('catalog').then(c=>{HaloApp.post(987654,'old way',JSON.stringify({name:'catalog',data:JSON.stringify(c)}));return 1})`); await wait(6000);
  console.log('     the same library handed over the old way: ' + ((log2().match(/old way: \w+/g) || []).join() || 'no error'));
  js = await start(); await page('huge library is still there after a restart', `/40,008/.test((document.querySelector('#main')||document.body).textContent)`, 60000); shot('15-huge-restarted');
  const crash = /FATAL EXCEPTION[\s\S]{0,900}/.exec(log()); if (crash) { bad++; console.log('FAIL crashed: ' + crash[0]); }
  const froze = /ANR in com\.joeeesmith[^\n]*/.exec(sh('adb logcat -d -s ActivityManager:E')); if (froze) { bad++; console.log('FAIL froze: ' + froze[0]); }
  console.log(bad ? bad + ' FAILED' : 'ALL GOOD'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.message); try { shot('error'); console.log(log().slice(-4000)); } catch (x) { /* no device */ } process.exit(1); });
