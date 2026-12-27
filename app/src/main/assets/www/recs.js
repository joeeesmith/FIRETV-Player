/*
 * Recommendations: what to watch next, worked out on the Firestick from what this profile has watched, rated and
 * saved. Works from the provider's own catalogue; when a TMDB lookup is supplied, "people who liked this also liked…"
 * lists are matched against titles the provider actually has. No network code here: tv.js passes results in.
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Recs = factory(); })(this, function () {
  'use strict';
  var DAY = 86400e3;
  var fold = function (s) { return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };

  /** "EN - The Matrix (1999) [4K]" → { key: 'matrix', title: 'The Matrix', year: 1999 } */
  function parseTitle(name) {
    var t = String(name || '').normalize('NFKC').replace(/^\s*[|[(]\s*[A-Za-z0-9+ -]{2,8}\s*[|\])]\s*/, '').replace(/^\s*(4K|UHD|FHD|HD|[A-Z]{2,5}(-[A-Z]{2,4})?)\s*[:|-]\s+/, '');
    var y = /[([]\s*((?:19|20)\d\d)\s*[)\]]/.exec(t) || /\s-\s((?:19|20)\d\d)\s*$/.exec(t) || /\S\s+((?:19|20)\d\d)\s*$/.exec(t);
    if (y && +y[1] > new Date().getFullYear() + 2) y = null; // "Blade Runner 2049"
    if (y) t = t.slice(0, y.index + (/^\S/.test(y[0]) && !/^[([]/.test(y[0]) ? 1 : 0)) || t;
    t = t.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/\b(4K|UHD|2160p|1080p|720p|HDR|HEVC|MULTI|DUAL|SUBS?)\b/g, ' ').replace(/\s+/g, ' ').replace(/[\s:|-]+$/, '').trim();
    var key = fold(t).replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9\u0080-\uffff]+/g, ' ').trim().replace(/^(the|a|an) /, '').replace(/ /g, '');
    return { key: key, title: t, year: y ? +y[1] : 0 };
  }

  // Providers name genres loosely ("Action & Adventure", "EN| KIDS"), so everything is reduced to these.
  var GENRES = [['action', /action|martial/], ['adventure', /adventure/], ['comedy', /comed|sitcom|stand.?up/], ['drama', /drama/], ['horror', /horror/], ['thriller', /thriller|suspense/],
    ['crime', /crime|detective|gangster/], ['mystery', /mystery/], ['scifi', /sci.?fi|science fiction/], ['fantasy', /fantasy/], ['romance', /roman(ce|tic)/], ['kids', /kids|child|family|cartoon|nursery/],
    ['animation', /animat|anime/], ['docs', /documentar|docu/], ['war', /\bwar\b/], ['western', /western/], ['history', /histor/], ['music', /music/], ['reality', /reality/], ['sport', /sport|wrestling|ufc|wwe/]];
  function genreTokens(text) { var f = fold(text), out = []; if (f) for (var i = 0; i < GENRES.length; i++) if (GENRES[i][1].test(f)) out.push(GENRES[i][0]); return out; }
  function people(s) { return String(s || '').split(/\s*,\s*/).slice(0, 5).map(fold).filter(function (x) { return x.length > 4; }); }

  // ── Ratings: kept with the profile's shared preferences, so they follow the profile and sync, newest change winning. ──
  var rkey = function (kind, id) { return 'rate|' + kind + '|' + id; };
  function rating(lib, kind, id) { var p = lib.prefs && lib.prefs[rkey(kind, id)]; return (p && p.v && p.v.r) || 0; }
  function setRating(lib, kind, it, stars) {
    lib.prefs = lib.prefs || {};
    lib.prefs[rkey(kind, it.id)] = { v: stars ? { r: stars, n: it.name } : null, t: Date.now() };
  }
  function setDismissed(lib, kind, id) { lib.prefs = lib.prefs || {}; lib.prefs['norec|' + kind + '|' + id] = { v: 1, t: Date.now() }; }
  function ratings(lib) {
    var out = [];
    Object.keys(lib.prefs || {}).forEach(function (k) {
      var m = /^rate\|(movie|series)\|(.+)$/.exec(k), p = lib.prefs[k];
      if (m && p.v && p.v.r) out.push({ kind: m[1], id: m[2], r: p.v.r, name: p.v.n || '', at: p.t });
    });
    return out;
  }
  function clearRatings(lib) { var t = Date.now(); Object.keys(lib.prefs || {}).forEach(function (k) { if (/^(rate|norec)\|/.test(k)) lib.prefs[k] = { v: null, t: t }; }); }

  var STAR_WEIGHT = [0, -2, -1, 0.35, 1.5, 2.2];

  /** What this profile has shown it likes and dislikes, strongest first. Weight below zero means "less like this". */
  function seeds(lib, find, now) {
    now = now || Date.now();
    var map = {}, get = function (kind, id, name, at) { var k = kind + '|' + id, s = map[k] || (map[k] = { kind: kind, id: String(id), name: name, w: 0, at: 0, eps: 0 }); s.at = Math.max(s.at, at || 0); if (!s.name) s.name = name; return s; };
    (lib.history || []).forEach(function (r) {
      if (r.kind === 'movie') {
        var part = r.completed ? 1 : r.duration > 0 ? (r.position || 0) / r.duration : 0;
        var s = get('movie', r.id, r.name, r.updatedAt); s.w = Math.max(s.w, part >= 0.7 ? 1 : part >= 0.2 ? 0.6 : 0.1);
      } else if (r.kind === 'episode' && r.seriesId != null) {
        var e = get('series', r.seriesId, r.seriesName || r.name, r.updatedAt); e.eps++;
        e.w = Math.max(e.w, e.eps >= 4 ? 1.3 : e.eps >= 2 ? 0.9 : 0.5);
      }
    });
    (lib.favourites || []).forEach(function (f) { if (f.kind === 'movie' || f.kind === 'series') get(f.kind, f.id, f.name, f.addedAt).w += 0.8; });
    Object.keys(map).forEach(function (k) { var s = map[k]; s.w *= Math.max(0.25, Math.pow(0.5, (now - (s.at || now)) / (120 * DAY))); });
    ratings(lib).forEach(function (r) { var s = get(r.kind, r.id, r.name, r.at); s.stars = r.r; s.w = STAR_WEIGHT[r.r] * Math.max(0.5, Math.pow(0.5, (now - r.at) / (365 * DAY))); });
    return Object.keys(map).map(function (k) { var s = map[k]; s.item = find(s.kind, s.id); if (s.item && !s.name) s.name = s.item.name; return s; })
      .filter(function (s) { return s.name; }).sort(function (a, b) { return Math.abs(b.w) - Math.abs(a.w) || b.at - a.at; });
  }

  /** Critics' and viewers' score as a bonus or penalty. Unrated is slightly negative; a perfect 10 usually means one vote. */
  function quality(r) { r = +r || 0; if (!r) return -0.35; if (r >= 9.6) r = 6.6; return Math.max(-1, Math.min(1.1, (r - 6.4) / 2.2)); }
  function jitter(id, day) { var h = (id * 2654435761 + day * 40503) >>> 0; return (h % 1000) / 1000; }

  /**
   * o.items:  { movie: [...], series: [...] } what this provider has (already filtered for language, hidden titles…)
   * o.lib, o.find(kind, id), o.catName(kind, item), o.genre(kind, item) (genre text if known), o.yearOf(item)
   * o.tmdb:   { 'movie|12': [{ id, vote }] } matches in this library, best first, per seed (optional)
   * → { personal, mix: [{kind, it}], movie: [it], series: [it], because: [{ seed, items: [{kind, it}] }] }
   */
  function recommend(o) {
    var now = o.now || Date.now(), day = Math.floor(now / DAY), all = seeds(o.lib, o.find, now), liked = all.filter(function (s) { return s.w > 0.3; });
    var cat = {}, gen = {}, cast = {}, yrs = 0, yw = 0, kindW = { movie: 0, series: 0 }, taken = {}, takenKeys = {};
    all.forEach(function (s) {
      taken[s.kind + '|' + s.id] = 1; takenKeys[s.kind + parseTitle(s.name).key] = 1;
      if (s.w > 0) kindW[s.kind] += s.w;
      if (!s.item) return;
      var c = s.kind + '|' + s.item.categoryId; cat[c] = (cat[c] || 0) + s.w;
      s.genres = genreTokens((o.genre(s.kind, s.item) || '') + ' ' + (o.catName(s.kind, s.item) || ''));
      s.genres.forEach(function (g) { gen[g] = (gen[g] || 0) + s.w / Math.sqrt(s.genres.length); });
      people(s.item.cast).forEach(function (p) { cast[p] = (cast[p] || 0) + s.w; });
      var y = o.yearOf(s.item); if (y && s.w > 0) { yrs += y * s.w; yw += s.w; }
    });
    Object.keys(o.lib.prefs || {}).forEach(function (k) { if (k.indexOf('norec|') === 0 && o.lib.prefs[k].v) taken[k.slice(6)] = 1; });
    var top = function (m) { var x = 0; for (var k in m) x = Math.max(x, Math.abs(m[k])); return x || 1; };
    var cTop = top(cat), gTop = top(gen), pTop = top(cast), avgY = yw ? yrs / yw : 0, thisYear = new Date(now).getFullYear();
    // What people who liked your films and series also liked, added up across everything you've watched.
    var also = {};
    if (o.tmdb) liked.forEach(function (s) {
      (o.tmdb[s.kind + '|' + s.id] || []).forEach(function (m, i) { var k = s.kind + '|' + m.id; also[k] = (also[k] || 0) + Math.min(1.5, s.w) * (1.5 - i / 25) + quality(m.vote) * 0.3; });
    });
    var catGen = {}, genOf = {}; // genre words are worked out once per category and once per genre text
    function tokens(kind, it) {
      var k = kind + '|' + it.categoryId, own = o.genre(kind, it);
      if (own) return genOf[own] || (genOf[own] = genreTokens(own));
      return catGen[k] || (catGen[k] = genreTokens(o.catName(kind, it)));
    }
    function genreScore(g) { var n = 0; for (var i = 0; i < g.length; i++) n += (gen[g[i]] || 0) / gTop; return g.length ? 1.2 * n / Math.sqrt(g.length) : 0; }
    function fine(kind, it, s) {
      if (it.cast && liked.length) { var p = people(it.cast), ps = 0; for (var i = 0; i < p.length; i++) ps += (cast[p[i]] || 0) / pTop; s += Math.max(-0.6, Math.min(0.6, ps * 0.4)); }
      var y = o.yearOf(it);
      if (y) { if (y >= thisYear - 1) s += 0.2; if (avgY) s -= Math.min(0.35, Math.abs(y - avgY) / 60); }
      return s;
    }
    /**
     * Two passes, because a provider can list 150,000 titles and a Firestick is slow: a quick score for everything that
     * keeps the best few of each category, then a careful one for those. Picks take turns between categories.
     */
    function best(kind, n, bonus) {
      var items = o.items[kind] || [], buckets = {}, KEEP = 40, i, skip = {}, plus = {}, base = {}, own = {};
      var byScore = function (a, b) { return b.s - a.s; };
      Object.keys(taken).forEach(function (k) { if (k.indexOf(kind + '|') === 0) skip[k.slice(kind.length + 1)] = 1; });
      Object.keys(also).forEach(function (k) { if (k.indexOf(kind + '|') === 0) plus[k.slice(kind.length + 1)] = Math.min(3, also[k]); });
      for (i = 0; i < items.length; i++) {
        var it = items[i], c = it.categoryId, id = it.id;
        if (skip[id]) continue;
        var bk = buckets[c] || (buckets[c] = { list: [], cut: -1e9, cat: (cat[kind + '|' + c] || 0) / cTop });
        var g = o.genre(kind, it), gs = g ? own[g] : base[c];
        if (gs === undefined) { gs = genreScore(tokens(kind, it)); if (g) own[g] = gs; else base[c] = gs; }
        var s = quality(it.rating) * 0.8 + bk.cat + gs + (plus[id] || 0) + jitter(+id || 0, day) * 0.25;
        if (s <= bk.cut) continue;
        bk.list.push({ kind: kind, it: it, s: s });
        if (bk.list.length >= KEEP * 3) { bk.list.sort(byScore); bk.list.length = KEEP; bk.cut = bk.list[KEEP - 1].s; }
      }
      var bs = Object.keys(buckets).map(function (c) {
        var l = buckets[c].list.sort(byScore).slice(0, KEEP);
        l.forEach(function (h) { h.s = fine(kind, h.it, h.s) + (bonus ? bonus(h.it) : 0); });
        return { list: l.sort(byScore), at: 0, n: 0 };
      });
      var out = [], keys = {};
      while (out.length < n) {
        var top1 = null, ts = -1e9;
        for (i = 0; i < bs.length; i++) { var q = bs[i]; if (q.at < q.list.length && q.list[q.at].s - q.n * 0.1 > ts) { ts = q.list[q.at].s - q.n * 0.1; top1 = q; } }
        if (!top1) break;
        var h = top1.list[top1.at++], k = parseTitle(h.it.name).key;
        if (!k || keys[k] || takenKeys[kind + k]) continue;
        keys[k] = 1; top1.n++; out.push(h);
      }
      return out;
    }
    var N = o.limit || 60, m = best('movie', N), se = best('series', N);
    // One mixed row: films and series in the proportion you watch them, but always some of each.
    var share = kindW.movie + kindW.series > 0 ? Math.max(0.3, Math.min(0.7, kindW.movie / (kindW.movie + kindW.series))) : 0.5, mix = [], a = 0, b = 0;
    while (mix.length < 24 && (a < m.length || b < se.length)) { if (b >= se.length || (a < m.length && a <= share * (mix.length))) mix.push(m[a++]); else mix.push(se[b++]); }
    var used = {}; mix.slice(0, 8).forEach(function (x) { used[x.kind + '|' + x.it.id] = 1; });
    var because = [];
    liked.filter(function (s) { return s.item && s.w >= 0.45; }).sort(function (x, y) { return y.at - x.at; }).slice(0, 6).forEach(function (s) {
      if (because.length >= 2) return;
      var list = ((o.tmdb && o.tmdb[s.kind + '|' + s.id]) || []).map(function (x) { var it = o.find(s.kind, x.id); return it && !taken[s.kind + '|' + x.id] && !used[s.kind + '|' + x.id] ? { kind: s.kind, it: it } : null; }).filter(Boolean);
      if (list.length < 8) {
        var mine = s.genres || [], who = people(s.item.cast), have = {}; list.forEach(function (x) { have[x.it.id] = 1; });
        list = list.concat(best(s.kind, 20, function (it) {
          var g = tokens(s.kind, it), n = 0, i; for (i = 0; i < g.length; i++) if (mine.indexOf(g[i]) >= 0) n += 0.7;
          if (it.cast) { var p = people(it.cast); for (i = 0; i < p.length; i++) if (who.indexOf(p[i]) >= 0) n += 1; }
          return Math.min(2.1, n) + (it.categoryId === s.item.categoryId ? 1 : 0);
        }).filter(function (x) { return !have[x.it.id]; }));
      }
      list = list.filter(function (x) { return !used[x.kind + '|' + x.it.id]; }).slice(0, 18);
      if (list.length < 4) return;
      list.forEach(function (x) { used[x.kind + '|' + x.it.id] = 1; });
      because.push({ seed: s, items: list });
    });
    return { personal: liked.length > 0, mix: mix, movie: m.map(function (x) { return x.it; }), series: se.map(function (x) { return x.it; }), because: because };
  }

  /**
   * Finds titles from TMDB's lists in this library. Works through a big catalogue in small slices so the remote never lags.
   * wanted: { 'movie|12': [[title, year, vote], …] } → done({ 'movie|12': [{ id, vote }] })
   */
  function matchTitles(wanted, items, yearOf, done, later) {
    later = later || function (f) { setTimeout(f, 12); };
    var need = { movie: {}, series: {} }, found = {};
    Object.keys(wanted).forEach(function (s) { var kind = s.split('|')[0]; found[s] = []; wanted[s].forEach(function (w, i) { var k = parseTitle(w[0]).key; if (k) (need[kind][k] = need[kind][k] || []).push({ s: s, i: i, y: w[1], v: w[2] }); }); });
    var kinds = ['movie', 'series'].filter(function (k) { return Object.keys(need[k]).length && (items[k] || []).length; }), ki = 0, at = 0;
    (function slice() {
      if (ki >= kinds.length) {
        Object.keys(found).forEach(function (s) { var hit = {}; found[s] = found[s].sort(function (a, b) { return a.i - b.i || a.off - b.off; }).filter(function (m) { return !hit[m.i] && (hit[m.i] = 1); }).map(function (m) { return { id: m.id, vote: m.vote }; }); });
        done(found); return;
      }
      var kind = kinds[ki], list = items[kind], end = Math.min(list.length, at + 1200);
      for (; at < end; at++) {
        var p = parseTitle(list[at].name), w = need[kind][p.key]; if (!w) continue;
        var y = p.year || yearOf(list[at]) || 0;
        for (var j = 0; j < w.length; j++) { var off = y && w[j].y ? Math.abs(y - w[j].y) : 1.5; if (off <= 1.5) found[w[j].s].push({ i: w[j].i, off: off, id: list[at].id, vote: w[j].v }); }
      }
      if (at >= list.length) { ki++; at = 0; }
      later(slice);
    })();
  }

  // ── TMDB ──
  /** get(path) → Promise of parsed JSON (rejects on failure). → Promise of [[title, year, vote], …], or [] if TMDB doesn't know the title. */
  function tmdbSimilar(get, kind, name, year) {
    var t = parseTitle(name), type = kind === 'movie' ? 'movie' : 'tv'; year = t.year || year || 0;
    if (!t.title) return Promise.resolve([]);
    var search = function (y) { return get('/search/' + type + '?query=' + encodeURIComponent(t.title) + (y ? (type === 'tv' ? '&first_air_date_year=' : '&year=') + y : '')); };
    var pick = function (j) {
      var rs = (j && j.results) || [], same = rs.filter(function (r) { return parseTitle(r.title || r.name).key === t.key; });
      return same[0] || (rs.length === 1 ? rs[0] : null);
    };
    return search(year).then(function (j) { var r = pick(j); return r || !year ? r : search(0).then(pick); }).then(function (r) {
      if (!r) return [];
      return get('/' + type + '/' + r.id + '/recommendations?language=en-GB').then(function (j) {
        return ((j && j.results) || []).slice(0, 20).map(function (x) { return [x.title || x.name || '', +String(x.release_date || x.first_air_date || '').slice(0, 4) || 0, x.vote_count >= 40 ? Math.round(x.vote_average * 10) / 10 : 0]; });
      });
    });
  }

  return { parseTitle: parseTitle, genreTokens: genreTokens, rating: rating, setRating: setRating, setDismissed: setDismissed, ratings: ratings, clearRatings: clearRatings, seeds: seeds, recommend: recommend, matchTitles: matchTitles, tmdbSimilar: tmdbSimilar };
});
