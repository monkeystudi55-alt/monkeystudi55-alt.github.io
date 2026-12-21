/* 좌표 정리 도구 화면 — 지도·서버 없음. 행정구역 자료만 같은 사이트에서 읽는다. */
(function () {
  'use strict';
  var C = window.COORD, $ = function (id) { return document.getElementById(id); };
  var FAM = { '5185': 0, '5186': 0, '5187': 0, '5188': 0, '5179': 1, '5180': 2, '5181': 2, '5182': 2, '5183': 2, '5184': 2, '5173': 3, '5174': 3, '5175': 3, '5176': 3, '5177': 3, '32652': 4, '32651': 4 };
  var IDS = C.CRS.map(function (c) { return c.id; });
  var st = { res: null, sel: 0 };

  // ── 선택 목록 채우기 ──
  function fillCrs(sel, extra) {
    var html = extra, groups = {};
    C.CRS.forEach(function (c) { (groups[c.group] = groups[c.group] || []).push(c); });
    Object.keys(groups).forEach(function (g) {
      html += '<optgroup label="' + g + '">' + groups[g].map(function (c) { return '<option value="' + c.id + '">' + c.label + ' · EPSG:' + c.id + '</option>'; }).join('') + '</optgroup>';
    });
    sel.innerHTML = html;
  }
  fillCrs($('inCrs'), '<option value="auto">자동 판별 (추천)</option><option value="geo">위경도 (도분초·십진도)</option>');
  fillCrs($('outCrs'), '<option value="auto">자동 (입력과 같은 원점, 위경도 입력이면 경도로 추천)</option>');

  // ── 행정구역 자료 ──
  var PL = null, plErr = null;
  function loadPlaces() {
    if (PL || plErr) return Promise.resolve(PL);
    var get = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); };
    return Promise.all([get('../seismic-coef/data/sido.json'), get('../seismic-coef/data/addr_emd.json')]).then(function (d) {
      var sido = d[0].map(function (f) {
        var b = [999, 999, -999, -999];
        f.r.forEach(function (ring) { ring.forEach(function (p) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; }); });
        return { name: f.name, r: f.r, b: b };
      });
      var A = d[1], grid = {};
      A.emd.forEach(function (e, i) { var k = Math.floor(e[2] * 10) + ',' + Math.floor(e[3] * 10); (grid[k] = grid[k] || []).push(i); });
      PL = { sido: sido, A: A, grid: grid };
      var seen = {}, opts = [];
      A.sgg.forEach(function (g) { var v = A.sido[g[0]] + ' ' + g[1]; if (!seen[v]) { seen[v] = 1; opts.push('<option value="' + v.replace(/"/g, '') + '">'); } });
      var dl = document.getElementById('sggList'); if (dl) dl.innerHTML = opts.join('');
      return PL;
    }).catch(function (e) { plErr = e; return null; });
  }
  function pip(lon, lat, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function inLand(lat, lon) {
    for (var i = 0; i < PL.sido.length; i++) {
      var s = PL.sido[i], b = s.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      var c = false;
      for (var k = 0; k < s.r.length; k++) if (pip(lon, lat, s.r[k])) c = !c;
      if (c) return true;
    }
    return false;
  }
  function nearestEmd(lat, lon) {
    var A = PL.A, best = null, bd = 1e18, la = Math.floor(lat * 10), lo = Math.floor(lon * 10);
    for (var r = 1; r <= 4 && !best; r += 3) {
      for (var i = la - r; i <= la + r; i++) for (var j = lo - r; j <= lo + r; j++) {
        var l = PL.grid[i + ',' + j]; if (!l) continue;
        l.forEach(function (k) { var e = A.emd[k], d = C.dist(lat, lon, e[2], e[3]); if (d < bd) { bd = d; best = e; } });
      }
    }
    return best ? { e: best, d: bd } : null;
  }
  // 육지(또는 해안 3 km 안)면 위치 정보, 아니면 null
  function placeAt(lat, lon, needName) {
    if (!PL) return { name: '(행정구역 자료 없음)', unknown: true };
    if (lat < 32.8 || lat > 38.9 || lon < 124.3 || lon > 132.2) return null;
    var land = inLand(lat, lon), ne = null;
    if (!land) { ne = nearestEmd(lat, lon); if (!ne || ne.d > 3000) return null; }
    if (!needName) return { land: land };
    ne = ne || nearestEmd(lat, lon);
    if (!ne) return { name: '육지', land: land };
    var A = PL.A, sg = A.sgg[ne.e[0]], sd = A.sido[sg[0]];
    return { sido: sd, sgg: sg[1], emd: ne.e[1], d: ne.d, land: land, name: sd + ' ' + sg[1] + ' ' + ne.e[1] };
  }
  // 과업 위치 입력과 맞는가.
  // 시군구·읍면동 낱말이 있으면 그중 하나가 맞아야 하고(시도 이름만으로는 맞다고 보지 않음), 시도 낱말만 있으면 시도가 맞으면 됨.
  // 읍면동은 같은 이름 대표점이 8 km 안에 있으면 맞음(가장 가까운 대표점이 이웃 동으로 나와도 놓치지 않게).
  var SUF = /(특별자치시|특별자치도|특별시|광역시|시|군|구|읍|면|동|도|리|가)$/;
  var SIDO_ABBR = { 충북: '충청북도', 충남: '충청남도', 경북: '경상북도', 경남: '경상남도', 전북: '전북특별자치도', 전남: '전남광주통합특별시', 강원: '강원특별자치도', 제주: '제주특별자치도', 세종: '세종특별자치시' };
  function sidoOf(t) { // 낱말이 시도 이름이면 그 시도 정식 이름
    var core = t.replace(SUF, '');
    if (core.length < 2) return null;
    if (SIDO_ABBR[core]) return SIDO_ABBR[core];
    return PL.A.sido.filter(function (n) { return n.indexOf(core) === 0; })[0] || null;
  }
  function isSidoTok(t) { return !!sidoOf(t) && !/(시|군|구)$/.test(t.replace(/(특별자치시|특별시|광역시)$/, '')); }
  function siteMatch(place, site, lat, lon) {
    if (!site || !place || !place.name || !PL) return false;
    var toks = site.split(/\s+/).filter(Boolean);
    var local = toks.filter(function (t) { return !isSidoTok(t); });
    var sido = place.sido.replace(/\s/g, ''), sgg = place.sgg.replace(/\s/g, '');
    if (!local.length) return toks.some(function (t) { return sidoOf(t) === place.sido; });
    return local.some(function (t) {
      var core = t.replace(SUF, '');
      if (t === sgg || sgg.split(/(?<=[시군구])/).indexOf(t) >= 0) return true;
      if (core.length >= 2 && sgg.indexOf(core) >= 0) return true;
      if (/(시|군|구)$/.test(t)) return false; // 시군구 낱말은 시군구 이름으로만 맞춘다(대전 성남동 같은 동 이름에 걸리지 않게)
      if (core.length >= 1 && t.length >= 2) {
        return PL.A.emd.some(function (e) { return (e[1] === t || (core.length >= 2 && e[1].indexOf(core) === 0)) && C.dist(lat, lon, e[2], e[3]) < 8000; });
      }
      return false;
    });
  }
  function beltOK(id, lon, lat) {
    if (id === '5179') return lon > 124 && lon < 132.5;
    if (id === '32652') return lon > 125.5 && lon < 132.5;
    if (id === '32651') return lon > 120 && lon < 126.5;
    if (id === '5182' || id === '5175') return lat < 34; // 제주원점은 제주도에만 쓴다
    return Math.abs(lon - C.BYID[id].lon0) <= 1.25;
  }

  // ── 입력 읽기 ──
  function readRows(text) {
    var orderHint = null;
    var clean = String(text || '').replace(/(^|[\s,;\t(])([XxYyNnEe])\s*[=:：]\s*(?=[-+\d])/g, function (m, p, l) {
      if (!orderHint) orderHint = /[YyEe]/.test(l) ? 'EN' : 'NE';
      return p;
    });
    var T = C.parseTable(clean), rows = [];
    T.rows.forEach(function (r, i) {
      var cells = T.valCols.map(function (j) { return r[j]; }).filter(function (x) { return x != null && x !== ''; });
      var name = T.nameCol >= 0 ? (r[T.nameCol] || '') : '';
      if (!T.valCols.length && r.length) cells = r.slice();
      var A = cells[0], B = cells[1];
      var joinTry = function (k) {
        var a = cells.slice(0, k).join(' '), b = cells.slice(k, 2 * k).join(' ');
        var pa = C.parseAngle(a), pb = C.parseAngle(b);
        if (pa && pb && C.guessGeo(pa.deg, pb.deg)) { A = a; B = b; return true; }
        return false;
      };
      if (cells.length === 6) joinTry(3); else if (cells.length === 4) joinTry(2);
      rows.push({ i: i, name: name, rawA: A, rawB: B, raw: cells.join('  ') });
    });
    return { rows: rows, header: T.header, orderHint: orderHint };
  }

  // ── 해석 고르기 ──
  function famRank(id, swap) { return FAM[id] * 2 + (swap ? 1 : 0); }
  // 한 행을 좌표계 id로 읽는다. swap이 null이면 두 순서 중 더 그럴듯한 쪽(육지·관할 경도·과업 위치)을 고른다.
  function rowScore(id, N, E, site, needName) {
    var g; try { g = C.toGeo(id, N, E); } catch (e) { return null; }
    if (!isFinite(g.lat)) return null;
    var p = placeAt(g.lat, g.lon, needName || !!site);
    var sc = p ? 2 + (beltOK(id, g.lon, g.lat) ? 1 : 0) + (site && siteMatch(p, site, g.lat, g.lon) ? 3 : 0) : 0;
    return { g: g, p: p, sc: sc, belt: p ? beltOK(id, g.lon, g.lat) : false, sm: site && p ? siteMatch(p, site, g.lat, g.lon) : false };
  }
  function pickRows(rows, id, swap, site, sample) {
    var step = sample ? Math.max(1, Math.floor(rows.length / 60)) : 1, out = [];
    for (var i = 0; i < rows.length; i += step) {
      var r = rows[i]; if (r.isGeo || !isFinite(r.a) || !isFinite(r.b)) continue;
      var A = swap === true ? null : rowScore(id, r.a, r.b, site, !out.length);
      var B = swap === false ? null : rowScore(id, r.b, r.a, site, !out.length);
      out.push({ r: r, A: A, B: B });
    }
    // 두 순서 점수가 같으면 다른 행들의 다수 순서 → 그다음은 X(북) 먼저
    var nA = 0, nB = 0;
    out.forEach(function (o) { var a = o.A ? o.A.sc : -1, b = o.B ? o.B.sc : -1; if (a > b) nA++; else if (b > a) nB++; });
    var tieSwap = nB > nA;
    out.forEach(function (o) {
      var a = o.A ? o.A.sc : -1, b = o.B ? o.B.sc : -1;
      o.swap = a === b ? tieSwap : b > a; o.pick = o.swap ? o.B : o.A;
    });
    return { list: out, nSwap: out.filter(function (o) { return o.swap; }).length };
  }
  function evalHyp(rows, id, swap, site) {
    var P = pickRows(rows, id, swap, site, true), land = 0, belt = 0, sm = 0, first = null;
    P.list.forEach(function (o) {
      var k = o.pick; if (!k || !k.p) return;
      land++; if (k.belt) belt++; if (k.sm) sm++;
      if (!first) first = { lat: k.g.lat, lon: k.g.lon, place: k.p.name ? k.p : placeAt(k.g.lat, k.g.lon, true) };
    });
    var n = P.list.length;
    return { id: id, swap: swap === null ? P.nSwap * 2 > n : swap, mixed: swap === null && P.nSwap > 0 && P.nSwap < n, n: n, land: land, belt: belt, site: sm, score: land * 2 + belt + sm * 3, first: first };
  }
  function better(x, y) { // x가 y보다 나은가
    if (x.score !== y.score) return x.score > y.score;
    return famRank(x.id, x.swap) < famRank(y.id, y.swap);
  }

  function compute() {
    var text = srcText(), site = $('site').value.trim();
    var R = readRows(text);
    if (!R.rows.length) { st.res = null; render(); return; }
    var inCrs = $('inCrs').value, inOrder = $('inOrder').value;
    if (inOrder === 'auto' && R.orderHint) inOrder = R.orderHint;
    // 경위도인지 평면인지
    var geoCnt = 0, tmCnt = 0;
    R.rows.forEach(function (r) {
      var pa = C.parseAngle(r.rawA), pb = C.parseAngle(r.rawB);
      r.pa = pa; r.pb = pb; r.a = C.num(r.rawA); r.b = C.num(r.rawB);
      r.isGeo = !!(pa && pb && C.guessGeo(pa.deg, pb.deg) && (pa.dms || pb.dms || pa.hemi || pb.hemi || !(Math.abs(r.a) > 1000)));
      if (r.isGeo) geoCnt++;
      else if (isFinite(r.a) && isFinite(r.b) && Math.abs(r.a) > 1000 && Math.abs(r.b) > 1000) tmCnt++;
    });
    var mode = inCrs === 'geo' || !tmCnt && geoCnt ? 'geo' : 'tm';
    var res = { mode: mode, rows: R.rows, header: R.header, notes: [], chosen: null, alts: [], site: site };

    R.rows.forEach(function (r) {
      if (!(r.isGeo || mode === 'geo')) return;
      var g = r.pa && r.pb ? C.guessGeo(r.pa.deg, r.pb.deg) : null;
      if (!g) { r.err = '위경도로 읽을 수 없음'; return; }
      r.lat = g.lat; r.lon = g.lon; r.swapIn = g.swapped; r.isGeo = true;
    });
    var sw = R.rows.filter(function (r) { return r.swapIn; }).length;
    if (sw) res.notes.push({ lv: 'info', t: sw + '개 점은 경도·위도 순서로 적혀 있어 위도·경도로 바로잡아 읽었습니다.' });
    if (mode === 'tm') {
      var ids = inCrs === 'auto' ? IDS : [inCrs];
      var ord = inOrder === 'auto' ? null : inOrder === 'EN';
      var all = [];
      IDS.forEach(function (id) { all.push(evalHyp(R.rows, id, ord, site)); });
      var allowed = all.filter(function (h) { return ids.indexOf(h.id) >= 0; });
      var best = allowed.reduce(function (m, h) { return !m || better(h, m) ? h : m; }, null);
      var bestAll = all.reduce(function (m, h) { return !m || better(h, m) ? h : m; }, null);
      res.chosen = best;
      res.bestAll = bestAll;
      // 다른 그럴듯한 해석: 모든 점이 육지이고 관할 경도 안
      res.alts = all.filter(function (h) { return h !== best && h.n && h.land === h.n && h.belt === h.n && h.first; })
        .sort(function (x, y) { return better(x, y) ? -1 : 1; });
      R.rows.forEach(function (r) { if (!r.isGeo && (!isFinite(r.a) || !isFinite(r.b))) r.err = '숫자 두 개를 찾지 못함'; });
      var PR = pickRows(R.rows, best.id, ord, site, false), maj = PR.nSwap * 2 > PR.list.length;
      PR.list.forEach(function (o) {
        var r = o.r, N = o.swap ? r.b : r.a, E = o.swap ? r.a : r.b, g = C.toGeo(best.id, N, E);
        r.N = N; r.E = E; r.lat = g.lat; r.lon = g.lon; r.swapRow = o.swap;
        if (PR.list.length > 1 && o.swap !== maj) r.fix = 'X·Y 칸이 다른 점들과 반대로 들어가 있어 바꿔 읽음';
        else if (PR.list.length === 1 && o.swap) r.fix = 'X(북)·Y(동) 칸을 바꿔 읽음';
      });
      var c = C.BYID[best.id];
      if (best.n && best.land < best.n && bestAll.score > best.score && (bestAll.id !== best.id || bestAll.swap !== best.swap)) {
        res.notes.push({ lv: 'bad', t: '선택한 해석으로는 ' + (best.n - best.land) + '개 점이 바다·국외에 떨어집니다. ' + hypLabel(bestAll) + '(으)로 읽으면 ' + bestAll.land + '/' + bestAll.n + '개가 육지' + (bestAll.first ? ', 첫 점은 ' + bestAll.first.place.name + ' 부근' : '') + '입니다.', fix: bestAll });
      }
      if (best.swap && !best.mixed && PR.list.length > 1 && inOrder === 'auto') res.notes.push({ lv: 'warn', t: '두 값의 순서를 Y(동), X(북)로 읽었습니다. CAD에서 복사한 좌표로 보입니다. 측량 성과표는 보통 X(북)가 먼저입니다.' });
      if (inCrs === 'auto' && FAM[best.id] !== 0) res.notes.push({ lv: 'warn', t: '지금 수치지형도 체계(GRS80, X 가산 600,000)가 아니라 ' + c.label + '(으)로 판별했습니다. 성과표의 좌표계 표기를 꼭 확인하세요.' });
      if (FAM[best.id] === 2) res.notes.push({ lv: 'warn', t: 'X 가산값 500,000 체계입니다. 2002년 이전 옛 Bessel 좌표도 숫자 범위가 같아 숫자만으로는 구별되지 않습니다. 옛 Bessel 좌표라면 실제 위치가 약 310~320 m 어긋나니, 성과의 측지계(세계/Bessel)를 확인하세요.' });
      if (FAM[best.id] === 3) res.notes.push({ lv: 'warn', t: '옛 Bessel 좌표는 7변수 변환을 거치므로 지역에 따라 수 m 오차가 있을 수 있습니다.' });
      if (site && best.site === 0 && best.n) res.notes.push({ lv: 'bad', t: '과업 위치 "' + site + '"와 맞는 점이 없습니다. 좌표계나 과업 위치 입력을 확인하세요.' });
      // 같은 숫자가 서로 다른 곳(5 km 넘게 떨어진 곳)의 육지로 읽히면, 과업 위치로 가려지지 않는 한 사용자에게 묻는다
      var cands = [best].concat(res.alts).filter(function (h) { return h.first && h.n && h.land === h.n && h.belt === h.n; });
      var clusters = [];
      cands.forEach(function (h) {
        var k = clusters.filter(function (c) { return C.dist(c.h.first.lat, c.h.first.lon, h.first.lat, h.first.lon) < 5000; })[0];
        if (k) k.more.push(h); else clusters.push({ h: h, more: [] });
      });
      var resolved = site && best.site > 0;
      if (clusters.length > 1 && !resolved) {
        res.choose = clusters.slice(0, 5);
        res.notes.unshift({ lv: 'bad', t: '확인 필요: 이 숫자는 좌표계에 따라 ' + res.choose.length + '곳 모두 육지로 읽힙니다. 아래에서 과업이 있는 곳을 누르면 그 좌표계로 확정하고, 다음에도 기억합니다.' });
      }
      var famAlt = res.choose ? null : res.alts.filter(function (h) { return FAM[h.id] !== FAM[best.id] && C.dist(h.first.lat, h.first.lon, best.first ? best.first.lat : 0, best.first ? best.first.lon : 0) > 5000; })[0];
      if (!res.choose && inCrs !== 'auto' && bestAll && (bestAll.id !== best.id || bestAll.swap !== best.swap) && bestAll.land === bestAll.n && bestAll.score >= best.score && bestAll.first) {
        res.notes.push({ lv: 'info', t: '자동 판별이었다면 ' + hypLabel(bestAll) + '(으)로 읽었을 것입니다(첫 점 ' + bestAll.first.place.name + ' 부근). 고른 좌표계가 맞는지 확인하세요.', fix: bestAll });
      } else if (famAlt && !site) res.notes.push({ lv: 'info', t: '같은 숫자를 ' + hypLabel(famAlt) + '(으)로 읽어도 육지(' + famAlt.first.place.name + ' 부근)입니다. 과업 위치를 넣으면 어느 쪽인지 자동으로 가립니다.' });
    }
    // 위치 이름·튀는 점
    var ok = R.rows.filter(function (r) { return isFinite(r.lat); });
    ok.forEach(function (r) { r.place = placeAt(r.lat, r.lon, true); r.flags = []; if (!r.place) r.flags.push('바다·국외'); else if (site && !siteMatch(r.place, site, r.lat, r.lon)) r.flags.push('과업 위치와 다름'); });
    if (ok.length >= 3 && use !== 'slope') {
      var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
      var mla = med(ok.map(function (r) { return r.lat; })), mlo = med(ok.map(function (r) { return r.lon; }));
      ok.forEach(function (r) { r.dmed = C.dist(r.lat, r.lon, mla, mlo); });
      var md = med(ok.map(function (r) { return r.dmed; }));
      var lim = Math.max(5000, md * 8);
      ok.forEach(function (r) { if (r.dmed > lim) r.flags.push('다른 점들과 ' + fmtKm(r.dmed) + ' 떨어짐 (오타?)'); });
    }
    var bad = R.rows.filter(function (r) { return r.err || (r.flags && r.flags.length); }).length;
    res.bad = bad;
    // 내보낼 TM 좌표계
    var oc = $('outCrs').value;
    if (oc === 'auto') {
      if (mode === 'tm' && res.chosen) oc = FAM[res.chosen.id] === 0 ? res.chosen.id : C.beltFor(medLon(ok));
      else oc = C.beltFor(medLon(ok));
    }
    res.outCrs = oc;
    ok.forEach(function (r) { var t = C.fromGeo(oc, r.lat, r.lon); r.oN = t.N; r.oE = t.E; });
    st.res = res; if (st.sel >= R.rows.length) st.sel = 0;
    render();
  }
  function medLon(rows) { if (!rows.length) return 127; var a = rows.map(function (r) { return r.lon; }).sort(function (x, y) { return x - y; }); return a[a.length >> 1]; }
  function hypLabel(h) { return C.BYID[h.id].label + (h.mixed ? '' : h.swap ? ' · Y(동), X(북) 순서' : ''); }
  function fmtKm(m) { return m >= 10000 ? (m / 1000).toFixed(0) + ' km' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : m.toFixed(0) + ' m'; }
  function fmtM(v) { return v.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ── 그리기 ──
  function fmtOpts() { return { style: $('style').value, dec: +$('dec').value }; }
  function cols(r) {
    var o = fmtOpts();
    return {
      lat: C.fmtDMS(r.lat, 'lat', o), lon: C.fmtDMS(r.lon, 'lon', o),
      dlat: r.lat.toFixed(7), dlon: r.lon.toFixed(7),
      X: r.oN.toFixed(3), Y: r.oE.toFixed(3)
    };
  }
  function render() {
    var res = st.res;
    $('tblwrap').hidden = $('outbar').hidden = !res || use !== 'free';
    if (!res) { renderUse(); $('sum').innerHTML = ''; $('det').innerHTML = '<p class="note">왼쪽에 좌표를 넣으면 여기 상세가 나옵니다.</p>'; return; }
    var oc = C.BYID[res.outCrs];
    var h = '<div class="sum">';
    if (res.mode === 'geo') h += '입력: <b>위경도</b>';
    else h += '입력 해석: <b>' + esc(C.BYID[res.chosen.id].label) + '</b> (EPSG:' + res.chosen.id + '), 순서 <b>' + (res.chosen.mixed ? '점마다 판별' : res.chosen.swap ? 'Y(동), X(북)' : 'X(북), Y(동)') + '</b>';
    h += ' · ' + res.rows.length + '점 중 문제 <b class="' + (res.bad ? 'ng' : 'ok') + '">' + res.bad + '</b>개';
    if (plErr) h += '<div class="warn">행정구역 자료를 불러오지 못해 위치 검사를 건너뛰었습니다(' + esc(plErr.message) + ').</div>';
    res.notes.forEach(function (n, k) {
      h += '<div class="warn' + (n.lv === 'bad' ? ' bad' : '') + '">' + (n.lv === 'info' ? 'ℹ ' : '⚠ ') + esc(n.t) + (n.fix ? '<button class="btn" data-fix="' + k + '">이 해석으로 바꾸기</button>' : '') + '</div>';
    });
    if (res.choose) {
      h += '<div class="choose">' + res.choose.map(function (c, k) {
        var p = c.h.first.place, lab = p.sido + ' ' + p.sgg;
        return '<button class="btn' + (k === 0 ? ' fill' : '') + '" data-ch="' + k + '"><b>' + esc(lab) + '</b><span>' + esc(C.BYID[c.h.id].label) + (c.h.swap && !c.h.mixed ? ' · Y,X 순서' : '') + (c.more.length ? ' 외 ' + c.more.length + '가지' : '') + '</span></button>';
      }).join('') + '</div><p class="note" style="margin:4px 0 0">채워진 단추가 지금 표에 쓴 해석입니다. 과업 위치 칸에 시군구 이름을 직접 적어도 됩니다.</p>';
    }
    $('sum').innerHTML = h + '</div>';
    $('sum').querySelectorAll('button[data-ch]').forEach(function (b) {
      b.onclick = function () {
        var c = res.choose[+b.dataset.ch], p = c.h.first.place, v = p.sido + ' ' + p.sgg;
        $('site').value = v; saveSite(v);
        $('inCrs').value = c.h.id;
        compute();
        toast('과업 위치를 "' + v + '"(으)로 정했습니다. 다음에 열어도 기억합니다.');
      };
    });
    $('sum').querySelectorAll('button[data-fix]').forEach(function (b) {
      b.onclick = function () { var f = res.notes[+b.dataset.fix].fix; $('inCrs').value = f.id; compute(); };
    });
    var t = '<thead><tr><th>#</th><th>이름</th><th>위도</th><th>경도</th><th>위도(°)</th><th>경도(°)</th><th>X(북) m</th><th>Y(동) m</th><th>위치 (가장 가까운 읍면동)</th><th>검사</th></tr></thead><tbody>';
    res.rows.forEach(function (r, i) {
      var sel = i === st.sel ? ' class="sel"' : '';
      if (r.err || !isFinite(r.lat)) { t += '<tr data-i="' + i + '"' + sel + '><td>' + (i + 1) + '</td><td class="t">' + esc(r.name) + '</td><td class="t" colspan="7">' + esc(r.raw) + '</td><td class="t ng">' + esc(r.err || '읽을 수 없음') + '</td></tr>'; return; }
      var c = cols(r);
      t += '<tr data-i="' + i + '"' + sel + '><td>' + (i + 1) + '</td><td class="t">' + esc(r.name) + '</td><td class="m">' + c.lat + '</td><td class="m">' + c.lon + '</td><td class="m">' + c.dlat + '</td><td class="m">' + c.dlon + '</td><td class="m">' + fmtM(r.oN) + '</td><td class="m">' + fmtM(r.oE) + '</td><td class="t">' + esc(r.place ? r.place.name : '—') + '</td><td class="t ' + (r.flags.length ? 'ng' : 'ok') + '">' + (r.flags.length ? '⚠ ' + esc(r.flags.join(', ')) : '✓') + (r.fix ? ' <span class="note">(' + esc(r.fix) + ')</span>' : '') + '</td></tr>';
    });
    $('tbl').innerHTML = t + '</tbody>';
    $('tbl').querySelectorAll('tbody tr').forEach(function (tr) { tr.onclick = function () { st.sel = +tr.dataset.i; render(); }; });
    $('tbl').querySelector('thead tr').children[6].title = $('tbl').querySelector('thead tr').children[7].title = oc.label;
    renderDetail();
    renderUse();
  }
  function renderDetail() {
    var res = st.res, r = res.rows[st.sel];
    if (!r || !isFinite(r.lat)) { $('det').innerHTML = '<p class="note">이 행은 좌표로 읽지 못했습니다: ' + esc(r ? r.raw : '') + '</p>'; return; }
    var c = cols(r), oc = C.BYID[res.outCrs];
    var line = '위도 ' + c.lat + ', 경도 ' + c.lon;
    var rep = (r.name ? r.name + ': ' : '') + line + ' (X ' + fmtM(r.oN) + ' m, Y ' + fmtM(r.oE) + ' m, ' + oc.label.replace(/\s*\(.*\)/, '') + ' ' + (oc.ell === 'BESSEL' ? 'Bessel' : 'GRS80') + ')';
    var items = [
      ['위도', c.lat], ['경도', c.lon], ['위경도 한 줄', line], ['십진도', c.dlat + ', ' + c.dlon],
      ['X(북), Y(동)', r.oN.toFixed(3) + ', ' + r.oE.toFixed(3)], ['CAD 순서 Y,X', r.oE.toFixed(3) + ',' + r.oN.toFixed(3)], ['보고서 문장', rep]
    ];
    var h = '<div class="note">' + (r.name ? esc(r.name) + ' · ' : '') + (st.sel + 1) + '번째 점</div>';
    h += '<div class="place">' + (r.place ? esc(r.place.name) + ' <small>부근 (읍면동 대표점에서 ' + fmtKm(r.place.d) + ')</small>' : '<span class="ng">바다 또는 국외</span>') + '</div>';
    if (r.fix) h += '<div class="warn">ℹ ' + esc(r.fix) + '</div>';
    if (res.choose && !r.isGeo) h += '<div class="warn bad">⚠ 좌표계에 따라 다른 지역으로도 읽힙니다. 왼쪽 단추에서 과업 지역을 고르세요.</div>';
    else if (!res.choose || r.isGeo) h += r.flags.length ? '<div class="warn bad">⚠ ' + esc(r.flags.join(', ')) + '</div>' : '<div class="ok" style="font-size:13.5px">✓ 육지, 다른 점들과 같은 곳에 있음' + (res.site ? ', 과업 위치와 맞음' : '') + '</div>';
    h += '<dl class="kv" style="margin-top:10px">' + items.map(function (it, k) { return '<dt>' + it[0] + '</dt><dd>' + esc(it[1]) + '</dd><button class="btn" data-cp="' + k + '">복사</button>'; }).join('') + '</dl>';
    h += '<p class="note">X·Y는 ' + esc(oc.label) + ' (EPSG:' + oc.id + ') 기준입니다. 위 "TM 좌표계"에서 바꿀 수 있습니다.</p>';
    if (res.mode === 'tm' && res.alts.length && !r.isGeo) {
      h += '<h3>같은 숫자를 다르게 읽으면</h3><ul class="alts">';
      res.alts.slice(0, 6).forEach(function (a) {
        if (r.isGeo) return;
        var sw = a.mixed ? r.swapRow : a.swap, N = sw ? r.b : r.a, E = sw ? r.a : r.b, g = C.toGeo(a.id, N, E), p = placeAt(g.lat, g.lon, true);
        h += '<li>' + esc(hypLabel(a)) + ': ' + (p ? esc(p.name) : '바다·국외') + ' <span class="note">(' + fmtKm(C.dist(g.lat, g.lon, r.lat, r.lon)) + ' 차이)</span></li>';
      });
      h += '</ul>';
    }
    $('det').innerHTML = h;
    $('det').querySelectorAll('button[data-cp]').forEach(function (b) { b.onclick = function () { copy(items[+b.dataset.cp][1]); }; });
  }

  // ── 복사·내보내기 ──
  function tableRows() {
    var res = st.res, oc = C.BYID[res.outCrs];
    var head = ['번호', '이름', '위도', '경도', '위도(십진)', '경도(십진)', 'X(북) ' + oc.label, 'Y(동) ' + oc.label, '위치(가장 가까운 읍면동)', '검사'];
    var out = [head];
    res.rows.forEach(function (r, i) {
      if (!isFinite(r.lat)) { out.push([i + 1, r.name, r.raw, '', '', '', '', '', '', r.err || '읽을 수 없음']); return; }
      var c = cols(r);
      out.push([i + 1, r.name, c.lat, c.lon, c.dlat, c.dlon, c.X, c.Y, r.place ? r.place.name : '바다·국외', (r.flags.length ? r.flags.join(', ') : '정상') + (r.fix ? ' (' + r.fix + ')' : '')]);
    });
    return out;
  }
  $('cpTbl').onclick = function () { copy(tableRows().map(function (r) { return r.join('\t'); }).join('\n'), '표를 복사했습니다. 엑셀이나 한글 표에 붙여 넣으세요.'); };
  $('csv').onclick = function () {
    var csv = tableRows().map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = '좌표변환_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  function copy(text, msg) {
    var done = function () { toast(msg || '복사했습니다: ' + (text.length > 40 ? text.slice(0, 40) + '…' : text)); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('복사 실패: 직접 선택해 복사하세요'); } ta.remove(); }
  }
  var tt; function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 1800); }

  // ── 검증표 ──
  fetch('data/verify.json').then(function (r) { return r.json(); }).then(function (v) {
    var e = function (m) { return m < 1e-6 ? '0.000001 mm 미만' : (m * 1000).toFixed(m < 0.001 ? 4 : 2) + ' mm'; };
    var groups = [['GRS80 2010~ (5185~5188)', ['5185', '5186', '5187', '5188']], ['GRS80 2002~2009 (5180~5184)', ['5180', '5181', '5182', '5183', '5184']], ['UTM-K (5179)', ['5179']], ['옛 Bessel (5173~5177)', ['5173', '5174', '5175', '5176', '5177']], ['UTM 51N·52N', ['32651', '32652']]];
    var h = '<p style="margin:0 0 8px">이 페이지의 계산을 국제 표준 좌표 변환 라이브러리 <b>proj4</b>(' + v.proj4 + ')와 전국 ' + v.points + '개 지점에서 대조했습니다(' + v.made + '). 아래는 좌표계 묶음별 최대 차이입니다.</p>';
    h += '<div class="tblwrap" style="max-height:none"><table class="vt"><thead><tr><th>좌표계</th><th>경위도 → TM</th><th>TM → 경위도</th><th>왕복</th></tr></thead><tbody>';
    groups.forEach(function (g) {
      var f = 0, i = 0, rt = 0; g[1].forEach(function (id) { var b = v.byId[id]; f = Math.max(f, b.fwd); i = Math.max(i, b.inv); rt = Math.max(rt, b.rt); });
      h += '<tr><td class="t">' + g[0] + '</td><td class="m">' + e(f) + '</td><td class="m">' + e(i) + '</td><td class="m">' + e(rt) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<ul class="tight note"><li>UTM은 WGS84 타원체를 GRS80으로 취급해 0.1 mm 차이가 납니다(타원체 편평률 차이).</li><li>Bessel 왕복 6 mm는 높이를 0으로 두고 측지계를 오가며 생기는 차이입니다. 측지계 변환값 자체의 불확실성(수 m)에 비하면 무시할 수준입니다.</li>' +
      '<li>시험 지점은 공개 지명의 대략 위치(서울, 백령도, 강릉, 대전, 거창, 호미곶, 광주, 부산, 목포, 제주, 마라도, 울릉도, 독도)이며, 정밀 측량 기준점 성과와의 대조는 아닙니다.</li></ul>';
    h += '<h3>중부원점(GRS80) 대조 예</h3><div class="tblwrap" style="max-height:none"><table class="vt"><thead><tr><th>지점</th><th>위도</th><th>경도</th><th>이 도구 X</th><th>proj4 X</th><th>이 도구 Y</th><th>proj4 Y</th></tr></thead><tbody>';
    v.sample.forEach(function (s) { h += '<tr><td class="t">' + esc(s.name) + '</td><td class="m">' + s.lat + '</td><td class="m">' + s.lon + '</td><td class="m">' + fmtM(s.N) + '</td><td class="m">' + fmtM(s.pN) + '</td><td class="m">' + fmtM(s.E) + '</td><td class="m">' + fmtM(s.pE) + '</td></tr>'; });
    h += '</tbody></table></div>';
    var bs = v.shift.map(function (s) { return s.besselShift; }), as = v.shift.map(function (s) { return s.addShift; });
    $('besShift').textContent = '약 ' + Math.min.apply(null, bs).toFixed(0) + '~' + Math.max.apply(null, bs).toFixed(0) + ' m';
    $('addShift').textContent = '약 ' + (Math.min.apply(null, as) / 1000).toFixed(0) + ' km 남북';
    $('verify').innerHTML = h;
  }).catch(function () { $('verify').innerHTML = '<p class="note">검증표를 불러오지 못했습니다.</p>'; });

  // ── 한 점씩 입력 ──
  var mode = 'one';
  function curRow() {
    var x = $('px').value.trim(), y = $('py').value.trim();
    if (!x || !y) return '';
    return ($('pname').value.trim() || '점' + (listCount() + 1)) + '\t' + x + '\t' + y;
  }
  function listCount() { return $('src').value.split('\n').filter(function (l) { return /\d/.test(l); }).length; }
  function freeText() {
    var t = $('src').value.replace(/\s+$/, '');
    if (mode !== 'one') return t;
    var r = curRow();
    return r ? (t ? t + '\n' : '') + r : t;
  }
  function addPt() {
    var r = curRow(); if (!r) { toast('X와 Y를 모두 넣으세요'); return; }
    var t = $('src').value.replace(/\s+$/, '');
    $('src').value = (t ? t + '\n' : '') + r;
    $('pname').value = ''; $('px').value = ''; $('py').value = '';
    st.sel = listCount() - 1; $('px').focus(); later();
  }
  function setMode(m) {
    mode = m;
    $('modeSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
    $('onePane').hidden = m !== 'one'; $('manyPane').hidden = m === 'one';
    later();
  }
  $('modeSeg').querySelectorAll('button').forEach(function (b) { b.onclick = function () { setMode(b.dataset.m); }; });
  $('addPt').onclick = addPt;
  ['pname', 'px', 'py'].forEach(function (id) {
    $(id).addEventListener('input', function () { if (mode === 'one' && $('px').value.trim() && $('py').value.trim()) st.sel = listCount(); later(); });
    $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addPt(); } });
  });
  // 붙여 넣은 칸에 두 값이 함께 들어오면(엑셀 두 칸 복사) 나눠 넣는다
  $('px').addEventListener('paste', function (e) {
    var t = (e.clipboardData || window.clipboardData).getData('text');
    if (/\n.*\S/.test(t.trim())) { e.preventDefault(); $('src').value = t; setMode('many'); return; }
    var parts = t.trim().split(/\t|\s*,\s+|\s{2,}/);
    if (parts.length === 2) { e.preventDefault(); $('px').value = parts[0]; $('py').value = parts[1]; st.sel = listCount(); later(); }
  });


  // ── 용도별 화면 (비탈면 시점·종점 / 시추공 / 자유 변환) ──
  var use = 'slope', MAP = [];
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var SL = load('coord.slopes', []), BO = load('coord.bores', []);
  function ln(name, x, y) { return String(name).replace(/[\t\n,;]/g, ' ') + '\t' + String(x).trim() + '\t' + String(y).trim(); }
  function srcText() {
    MAP = [];
    var L = [];
    if (use === 'slope') {
      SL.forEach(function (sl, i) {
        ['s', 'e'].forEach(function (w) { var p = sl[w]; if (p && p[0] && p[1]) { L.push(ln(sl.name + (w === 's' ? ' 시점' : ' 종점'), p[0], p[1])); MAP.push({ k: w, i: i }); } });
      });
      var nm = $('sName').value.trim() || '비탈면 ' + (SL.length + 1);
      [['s', 'sX', 'sY'], ['e', 'eX', 'eY']].forEach(function (q) {
        var x = $(q[1]).value.trim(), y = $(q[2]).value.trim();
        if (x && y) { L.push(ln(nm + (q[0] === 's' ? ' 시점' : ' 종점'), x, y)); MAP.push({ k: q[0], i: -1 }); }
      });
      return L.join('\n');
    }
    if (use === 'bore') {
      BO.forEach(function (b, i) { if (b.x && b.y) { L.push(ln(b.name || '공' + (i + 1), b.x, b.y)); MAP.push({ k: 'b', i: i }); } });
      var x = $('bX').value.trim(), y = $('bY').value.trim();
      if (x && y) { L.push(ln($('bName').value.trim() || 'BH-' + (BO.length + 1), x, y)); MAP.push({ k: 'b', i: -1 }); }
      return L.join('\n');
    }
    return freeText();
  }
  function rowFor(k, i) {
    if (!st.res) return null;
    for (var j = 0; j < MAP.length; j++) if (MAP[j].k === k && MAP[j].i === i) return st.res.rows[j];
    return null;
  }
  function dmsPair(r) { var o = fmtOpts(); return { la: C.fmtDMS(r.lat, 'lat', o), lo: C.fmtDMS(r.lon, 'lon', o) }; }
  function outHtml(r) {
    if (!r) return '<span class="note">X·Y를 넣으면 여기 위치와 도분초가 나옵니다.</span>';
    if (!isFinite(r.lat)) return '<span class="ng">' + esc(r.err || '좌표로 읽을 수 없음') + '</span>';
    var d = dmsPair(r);
    return '<div class="pl">' + (r.place ? esc(r.place.name) : '<span class="ng">바다 또는 국외</span>') + '</div>' +
      '<div class="d"><span>위도 ' + esc(d.la) + '</span><button class="btn" data-c="' + esc(d.la) + '">복사</button></div>' +
      '<div class="d"><span>경도 ' + esc(d.lo) + '</span><button class="btn" data-c="' + esc(d.lo) + '">복사</button></div>' +
      (r.fix ? '<div class="note">ℹ ' + esc(r.fix) + '</div>' : '') +
      (st.res && st.res.choose && !r.isGeo ? '<div class="ng">⚠ 좌표계에 따라 다른 지역으로도 읽힙니다. 아래 \'확인 필요\'에서 과업 지역을 한 번 고르세요.</div>' : '') +
      (r.flags && r.flags.length ? '<div class="ng">⚠ ' + esc(r.flags.join(', ')) + '</div>' : '');
  }
  function distHtml(a, b) {
    if (!a || !b || !isFinite(a.lat) || !isFinite(b.lat)) return '';
    var d = C.dist(a.lat, a.lon, b.lat, b.lon);
    if (d > 2000) return '<div class="warn bad">⚠ 시점부와 종점부가 ' + fmtKm(d) + ' 떨어져 있습니다. 비탈면 연장으로는 너무 깁니다. 한쪽 좌표의 오타, X·Y 칸, 원점을 확인하세요.</div>';
    return '시점부~종점부 직선거리 <b class="mono">' + d.toFixed(0) + ' m</b> <span class="ok">✓</span>';
  }
  function slopeRows() {
    return SL.map(function (sl, i) { return { sl: sl, i: i, s: rowFor('s', i), e: rowFor('e', i) }; });
  }
  function okR(r) { return r && isFinite(r.lat); }
  function renderUse() {
    if (use === 'slope') {
      var rS = rowFor('s', -1), rE = rowFor('e', -1);
      $('oS').innerHTML = outHtml(rS); $('oE').innerHTML = outHtml(rE); $('sDist').innerHTML = distHtml(rS, rE);
      var R = slopeRows();
      if (!R.length) { $('sList').innerHTML = ''; return; }
      var h = '<h3>비탈면 목록 (보고서 표)</h3><div class="tblwrap" style="max-height:none"><table class="lst"><thead><tr><th>비탈면</th><th>위치</th><th>시점부 위도</th><th>시점부 경도</th><th>종점부 위도</th><th>종점부 경도</th><th>직선거리</th><th>검사</th><th></th></tr></thead><tbody>';
      R.forEach(function (o) {
        var s = okR(o.s) ? dmsPair(o.s) : null, e = okR(o.e) ? dmsPair(o.e) : null;
        var d = s && e ? C.dist(o.s.lat, o.s.lon, o.e.lat, o.e.lon) : null;
        var pl = okR(o.s) && o.s.place ? o.s.place.name : okR(o.e) && o.e.place ? o.e.place.name : '—';
        var fl = [].concat(o.s && o.s.flags || [], o.e && o.e.flags || []);
        if (d != null && d > 2000) fl.push('시점~종점 ' + fmtKm(d));
        h += '<tr><td class="t">' + esc(o.sl.name) + '</td><td class="t">' + esc(pl) + '</td><td class="m">' + (s ? s.la : '—') + '</td><td class="m">' + (s ? s.lo : '—') + '</td><td class="m">' + (e ? e.la : '—') + '</td><td class="m">' + (e ? e.lo : '—') + '</td><td class="m">' + (d != null ? d.toFixed(0) + ' m' : '—') + '</td><td class="t ' + (fl.length ? 'ng' : 'ok') + '">' + (fl.length ? '⚠ ' + esc(fl.join(', ')) : '✓') + '</td><td><button class="x" data-del-s="' + o.i + '" title="지우기">×</button></td></tr>';
      });
      h += '</tbody></table></div><div class="bar"><button class="btn fill" id="sCp">표 복사 (한글·엑셀)</button><button class="btn" id="sCpTxt">보고서 문장 복사</button><label class="note"><input type="checkbox" id="sTm"' + (st.sTm ? ' checked' : '') + '> TM 좌표 열도 넣기</label><button class="btn" id="sClr">목록 지우기</button></div>';
      $('sList').innerHTML = h;
      $('sCp').onclick = function () { copyTable(slopeTable()); };
      $('sCpTxt').onclick = function () { copy(slopeText(), '보고서 문장을 복사했습니다.'); };
      $('sTm').onchange = function () { st.sTm = this.checked; };
      $('sClr').onclick = function () { SL = []; save('coord.slopes', SL); later(); };
    } else if (use === 'bore') {
      var cur = rowFor('b', -1);
      var list = BO.map(function (b, i) { return { b: b, i: i, r: rowFor('b', i) }; });
      if (cur) list.push({ b: { name: $('bName').value.trim() || 'BH-' + (BO.length + 1) }, i: -1, r: cur });
      if (!list.length) { $('bList').innerHTML = '<p class="note" style="margin-top:10px">공을 넣으면(또는 <b>예시 넣기</b>) 여기에 신고서 표와 <b>좌표 열만 복사</b> 단추가 나옵니다.</p>'; return; }
      var com = bCommon();
      var h2 = '<h3>신고서 표</h3><div class="tblwrap" style="max-height:none"><table class="lst"><thead><tr><th>순번</th><th>공번</th><th>위치(주소)</th><th>위치/좌표(경도, 위도)</th><th>굴착 깊이</th><th>굴착 지름</th><th>굴착 목적</th><th>검사</th><th></th></tr></thead><tbody>';
      list.forEach(function (o, k) {
        var r = o.r, ok = okR(r), p = ok ? bPair(r) : null;
        h2 += '<tr' + (o.i < 0 ? ' style="opacity:.6" title="아직 추가하지 않은 공"' : '') + '><td>' + (k + 1) + '</td><td class="t">' + esc(o.b.name) + '</td><td class="t">' + (ok && r.place ? esc(r.place.name) + ' <button class="btn x2" data-c="' + esc(r.place.name) + '" title="이 칸만 복사">복사</button>' : '—') + '</td><td class="two">' + (p ? esc(p.lo + '\n' + p.la) + '<button class="btn x2" data-c="' + esc(p.lo + '\n' + p.la) + '" title="이 칸만 복사 (경도·위도 두 줄)">복사</button>' : '<span class="ng">' + esc(r && r.err || '읽을 수 없음') + '</span>') + '</td>' +
          ['depth', 'dia', 'pur'].map(function (f) { return o.i < 0 ? '<td class="t">' + esc(com[f]) + '</td>' : '<td><input data-bf="' + f + '" data-bi="' + o.i + '" value="' + esc(o.b[f] != null ? o.b[f] : com[f]) + '"></td>'; }).join('') +
          '<td class="t ' + (r && r.flags && r.flags.length ? 'ng' : 'ok') + '">' + (r && r.flags && r.flags.length ? '⚠ ' + esc(r.flags.join(', ')) : ok ? '✓' : '') + (r && r.fix ? ' <span class="note">(' + esc(r.fix) + ')</span>' : '') + '</td><td>' + (o.i >= 0 ? '<button class="x" data-del-b="' + o.i + '" title="지우기">×</button>' : '') + '</td></tr>';
      });
      h2 += '</tbody></table></div><div class="bar"><span class="note"><b>신고서 양식에 이미 있는 칸에 넣기:</b></span><button class="btn fill" id="bCpCo">좌표 열만 복사</button><button class="btn" id="bCpLo">위치 열만 복사</button><button class="btn" id="bCpNm">공번 열만 복사</button></div>' +
        '<p class="note">한글 신고서 표에서 좌표 칸 첫 칸부터 아래로 공 개수만큼 칸을 블록으로 잡고(<kbd>F5</kbd> 뒤 방향키 또는 마우스로 끌기) <kbd>Ctrl</kbd>+<kbd>V</kbd> 하면 칸마다 채워집니다. 붙이는 방법을 물으면 덮어쓰기를 고르고, 텍스트 형식이 아니라 원본 형식(그냥 <kbd>Ctrl</kbd>+<kbd>V</kbd>)으로 붙이세요. 텍스트로 붙이면 한 칸에 다 들어갑니다. 한 칸씩 넣을 때는 표 안의 <b>복사</b> 단추를 쓰면 됩니다. 위치(주소)는 읍면동까지라 지번은 직접 넣으세요.</p>' +
        '<div class="bar"><span class="note">새 표로 붙이기:</span><button class="btn" id="bCp">신고서 표 통째로 복사</button><button class="btn" id="bCpTm">TM 좌표 포함 표 복사</button></div>';
      $('bList').innerHTML = h2;
      $('bList').querySelectorAll('input[data-bf]').forEach(function (inp) {
        inp.onchange = function () { BO[+inp.dataset.bi][inp.dataset.bf] = inp.value; save('coord.bores', BO); };
      });
      $('bCp').onclick = function () { copyTable(boreTable(false)); };
      var col = function (j, what) { var T = boreTable(false); copyTable({ head: [], rows: T.rows.map(function (r) { return [r[j]]; }) }, what + ' ' + T.rows.length + '칸을 복사했습니다. 한글 표에서 같은 수의 칸을 블록으로 잡고 붙여 넣으세요.'); };
      $('bCpCo').onclick = function () { col(3, '좌표'); };
      $('bCpLo').onclick = function () { col(2, '위치'); };
      $('bCpNm').onclick = function () { col(1, '공번'); };
      $('bCpTm').onclick = function () { copyTable(boreTable(true)); };
    }
  }
  function bCommon() { return { depth: $('bDepth').value, dia: $('bDia').value, pur: $('bPur').value }; }
  function bPair(r) { var o = { style: 'gov', dec: +$('dec').value }; if ($('style').value !== 'sym') o.style = $('style').value; return { la: C.fmtDMS(r.lat, 'lat', o), lo: C.fmtDMS(r.lon, 'lon', o) }; }
  // 표: { head:[...], rows:[[...]] } — 칸 안 줄바꿈은 \n
  function slopeTable() {
    var tm = st.sTm, oc = st.res ? C.BYID[st.res.outCrs] : null;
    var head = ['비탈면', '위치', '시점부 위도', '시점부 경도', '종점부 위도', '종점부 경도', '직선거리(m)'];
    if (tm) head = head.concat(['시점부 X', '시점부 Y', '종점부 X', '종점부 Y']);
    var rows = slopeRows().map(function (o) {
      var s = okR(o.s) ? dmsPair(o.s) : null, e = okR(o.e) ? dmsPair(o.e) : null;
      var pl = okR(o.s) && o.s.place ? o.s.place.name : okR(o.e) && o.e.place ? o.e.place.name : '';
      var row = [o.sl.name, pl, s ? s.la : '', s ? s.lo : '', e ? e.la : '', e ? e.lo : '', s && e ? C.dist(o.s.lat, o.s.lon, o.e.lat, o.e.lon).toFixed(0) : ''];
      if (tm) row = row.concat([okR(o.s) ? o.s.oN.toFixed(3) : '', okR(o.s) ? o.s.oE.toFixed(3) : '', okR(o.e) ? o.e.oN.toFixed(3) : '', okR(o.e) ? o.e.oE.toFixed(3) : '']);
      return row;
    });
    return { head: head, rows: rows, note: tm && oc ? 'X·Y: ' + oc.label : '' };
  }
  function slopeText() {
    return slopeRows().map(function (o) {
      var s = okR(o.s) ? dmsPair(o.s) : null, e = okR(o.e) ? dmsPair(o.e) : null;
      var pl = okR(o.s) && o.s.place ? o.s.place.name : okR(o.e) && o.e.place ? o.e.place.name : '';
      return o.sl.name + ' 비탈면은 ' + (pl ? pl + '에 위치하며, ' : '') + (s ? '시점부는 위도 ' + s.la + ', 경도 ' + s.lo : '') + (s && e ? ', ' : '') + (e ? '종점부는 위도 ' + e.la + ', 경도 ' + e.lo : '') + '이다.';
    }).join('\n');
  }
  function boreTable(tm) {
    var com = bCommon();
    var head = tm ? ['순번', '공번', '위치(주소)', '위도', '경도', 'X(북)', 'Y(동)'] : ['순번', '공번', '위치(주소)', '위치/좌표(경도, 위도)', '굴착 깊이', '굴착 지름', '굴착 목적'];
    var rows = BO.map(function (b, i) {
      var r = rowFor('b', i), ok = okR(r), p = ok ? bPair(r) : null, pl = ok && r.place ? r.place.name : '';
      if (tm) return [i + 1, b.name, pl, p ? p.la : '', p ? p.lo : '', ok ? r.oN.toFixed(3) : '', ok ? r.oE.toFixed(3) : ''];
      return [i + 1, b.name, pl, p ? p.lo + '\n' + p.la : '', b.depth != null ? b.depth : com.depth, b.dia != null ? b.dia : com.dia, b.pur != null ? b.pur : com.pur];
    });
    return { head: head, rows: rows };
  }
  // 한글·엑셀에 표로 붙도록 HTML 표와 탭 글을 함께 복사한다(칸 안 줄바꿈은 <br>)
  function copyTable(T, okMsg) {
    if (!T.rows.length) { toast('목록에 추가한 항목이 없습니다. "목록에 추가"를 먼저 누르세요.'); return; }
    var cell = function (v, th) { return '<' + th + ' style="border:1px solid #000;padding:2px 6px">' + esc(v).replace(/\n/g, '<br>') + '</' + th + '>'; };
    var html = '<table style="border-collapse:collapse">' + (T.head.length ? '<tr>' + T.head.map(function (h) { return cell(h, 'th'); }).join('') + '</tr>' : '') +
      T.rows.map(function (r) { return '<tr>' + r.map(function (v) { return cell(v, 'td'); }).join('') + '</tr>'; }).join('') + '</table>';
    var tsv = (T.head.length ? [T.head] : []).concat(T.rows).map(function (r) { return r.map(function (v) { v = String(v); return /[\n\t"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join('\t'); }).join('\n');
    var msg = okMsg || '표를 복사했습니다. 한글이나 엑셀 표에 붙여 넣으세요.';
    try {
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([tsv], { type: 'text/plain' }) })]).then(function () { toast(msg); }, viaSel);
        return;
      }
    } catch (e) {}
    viaSel();
    function viaSel() {
      var d = document.createElement('div'); d.contentEditable = 'true'; d.style.cssText = 'position:fixed;left:-9999px;top:0'; d.innerHTML = html; document.body.appendChild(d);
      var rg = document.createRange(); rg.selectNodeContents(d); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg);
      try { document.execCommand('copy'); toast(msg); } catch (e) { toast('복사 실패: 표를 직접 선택해 복사하세요'); }
      sel.removeAllRanges(); d.remove();
    }
  }
  // CAD ID 결과 한 줄(X = 동, Y = 북)이나 두 값이 한 칸에 들어오면 나눠 넣는다
  // CAD ID 결과(X = 동, Y = 북, Z) 모두 찾기. 명령창 여러 줄·F2 기록을 통째로 붙여도 됨
  function parseIDs(t) {
    var re = /X\s*=\s*(-?[\d,]*\.?\d+)[\s,;]+Y\s*=\s*(-?[\d,]*\.?\d+)[\s,;]+Z\s*=/gi, m, out = [];
    while ((m = re.exec(t))) out.push({ x: m[2].replace(/,/g, ''), y: m[1].replace(/,/g, '') }); // 측량 순서 X(북)=CAD Y
    return out;
  }
  function putSlopeIDs(P, here) {
    if (P.length >= 2) {
      var a = P[P.length - 2], b = P[P.length - 1];
      $('sX').value = a.x; $('sY').value = a.y; $('eX').value = b.x; $('eY').value = b.y;
      toast((P.length > 2 ? 'CAD 점 ' + P.length + '개 중 마지막 두 점을' : 'CAD 두 점을') + ' 시점부(먼저 찍은 점)·종점부(나중 점)에 넣었습니다. X(동)·Y(북)는 측량 순서로 바꿨습니다.');
    } else {
      var w = here === 'e' ? 'e' : 's';
      $(w + 'X').value = P[0].x; $(w + 'Y').value = P[0].y;
      toast('CAD 점을 ' + (w === 'e' ? '종점부' : '시점부') + '에 넣었습니다. X(동)·Y(북)는 측량 순서로 바꿨습니다.');
    }
    later();
  }
  function addBoreIDs(P) {
    P.forEach(function (q) { BO.push({ name: 'BH-' + (BO.length + 1), x: q.x, y: q.y }); });
    save('coord.bores', BO); toast('CAD 점 ' + P.length + '개를 찍은 순서대로 공으로 넣었습니다. X(동)·Y(북)는 측량 순서로 바꿨습니다.'); later();
  }
  function splitInto(xId, yId, onMany) {
    // X칸이든 Y칸이든 한 줄로 넣으면 알아서 나눔: CAD ID 줄(X = 동, Y = 북, Z) · "X=… Y=…" · 숫자 두 개
    function fromText(t) {
      var P = parseIDs(t);
      if (P.length) { $(xId).value = P[0].x; $(yId).value = P[0].y; toast('CAD 좌표로 보고 X(동)·Y(북)를 측량 순서 X(북)·Y(동)로 바꿔 넣었습니다.'); return true; }
      var m = t.match(/X\s*[=:]\s*(-?[\d,]*\.?\d+)[\s,;]+Y\s*[=:]\s*(-?[\d,]*\.?\d+)/i);
      if (m) { $(xId).value = m[1].replace(/,/g, ''); $(yId).value = m[2].replace(/,/g, ''); return true; }
      var parts = t.trim().split(/\t|\s*[,;]\s+|\s*;\s*|\s+(?=[-\d])/).filter(Boolean);
      if (parts.length === 2 && parts.every(function (q) { return isFinite(C.num(q)); })) { $(xId).value = parts[0].trim(); $(yId).value = parts[1].trim(); return true; }
      return false;
    }
    [xId, yId].forEach(function (id) {
      var el = $(id);
      el.addEventListener('paste', function (e) {
        var t = (e.clipboardData || window.clipboardData).getData('text');
        var P = parseIDs(t);
        if (P.length > 1) { e.preventDefault(); if (xId === 'bX') addBoreIDs(P); else putSlopeIDs(P, xId.charAt(0)); return; }
        if (onMany && /\n.*\S/.test(t.trim()) && !P.length) { e.preventDefault(); onMany(t); return; }
        if (fromText(t)) { e.preventDefault(); later(); }
      });
      // 직접 치거나 끌어다 놓은 경우: CAD 줄은 Z 값까지 들어오면 바로, 숫자 두 개는 칸을 떠날 때·Enter
      var it; el.addEventListener('input', function () { clearTimeout(it); if (/Z\s*=\s*-?\d/i.test(el.value)) it = setTimeout(function () { if (fromText(el.value)) later(); }, 700); });
      el.addEventListener('change', function () { if (/\S\s+\S|[=\t,;]/.test(el.value.trim()) && fromText(el.value)) later(); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && /\S[\s=\t,;]+\S/.test(el.value.trim())) fromText(el.value); }, true);
    });
  }
  splitInto('sX', 'sY'); splitInto('eX', 'eY');
  splitInto('bX', 'bY', function (t) {
    var T = C.parseTable(t), n = 0;
    T.rows.forEach(function (r, i) {
      var v = T.valCols.map(function (j) { return r[j]; }).filter(Boolean);
      if (v.length >= 2) { BO.push({ name: T.nameCol >= 0 ? r[T.nameCol] : 'BH-' + (BO.length + 1), x: v[0], y: v[1] }); n++; }
    });
    save('coord.bores', BO); toast(n + '개 공을 추가했습니다.'); later();
  });
  $('sAdd').onclick = function () {
    var p = { name: $('sName').value.trim() || '비탈면 ' + (SL.length + 1), s: [$('sX').value.trim(), $('sY').value.trim()], e: [$('eX').value.trim(), $('eY').value.trim()] };
    if (!(p.s[0] && p.s[1]) && !(p.e[0] && p.e[1])) { toast('시점부나 종점부 X·Y를 먼저 넣으세요.'); return; }
    SL.push(p); save('coord.slopes', SL);
    ['sName', 'sX', 'sY', 'eX', 'eY'].forEach(function (id) { $(id).value = ''; });
    $('sX').focus(); later();
  };
  $('sEx').onclick = function () { $('sName').value = '깎기 1 (예시)'; $('sX').value = '408479.17'; $('sY').value = '222400.71'; $('eX').value = '408600.52'; $('eY').value = '222554.94'; later(); };
  $('bAdd').onclick = function () {
    var x = $('bX').value.trim(), y = $('bY').value.trim();
    if (!x || !y) { toast('X와 Y를 모두 넣으세요.'); return; }
    BO.push({ name: $('bName').value.trim() || 'BH-' + (BO.length + 1), x: x, y: y }); save('coord.bores', BO);
    $('bName').value = ''; $('bX').value = ''; $('bY').value = ''; $('bX').focus(); later();
  };
  $('bEx').onclick = function () {
    BO = [{ name: 'BH-1', x: '408479.17', y: '222400.71' }, { name: 'BH-2', x: '408538.17', y: '222473.34' }, { name: 'BH-3', x: '408600.52', y: '222554.94' }];
    save('coord.bores', BO); later();
  };
  $('bClr').onclick = function () { BO = []; save('coord.bores', BO); later(); };
  ['sName', 'sX', 'sY', 'eX', 'eY', 'bName', 'bX', 'bY', 'bDepth', 'bDia', 'bPur'].forEach(function (id) {
    $(id).addEventListener('input', later);
    $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); (/^b/.test(id) ? $('bAdd') : $('sAdd')).click(); } });
  });
  ['bDepth', 'bDia', 'bPur'].forEach(function (id) { $(id).addEventListener('change', function () { save('coord.bcommon', bCommon()); }); });
  (function () { var c = load('coord.bcommon', null); if (c) { $('bDepth').value = c.depth; $('bDia').value = c.dia; $('bPur').value = c.pur; } })();
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-c],[data-del-s],[data-del-b]'); if (!b) return;
    if (b.dataset.c != null) copy(b.dataset.c);
    else if (b.dataset.delS != null) { SL.splice(+b.dataset.delS, 1); save('coord.slopes', SL); later(); }
    else if (b.dataset.delB != null) { BO.splice(+b.dataset.delB, 1); save('coord.bores', BO); later(); }
  });
  function setUse(u) {
    use = u; save('coord.use', u);
    $('useSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.u === u); });
    $('slopePane').hidden = u !== 'slope'; $('borePane').hidden = u !== 'bore'; $('freePane').hidden = u !== 'free';
    $('detail').hidden = u !== 'free'; document.querySelector('.grid').classList.toggle('solo', u !== 'free');
    if (u === 'free') $('adv').open = true;
    st.sel = 0; later();
  }
  $('useSeg').querySelectorAll('button').forEach(function (b) { b.onclick = function () { setUse(b.dataset.u); }; });
  setUse(load('coord.use', 'slope'));

  // ── 이벤트 ──
  var tm;
  function later() { clearTimeout(tm); tm = setTimeout(function () { loadPlaces().then(compute); }, 200); }
  $('src').addEventListener('input', function (e) { if (e.inputType === 'insertFromPaste') { $('inCrs').value = 'auto'; $('inOrder').value = 'auto'; } later(); });
  ['inCrs', 'inOrder', 'outCrs', 'style', 'dec'].forEach(function (id) { $(id).addEventListener('change', later); });
  function saveSite(v) { try { if (v) localStorage.setItem('coord.site', v); else localStorage.removeItem('coord.site'); } catch (e) {} }
  try { var sv = localStorage.getItem('coord.site'); if (sv) $('site').value = sv; } catch (e) {}
  $('site').addEventListener('input', function () { saveSite($('site').value.trim()); later(); });
  $('run').onclick = function () { loadPlaces().then(compute); };
  $('clr').onclick = function () { $('src').value = ''; $('pname').value = ''; $('px').value = ''; $('py').value = ''; st.sel = 0; compute(); };
  $('ex1').onclick = function () {
    $('src').value = '번호\tX\tY\nBH-1\t408,479.17\t222,400.71\nBH-2\t408,538.17\t222,473.34\nBH-3\t408,600.52\t222,554.94\nBH-4\t418,658.42\t222,631.16\nBH-5\t408,721.85\t222,701.08';
    $('inCrs').value = 'auto'; $('inOrder').value = 'auto'; st.sel = 0; setMode('many');
  };
  $('ex2').onclick = function () {
    $('src').value = '측점\t위도\t경도\nNo.0\t36°16′26.47″N\t127°14′57.52″E\nNo.1\t36-16-28.38\t127-15-00.43\nNo.2\t북위 36도 16분 30.40초\t동경 127도 15분 03.71초';
    $('inCrs').value = 'auto'; st.sel = 0; setMode('many');
  };
  loadPlaces();
})();
