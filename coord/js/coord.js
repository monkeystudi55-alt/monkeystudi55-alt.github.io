/* 좌표 정리 도구 엔진 — 외부 라이브러리 없음, 브라우저·Node 공용.
 * 횡메르카토르: Krüger n-급수 6차(Karney 2011, J. Geodesy 85:475) — 중앙자오선에서 수 도 범위에서 mm 미만 오차.
 * 경위도 결과는 GRS80(=WGS84로 취급, 차이 1 mm 미만) 기준이다.
 * Bessel(옛 좌표계)은 7변수 변환(EPSG/proj에 널리 쓰이는 값)으로 GRS80과 오간다: 지역에 따라 수 m 차이가 날 수 있다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.COORD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var D2R = Math.PI / 180, R2D = 180 / Math.PI, SEC = Math.PI / 648000;

  var ELL = {
    GRS80: { a: 6378137, f: 1 / 298.257222101 },
    BESSEL: { a: 6377397.155, f: 1 / 299.1528128 }
  };
  // 옛 Bessel 좌표계 → GRS80(WGS84): proj towgs84 형식(이동 m, 회전 초, 배율 ppm, 위치벡터 규약)
  var TOWGS84_BESSEL = [-115.80, 474.99, 674.11, 1.16, -2.31, -1.63, 6.43];
  var OLD = 10.405 / 3600; // 옛 원점의 경도 보정 10.405″

  function tm(id, label, group, ell, lat0, lon0, k0, E0, N0, note) {
    return { id: id, label: label, group: group, ell: ell, lat0: lat0, lon0: lon0, k0: k0, E0: E0, N0: N0, note: note || '' };
  }
  var CRS = [
    tm('5186', '중부원점 (GRS80, 2010~)', 'GRS80 · 지금 수치지형도', 'GRS80', 38, 127, 1, 200000, 600000, '경도 127° · X 가산 600,000 · Y 가산 200,000'),
    tm('5185', '서부원점 (GRS80, 2010~)', 'GRS80 · 지금 수치지형도', 'GRS80', 38, 125, 1, 200000, 600000, '경도 125°'),
    tm('5187', '동부원점 (GRS80, 2010~)', 'GRS80 · 지금 수치지형도', 'GRS80', 38, 129, 1, 200000, 600000, '경도 129°'),
    tm('5188', '동해원점 (GRS80, 2010~)', 'GRS80 · 지금 수치지형도', 'GRS80', 38, 131, 1, 200000, 600000, '경도 131° (울릉·독도)'),
    tm('5181', '중부원점 (GRS80, X 가산 500,000)', 'GRS80 · 2002~2009 가산값', 'GRS80', 38, 127, 1, 200000, 500000, '경도 127° · X 가산 500,000'),
    tm('5180', '서부원점 (GRS80, X 가산 500,000)', 'GRS80 · 2002~2009 가산값', 'GRS80', 38, 125, 1, 200000, 500000),
    tm('5183', '동부원점 (GRS80, X 가산 500,000)', 'GRS80 · 2002~2009 가산값', 'GRS80', 38, 129, 1, 200000, 500000),
    tm('5184', '동해원점 (GRS80, X 가산 500,000)', 'GRS80 · 2002~2009 가산값', 'GRS80', 38, 131, 1, 200000, 500000),
    tm('5182', '제주원점 (GRS80, X 가산 550,000)', 'GRS80 · 2002~2009 가산값', 'GRS80', 38, 127, 1, 200000, 550000),
    tm('5174', '중부원점 (Bessel, 옛 좌표)', 'Bessel · 2002년 이전 옛 성과', 'BESSEL', 38, 127 + OLD, 1, 200000, 500000, '경도 127°00′10.405″ · 수 m 오차 가능'),
    tm('5173', '서부원점 (Bessel, 옛 좌표)', 'Bessel · 2002년 이전 옛 성과', 'BESSEL', 38, 125 + OLD, 1, 200000, 500000),
    tm('5176', '동부원점 (Bessel, 옛 좌표)', 'Bessel · 2002년 이전 옛 성과', 'BESSEL', 38, 129 + OLD, 1, 200000, 500000),
    tm('5177', '동해원점 (Bessel, 옛 좌표)', 'Bessel · 2002년 이전 옛 성과', 'BESSEL', 38, 131 + OLD, 1, 200000, 500000),
    tm('5175', '제주원점 (Bessel, 옛 좌표)', 'Bessel · 2002년 이전 옛 성과', 'BESSEL', 38, 127 + OLD, 1, 200000, 550000),
    tm('5179', 'UTM-K (GRS80)', '전국 단일', 'GRS80', 38, 127.5, 0.9996, 1000000, 2000000, '도로명주소·국가기본도 등'),
    tm('32652', 'UTM 52N (WGS84)', '전국 단일', 'GRS80', 0, 129, 0.9996, 500000, 0, 'GPS 기기 UTM'),
    tm('32651', 'UTM 51N (WGS84)', '전국 단일', 'GRS80', 0, 123, 0.9996, 500000, 0, '서해 도서 일부')
  ];
  var BYID = {};
  CRS.forEach(function (c) { BYID[c.id] = c; });

  // ── 타원체 상수와 Krüger 계수 ──
  var CACHE = {};
  function ellConst(name) {
    if (CACHE[name]) return CACHE[name];
    var a = ELL[name].a, f = ELL[name].f, n = f / (2 - f), e2 = f * (2 - f), e = Math.sqrt(e2);
    var n2 = n * n, n3 = n2 * n, n4 = n3 * n, n5 = n4 * n, n6 = n5 * n;
    var A = a / (1 + n) * (1 + n2 / 4 + n4 / 64 + n6 / 256);
    var al = [0,
      n / 2 - 2 / 3 * n2 + 5 / 16 * n3 + 41 / 180 * n4 - 127 / 288 * n5 + 7891 / 37800 * n6,
      13 / 48 * n2 - 3 / 5 * n3 + 557 / 1440 * n4 + 281 / 630 * n5 - 1983433 / 1935360 * n6,
      61 / 240 * n3 - 103 / 140 * n4 + 15061 / 26880 * n5 + 167603 / 181440 * n6,
      49561 / 161280 * n4 - 179 / 168 * n5 + 6601661 / 7257600 * n6,
      34729 / 80640 * n5 - 3418889 / 1995840 * n6,
      212378941 / 319334400 * n6];
    var be = [0,
      n / 2 - 2 / 3 * n2 + 37 / 96 * n3 - 1 / 360 * n4 - 81 / 512 * n5 + 96199 / 604800 * n6,
      1 / 48 * n2 + 1 / 15 * n3 - 437 / 1440 * n4 + 46 / 105 * n5 - 1118711 / 3870720 * n6,
      17 / 480 * n3 - 37 / 840 * n4 - 209 / 4480 * n5 + 5569 / 90720 * n6,
      4397 / 161280 * n4 - 11 / 504 * n5 - 830251 / 7257600 * n6,
      4583 / 161280 * n5 - 108847 / 3991680 * n6,
      20648693 / 638668800 * n6];
    return (CACHE[name] = { a: a, f: f, e: e, e2: e2, A: A, al: al, be: be });
  }
  function confTau(tau, e) { // 등각위도의 tan
    var s = Math.sinh(e * Math.atanh(e * tau / Math.sqrt(1 + tau * tau)));
    return tau * Math.sqrt(1 + s * s) - s * Math.sqrt(1 + tau * tau);
  }
  function invConfTau(tp, e, e2) { // Newton (Karney 2011 식 19~21)
    var tau = tp / (1 - e2);
    for (var i = 0; i < 6; i++) {
      var t1 = confTau(tau, e);
      var d = (tp - t1) / Math.sqrt(1 + t1 * t1) * (1 + (1 - e2) * tau * tau) / ((1 - e2) * Math.sqrt(1 + tau * tau));
      tau += d;
      if (Math.abs(d) < 1e-14) break;
    }
    return tau;
  }
  function xiEta(C, lat, dlon) {
    var tp = confTau(Math.tan(lat), C.e);
    var xp = Math.atan2(tp, Math.cos(dlon));
    var ep = Math.asinh(Math.sin(dlon) / Math.sqrt(tp * tp + Math.cos(dlon) * Math.cos(dlon)));
    var xi = xp, eta = ep;
    for (var j = 1; j <= 6; j++) {
      xi += C.al[j] * Math.sin(2 * j * xp) * Math.cosh(2 * j * ep);
      eta += C.al[j] * Math.cos(2 * j * xp) * Math.sinh(2 * j * ep);
    }
    return [xi, eta];
  }
  function tmFwd(c, latDeg, lonDeg) {
    var C = ellConst(c.ell);
    var r = xiEta(C, latDeg * D2R, (lonDeg - c.lon0) * D2R);
    var xi0 = c.lat0 ? xiEta(C, c.lat0 * D2R, 0)[0] : 0;
    return { N: c.N0 + c.k0 * C.A * (r[0] - xi0), E: c.E0 + c.k0 * C.A * r[1] };
  }
  function tmInv(c, N, E) {
    var C = ellConst(c.ell);
    var xi0 = c.lat0 ? xiEta(C, c.lat0 * D2R, 0)[0] : 0;
    var xi = (N - c.N0) / (c.k0 * C.A) + xi0, eta = (E - c.E0) / (c.k0 * C.A);
    var xp = xi, ep = eta;
    for (var j = 1; j <= 6; j++) {
      xp -= C.be[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      ep -= C.be[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    var tp = Math.sin(xp) / Math.sqrt(Math.sinh(ep) * Math.sinh(ep) + Math.cos(xp) * Math.cos(xp));
    var dl = Math.atan2(Math.sinh(ep), Math.cos(xp));
    var tau = invConfTau(tp, C.e, C.e2);
    return { lat: Math.atan(tau) * R2D, lon: c.lon0 + dl * R2D };
  }

  // ── 측지계 변환 (Bessel ↔ GRS80) ──
  function geo2ecef(C, lat, lon, h) {
    var sl = Math.sin(lat * D2R), cl = Math.cos(lat * D2R);
    var Nn = C.a / Math.sqrt(1 - C.e2 * sl * sl);
    return [(Nn + h) * cl * Math.cos(lon * D2R), (Nn + h) * cl * Math.sin(lon * D2R), (Nn * (1 - C.e2) + h) * sl];
  }
  function ecef2geo(C, X, Y, Z) {
    var p = Math.hypot(X, Y), lon = Math.atan2(Y, X), lat = Math.atan2(Z, p * (1 - C.e2)), h = 0;
    for (var i = 0; i < 10; i++) {
      var sl = Math.sin(lat), Nn = C.a / Math.sqrt(1 - C.e2 * sl * sl);
      h = p / Math.cos(lat) - Nn;
      var nl = Math.atan2(Z, p * (1 - C.e2 * Nn / (Nn + h)));
      if (Math.abs(nl - lat) < 1e-13) { lat = nl; break; }
      lat = nl;
    }
    return { lat: lat * R2D, lon: lon * R2D };
  }
  function helmert(P, t, inverse) {
    var rx = t[3] * SEC, ry = t[4] * SEC, rz = t[5] * SEC, s = 1 + t[6] * 1e-6;
    var M = [[1, -rz, ry], [rz, 1, -rx], [-ry, rx, 1]];
    if (!inverse) {
      return [t[0] + s * (M[0][0] * P[0] + M[0][1] * P[1] + M[0][2] * P[2]),
        t[1] + s * (M[1][0] * P[0] + M[1][1] * P[1] + M[1][2] * P[2]),
        t[2] + s * (M[2][0] * P[0] + M[2][1] * P[1] + M[2][2] * P[2])];
    }
    var q = [(P[0] - t[0]) / s, (P[1] - t[1]) / s, (P[2] - t[2]) / s];
    // M의 역행렬 (3×3 정확 해)
    var a = M, det = a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    var inv = [
      [(a[1][1] * a[2][2] - a[1][2] * a[2][1]) / det, (a[0][2] * a[2][1] - a[0][1] * a[2][2]) / det, (a[0][1] * a[1][2] - a[0][2] * a[1][1]) / det],
      [(a[1][2] * a[2][0] - a[1][0] * a[2][2]) / det, (a[0][0] * a[2][2] - a[0][2] * a[2][0]) / det, (a[0][2] * a[1][0] - a[0][0] * a[1][2]) / det],
      [(a[1][0] * a[2][1] - a[1][1] * a[2][0]) / det, (a[0][1] * a[2][0] - a[0][0] * a[2][1]) / det, (a[0][0] * a[1][1] - a[0][1] * a[1][0]) / det]];
    return [inv[0][0] * q[0] + inv[0][1] * q[1] + inv[0][2] * q[2], inv[1][0] * q[0] + inv[1][1] * q[1] + inv[1][2] * q[2], inv[2][0] * q[0] + inv[2][1] * q[1] + inv[2][2] * q[2]];
  }
  function besselToGrs(lat, lon) {
    var P = helmert(geo2ecef(ellConst('BESSEL'), lat, lon, 0), TOWGS84_BESSEL, false);
    return ecef2geo(ellConst('GRS80'), P[0], P[1], P[2]);
  }
  function grsToBessel(lat, lon) {
    var P = helmert(geo2ecef(ellConst('GRS80'), lat, lon, 0), TOWGS84_BESSEL, true);
    return ecef2geo(ellConst('BESSEL'), P[0], P[1], P[2]);
  }

  // ── 공개 함수: 평면(N=X 북, E=Y 동) ↔ 경위도(GRS80) ──
  function toGeo(id, N, E) {
    var c = BYID[id]; if (!c) throw new Error('좌표계 없음: ' + id);
    var g = tmInv(c, N, E);
    return c.ell === 'BESSEL' ? besselToGrs(g.lat, g.lon) : g;
  }
  function fromGeo(id, lat, lon) {
    var c = BYID[id]; if (!c) throw new Error('좌표계 없음: ' + id);
    if (c.ell === 'BESSEL') { var b = grsToBessel(lat, lon); lat = b.lat; lon = b.lon; }
    return tmFwd(c, lat, lon);
  }
  // 경도로 알맞은 원점 추천 (경계 126°, 128°, 130°)
  function beltFor(lon) {
    if (lon < 126) return '5185';
    if (lon < 128) return '5186';
    if (lon < 130) return '5187';
    return '5188';
  }

  // ── 도분초 읽기 ──
  // 받는 형식: 37°33′59.12″N, 37 33 59.12, 37-33-59.12, 37도 33분 59.12초, N37 33 59.12, 37:33:59.12, 37.566422, 37°33.985′
  function parseAngle(s) {
    if (s == null) return null;
    var str = String(s).trim();
    if (!str) return null;
    var sign = 1, hemi = '';
    str = str.replace(/[，]/g, ',');
    str = str.replace(/^(북위|동경)\s*/, '').replace(/^(남위|서경)\s*/, function () { sign = -1; return ''; });
    var m = str.match(/^([NSEWnsew])\s*/);
    if (m) { hemi = m[1].toUpperCase(); str = str.slice(m[0].length); }
    m = str.match(/\s*([NSEWnsew]|위도|경도)$/);
    if (m) { if (!/위도|경도/.test(m[1])) hemi = m[1].toUpperCase(); str = str.slice(0, str.length - m[0].length); }
    if (hemi === 'S' || hemi === 'W') sign = -sign;
    if (/^-/.test(str.trim())) { sign = -sign; str = str.trim().slice(1); }
    // 기호를 공백으로
    var t = str.replace(/[°º˚도]/g, ' ').replace(/['′’‘분]/g, ' ').replace(/["″”“초]|''/g, ' ')
      .replace(/(\d)\s*[-:]\s*(?=\d)/g, '$1 ').trim();
    if (!/^[\d.\s]+$/.test(t)) return null;
    var parts = t.split(/\s+/).filter(Boolean);
    if (!parts.length || parts.length > 3) return null;
    var nums = parts.map(Number);
    if (nums.some(function (x) { return !isFinite(x); })) return null;
    if (parts.length >= 2 && (nums[1] >= 60 || nums[1] < 0)) return null;
    if (parts.length === 3 && (nums[2] >= 60 || nums[2] < 0)) return null;
    if (parts.length >= 2 && /\./.test(parts[0])) return null; // 37.5 30 같은 형식은 거절
    var v = nums[0] + (nums[1] || 0) / 60 + (nums[2] || 0) / 3600;
    return { deg: sign * v, hemi: hemi, dms: parts.length > 1 };
  }

  // ── 도분초 쓰기 ──
  // style: 'gov' 126° 59′ 7.19″ (신고서) | 'sym' 37°33′59.12″N | 'ascii' 37°33'59.12"N | 'hyphen' 37-33-59.12 | 'kor' 37도 33분 59.12초 | 'dm' 37°33.9853′
  function fmtDMS(deg, axis, o) {
    o = o || {};
    var dec = o.dec == null ? 2 : o.dec, style = o.style || 'sym', hemiOn = o.hemi !== false;
    var neg = deg < 0, v = Math.abs(deg);
    var h = axis === 'lat' ? (neg ? 'S' : 'N') : (neg ? 'W' : 'E');
    var hk = axis === 'lat' ? (neg ? '남위' : '북위') : (neg ? '서경' : '동경');
    if (style === 'dm') {
      var dd = Math.floor(v), mm = (v - dd) * 60, p = Math.pow(10, dec + 2);
      mm = Math.round(mm * p) / p;
      if (mm >= 60) { dd += 1; mm -= 60; }
      return dd + '°' + pad(mm.toFixed(dec + 2), 2) + '′' + (hemiOn ? h : '');
    }
    var p2 = Math.pow(10, dec), total = Math.round(v * 3600 * p2) / p2; // 반올림을 먼저 해서 60″ 올림 처리
    var d = Math.floor(total / 3600 + 1e-12), rem = total - d * 3600;
    var m = Math.floor(rem / 60 + 1e-12), s = rem - m * 60;
    if (s < 0) s = 0;
    var ss = pad(s.toFixed(dec), 2), ms = pad(String(m), 2);
    if (style === 'gov') return (neg ? '-' : '') + d + '° ' + m + '′ ' + s.toFixed(dec) + '″'; // 굴착행위 신고서 표기: 126° 59′ 7.19″
    if (style === 'hyphen') return (neg ? '-' : '') + d + '-' + ms + '-' + ss;
    if (style === 'kor') return (hemiOn ? hk + ' ' : '') + d + '도 ' + ms + '분 ' + ss + '초';
    if (style === 'ascii') return d + '°' + ms + "'" + ss + '"' + (hemiOn ? h : '');
    return d + '°' + ms + '′' + ss + '″' + (hemiOn ? h : '');
  }
  function pad(s, n) { var i = s.indexOf('.'); var w = i < 0 ? s.length : i; while (w < n) { s = '0' + s; w++; } return s; }

  // ── 붙여 넣은 표 읽기 ──
  function splitRow(line) {
    if (line.indexOf('\t') >= 0) return line.split('\t').map(function (x) { return x.trim(); });
    if (/[,;]/.test(line)) return line.split(/[,;]/).map(function (x) { return x.trim(); });
    // 공백 구분: 도분초 안의 공백과 헷갈리므로 2칸 이상 공백을 먼저, 없으면 1칸
    if (/\s{2,}/.test(line.trim())) return line.trim().split(/\s{2,}/);
    return line.trim().split(/\s+/);
  }
  function num(s) {
    if (s == null) return NaN;
    var t = String(s).replace(/[,\s]/g, '').replace(/m$/i, '');
    return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  }
  // 한 행에서 이름·값 2개를 찾아낸다
  function parseTable(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    var rows = lines.map(splitRow);
    var header = null;
    if (rows.length && rows[0].every(function (c) { return isNaN(num(c)) && !parseAngle(c); })) header = rows.shift();
    // 열마다 숫자/각도로 읽히는 비율
    var ncol = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    var kind = [];
    for (var j = 0; j < ncol; j++) {
      var nN = 0, nA = 0, tot = 0;
      rows.forEach(function (r) {
        if (r[j] == null || r[j] === '') return; tot++;
        if (!isNaN(num(r[j]))) nN++; else if (parseAngle(r[j])) nA++;
      });
      kind.push(tot ? (nN / tot >= 0.8 ? 'num' : (nA + nN) / tot >= 0.8 ? 'ang' : 'txt') : 'txt');
    }
    var valCols = []; kind.forEach(function (k, j) { if (k !== 'txt') valCols.push(j); });
    var nameCol = kind.indexOf('txt');
    return { header: header, rows: rows, kind: kind, valCols: valCols, nameCol: nameCol };
  }

  // ── 입력 값 한 쌍이 무엇인지 맞히기 ──
  // 경위도로 보이면 'geo'. 순서(위도·경도 뒤바뀜)도 판단.
  function looksLat(v) { return v >= 32.5 && v <= 39.5; }
  function looksLon(v) { return v >= 123.5 && v <= 132.5; }
  function guessGeo(a, b) {
    if (looksLat(a) && looksLon(b)) return { lat: a, lon: b, swapped: false };
    if (looksLon(a) && looksLat(b)) return { lat: b, lon: a, swapped: true };
    return null;
  }

  // 평면 좌표 한 쌍 (a, b)에 대해 가능한 해석을 모두 계산한다.
  // inKorea(lat, lon) → {sgg, sido, emd} | null  (페이지가 행정구역 자료로 넘겨 준다)
  function hypotheses(a, b, inKorea, ids) {
    ids = ids || CRS.map(function (c) { return c.id; });
    var out = [];
    [[a, b, false], [b, a, true]].forEach(function (o) {
      ids.forEach(function (id) {
        var g;
        try { g = toGeo(id, o[0], o[1]); } catch (e) { return; }
        if (!isFinite(g.lat) || !isFinite(g.lon)) return;
        var place = inKorea ? inKorea(g.lat, g.lon) : null;
        out.push({ id: id, swapped: o[2], N: o[0], E: o[1], lat: g.lat, lon: g.lon, place: place });
      });
    });
    return out;
  }

  // 두 경위도 사이 거리(m) — 구면 근사로 충분(오차 0.5% 이내)
  function dist(lat1, lon1, lat2, lon2) {
    var R = 6371008.8, p1 = lat1 * D2R, p2 = lat2 * D2R, dp = p2 - p1, dl = (lon2 - lon1) * D2R;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  return {
    CRS: CRS, BYID: BYID, toGeo: toGeo, fromGeo: fromGeo, beltFor: beltFor,
    parseAngle: parseAngle, fmtDMS: fmtDMS, parseTable: parseTable, num: num, splitRow: splitRow,
    guessGeo: guessGeo, hypotheses: hypotheses, dist: dist, TOWGS84_BESSEL: TOWGS84_BESSEL,
    _tmFwd: tmFwd, _tmInv: tmInv
  };
});
