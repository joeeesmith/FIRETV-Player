/* Demo mode: a small built-in library of openly licensed videos, so anyone (including App Review) can try Halo Play
 * without a TV service. It answers the same requests a provider would, so the rest of the app runs exactly as normal. */
(function () {
  'use strict';
  const HOST = 'demo.haloplay.invalid';
  const DAY = 86400, now = () => Math.floor(Date.now() / 1000);
  const IA = 'https://archive.org/download/';
  const S = {
    bbb: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    tos: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    sintel: IA + 'Sintel/sintel-2048-stereo_512kb.mp4',
    cosmos: IA + 'CosmosLaundromatFirstCycle/Cosmos%20Laundromat%20-%20First%20Cycle%20%281080p%29.mp4',
    elephants: IA + 'ElephantsDream/ed_hd.mp4',
    llamigos: IA + 'CaminandesLlamigos/Caminandes_%20Llamigos-1080p.mp4',
    spring: IA + 'springopenmovie/springopenmovie.mp4',
    live: 'https://ireplay.tv/test/blender.m3u8',
    bars: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    bars2: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8',
  };
  const by = ' © Blender Foundation, shared under a Creative Commons Attribution licence.';
  const MOVIES = [
    { id: 9001, k: 'bbb', name: 'Big Buck Bunny (2008)', cat: '21', genre: 'Animation, Comedy', secs: 634, plot: 'A gentle giant of a rabbit gets his own back on three woodland bullies.' + by },
    { id: 9002, k: 'tos', name: 'Tears of Steel (2012)', cat: '22', genre: 'Sci-Fi, Action', secs: 734, plot: 'A band of warriors and scientists gather in Amsterdam to stage a moment from the past and save the world from robots.' + by },
    { id: 9003, k: 'sintel', name: 'Sintel (2010)', cat: '21', genre: 'Animation, Fantasy', secs: 888, plot: 'A lone traveller searches the world for the baby dragon she once befriended.' + by },
    { id: 9004, k: 'cosmos', name: 'Cosmos Laundromat (2015)', cat: '22', genre: 'Animation, Sci-Fi', secs: 730, plot: 'On a desolate island, a sheep who has given up meets a salesman offering any life he wants.' + by },
    { id: 9005, k: 'elephants', name: 'Elephants Dream (2006)', cat: '21', genre: 'Animation, Fantasy', secs: 653, plot: 'Two men explore a vast and strange machine, and disagree about what it is.' + by },
    { id: 9006, k: 'spring', name: 'Spring (2019)', cat: '21', genre: 'Animation, Fantasy', secs: 464, plot: 'A shepherd girl and her dog face ancient spirits to bring the season back to the mountains.' + by },
  ];
  const EPISODES = [
    { id: '9101', k: 'llamigos', season: 1, n: 1, title: 'Llamigos', secs: 150, plot: 'A hungry llama and a penguin compete for the last berries of winter.' + by },
    { id: '9102', k: 'spring', season: 1, n: 2, title: 'Spring', secs: 464, plot: 'A shepherd girl and her dog wake the season.' + by },
    { id: '9103', k: 'bbb', season: 1, n: 3, title: 'Big Buck Bunny', secs: 634, plot: 'A big rabbit, three small bullies.' + by },
    { id: '9104', k: 'elephants', season: 2, n: 1, title: 'Elephants Dream', secs: 653, plot: 'Inside the machine.' + by },
    { id: '9105', k: 'cosmos', season: 2, n: 2, title: 'Cosmos Laundromat', secs: 730, plot: 'A sheep is offered a new life.' + by },
  ];
  const LIVE = [
    { id: 9201, k: 'live', name: 'Open Movies 24/7 HD', cat: '11', logo: 'demo/ch-open.svg', shows: ['Big Buck Bunny', 'Tears of Steel', 'Open Movie Hour', 'Animation Shorts'] },
    { id: 9202, k: 'bars', name: 'Demo Sport 1 HD', cat: '12', logo: 'demo/ch-sport.svg', shows: ['Demo Rovers v Sample United', 'Sport Tonight', 'Sample City v Test Athletic', 'Highlights'] },
    { id: 9203, k: 'bars2', name: 'Demo Sport 1 SD', cat: '12', logo: 'demo/ch-sport.svg', shows: ['Demo Rovers v Sample United', 'Sport Tonight', 'Sample City v Test Athletic', 'Highlights'] },
    { id: 9204, k: 'bars2', name: 'Demo News', cat: '13', logo: 'demo/ch-news.svg', shows: ['Demo Headlines', 'Weather', 'The Evening Report', 'World Update'] },
  ];
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
  function programmes(ch, count) {
    const h = 3600, base = Math.floor(now() / h) * h, out = [];
    for (let i = -1; i < count; i++) { const st = base + i * h; out.push({ start: st, end: st + h, title: ch.shows[(((st / h) + ch.id) % ch.shows.length + ch.shows.length) % ch.shows.length] }); }
    return out;
  }
  const cats = (l) => l.map(([category_id, category_name]) => ({ category_id, category_name, parent_id: 0 }));
  function api(q) {
    const a = q.get('action');
    if (!a) return { user_info: { username: 'demo', auth: 1, status: 'Active', is_trial: '0', active_cons: '0', max_connections: '1', allowed_output_formats: ['m3u8'] }, server_info: { url: HOST, timezone: 'Europe/London' } };
    switch (a) {
      case 'get_live_categories': return cats([['11', 'UK| ENTERTAINMENT'], ['12', 'UK| SPORTS'], ['13', 'UK| NEWS']]);
      case 'get_vod_categories': return cats([['21', 'EN - Animation'], ['22', 'EN - Sci-Fi']]);
      case 'get_series_categories': return cats([['31', 'EN - Short films']]);
      case 'get_live_streams': return LIVE.map((c, i) => ({ num: i + 1, stream_id: c.id, name: c.name, stream_icon: c.logo, epg_channel_id: 'demo' + c.id, category_id: c.cat, added: String(now() - DAY), tv_archive: 0 }));
      case 'get_vod_streams': return MOVIES.map((m, i) => ({ num: i + 1, stream_id: m.id, name: m.name, stream_icon: `demo/${m.k}.svg`, category_id: m.cat, added: String(now() - i * DAY), container_extension: /m3u8/.test(S[m.k]) ? 'm3u8' : 'mp4' }));
      case 'get_series': return [{ num: 1, series_id: 9100, name: 'Open Movie Shorts', cover: 'demo/shorts.svg', backdrop_path: ['demo/shorts-wide.svg'], plot: 'Short films from the Blender open movie projects.' + by, genre: 'Animation', releaseDate: '2019-04-04', last_modified: String(now() - DAY), category_id: '31' }];
      case 'get_vod_info': {
        const m = MOVIES.find((x) => String(x.id) === q.get('vod_id')); if (!m) return {};
        return { info: { plot: m.plot, genre: m.genre, duration_secs: m.secs, releasedate: m.name.slice(-5, -1) + '-01-01', movie_image: `demo/${m.k}.svg`, backdrop_path: [`demo/${m.k}-wide.svg`] }, movie_data: { container_extension: /m3u8/.test(S[m.k]) ? 'm3u8' : 'mp4' } };
      }
      case 'get_series_info': {
        const eps = {};
        EPISODES.forEach((e) => { (eps[e.season] = eps[e.season] || []).push({ id: e.id, episode_num: e.n, season: e.season, title: e.title, container_extension: 'mp4', info: { duration_secs: e.secs, plot: e.plot, movie_image: `demo/${e.k}-wide.svg` } }); });
        return { seasons: [], info: { plot: 'Short films from the Blender open movie projects.' + by, genre: 'Animation', cover: 'demo/shorts.svg', backdrop_path: ['demo/shorts-wide.svg'] }, episodes: eps };
      }
      case 'get_short_epg': case 'get_simple_data_table': {
        const c = LIVE.find((x) => String(x.id) === q.get('stream_id')); if (!c) return { epg_listings: [] };
        return { epg_listings: programmes(c, 8).map((p) => ({ id: String(p.start), title: b64(p.title), description: b64('Demo programme listing.'), start_timestamp: String(p.start), stop_timestamp: String(p.end) })) };
      }
      default: return [];
    }
  }
  function xmltv() {
    const t = (s) => new Date(s * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
    return '<?xml version="1.0"?><tv>' + LIVE.map((c) => `<channel id="demo${c.id}"><display-name>${c.name}</display-name></channel>`).join('')
      + LIVE.map((c) => programmes(c, 48).map((p) => `<programme start="${t(p.start)}" stop="${t(p.end)}" channel="demo${c.id}"><title>${p.title}</title><desc>Demo programme listing.</desc></programme>`).join('')).join('') + '</tv>';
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
      const x = kind === 'live' ? LIVE.find((c) => String(c.id) === String(id)) : kind === 'movie' ? MOVIES.find((m) => String(m.id) === String(id)) : EPISODES.find((e) => e.id === String(id));
      return x ? S[x.k] : null;
    },
  };
})();
