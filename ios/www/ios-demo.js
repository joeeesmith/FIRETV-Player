/* Demo mode: a built-in library, so anyone (including App Review) can try every part of Halo Play without a TV service.
 * It answers the same requests a provider would, so the rest of the app runs exactly as normal.
 *  - Films and series are Blender Foundation open movies, played from Blender's own video site. (CC) Blender Foundation | studio.blender.org
 *  - Channels, programmes, teams and logos are made up. They play openly licensed test streams. */
(function () {
  'use strict';
  const HOST = 'demo.haloplay.invalid';
  const HOUR = 3600, DAY = 86400, now = () => Math.floor(Date.now() / 1000);
  const V = 'https://video.blender.org/object-storage/web_videos/', HLS = 'https://video.blender.org/object-storage/streaming_playlists/hls/';
  const by = ' (CC) Blender Foundation, studio.blender.org';

  // ── Films: key, name, category, genre, seconds, video, story ──
  const FILMS = [
    [9008, 'wingit', 'Wing It! (2023)', '23', 'Animation, Comedy', 238, HLS + 'bd0084a5-1d26-4816-ab5e-1bad9e2fb990/5e6c13a0-3c5b-4b0d-8fa3-128f8cccca5d-master.m3u8', 'A careful engineer, a pilot who has never flown, and a spaceship held together with hope.'],
    [9009, 'sprite', 'Sprite Fright (2021)', '23', 'Animation, Comedy', 630, V + 'a69d68a5-a0e0-4a80-9d66-49f093c97aaf-720.mp4', 'Rowdy teenagers meet some very peaceful mushroom creatures, who are not peaceful for long.'],
    [9007, 'charge', 'Charge (2022)', '22', 'Sci-Fi, Action', 263, HLS + '04da454b-9893-4184-98f3-248d00625efe/0fe74282-868e-4952-af13-944d9ae6c17b-master.m3u8', 'An old man breaks into a battery factory and finds the security droid is still switched on.'],
    [9006, 'spring', 'Spring (2019)', '21', 'Animation, Fantasy', 464, V + '3d95fb3d-c866-42c8-9db1-fe82f48ccb95-720.mp4', 'A shepherd girl and her dog face ancient spirits to bring the season back to the mountains.'],
    [9010, 'coffee', 'Coffee Run (2020)', '23', 'Animation, Romance', 184, V + 'ff8fe61b-026f-4f07-b66b-2a790d6f6ab1-720.mp4', 'Running on caffeine, a young woman races through her own bittersweet memories.'],
    [9004, 'cosmos', 'Cosmos Laundromat (2015)', '22', 'Animation, Sci-Fi', 730, V + 'f507dfdc-e73e-45a4-9778-d758cbe1ce96-720.mp4', 'On a windswept island, a sheep who has given up meets a salesman offering any life he wants.'],
    [9001, 'bbb', 'Big Buck Bunny (2008)', '23', 'Animation, Comedy', 634, 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', 'A gentle giant of a rabbit gets his own back on three woodland bullies.'],
    [9003, 'sintel', 'Sintel (2010)', '21', 'Animation, Fantasy', 888, V + '0eb052d0-fd51-43e6-aa33-ecdbf77a5d40-720.mp4', 'A lone traveller searches the world for the baby dragon she once befriended.'],
    [9002, 'tos', 'Tears of Steel (2012)', '22', 'Sci-Fi, Action', 734, 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8', 'Warriors and scientists gather in Amsterdam to restage the past and save the world from robots.'],
    [9011, 'hero', 'Hero (2018)', '21', 'Animation, Adventure', 237, HLS + '3eb93cab-79a2-4fd5-a636-d42e5c59ddea/f58f9098-4e3f-44d3-942b-e8d30a4122bf-master.m3u8', 'A traveller carries the last seed of life across a broken land.'],
    [9012, 'glass', 'Glass Half (2015)', '23', 'Animation, Comedy', 193, V + '64222c8a-c4c7-4b3b-9850-7fb2078edcf6-720.mp4', 'Two art critics, one gallery, and nothing they can agree on.'],
    [9005, 'elephants', 'Elephants Dream (2006)', '21', 'Animation, Fantasy', 654, V + 'cccc3e60-0291-4ecc-aa56-39b2e2c7d0d5-720.mp4', 'Two men explore a vast, strange machine and disagree about what it is.'],
  ].map(([id, k, name, cat, genre, secs, url, plot]) => ({ id, k, name, cat, genre, secs, url, plot: plot + by }));
  const film = (k) => FILMS.find((f) => f.k === k);

  // ── Series ──
  const ep = (id, season, n, k, title) => { const f = film(k); return { id: String(id), season, n, k, title: title || f.name.replace(/ \(\d+\)$/, ''), secs: f.secs, url: f.url, plot: f.plot }; };
  const SERIES = [
    { id: 9100, k: 'caminandes', name: 'Caminandes', cat: '31', wide: 'llamigos', genre: 'Animation, Comedy', year: 2016, plot: 'Koro the llama wants one simple thing. The world has other ideas.' + by, eps: [
      { id: '9111', season: 1, n: 1, k: 'dillama', title: 'Gran Dillama', secs: 146, url: V + 'fb70d459-48d2-4db5-adba-813c84f9200a-720.mp4', plot: 'Koro finds the food he is after on the other side of a fence.' + by },
      { id: '9112', season: 1, n: 2, k: 'llamigos', title: 'Llamigos', secs: 150, url: V + '23f3ef79-15dc-44c5-aa45-cf92e78a4509-720.mp4', plot: 'Koro meets a small, stubborn penguin who also likes berries.' + by }] },
    { id: 9101, k: 'club', name: 'Open Movie Club', cat: '31', wide: 'club', genre: 'Animation', year: 2023, plot: 'A different open movie every episode.' + by, eps: [
      ep(9121, 1, 1, 'bbb'), ep(9122, 1, 2, 'sintel'), ep(9123, 1, 3, 'tos'), ep(9124, 2, 1, 'spring'), ep(9125, 2, 2, 'sprite'), ep(9126, 2, 3, 'charge')] },
  ];

  // ── Channels: name, logo, copies, what's on. All made up. The first show on each channel is always on now. ──
  // Sport channels have matches and, in between, programmes ("after" comes straight after a match).
  const GROUNDS = { Northgate: 'Canal Road', Saltmarsh: 'the Breakwater', Hillcrest: 'Top Field', Dockside: 'Quay Lane', 'Ferry Lane': 'the Slipway' };
  const CUP = ['Northgate v Eastbridge', 'Saltmarsh v Quayside', 'Hillcrest v Northgate'], sport = (matches, after, ...between) => ({ matches, after, between });
  const LIVE_URLS = ['https://ireplay.tv/test/blender.m3u8', 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8', 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8', 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8'];
  const GROUPS = [
    ['11', 'UK| ENTERTAINMENT', [
      ['Harbour One', '1', 4, ['The Allotment', 'Harbour Tonight', 'Cold Start', 'Late Kettle', 'Mending Shed', 'Coast Roads']], ['Harbour Two', '2', 3, ['Mending Shed', 'Breakwater', 'Two at Ten', 'Quiet Hour', 'The Corner Shop', 'Moor to Sea']],
      ['Lantern', 'lantern', 3, ['Breakwater', 'The Night Shift', 'Lantern Shorts', 'Repeat Prescription']], ['Roundhouse', 'round', 2, ['Quiz Me Quick', 'Second Helpings', 'The Big Swap', 'Roundhouse Live']],
      ['Brightside', 'sun', 3, ['Up With the Larks', 'Next Door But One', 'Brightside Laughs', 'One for the Road']], ['Kettle', 'kettle', 2, ['Tea & Trouble', 'The Corner Shop', 'Kettle Classics', 'Biscuits']],
      ['Parlour', 'chair', 1, ['Antiques Afloat', 'Who Lives There?', 'Parlour Games', 'House Rules']], ['Northern Star', 'star', 2, ['Starlight', 'The Long Weekend', 'Moor to Sea', 'Closedown']]]],
    ['12', 'UK| DOCUMENTARY', [['True North', 'north', 2, ['Ice Roads', 'The Last Lighthouse', 'Above the Tree Line', 'True North Late']], ['Deep Field', 'orbit', 2, ['How Stars Work', 'Moon Diaries', 'Deep Field Live', 'Dark Skies']], ['Long Story', 'book', 1, ['The Canal Builders', 'Lost Letters', 'A Short History of Tea', 'Archive Hour']]]],
    ['13', 'UK| NEWS', [['Harbour News', 'news', 3, ['Harbour News', 'The Briefing', 'Weather for the Coast', 'Paper Review']], ['World Desk', 'globe', 2, ['World Desk Tonight', 'Markets', 'Correspondents', 'World Desk']], ['Newsroom Live', 'live', 1, ['Newsroom Live', 'The Hour', 'Newsroom Live', 'Headlines']]]],
    ['14', 'UK| SPORT', [
      ['Pitch One', 'p1', 5, sport(CUP, 'Full Time', 'Goals on Tuesday', 'Classic Matches', 'Terrace Talk', 'Goals Again', 'The Dugout')],
      ['Pitch Two', 'p2', 4, sport(['Dockside v Moor Athletic', 'Ferry Lane v Dockside'], 'Extra Time', 'The Back Page', 'Northgate Rewind', 'Classic Matches')],
      ['Pitch Extra', 'px', 3, ['Goals Round-Up Live', 'Terrace Talk', 'Pitch Extra', 'Repeat: Goals']], ['Ringside', 'ring', 2, ['Friday Fight Night', 'Weigh-In', 'Ringside Classics', 'Corner Men']],
      ['Paddock', 'flag', 3, ['Qualifying Replay', 'Pit Lane', 'The Long Straight', 'Paddock Pass']], ['Open Court', 'ball', 2, ['Indoor Open: Semi-final', 'Match Point', 'Court Report', 'Open Court']], ['Oche', 'dart', 1, ['Darts: Round Three', 'Double Top', 'Oche Classics', 'Darts Replay']]]],
    ['15', 'UK| MOVIES', [['Reel One', 'reel', 3, ['Spring', 'Sintel', 'Cosmos Laundromat', 'Reel Late']], ['Reel Action', 'bolt', 2, ['Charge', 'Tears of Steel', 'Hero', 'Run Time']], ['Reel Classics', 'mask', 1, ['Elephants Dream', 'Big Buck Bunny', 'Old Reels', 'Newsreel']]]],
    ['16', 'UK| KIDS', [['Little Owls', 'owl', 2, ['Owl Alphabet', 'Bedtime Boats', 'Paper Moons', 'Night Night']], ['Jellybean', 'bean', 2, ['Bean Machine', 'Wobble', 'Jellybean Jukebox', 'Sleepy Songs']], ['Cartoon Shed', 'shed', 1, ['Shed Heads', 'Captain Gravy', 'Robot Gran', 'Shed Heads']]]],
    ['17', 'UK| MUSIC', [['Vinyl', 'disc', 2, ['Side One', 'New This Week', 'Vinyl Live', 'Side Two']], ['Vinyl 80s', 'v80', 1, ['Synth Hour', 'Big Hair Friday', 'Mixtape', 'Slow Set']], ['Vinyl 90s', 'v90', 1, ['Guitar Hour', 'Warehouse', 'Number Ones', 'Chillout']]]],
    ['18', 'DE| SPORT', [['Halbzeit', 'de', 2, sport(CUP, 'Nachspiel', 'Tore am Abend', 'Klassiker', 'Stammtisch')]]],
    ['19', 'ES| DEPORTES', [['Gol Sur', 'es', 2, sport(CUP, 'Tiempo Extra', 'Goles', 'Repetición', 'La Grada')]]],
    ['20', 'FR| SPORT', [['Stade Plus', 'fr', 2, sport(CUP, 'Après-match', 'Tous les buts', 'Rediffusion', 'Tribune Nord')]]],
    ['21', 'US| SPORTS', [['Sideline', 'us', 1, sport(['Dockside v Moor Athletic', 'Ferry Lane v Dockside'], 'Overtime', 'Sideline Tonight', 'Replay', 'Sideline Early')]]],
  ];
  const COPIES = [' ᴴᴰ', ' ⁴ᴷ', ' FHD', ' ᴿᴬᵂ', ' SD'], CHANNELS = [];
  GROUPS.forEach(([cat, label, list]) => list.forEach(([name, logo, copies, shows]) => {
    const cc = label.slice(0, 2);
    for (let i = 0; i < copies; i++) CHANNELS.push({ id: 9201 + CHANNELS.length, cat, name: `${cc}: ${name.toUpperCase()}${COPIES[i]}`, logo: `demo/l-${logo}.png`, epg: name.toLowerCase().replace(/\W+/g, '') + '.demo', shows, url: LIVE_URLS[(CHANNELS.length + i) % LIVE_URLS.length], catchup: i === 0 });
  }));

  // ── Listings: shows last 2 hours, 30 minutes, 1 hour and 1 hour, round and round, for the last day and the next two ──
  const SPAN = [2 * HOUR, HOUR / 2, HOUR, HOUR], LOOP = 4.5 * HOUR, turn = (list, n) => list[((n % list.length) + list.length) % list.length];
  const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  /** What's on in part i of round c. Round 0 is now. Other matches kick off between late morning and evening. */
  function showAt(shows, c, i, start) {
    if (Array.isArray(shows)) return { title: turn(shows, c * 4 + i), desc: '' };
    const h = new Date((start - (i ? SPAN[0] : 0)) * 1000).getHours(), match = c === 0 || (h >= 11 && h <= 20);
    if (i === 0 && match) { const m = turn(shows.matches, c); return { title: 'Live: ' + m, desc: `From ${GROUNDS[m.split(' v ')[0]]}. Kick-off ${clock(start + HOUR / 2)}.` }; }
    return { title: i === 1 && match ? shows.after : turn(shows.between, c * 4 + i), desc: '' };
  }
  function programmes(shows, from, to) {
    const base = Math.floor(now() / HOUR) * HOUR - HOUR / 2, out = [];
    for (let c = Math.floor((from - base) / LOOP); ; c++) {
      let t = base + c * LOOP; if (t > to) return out;
      for (let i = 0; i < 4; i++) { const e = t + SPAN[i]; if (e > from && t < to) out.push(Object.assign({ start: t, end: e }, showAt(shows, c, i, t))); t = e; }
    }
  }

  // ── Answers, in the shape a provider sends them ──
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
  const ext = (u) => (/m3u8/.test(u) ? 'm3u8' : 'mp4');
  const cats = (l) => l.map(([category_id, category_name]) => ({ category_id, category_name, parent_id: 0 }));
  /** Newest first, arranged so that Home's big picture (it changes daily) is always the same film in the demo. */
  function shelf() { const rest = FILMS.slice(1); rest.splice(Math.floor(Date.now() / 86400000) % 8, 0, FILMS[0]); return rest; }
  function api(q) {
    const a = q.get('action');
    if (!a) return { user_info: { username: 'demo', auth: 1, status: 'Active', is_trial: '0', active_cons: '0', max_connections: '2', allowed_output_formats: ['m3u8'] }, server_info: { url: HOST, timezone: 'Europe/London' } };
    switch (a) {
      case 'get_live_categories': return cats(GROUPS);
      case 'get_vod_categories': return cats([['21', 'Fantasy'], ['22', 'Sci-Fi'], ['23', 'Comedy']]);
      case 'get_series_categories': return cats([['31', 'Animation']]);
      case 'get_live_streams': return CHANNELS.map((c, i) => ({ num: i + 1, stream_id: c.id, name: c.name, stream_icon: c.logo, epg_channel_id: c.epg, category_id: c.cat, added: String(now() - DAY), tv_archive: c.catchup ? 1 : 0, tv_archive_duration: c.catchup ? '1' : '0' }));
      case 'get_vod_streams': return shelf().map((m, i) => ({ num: i + 1, stream_id: m.id, name: m.name, stream_icon: `demo/p-${m.k}.jpg`, category_id: m.cat, added: String(now() - (i + 1) * DAY), container_extension: ext(m.url) }));
      case 'get_series': return SERIES.map((s, i) => ({ num: i + 1, series_id: s.id, name: s.name, cover: `demo/p-${s.k}.jpg`, backdrop_path: [`demo/w-${s.wide}.jpg`], plot: s.plot, genre: s.genre, releaseDate: `${s.year}-04-04`, last_modified: String(now() - (i + 1) * DAY), category_id: s.cat }));
      case 'get_vod_info': {
        const m = FILMS.find((x) => String(x.id) === q.get('vod_id')); if (!m) return {};
        return { info: { plot: m.plot, genre: m.genre, duration_secs: m.secs, releasedate: m.name.slice(-5, -1) + '-01-01', movie_image: `demo/p-${m.k}.jpg`, backdrop_path: [`demo/w-${m.k}.jpg`] }, movie_data: { container_extension: ext(m.url) } };
      }
      case 'get_series_info': {
        const s = SERIES.find((x) => String(x.id) === q.get('series_id')) || SERIES[0], eps = {};
        s.eps.forEach((e) => { (eps[e.season] = eps[e.season] || []).push({ id: e.id, episode_num: e.n, season: e.season, title: e.title, container_extension: ext(e.url), info: { duration_secs: e.secs, plot: e.plot, movie_image: `demo/w-${e.k}.jpg` } }); });
        return { seasons: [], info: { plot: s.plot, genre: s.genre, cover: `demo/p-${s.k}.jpg`, backdrop_path: [`demo/w-${s.wide}.jpg`] }, episodes: eps };
      }
      case 'get_short_epg': case 'get_simple_data_table': {
        const c = CHANNELS.find((x) => String(x.id) === q.get('stream_id')); if (!c) return { epg_listings: [] };
        const t = now(), past = a === 'get_simple_data_table' && c.catchup;
        return { epg_listings: programmes(c.shows, past ? t - DAY : t, t + 12 * HOUR).map((p) => ({ id: String(p.start), title: b64(p.title), description: b64(p.desc), start_timestamp: String(p.start), stop_timestamp: String(p.end), has_archive: p.end < t && c.catchup ? 1 : 0 })) };
      }
      default: return [];
    }
  }
  function xmltv() {
    const t = (s) => new Date(s * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', x = (s) => s.replace(/&/g, '&amp;');
    const seen = new Set(), list = CHANNELS.filter((c) => !seen.has(c.epg) && seen.add(c.epg));
    return '<?xml version="1.0"?><tv>' + list.map((c) => `<channel id="${c.epg}"><display-name>${c.name}</display-name></channel>`).join('')
      + list.map((c) => programmes(c.shows, now() - 3 * HOUR, now() + 2 * DAY).map((p) => `<programme start="${t(p.start)}" stop="${t(p.end)}" channel="${c.epg}"><title>${x(p.title)}</title>${p.desc ? `<desc>${x(p.desc)}</desc>` : ''}</programme>`).join('')).join('') + '</tv>';
  }
  window.HaloDemo = {
    creds: { server: 'https://' + HOST, username: 'demo', password: 'demo' },
    is: (url) => String(url || '').indexOf('//' + HOST) >= 0,
    /** Stands in for the provider's server. */
    respond(url) {
      const u = new URL(url);
      if (u.pathname === '/xmltv.php') return new Response(xmltv(), { status: 200, headers: { 'Content-Type': 'application/xml' } });
      if (u.pathname === '/player_api.php') return new Response(JSON.stringify(api(u.searchParams)), { status: 200, headers: { 'Content-Type': 'application/json' } });
      return new Response('', { status: 404 });
    },
    /** The real address of a demo video. */
    stream(kind, id) {
      id = String(id);
      if (kind === 'live') { const c = CHANNELS.find((x) => String(x.id) === id); return c ? c.url : null; }
      if (kind === 'catchup') return film('bbb').url; // catch-up on a demo channel plays a film from the start
      const list = kind === 'movie' ? FILMS : SERIES.reduce((l, s) => l.concat(s.eps), []), x = list.find((m) => String(m.id) === id);
      return x ? x.url : null;
    },
  };
})();
