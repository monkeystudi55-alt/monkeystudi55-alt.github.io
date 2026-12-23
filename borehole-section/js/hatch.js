// 주상도 지층 기호. AutoCAD 해치 패턴은 채운 점을 그릴 수 없어 선·점·원을 직접 그린다. 브라우저·Node 공용.
//
// 모양의 근거
//  [K] 한국건설기술연구원, 지반정보 데이터베이스 시스템 개발(2000.11) 그림 3.2 심볼 기호
//  [L] 한국토지주택공사, 행정중심복합도시 6-4생활권 체육공원 6-1호 건축공사 지반조사 보고서(2018) 시추주상도
//  [Y] 한국토지공사, 양산물금지구 특수구조물 토질조사(1999) 토질주상도
//  [J] 한국토지공사, 북제주함덕지구 택지개발사업 토질조사(2000) 토질주상도
//  [-] 근거 자료를 찾지 못해 새로 정한 것. SC·GC의 빗금도 [K]에는 없고, 실트질(세로선)과 구분하려고 더했다
//
// 좌표: 기둥 폭을 1로 본다. x는 왼쪽에서 오른쪽(0~1), v는 지층 윗면에서 아래로. 무늬는 지층마다 윗면에서 새로 시작한다.
(function (root) {
  const SYM = {
    FILL:    { name: '매립층', src: 'L' },
    COLL:    { name: '붕적층', src: '-' },
    BOULDER: { name: '전석·호박돌', src: 'Y' },
    ALLU:    { name: '퇴적층(토질 안 적힘)', src: '-' },
    GW: { name: '자갈(입도 양호)', src: 'K' }, GP: { name: '자갈(입도 불량)', src: 'K, J' }, GM: { name: '실트질 자갈', src: 'K' }, GC: { name: '점토질 자갈', src: 'K' },
    SW: { name: '모래(입도 양호)', src: 'K' }, SP: { name: '모래(입도 불량)', src: 'K' }, SM: { name: '실트질 모래', src: 'K, L, Y' }, SC: { name: '점토질 모래', src: 'K' },
    ML: { name: '실트', src: 'K' }, MH: { name: '실트(소성 큼)', src: 'K' }, CL: { name: '점토', src: 'K' }, CH: { name: '점토(소성 큼)', src: 'K' },
    RS: { name: '풍화토', src: 'K' }, WR: { name: '풍화암', src: 'L' }, SR: { name: '연암', src: 'K' }, MR: { name: '보통암', src: 'K' }, HR: { name: '경암', src: 'K' }, XR: { name: '극경암', src: 'K' },
    ETC: { name: '기타(확인 필요)', src: '-' },
  };
  const COLS = [0.25, 0.5, 0.75];

  // 모난 돌(매립)과 둥근 돌(전석) 한 벌. 세로 길이 per마다 되풀이한다
  const ANG = { per: 2.0, polys: [
    [[.07, .16], [.17, .06], [.33, .08], [.38, .22], [.28, .36], [.13, .33]],
    [[.55, .30], [.70, .20], [.93, .24], [.95, .48], [.72, .56], [.57, .46]],
    [[.24, .78], [.42, .66], [.62, .72], [.74, .92], [.66, 1.20], [.45, 1.27], [.25, 1.08]],
    [[.05, 1.50], [.20, 1.40], [.36, 1.48], [.33, 1.68], [.14, 1.72]],
    [[.62, 1.50], [.80, 1.42], [.94, 1.56], [.90, 1.76], [.70, 1.80]],
    [[.27, .50], [.40, .46], [.36, .60]], [[.80, .70], [.93, .66], [.90, .82]], [[.08, .66], [.17, .74], [.06, .82]],
    [[.80, 1.14], [.92, 1.22], [.79, 1.29]], [[.42, 1.56], [.53, 1.52], [.51, 1.66]], [[.06, 1.18], [.16, 1.16], [.12, 1.29]], [[.40, 1.84], [.52, 1.88], [.42, 1.96]],
  ] };
  const RND = { per: 1.5, ell: [
    [.17, .17, .10, .13], [.52, .20, .11, .19], [.86, .22, .11, .15], [.20, .47, .17, .085], [.80, .53, .17, .085], [.52, .62, .10, .10],
    [.17, .76, .10, .14], [.80, .87, .10, .15], [.47, .96, .17, .09], [.18, 1.10, .13, .10], [.78, 1.19, .16, .09], [.47, 1.26, .10, .13], [.16, 1.36, .10, .09], [.84, 1.40, .10, .07],
    [.34, .20, .035, .035], [.69, .37, .035, .035], [.33, .62, .035, .035], [.35, .80, .035, .035], [.65, .76, .035, .035], [.93, .68, .035, .035], [.05, .60, .03, .03], [.07, .94, .03, .03], [.95, 1.04, .03, .03], [.62, 1.09, .035, .035], [.33, 1.24, .035, .035], [.64, 1.36, .035, .035], [.32, 1.43, .03, .03],
  ] };
  const COL = { per: 1.2, polys: [
    [[.10, .14], [.30, .10], [.24, .32]], [[.62, .20], [.80, .32], [.58, .40]], [[.34, .52], [.52, .60], [.36, .74]], [[.74, .62], [.93, .66], [.80, .84]], [[.08, .82], [.26, .88], [.12, 1.04]], [[.54, .94], [.72, 1.00], [.58, 1.14]],
  ], dots: [[.46, .20], [.90, .14], [.14, .50], [.92, .48], [.60, .80], [.38, .94], [.88, 1.02], [.30, 1.12]] };

  // 무늬 → 단위 좌표의 기본 도형. H = 지층 두께/기둥 폭
  // 도형: ['l', x1,v1, x2,v2] 선, ['d', x,v,r] 채운 점, ['o', x,v,r] 빈 원, ['p', 점들] 닫힌 다각형
  function unit(key, H) {
    const out = [], L = (a, b, c, d) => out.push(['l', a, b, c, d]);
    // 세 줄 엇갈림: 가운데 줄을 반 칸 내린다
    const stag = (first, pitch, fn) => COLS.forEach((x, i) => { for (let v = first + (i === 1 ? pitch / 2 : 0); v < H; v += pitch) fn(x, v); });
    const grid = (xs, first, pitch, fn) => { for (let v = first; v < H; v += pitch) for (const x of xs) fn(x, v); };
    const vert = xs => xs.forEach(x => L(x, 0, x, H));
    const horz = (first, pitch) => { for (let v = first; v < H - .06; v += pitch) L(0, v, 1, v); };
    // 오른쪽 위로 올라가는 45° 빗금. 세로 간격 pitch. 첫 점을 first와 같은 깊이에 두면 점이 빗금 사이 한가운데 온다
    const diag = (pitch, first = pitch) => { for (let v = first; v < H + 1; v += pitch) L(0, v, 1, v - 1); };
    const dot = r => (x, v) => out.push(['d', x, v, r]), ring = r => (x, v) => out.push(['o', x, v, r]);
    const plus = a => (x, v) => { if (v + a > H) return; L(x - a, v, x + a, v); L(x, v - a, x, v + a); };
    const vee = a => (x, v) => { if (v + a > H) return; L(x - a, v - a, x, v + a); L(x, v + a, x + a, v - a); };
    const tile = (t, fn) => { for (let k = 0; k * t.per < H; k++) fn(k * t.per); };
    const eighth = [1, 2, 3, 4, 5, 6, 7].map(i => i / 8);
    switch (key) {
      case 'SM': vert(COLS); stag(.2, .6, dot(.088)); break;
      case 'GM': vert(COLS); stag(.22, .5, dot(.118)); break;
      case 'SP': stag(.15, .36, dot(.036)); break;
      case 'SW': stag(.18, .4, ring(.055)); break;
      case 'SC': diag(.5, .22); stag(.22, .5, dot(.055)); break;
      case 'GP': grid([.27, .77], .2, .6, dot(.115)); grid([.52], .5, .6, dot(.115)); grid([.52], .2, .6, dot(.035)); grid([.27, .77], .5, .6, dot(.035)); break;
      case 'GW': stag(.2, .48, ring(.11)); break;
      case 'GC': diag(.5, .22); stag(.22, .5, dot(.105)); break;
      case 'ML': vert(eighth); break;
      case 'MH': vert(eighth); horz(.35, .35); break;
      case 'CL': diag(.25); break;
      case 'CH': vert(eighth); diag(.25); break;
      case 'ALLU': grid([.25, .75], .2, .5, (x, v) => L(x - .085, v, x + .085, v)); grid([.5], .2, .5, dot(.036)); grid([.25, .75], .45, .5, dot(.036)); grid([.5], .45, .5, (x, v) => L(x - .085, v, x + .085, v)); break;
      case 'RS': stag(.15, .36, (x, v) => L(x - .085, v, x + .085, v)); break;
      case 'WR': diag(.5, .235); diag(.5, .27); stag(.255, .5, plus(.075)); break;
      case 'SR': horz(.45, .45); grid(COLS, .225, .45, plus(.075)); break;
      case 'MR': grid(COLS, .2, .4, plus(.075)); break;
      case 'HR': horz(.4, .4); grid(COLS, .2, .4, vee(.065)); break;
      case 'XR': grid(COLS, .18, .34, vee(.065)); break;
      case 'FILL': tile(ANG, k => ANG.polys.forEach(p => out.push(['p', p.map(q => [q[0], q[1] + k])]))); break;
      case 'COLL': tile(COL, k => { COL.polys.forEach(p => out.push(['p', p.map(q => [q[0], q[1] + k])])); COL.dots.forEach(d => out.push(['d', d[0], d[1] + k, .03])); }); break;
      case 'BOULDER': tile(RND, k => RND.ell.forEach(([x, v, a, b]) => out.push(['p', Array.from({ length: a > .05 ? 20 : 10 }, (_, i, n = a > .05 ? 20 : 10) => [x + a * Math.cos(i / n * 2 * Math.PI), v + k + b * Math.sin(i / n * 2 * Math.PI)])]))); break;
      default: L(0, 0, 1, H); L(0, H, 1, 0);
    }
    return out;
  }
  // 선분을 0≤x≤1, 0≤v≤H로 자른다
  function clip(x1, y1, x2, y2, H) {
    let a = 0, b = 1; const dx = x2 - x1, dy = y2 - y1;
    for (const [p, q] of [[-dx, x1], [dx, 1 - x1], [-dy, y1], [dy, H - y1]]) {
      if (Math.abs(p) < 1e-12) { if (q < -1e-9) return null; continue; }
      const t = q / p; if (p < 0) { if (t > b) return null; if (t > a) a = t; } else { if (t < a) return null; if (t < b) b = t; }
    }
    return b - a < 1e-9 ? null : [x1 + a * dx, y1 + a * dy, x1 + b * dx, y1 + b * dy];
  }
  // 지층 칸 하나의 무늬. x1 왼쪽, yTop 윗면(도면은 위가 +), w 기둥 폭, h 칸 높이, layer 도면층
  function draw(key, x1, yTop, w, h, layer) {
    const H = h / w, E = [], X = x => x1 + x * w, Y = v => yTop - v * w;
    if (!(H > 0)) return E;
    const seg = (a, b, c, d) => { const s = clip(a, b, c, d, H); if (s) E.push({ t: 'line', l: layer, x1: X(s[0]), y1: Y(s[1]), x2: X(s[2]), y2: Y(s[3]) }); };
    for (const u of unit(SYM[key] ? key : 'ETC', H)) {
      if (u[0] === 'l') seg(u[1], u[2], u[3], u[4]);
      else if (u[0] === 'p') {
        const p = u[1];
        if (p.every(q => q[1] >= 0 && q[1] <= H)) E.push({ t: 'poly', l: layer, closed: true, pts: p.map(q => [X(q[0]), Y(q[1])]) });
        else p.forEach((q, i) => { const n = p[(i + 1) % p.length]; seg(q[0], q[1], n[0], n[1]); });
      } else if (u[2] - u[3] >= -1e-9 && u[2] + u[3] <= H + 1e-9) E.push({ t: u[0] === 'd' ? 'dot' : 'circle', l: layer, x: X(u[1]), y: Y(u[2]), r: u[3] * w }); // 경계에 걸리는 점은 뺀다
    }
    return E;
  }

  // 토질 이름 → 기호. "실트질 모래"처럼 섞인 이름은 맨 뒤 흙이 주재료, 앞의 실트·점토가 세립분이다
  function soilOf(text) {
    const full = String(text || '').replace(/\s+/g, ''), bare = full.replace(/\(.*?\)/g, '');
    return soilIn(bare) || soilIn(full);                     // "점토층(모래 섞임)"은 괄호 밖이 주재료
  }
  function soilIn(s) {
    const hit = [];
    for (const [re, k] of [[/전석|호박돌|사석|큰돌/g, 'B'], [/자갈|사력/g, 'G'], [/모래|사질토/g, 'S'], [/실트/g, 'M'], [/점토|점성토|펄|뻘/g, 'C']]) for (const m of s.matchAll(re)) hit.push([m.index, k]);
    if (!hit.length) return null;
    hit.sort((a, b) => a[0] - b[0]);
    const main = hit[hit.length - 1][1], fine = hit.slice(0, -1).map(h => h[1]).filter(k => k === 'M' || k === 'C').pop();
    if (main === 'B') return 'BOULDER';
    if (main === 'G') return fine === 'M' ? 'GM' : fine === 'C' ? 'GC' : 'GP';
    if (main === 'S') return fine === 'M' ? 'SM' : fine === 'C' ? 'SC' : 'SP';
    return main === 'M' ? 'ML' : 'CL';
  }
  // 통일분류 → 기호. SP-SM처럼 두 개면 세립분이 적힌 쪽, SM/ML처럼 빗금이면 앞쪽
  function usc(text) {
    const s = String(text || '').toUpperCase().replace(/\s+/g, '').split(/[\/,~]/)[0], all = s.match(/G[WPMC]|S[WPMC]|[MCO][LH]|PT/g);
    if (!all) return null;
    const k = all.find(a => /^[GS][MC]$/.test(a)) || all[0];
    return { OL: 'ML', OH: 'CH', PT: 'CH' }[k] || k;
  }
  // 지층 하나 → 기호. by: 'name' 지층명 우선(매립층·풍화토가 고유 무늬), 'soil' 토질 우선(실제 주상도처럼 통일분류로)
  function keyOf(L, by) {
    const cat = L.cat ? L.cat.key : 'ETC', soil = usc(L.uscs) || soilOf(L.name) || soilOf(L.desc);
    if (cat === 'HR' && /극경암/.test(L.name || '')) return 'XR';
    if (['WR', 'SR', 'MR', 'HR'].includes(cat)) return cat;
    if (/전석|호박돌|사석/.test(L.name || '')) return 'BOULDER';
    if (by === 'soil' && soil) return soil;
    if (cat === 'FILL' || cat === 'RS' || cat === 'COLL') return cat;
    return soil || (cat === 'ALLU' ? 'ALLU' : 'ETC');
  }
  const api = { SYM, draw, keyOf, soilOf, usc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BXHatch = api;
})(this);
