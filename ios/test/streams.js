'use strict';
// A pretend provider whose channels fail in the ways real ones do. The first part of the path picks how.
//   node streams.js <folder with live.ts and seg000.ts …> [port]
const http = require('http'), fs = require('fs'), path = require('path');
const dir = process.argv[2], port = +process.argv[3] || 8790, t0 = Date.now();
const segs = fs.readdirSync(dir).filter((f) => /^seg\d+\.ts$/.test(f)).sort(), whole = fs.readFileSync(path.join(dir, 'live.ts')), SEG = 2;
http.createServer((q, r) => {
  const [, how, , , file = ''] = q.url.split('?')[0].split('/'); console.log(how, file);
  if (/player_api/.test(q.url)) { r.writeHead(200); return r.end(JSON.stringify({ user_info: { auth: 1, status: how === 'expired' ? 'Expired' : 'Active', active_cons: how === 'busy' ? '1' : '0', max_connections: '1' } })); }
  const no = (c) => { r.writeHead(c); r.end(); }, hls = /m3u8$/.test(file);
  if (/^seg/.test(file)) { r.writeHead(200, { 'Content-Type': 'video/mp2t' }); return r.end(fs.readFileSync(path.join(dir, path.basename(file)))); }
  if (['dead', 'busy'].includes(how)) return;               // connects, never answers
  if (how === 'expired' || how === 'missing') return no(403);
  if (hls) {
    if (how === 'hang') return;
    if (how === 'refused' || how === 'stub') return no(403);
    r.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
    if (how === 'empty') return r.end('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:0\n');
    const n = Math.min(segs.length - 5, Math.floor((Date.now() - t0) / 1000 / SEG) % (segs.length - 5));
    return r.end(`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:${SEG + 1}\n#EXT-X-MEDIA-SEQUENCE:${n}\n` + segs.slice(n, n + 5).map((f) => `#EXTINF:${SEG}.0,\n${f}\n`).join(''));
  }
  r.writeHead(200, { 'Content-Type': 'video/mp2t' });
  if (how === 'stub') return r.end(whole.subarray(0, 188 * Math.floor(whole.length / 188 * 3 / 110)));  // about three seconds, then the server hangs up
  const rate = Math.ceil(whole.length / segs.length / SEG / 5) ; let at = rate * 25; r.write(whole.subarray(0, at));
  const t = setInterval(() => { if (at >= whole.length || r.destroyed) { clearInterval(t); r.end(); return; } r.write(whole.subarray(at, at += rate)); }, 200);
}).listen(port, () => console.log('ready'));
