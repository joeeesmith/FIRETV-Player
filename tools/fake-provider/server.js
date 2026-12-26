'use strict';
// A made-up TV service for testing the apps: test-card channels and films, no real broadcaster and no real login.
//   node server.js [port]     sign in with http://localhost:8765, demo, demo
const http = require('http'), fs = require('fs'), path = require('path');
const now = Date.now(), H = 3600e3, port = +process.argv[2] || 8765, b64 = (s) => Buffer.from(s).toString('base64'), s = (t) => String(Math.floor(t / 1000));
const live = [], cats = [['1', 'UK| ENTERTAINMENT'], ['2', 'UK| SPORTS'], ['3', 'UK| KIDS']].map(([id, n]) => ({ category_id: id, category_name: n }));
[['1', ['Harbour One', 'Lantern', 'Meadow']], ['2', ['Pitch One', 'Pitch Two', 'Paddock']], ['3', ['Puddle', 'Kite']]].forEach(([c, names]) => names.forEach((n) => live.push({ num: live.length + 1, name: `UK: ${n} HD`, stream_id: live.length + 1, category_id: c, epg_channel_id: '', tv_archive: 0 })));
const movies = ['Test Film (MP4)', 'Test Film (MKV, AC3 sound)'].map((name, i) => ({ stream_id: 101 + i, name, category_id: '10', added: s(now - i * H), rating: '7', container_extension: i ? 'mkv' : 'mp4', stream_icon: '/poster.jpg' }));
const answers = {
  get_live_categories: cats, get_live_streams: live, get_vod_categories: [{ category_id: '10', category_name: 'TEST FILMS' }], get_vod_streams: movies,
  get_series_categories: [{ category_id: '20', category_name: 'TEST SERIES' }], get_series: [{ series_id: 1, name: 'Test Series', category_id: '20' }],
  get_series_info: { seasons: [], info: { plot: 'Two test cards in a row.' }, episodes: { 1: [1, 2].map((n) => ({ id: String(500 + n), episode_num: n, title: 'Part ' + n, season: 1, container_extension: 'mp4' })) } },
  get_short_epg: { epg_listings: [0, 1].map((i) => ({ title: b64(i ? 'After that' : 'On now'), start_timestamp: s(now - H / 2 + i * H), stop_timestamp: s(now + H / 2 + i * H) })) },
};
const file = (req, res, name, type) => {
  const f = path.join(__dirname, name), n = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''), a = m ? +m[1] : 0, z = m && m[2] ? +m[2] : n - 1;
  res.writeHead(m ? 206 : 200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': z - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${z}/${n}` } : {}) });
  fs.createReadStream(f, { start: a, end: z }).pipe(res);
};
// Signing in as "big" gives a library the size of the largest real ones: 200,000 titles, about 60 MB.
let bigLib = null;
const big = () => bigLib || (bigLib = (() => {
  const fill = (n, f) => Array.from({ length: n }, (_, i) => f(i)), art = (i) => `http://pictures.example.com/library/artwork/large/${i}-poster-image-600x900.jpg`;
  return { ...answers,
    get_live_streams: live.concat(fill(40000, (i) => ({ num: 100 + i, name: `UK: Channel ${i} HD`, stream_id: 1000 + i, category_id: String(1 + i % 3), stream_icon: art(i), epg_channel_id: `channel${i}.example`, tv_archive: 0 }))),
    get_vod_streams: movies.concat(fill(130000, (i) => ({ stream_id: 100000 + i, name: `Big Film Number ${i} \u{1F3AC} (2024)`, category_id: '10', added: s(now - 10 * H - i * 6e4), rating: '6', container_extension: 'mp4', stream_icon: art(i) }))),
    get_series: answers.get_series.concat(fill(30000, (i) => ({ series_id: 300000 + i, name: `Big Series Number ${i}`, category_id: '20', cover: art(i), plot: 'A long description that says a little about what happens in this one. '.repeat(3), rating: '6' }))) };
})());
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); console.log(req.method, u.pathname, u.searchParams.get('action') || '');
  if (u.pathname === '/player_api.php') {
    const a = u.searchParams.get('action'), who = u.searchParams.get('username'), ok = ['demo', 'big'].includes(who) && u.searchParams.get('password') === 'demo';
    const id = u.searchParams.get('vod_id'), film = movies.find((x) => String(x.stream_id) === id) || movies[0];
    const body = !a ? { user_info: { auth: ok ? 1 : 0, username: 'demo', status: 'Active', exp_date: s(now + 200 * 24 * H), active_cons: '0', max_connections: '2', allowed_output_formats: ['m3u8', 'ts'] }, server_info: { timezone: 'Europe/London', timestamp_now: +s(now) } }
      : a === 'get_vod_info' ? { info: { plot: 'A test card, some beeps and a counter.', genre: 'Test', duration_secs: 90 }, movie_data: { container_extension: film.container_extension } } : (who === 'big' ? big() : answers)[a] || [];
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(body));
  }
  if (u.pathname === '/poster.jpg') return file(req, res, 'poster.jpg', 'image/jpeg');
  if (/\.mkv$/.test(u.pathname)) return file(req, res, 'film-ac3.mkv', 'video/x-matroska');
  if (/\.avi$/.test(u.pathname)) return file(req, res, 'film.avi', 'video/x-msvideo');
  if (/\.mp4$/.test(u.pathname)) return file(req, res, 'film.mp4', 'video/mp4');
  if (/\.ts$/.test(u.pathname)) return file(req, res, 'live.ts', 'video/mp2t');
  res.writeHead(404); res.end();
}).listen(port, () => console.log('ready on ' + port));
