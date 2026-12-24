const test = require('node:test');
const assert = require('node:assert');
const C = require('../core/core.js');

const f = new C.ContentFilter({ mode: 'keywords' });

test('default filter: ALL or ENG, case-insensitive, per kind', () => {
  assert.ok(C.isShown(f.verdict('ENG | BBC One', null, 'live')));
  assert.ok(C.isShown(f.verdict('eng: Sky News', null, 'live')));
  assert.ok(C.isShown(f.verdict('ALL - Sports 1', null, 'movie')));
  assert.ok(!C.isShown(f.verdict('FR | TF1', null, 'live')));
  assert.ok(!C.isShown(f.verdict('DE | ARD', null, 'series')));
});

test('category inheritance, exclusions, whole word, overrides', () => {
  assert.ok(C.isShown(f.verdict('Inception', 'ENG | Movies', 'movie')));
  assert.ok(!C.isShown(new C.ContentFilter({ mode: 'keywords', inheritFromCategory: false }).verdict('Inception', 'ENG | Movies', 'movie')));
  const ex = new C.ContentFilter({ mode: 'keywords', exclude: ['adult'] });
  assert.equal(ex.verdict('ENG | Adult Swim', null, 'live'), 'hiddenExcluded');
  const ww = new C.ContentFilter({ mode: 'keywords', matchMode: 'wholeWord' });
  assert.ok(C.isShown(ww.verdict('|ENG| Avengers', null, 'movie')));
  assert.ok(!C.isShown(ww.verdict('Avengers', null, 'movie')));
  assert.ok(!C.isShown(ww.verdict('Ballroom Tonight', null, 'live')));
  assert.equal(f.verdict('FR | TF1', null, 'live', 'show'), 'shownByOverride');
  assert.ok(C.isShown(new C.ContentFilter({ enabled: false }).verdict('FR | TF1', null, 'live')));
  assert.ok(C.isShown(new C.ContentFilter({ mode: 'keywords', appliesTo: ['live'] }).verdict('Film', null, 'movie')));
});

test('section build: dedupe, hidden, search', () => {
  const cats = [{ id: '1', name: 'ENG | News' }, { id: '2', name: 'FR | Info' }];
  const items = [
    { id: 10, name: 'BBC News', categoryId: '1' }, { id: 10, name: 'BBC News', categoryId: '1' },
    { id: 11, name: 'Sky News', categoryId: '1' }, { id: 20, name: 'France 24', categoryId: '2' },
  ];
  const s = C.buildSection('live', items, cats, { filter: f });
  assert.deepEqual(s.items.map((x) => x.id), [10, 11]);
  assert.deepEqual(s.categories.map((c) => c.id), ['1']);
  assert.equal(s.hiddenCount, 1);
  assert.equal(s.search('news').length, 2);
  assert.deepEqual(s.search('SKY ne').map((x) => x.id), [11]);
  const all = C.buildSection('live', items, cats, { filter: f, includeHidden: true });
  assert.equal(all.items.length, 3);
  assert.ok(all.categories[1].isHidden);
  assert.equal(all.search('france').length, 0, 'hidden content excluded from search');
});

test('lenient normalisers', () => {
  const list = C.asList([{ num: 1, name: 'ENG | One', stream_id: '101', stream_icon: '', category_id: 5, tv_archive: '1', tv_archive_duration: '7' }, { stream_id: 102, name: null }, { name: 'x' }])
    .map(C.normalize.liveChannel).filter(Boolean);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 101); assert.equal(list[0].categoryId, '5'); assert.equal(list[0].logo, null);
  assert.ok(list[0].hasArchive); assert.equal(list[0].archiveDays, 7); assert.equal(list[1].name, 'Channel 102');
  assert.deepEqual(C.asList({}), []); assert.deepEqual(C.asList(null), []); assert.deepEqual(C.asList(false), []);
  assert.equal(C.asList({ 1: { a: 1 }, 0: { a: 0 } })[0].a, 0);
});

test('account, series, epg parsing', () => {
  const a = C.parseAccount({ user_info: { auth: 1, status: 'Active', exp_date: '1893456000', max_connections: '2', allowed_output_formats: ['m3u8', 'ts'] }, server_info: { timezone: 'Europe/London' } });
  assert.ok(a.auth); assert.equal(a.maxConnections, 2); assert.ok(a.expiresAt);
  assert.throws(() => C.parseAccount([]));
  assert.throws(() => C.parseAccount({}), /username or password/);
  const d = C.parseSeriesInfo({ seasons: [], info: { plot: 'P' }, episodes: { 2: [{ id: '9', episode_num: '1', title: 'A', container_extension: 'mkv', info: { duration_secs: '1200' } }], 1: [{ id: '8', episode_num: 1, season: 1, info: [] }] } }, 1);
  assert.deepEqual(d.episodes.map((e) => e.id), ['8', '9']);
  assert.equal(d.episodes[1].season, 2); assert.equal(d.episodes[1].duration, 1200); assert.equal(d.plot, 'P');
  const d2 = C.parseSeriesInfo({ episodes: [[{ id: '1', season: 1, episode_num: 1 }], [{ id: '2', season: 2, episode_num: 1 }]] }, 2);
  assert.deepEqual(C.playableSeasons(d2), [1, 2]);
  const e = C.parseEPG({ epg_listings: [{ id: '1', title: 'TmV3cw==', description: 'VG9uaWdodA==', start_timestamp: '1700000000', stop_timestamp: '1700003600' }] });
  assert.equal(e[0].title, 'News'); assert.equal(e[0].description, 'Tonight');
});

test('server candidates and URLs', () => {
  assert.deepEqual(C.serverCandidates('example.com:8080'), ['https://example.com:8080', 'http://example.com:8080']);
  assert.deepEqual(C.serverCandidates('http://x.com/player_api.php?username=a&password=b'), ['http://x.com']);
  assert.deepEqual(C.serverCandidates('https://x.com/'), ['https://x.com']);
  assert.deepEqual(C.serverCandidates('not a url'), []);
  const c = new C.XtreamClient({ server: 'https://x.com', username: 'u', password: 'a+b' });
  assert.ok(c.apiURL('get_live_streams').includes('password=a%2Bb'));
  assert.equal(c.movieURL(5, 'mkv'), 'https://x.com/movie/u/a%2Bb/5.mkv');
  assert.equal(c.liveURL(7, 'm3u8'), 'https://x.com/live/u/a%2Bb/7.m3u8');
  const cu = c.catchupURL(7, { start: Date.UTC(2026, 0, 2, 20, 0), end: Date.UTC(2026, 0, 2, 21, 0) }, 'UTC', 'ts');
  assert.equal(cu, 'https://x.com/timeshift/u/a%2Bb/60/2026-01-02:20-00/7.ts');
});

test('connect: maps errors and falls back to http', async () => {
  const calls = [];
  const fake = async (url) => {
    calls.push(url);
    if (url.startsWith('https://')) { const e = new TypeError('fetch failed'); e.cause = { code: 'ECONNREFUSED' }; throw e; }
    return { status: 200, text: async () => JSON.stringify({ user_info: { auth: 1, status: 'Active' } }) };
  };
  const r = await C.connect('host.tv:80', 'u', 'p', fake);
  assert.equal(r.creds.server, 'http://host.tv:80');
  const bad = async () => ({ status: 200, text: async () => JSON.stringify({ user_info: { auth: 0 } }) });
  await assert.rejects(C.connect('https://h.tv', 'u', 'p', bad), (e) => e.code === 'invalidCredentials');
  const html = async () => ({ status: 200, text: async () => '<html><body>hi</body></html>' });
  await assert.rejects(C.connect('https://h.tv', 'u', 'p', html), (e) => e.code === 'unsupportedResponse');
  const notFound = async () => ({ status: 404, text: async () => '' });
  await assert.rejects(C.connect('https://h.tv', 'u', 'p', notFound), (e) => e.code === 'httpStatus' && /404/.test(e.message));
});

test('sync keeps previous data for failed parts', async () => {
  const client = {
    categories: async (k) => [{ id: '1', name: k }], liveStreams: async () => [{ id: 1, name: 'x' }],
    movies: async () => { throw new C.XtreamError('httpStatus', null, 500); }, series: async () => [],
  };
  const r = await C.syncLibrary(client, { movies: [{ id: 9, name: 'old' }] });
  assert.equal(r.catalog.movies[0].name, 'old');
  assert.equal(r.warnings.length, 1);
  assert.equal(r.catalog.live.length, 1);
});

test('resume, continue watching, next episode, live caps', () => {
  assert.equal(C.resumePosition({ position: 10, duration: 6000 }), null);
  assert.equal(C.resumePosition({ position: 1200, duration: 6000 }), 1200);
  assert.equal(C.resumePosition({ position: 5950, duration: 6000 }), null);
  const lib = C.emptyLibrary();
  C.Library.upsert(lib, { kind: 'episode', id: '1', seriesId: 9, position: 600, duration: 2400 });
  C.Library.upsert(lib, { kind: 'episode', id: '2', seriesId: 9, position: 700, duration: 2400 });
  C.Library.upsert(lib, { kind: 'movie', id: 3, position: 900, duration: 6000 });
  assert.deepEqual(C.Library.continueWatching(lib).map((r) => r.id), ['3', '2']);
  assert.equal(lib.lastEpisodeBySeries['9'], '2');
  const d = { seriesId: 1, episodes: [{ id: 'a', season: 1, number: 1 }, { id: 'b', season: 2, number: 1 }] };
  assert.equal(C.Episodes.next(d, d.episodes[0]).id, 'b');
  assert.equal(C.Episodes.next(d, d.episodes[1]), null);
  const ch = { hasArchive: true, archiveDays: 3 };
  assert.ok(!C.liveCapabilities(ch, false, 0).canPause);
  assert.ok(C.liveCapabilities(ch, false, 1800).canSeek);
  assert.ok(C.liveCapabilities(ch, true, 0).canPause);
});

test('redaction', () => {
  const s = 'GET https://x.com/player_api.php?username=bob&password=secret&action=x and https://x.com/live/bob/secret/1.ts';
  const r = C.redact(s, []);
  assert.ok(!r.includes('secret')); assert.ok(!r.includes('bob'));
});

test('smart English rule on real provider naming', () => {
  const s = new C.ContentFilter();
  const v = (n, c, k = 'movie') => C.isShown(s.verdict(n, c, k));
  assert.ok(v('EN - Superman Returns (2006)', 'EN - ACTION'));
  assert.ok(!v('DE - Fuze (2026)', 'DE - FILME 2025/2026'));
  assert.ok(v('NF - The Gallerist (2026)', 'NETFLIX MOVIES'));
  assert.ok(v('TOP - Clayface (2026)', 'TOP MOVIES BLURAY (MULTI-SUBS)'));
  assert.ok(!v('Film', 'NORDIC FILM NEW RELEASE'));
  assert.ok(!v('فيلم', 'أفلام عربية فائقة الوضوح'));
  assert.ok(!v('X', 'PT/BR - NETFLIX'));
  assert.ok(v('Breaking Bad', 'ENGLISH SERIES', 'series'));
  assert.ok(!v('Dizi', 'TURKISH NETFLIX', 'series'));
  assert.ok(!v('Show', 'GERMANY SERIES', 'series'));
  assert.ok(v('Show', 'HBO MAX SERIES', 'series'));
  assert.ok(v('BBC One HD', 'UK| GENERAL ᴴᴰ/ᴿᴬᵂ', 'live'));
  assert.ok(v('CTV', 'CA| GENERAL', 'live'));
  assert.ok(!v('ARD HD', 'DE| GENERAL', 'live'));
  assert.ok(!v('Al Jazeera', 'AR| NEWS', 'live'));
  assert.ok(v('Sky Sports UHD', '4K| ᵁᴴᴰ ³⁸⁴⁰ᴾ', 'live'));
  assert.ok(v('Ch', 'ENGLISH KIDS', 'series'), 'short title is not mistaken for a code');
  assert.ok(!C.isShown(new C.ContentFilter({ showUnlabelled: false }).verdict('X', 'NETFLIX MOVIES', 'movie')));
  // category overrides
  assert.equal(s.verdict('X', 'GERMANY SERIES', 'series', undefined, 'show'), 'shownByOverride');
  assert.equal(s.verdict('X', 'NETFLIX MOVIES', 'movie', undefined, 'hide'), 'hiddenByOverride');
});

test('sports channels kept in live whatever the language', () => {
  const s = new C.ContentFilter();
  assert.ok(C.isShown(s.verdict('ES: Movistar LaLiga HD', 'ES| DEPORTES', 'live')));
  assert.ok(C.isShown(s.verdict('8K: beIN SP⚽RTS 1 ᴴᴰ', 'AR| BEIN SPORTS', 'live')));
  assert.ok(C.isShown(s.verdict('DE: SKY SPORT 9', 'DE| SKY SPORT', 'live')));
  assert.ok(!C.isShown(s.verdict('DE: ARD HD', 'DE| GENERAL', 'live')));
  assert.ok(!C.isShown(new C.ContentFilter({ alwaysShowSports: false }).verdict('ES: Movistar LaLiga', 'ES| DEPORTES', 'live')));
  assert.ok(!C.isShown(s.verdict('DE - Sportfilm', 'DE - FILME', 'movie')), 'only applies to live');
});

test('XMLTV parse and match search', () => {
  const now = Date.UTC(2026, 11, 7, 12, 0);
  const xml = `<?xml version="1.0"?><tv><channel id="beINSports1En.qa"><display-name>x</display-name></channel>
  <programme start="20261207140000 +0000" stop="20261207160000 +0000" channel="beINSports1En.qa"><title>Barcelona vs Celta de Vigo - LaLiga</title><desc>Live</desc></programme>
  <programme start="20261207140000 +0100" stop="20261207160000 +0100" channel="movistar.es"><title>Barça - Celta de Vigo</title><desc></desc></programme>
  <programme start="20261207140000 +0000" stop="20261207160000 +0000" channel="other.es"><title>The Best of Barcelona</title></programme>
  <programme start="20261207180000 +0000" stop="20261207200000 +0000" channel="dazn.de"><title>LaLiga Live</title><desc>Real Madrid v Barcelona &amp; more</desc></programme>
  <programme start="20261101180000 +0000" stop="20261101200000 +0000" channel="old.de"><title>Barcelona v Old</title></programme></tv>`;
  const g = C.parseXMLTV(xml, now - 86400000);
  assert.equal(g.progs.length, 4, 'old programmes dropped');
  const r = C.searchGuide(g, 'Barcelona', { now });
  assert.equal(r.length, 3);
  assert.equal(r[0].title, 'Barça - Celta de Vigo', 'alias + timezone offset handled');
  assert.equal(r[0].start, Date.UTC(2026, 11, 7, 13, 0));
  assert.deepEqual(r[1].channels, ['beinsports1en.qa']);
  assert.equal(r[2].desc, 'Real Madrid v Barcelona & more', 'description match + entity decoding');
  assert.equal(C.searchGuide(g, 'barcelona', { now, matchesOnly: false }).length, 4);
});

test('same match with different wording is merged', () => {
  const now = Date.UTC(2026, 11, 7, 12, 0);
  const g = { channels: ['a', 'b', 'c'], progs: [
    [now + 3600e3, now + 7200e3, 0, 'Barcelona vs Celta de Vigo - LaLiga 2026/2027', ''],
    [now + 3600e3, now + 7200e3, 1, 'Barcelona vs Celta de Vigo - Spanish LaLiga 2026/2027 - Week 15', ''],
    [now + 3600e3 + 300e3, now + 7200e3, 2, 'LaLiga: Barça - Celta de Vigo', ''],
  ] };
  const r = C.searchGuide(g, 'Barcelona', { now });
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].channels.sort(), ['a', 'b', 'c']);
});

test('live TV grouping: tabs, sports broadcasters, English first', () => {
  const cats = [{ id: '1', name: 'UK| GENERAL ᴴᴰ' }, { id: '2', name: 'UK| SPORTS' }, { id: '3', name: 'ES| DEPORTES' }, { id: '4', name: 'UK| NEWS' }, { id: '5', name: 'AR| BEIN SPORTS' }, { id: '6', name: 'UK| KIDS' }, { id: '7', name: 'UK| SKY CINEMA' }];
  const items = [
    { id: 1, name: 'UK: BBC ONE', categoryId: '1' }, { id: 2, name: 'UK: SKY SP⚽RTS MAIN EVENT', categoryId: '2', number: 5 },
    { id: 3, name: 'UK: TNT SPORTS 1', categoryId: '2' }, { id: 4, name: 'ES: MOVISTAR LALIGA', categoryId: '3' },
    { id: 5, name: 'AR: beIN SP⚽RTS 1', categoryId: '5' }, { id: 6, name: 'UK: SKY NEWS', categoryId: '4' }, { id: 7, name: 'UK: CBBC', categoryId: '6' },
    { id: 8, name: 'ES: SKY SPORTS LALIGA', categoryId: '3', number: 1 }, { id: 9, name: 'UK: Sky Cinema Premiere', categoryId: '7' },
  ];
  const sec = C.buildSection('live', items, cats, { filter: new C.ContentFilter() });
  const g = C.liveGroups(sec, ['UK', 'US', 'EN']);
  assert.deepEqual(g.map((x) => x.id), ['sports', 'news', 'kids', 'movies', 'ent']);
  const sports = g[0];
  assert.deepEqual(sports.subs.filter((s) => s.brand).map((s) => s.title), ['Sky Sports', 'TNT Sports', 'beIN Sports', 'LaLiga']);
  assert.deepEqual(sports.subs.find((s) => s.title === 'Sky Sports').channels.map((c) => c.id), [2, 8], 'English (UK) first');
  const cat = sports.subs.filter((s) => !s.brand);
  assert.equal(cat[0].code, 'UK');
  assert.equal(cat[0].title, 'Sports');
  assert.deepEqual(C.splitCategoryName('UK| GENERAL ᴴᴰ/ᴿᴬᵂ'), { code: 'UK', title: 'General HD/RAW' });
});

test('sync merge: newest wins, removals are remembered on both devices', () => {
  const S = C.Sync, t = Date.now();
  const mac = { favourites: [{ kind: 'live', id: '1', name: 'Sky', addedAt: t - 5000 }, { kind: 'movie', id: '9', name: 'Heat', addedAt: t - 9000 }],
    history: [{ kind: 'movie', id: '9', position: 600, duration: 6000, updatedAt: t - 1000 }], removed: {}, prefs: { teams: { v: ['Saints'], t: t - 100 } } };
  const tv = { favourites: [{ kind: 'live', id: '2', name: 'TNT', addedAt: t - 3000 }],
    history: [{ kind: 'movie', id: '9', position: 1800, duration: 6000, updatedAt: t - 200 }, { kind: 'episode', id: 'e1', seriesId: 5, position: 10, duration: 100, updatedAt: t - 50 }],
    removed: { 'f|movie|9': t - 2000 }, prefs: { teams: { v: ['Saints', 'Barcelona'], t: t - 10 }, theme: { v: 'light', t: t - 500 } } };
  const m = S.merge(S.payload(mac), S.payload(tv));
  assert.deepStrictEqual(m.favourites.map((f) => f.id).sort(), ['1', '2']); // Heat removed on the TV after it was added
  assert.strictEqual(m.history.find((r) => r.id === '9').position, 1800); // newest resume point wins
  assert.strictEqual(m.lastEpisodeBySeries['5'], 'e1');
  assert.deepStrictEqual(m.prefs.teams.v, ['Saints', 'Barcelona']);
  assert.strictEqual(m.prefs.theme.v, 'light');
  // Re-adding after a removal brings it back everywhere
  const lib = C.Library.normalize(S.apply(C.emptyLibrary(), m));
  C.Library.toggleFavourite(lib, 'movie', '9', 'Heat');
  const m2 = S.merge(S.payload(lib), S.payload(tv));
  assert.ok(m2.favourites.some((f) => f.id === '9'));
  // Removing from continue watching sticks after merging with an older copy
  C.Library.remove(lib, 'episode', 'e1');
  const m3 = S.merge(S.payload(lib), S.payload(tv));
  assert.ok(!m3.history.some((r) => r.id === 'e1'));
  // Codes
  const code = S.newCode();
  assert.strictEqual(code.length, 8);
  assert.strictEqual(S.cleanCode(S.formatCode(code).toLowerCase()), code);
});

test('sync run: pull, merge, push with retry on clash', async () => {
  const S = C.Sync;
  let doc = null, version = 0, clashOnce = true;
  const fakeFetch = async (url, o) => {
    const method = o.method;
    const json = (status, body) => ({ status, json: async () => body });
    if (method === 'GET') return doc ? json(200, { fields: { data: { stringValue: JSON.stringify(doc) } }, updateTime: 'v' + version }) : json(404, {});
    if (method === 'PATCH') {
      const pre = decodeURIComponent(url.split('currentDocument.')[1] || '');
      if (clashOnce && doc) { clashOnce = false; doc.favourites.push({ kind: 'live', id: '77', addedAt: Date.now() }); version++; return json(400, {}); }
      if ((pre === 'exists=false' && doc) || (pre.startsWith('updateTime=') && pre !== 'updateTime=v' + version)) return json(400, {});
      doc = JSON.parse(JSON.parse(o.body).fields.data.stringValue); version++; return json(200, {});
    }
    return json(500, {});
  };
  const client = new S.Client({ projectId: 'p', apiKey: 'k' }, fakeFetch);
  const a = C.Library.normalize(); C.Library.toggleFavourite(a, 'live', '1', 'Sky');
  await S.run(client, 'x'.repeat(40), a);
  const b = C.Library.normalize(); C.Library.toggleFavourite(b, 'live', '2', 'TNT');
  const r = await S.run(client, 'x'.repeat(40), b);
  assert.ok(r.changedLocal);
  assert.deepStrictEqual(b.favourites.map((f) => f.id).sort(), ['1', '2', '77']);
  assert.deepStrictEqual(doc.favourites.map((f) => f.id).sort(), ['1', '2', '77']);
});

// ── TV guide: category → broadcaster → channel ──
{
  const d = require('./uk-channels.js');
  const build = (lib) => C.buildSection('live', d.items.map(C.normalize.liveChannel), d.cats, { filter: new C.ContentFilter(C.DEFAULT_FILTER), overrides: lib ? C.Library.overridesFor(lib, 'live') : {} });
  const find = (g, id) => { for (const c of g) for (const f of c.subs) if (f.id === id) return f; return { channels: [] }; };
  const ch = (g, id, name) => find(g, id).channels.find((c) => c.name === name);
  test('guide follows the category → broadcaster → channel layout', () => {
    const g = C.guideTree(build(), ['EN', 'UK'], {});
    assert.deepEqual(g.map((c) => c.title), ['Premier League', 'Championship', 'League One', 'League Two', 'Entertainment', 'Documentaries', 'News', 'Sport', 'Movies', 'Kids', 'Music', 'Lifestyle', 'Shopping']);
    assert.deepEqual(g[4].subs.slice(0, 7).map((f) => f.title), ['BBC', 'ITV', 'Channel 4', 'Channel 5', 'Sky', 'U / Warner Bros. Discovery', 'Other Entertainment']);
    assert.deepEqual(find(g, 'g:ent:bbc').channels.slice(0, 4).map((c) => c.number + ' ' + c.name), ['101 BBC One', '102 BBC Two', '103 BBC Three', '104 BBC Four']);
    assert.ok(ch(g, 'g:sports:sky', 'Sky Sports Main Event').feeds >= 4);
    assert.ok(ch(g, 'g:sports:tnt', 'TNT Sports 1').feeds >= 2);
    assert.ok(ch(g, 'g:ent:u', 'U&Dave') && ch(g, 'g:movies:sky', 'Sky Cinema Sci-Fi & Horror') && ch(g, 'g:news:sky', 'Sky News'));
  });
  test('each English league has its own header with matches, clubs and channels', () => {
    const g = C.guideTree(build(), ['EN', 'UK'], {}), names = (id) => find(g, id).channels.map((c) => c.name);
    assert.deepEqual(names('g:epl:games'), ['14:00 Sunderland vs Crystal Palace', '16:30 Arsenal vs Manchester United', 'Match 5 (no game listed yet)', 'Match 12 (no game listed yet)']);
    assert.deepEqual(names('g:epl:clubs'), ['AFC Bournemouth', 'Leeds', 'Manchester Utd']);
    assert.deepEqual(names('g:champ:clubs'), ['Burnley', 'Queens Park Rangers', 'Southampton']);
    assert.deepEqual(names('g:l1:clubs'), ['AFC Wimbledon', 'MK Dons', 'Reading']);
    assert.deepEqual(names('g:l2:clubs'), ['Port Vale', 'York City']);
    assert.ok(names('g:champ:tv').includes('Sky Sports Football') || names('g:champ:tv').includes('Sky Sports Main Event'));
    assert.equal(names('g:l1:replay').length, 1);
  });
  test('search puts the English copy of a series first', () => {
    const sec = C.buildSection('series', [[1, 'AMZ - The Boys (2019)'], [2, 'EN - The Boys (2019)']].map(([id, name]) => ({ id, name, categoryId: 'x' })), [{ id: 'x', name: 'AMAZON SERIES' }], { filter: new C.ContentFilter(C.DEFAULT_FILTER) });
    assert.deepEqual(sec.search('the boys').map((x) => x.id), [2, 1]);
  });
  test('guide keeps +1 and foreign channels apart, drops divider rows, loses no UK channel', () => {
    const sec = build(), g = C.guideTree(sec, ['EN', 'UK'], {}), seen = C.guideLookup(g);
    const itv = ch(g, 'g:ent:itv', 'ITV1');
    assert.ok(ch(g, 'g:ent:itv', 'ITV1 +1') && !C.feedIds(itv).some((id) => /\+1/.test(sec.get(id).name)));
    assert.ok(!C.feedIds(ch(g, 'g:sports:sky', 'Sky Sports News')).some((id) => /^DE/.test(sec.get(id).name)));
    const uk = new Set(d.cats.filter((c) => /^UK/.test(c.name)).map((c) => c.id));
    const lost = sec.items.filter((c) => uk.has(c.categoryId) && !/^#/.test(c.name) && !seen[c.id]).map((c) => c.name);
    assert.deepEqual(lost, []);
  });
  test('broken copies move to the back, and hiding or favouriting covers every copy', () => {
    const lib = C.emptyLibrary(); let g = C.guideTree(build(), ['EN'], {});
    const one = ch(g, 'g:ent:bbc', 'BBC One'), first = one.id;
    for (const dead of ['dead', { ok: false }]) assert.notEqual(ch(C.guideTree(build(), ['EN'], { [first]: dead }), 'g:ent:bbc', 'BBC One').id, first);
    assert.equal(C.Library.toggleFavouriteChannel(lib, one), true);
    assert.equal(C.Library.isFavouriteChannel(lib, one), true);
    assert.equal(C.Library.toggleFavouriteChannel(lib, one), false);
    C.Library.hideChannel(lib, one, true);
    assert.equal(ch(C.guideTree(build(lib), ['EN'], {}), 'g:ent:bbc', 'BBC One'), undefined);
    assert.equal(C.Library.hiddenChannels(lib).length, one.feeds);
    const d2 = d.items.map(C.normalize.liveChannel);
    assert.deepEqual(C.hiddenByUser(d2, d.cats, lib).map((c) => c.name + ':' + c.feeds), ['BBC One:' + one.feeds]);
    assert.equal(ch(C.guideDrop(g, C.feedIds(one)), 'g:ent:bbc', 'BBC One'), undefined);
    C.Library.hideChannel(lib, one, false);
    assert.ok(ch(C.guideTree(build(lib), ['EN'], {}), 'g:ent:bbc', 'BBC One'));
  });
}
