'use strict';
// Drives the installed app the way a person would, against the made-up provider: signs in, plays a film and a channel,
// and checks the login is still there after a restart. The app must be running with --remote-debugging-port=9222.
//   node drive.js first | again
const { spawn } = require('child_process'), fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), step = process.argv[2] || 'first';
(async () => {
  let page; for (let i = 0; i < 60 && !page; i++) { try { page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((t) => t.type === 'page'); } catch (e) { /* still starting */ } if (!page) await wait(1000); }
  if (!page) throw new Error('The app never opened a window');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const jobs = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (jobs[d.id]) jobs[d.id](d.result); };
  const send = (method, params) => new Promise((r) => { const n = ++id; jobs[n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(expression.slice(0, 80) + ': ' + r.exceptionDetails.exception.description); return r.result.value; };
  const until = async (what, ex, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(300)) if (await js(ex)) { console.log('ok   ' + what); return; } await shot('failed'); throw new Error('Never happened: ' + what); };
  const shot = async (n) => fs.writeFileSync(`shot-${n}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const click = (q) => js(`document.querySelector(${JSON.stringify(q)}).click()`), named = (q, t) => js(`[...document.querySelectorAll(${JSON.stringify(q)})].find(e=>e.textContent.includes(${JSON.stringify(t)})).click()`);
  const playing = (what) => until(what, `(()=>{const v=document.querySelector('#video');return !v.paused&&v.videoWidth>0&&v.currentTime>2})()`);
  if (step === 'first') {
    await until('sign-in screen', `!!document.querySelector('#connect-root form')`); await shot('1-signin');
    await js(`(()=>{const f=document.querySelector('#connect-root form');f.server.value='http://localhost:8765';f.username.value='demo';f.password.value='demo';f.requestSubmit()})()`);
    await until('signed in, asks for a size', `[...document.querySelectorAll('.modal button')].some(b=>/use this/i.test(b.textContent))`); await named('.modal button', 'Use this');
  }
  await until(step === 'first' ? 'home' : 'still signed in after a restart', `!!document.querySelector('[data-nav=movies]')&&!document.querySelector('#connect-root form')`); await wait(2000); await shot(step === 'first' ? '2-home' : '5-restarted');
  if (step === 'first') {
    await click('[data-nav=movies]'); await until('films listed', `!!document.querySelector('.vbox .card')`); await named('.vbox .card', 'MP4');
    await until('film page', `!!document.querySelector('.rb.play')`); await click('.rb.play'); await playing('film plays'); await shot('3-film'); await click('[data-c=close]');
    await click('[data-nav=live]'); await until('channels listed', `!!document.querySelector('.ch')`); await js(`document.querySelector('.ch').click()`); await playing('live channel plays'); await shot('4-live'); await click('[data-c=close]');
    console.log('update check: ' + JSON.stringify(await js('native.updateCheck()')));
  }
  await wait(1500); ws.close(); process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });
