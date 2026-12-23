// 시추주상도 → CAD 심볼 엔진. 브라우저·Node 공용. 가상 데이터로 처음부터 작성.
// 원본: 주상도 표준표 변환기 v0.3 (2026-11). 횡단 투영용으로 블록 안 INSERT, 폴리선 벌지(호)를 더했다.
// 입력: 시추공 표(공번·좌표·측점·지반고·지하수위·굴진심도), 지층 표(공번·하단심도·지층명·통일분류), 표준관입 표(공번·심도·N 표기)
// 출력: DXF R2000(AC1015) 텍스트 2종 — 단면도용(측점·EL 위치에 주상 블록 삽입), 평면도용(좌표에 시추공 심볼)
// 한글은 DXF 유니코드 이스케이프(\U+XXXX)로 쓰고 글꼴은 malgun.ttf 문자 스타일(BH_KOR)을 지정한다.
(function (root) {
  // ── 지층 분류 (표시색: AutoCAD ACI 번호 / 미리보기 RGB) ─────────────────────
  const CATS = [
    { key: 'FILL', name: '매립층', kw: ['매립', '성토', '표토'], aci: 33, rgb: '#a08a6c' },
    { key: 'ALLU', name: '퇴적층', kw: ['퇴적', '충적', '점토', '실트', '모래', '자갈', '사력', '전석'], aci: 51, rgb: '#e6d36a' },
    { key: 'RS', name: '풍화토', kw: ['풍화토', '잔류토'], aci: 41, rgb: '#e0a75a' },
    { key: 'WR', name: '풍화암', kw: ['풍화암'], aci: 31, rgb: '#c47f45' },
    { key: 'SR', name: '연암', kw: ['연암'], aci: 141, rgb: '#7fa7c9' },
    { key: 'MR', name: '보통암', kw: ['보통암'], aci: 151, rgb: '#5b86b0' },
    { key: 'HR', name: '경암', kw: ['경암'], aci: 161, rgb: '#3d5f8c' },
    { key: 'ETC', name: '기타', kw: [], aci: 8, rgb: '#9a9a9a' },
  ];
  function classify(name) {
    const s = String(name || '');
    // 긴 키워드 우선(예: '풍화암' 안의 '암'보다 먼저), 순서대로 검사
    for (const c of CATS) for (const k of c.kw) if (s.includes(k)) return c;
    return CATS[CATS.length - 1];
  }

  // ── 표 붙여넣기 파서 (탭·쉼표 구분, 첫 줄 머리글 자동 건너뜀, # 주석) ───────────
  function parseTable(text) {
    const rows = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cells = (line.includes('\t') ? line.split('\t') : line.split(',')).map(s => s.trim());
      rows.push(cells);
    }
    // 첫 줄의 둘째 칸이 숫자가 아니고, 두 번째 줄이 있으면 머리글로 본다
    if (rows.length && isNaN(parseFloat(rows[0][1])) && !/^\d/.test(rows[0][1] || '') ) {
      if (rows[0].some(c => /공번|심도|번호|EL|지층|hole|depth/i.test(c))) rows.shift();
    }
    return rows;
  }
  // 측점 "1+250", "STA.1+250.5", "1250" → m
  function parseStation(s) {
    if (s == null || s === '') return NaN;
    const t = String(s).replace(/^\s*(STA\.?|No\.?)\s*/i, '');
    const m = t.match(/^(-?\d+)\+(\d+(?:\.\d+)?)$/);
    if (m) return parseInt(m[1], 10) * 1000 + parseFloat(m[2]) * (m[1].startsWith('-') ? -1 : 1);
    return parseFloat(t);
  }
  // N 표기: "15", "50/10"(50회 10cm 관입), "50/3 R"? → {blows, pen, text, refusal}
  function parseN(s) {
    const t = String(s || '').replace(/\s+/g, '');
    let m = t.match(/^(\d+)$/);
    if (m) return { blows: +m[1], pen: 30, text: m[1], refusal: false };
    m = t.match(/^(\d+)\/(\d+(?:\.\d+)?)(cm)?$/i);
    if (m) return { blows: +m[1], pen: +m[2], text: `${m[1]}/${m[2]}`, refusal: true };
    return null;
  }

  // ── 자료 조립 + 검증 ─────────────────────────────────────────────────────────
  function build(holeText, layerText, sptText) {
    const errors = [], warns = [];
    const holes = new Map();
    parseTable(holeText).forEach((r, i) => {
      const [id, x, y, sta, el, gwl, td] = r;
      if (!id) return;
      const h = { id, x: parseFloat(x), y: parseFloat(y), sta: parseStation(sta), el: parseFloat(el),
        gwl: gwl === '' || gwl == null || /^(-|없음|무)$/.test(gwl) ? null : parseFloat(gwl),
        td: parseFloat(td), layers: [], spt: [] };
      if (holes.has(id)) errors.push(`시추공 ${id}: 공번이 중복됩니다.`);
      if (!isFinite(h.el)) errors.push(`시추공 ${id}: 지반고(EL)가 숫자가 아닙니다.`);
      if (!isFinite(h.td) || h.td <= 0) errors.push(`시추공 ${id}: 굴진심도가 0보다 커야 합니다.`);
      if (!isFinite(h.sta)) warns.push(`시추공 ${id}: 측점이 없어 단면도에서 빠집니다.`);
      if (!isFinite(h.x) || !isFinite(h.y)) warns.push(`시추공 ${id}: 좌표가 없어 평면도에서 빠집니다.`);
      if (h.gwl != null && (!isFinite(h.gwl) || h.gwl < 0)) { errors.push(`시추공 ${id}: 지하수위 심도가 잘못됐습니다.`); h.gwl = null; }
      if (h.gwl != null && isFinite(h.td) && h.gwl > h.td) warns.push(`시추공 ${id}: 지하수위(${h.gwl} m)가 굴진심도보다 깊습니다.`);
      holes.set(id, h);
    });
    parseTable(layerText).forEach(r => {
      const [id, bot, name, uscs, desc, code] = r;
      const h = holes.get(id);
      if (!h) { errors.push(`지층 표: 공번 ${id}이(가) 시추공 표에 없습니다.`); return; }
      const b = parseFloat(bot);
      if (!isFinite(b)) { errors.push(`지층 표 ${id}: 하단심도 "${bot}"가 숫자가 아닙니다.`); return; }
      h.layers.push({ bot: b, name: name || '', uscs: uscs || '', desc: desc || '', cat: CATS.find(c => c.key === String(code || '').toUpperCase()) || classify(name) });
    });
    parseTable(sptText).forEach(r => {
      const [id, d, n] = r;
      const h = holes.get(id);
      if (!h) { errors.push(`표준관입 표: 공번 ${id}이(가) 시추공 표에 없습니다.`); return; }
      const dep = parseFloat(d), N = parseN(n);
      if (!isFinite(dep)) { errors.push(`표준관입 ${id}: 심도 "${d}"가 숫자가 아닙니다.`); return; }
      if (!N) { errors.push(`표준관입 ${id} ${dep} m: N 표기 "${n}"를 읽을 수 없습니다 (예: 15, 50/10).`); return; }
      if (N.refusal && N.blows < 50) warns.push(`표준관입 ${id} ${dep} m: ${N.text} — 관입량 표기는 보통 50회 타격에 씁니다.`);
      if (!N.refusal && N.blows > 50) warns.push(`표준관입 ${id} ${dep} m: N=${N.blows} — 50회 초과는 50/관입량 표기가 일반적입니다.`);
      if (isFinite(h.td) && dep > h.td) errors.push(`표준관입 ${id}: 심도 ${dep} m가 굴진심도 ${h.td} m보다 깊습니다.`);
      h.spt.push({ d: dep, ...N });
    });
    for (const h of holes.values()) {
      h.layers.sort((a, b) => a.bot - b.bot); h.spt.sort((a, b) => a.d - b.d);
      let top = 0;
      h.layers.forEach((L, i) => {
        if (i && L.bot === h.layers[i - 1].bot) errors.push(`시추공 ${h.id}: 하단심도 ${L.bot} m가 두 번 나옵니다.`);
        L.top = top; top = L.bot;
      });
      if (!h.layers.length) errors.push(`시추공 ${h.id}: 지층이 하나도 없습니다.`);
      else if (isFinite(h.td) && Math.abs(top - h.td) > 1e-6)
        (top < h.td ? warns : errors).push(`시추공 ${h.id}: 마지막 지층 하단(${top} m)과 굴진심도(${h.td} m)가 다릅니다.`);
      // 같은 지층명 연속 → 경계 누락 의심
      h.layers.forEach((L, i) => { if (i && L.name === h.layers[i - 1].name) warns.push(`시추공 ${h.id}: ${L.top} m 경계 위아래 지층명이 같습니다(${L.name}).`); });
      // 분류 순서 역전(암 아래 흙) 경고 — 실제로 있을 수 있어 경고만
      const order = ['FILL', 'ALLU', 'RS', 'WR', 'SR', 'MR', 'HR'];
      for (let i = 1; i < h.layers.length; i++) {
        const a = order.indexOf(h.layers[i - 1].cat.key), b = order.indexOf(h.layers[i].cat.key);
        if (a >= 3 && b >= 0 && b < 3) warns.push(`시추공 ${h.id}: ${h.layers[i].top} m에서 암 아래 흙층(${h.layers[i].name})이 나옵니다. 협재층이면 무시하세요.`);
      }
    }
    return { holes: [...holes.values()], errors, warns };
  }

  // ── 해치 패턴 (지층 세분류 → AutoCAD 패턴). 배율은 m 도면 기준(단위 배율을 곱함), acadiso.pat 정의와 같은 값 ──
  const DXFLIB = (typeof module !== 'undefined' && module.exports) ? require('./dxf_template.js') : root.BH_DXF;
  const HATCH_DEF = {
    FILL: { name: '매립층', pat: 'EARTH', scale: 0.03, angle: 45 },
    CLAY: { name: '점토', pat: 'CLAY', scale: 0.03, angle: 0 },
    SILT: { name: '실트', pat: 'DASH', scale: 0.05, angle: 0 },
    SAND: { name: '모래', pat: 'AR-SAND', scale: 0.006, angle: 0 },
    GRAVEL: { name: '자갈', pat: 'GRAVEL', scale: 0.03, angle: 0 },
    ALLU: { name: '퇴적층(기타)', pat: 'SACNCR', scale: 0.04, angle: 0 },
    RS: { name: '풍화토', pat: 'DOTS', scale: 0.08, angle: 0 },
    WR: { name: '풍화암', pat: 'ANSI31', scale: 0.06, angle: 0 },
    SR: { name: '연암', pat: 'ANSI37', scale: 0.06, angle: 0 },
    MR: { name: '보통암', pat: 'ANSI37', scale: 0.035, angle: 0 },
    HR: { name: '경암', pat: 'ANSI37', scale: 0.02, angle: 0 },
    ETC: { name: '기타', pat: 'ANSI33', scale: 0.05, angle: 0 },
  };
  // 퇴적층은 지층명·통일분류로 점토/실트/모래/자갈을 가른다
  function hatchKey(L) {
    if (L.cat.key !== 'ALLU') return L.cat.key;
    const n = L.name || '', u = String(L.uscs || '').toUpperCase();
    if (/자갈|사력|전석|호박돌/.test(n)) return 'GRAVEL';
    if (/점토/.test(n)) return 'CLAY';
    if (/실트/.test(n)) return 'SILT';
    if (/모래/.test(n)) return 'SAND';
    if (/^G/.test(u)) return 'GRAVEL';
    if (/^S/.test(u)) return 'SAND';
    if (/^(CL|CH|OH)/.test(u)) return 'CLAY';
    if (/^(ML|MH|OL)/.test(u)) return 'SILT';
    return 'ALLU';
  }
  // 패턴 선분 생성 (미리보기용): 사각형 [x0,y0,x1,y1] 안을 덮는 선 목록 {x1,y1,x2,y2,dash}
  function hatchLines(patName, scale, angle, rect) {
    const def = DXFLIB.PATTERNS[patName]; if (!def) return [];
    const [x0, y0, x1, y1] = rect, out = [], R = Math.PI / 180;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rad = Math.hypot(x1 - x0, y1 - y0) / 2;
    for (const [a0, base, off, dash] of def) {
      const a = (a0 + angle) * R, ca = Math.cos(a), sa = Math.sin(a), rot = angle * R;
      const rv = v => [v[0] * Math.cos(rot) - v[1] * Math.sin(rot), v[0] * Math.sin(rot) + v[1] * Math.cos(rot)];
      const b = rv(base).map(v => v * scale), o = rv(off).map(v => v * scale);
      const perp = -o[0] * sa + o[1] * ca;           // 선 간격
      if (Math.abs(perp) < 1e-9) continue;
      const along = o[0] * ca + o[1] * sa;            // 선 방향 이동
      const d0 = (-(cx - b[0]) * sa + (cy - b[1]) * ca); // 중심의 법선 좌표
      const k0 = Math.floor((d0 - rad) / perp), k1 = Math.ceil((d0 + rad) / perp);
      // SVG 대시 배열: 선-틈 교대로 맞추고 길이 0(점)은 짧은 선으로
      let sv = null;
      if (dash && dash.length) {
        sv = []; let wantDash = true;
        for (const v of dash) { const isDash = v >= 0; if (isDash !== wantDash) sv.push(0); sv.push(isDash ? (v * scale || 0.4 * scale) : -v * scale); wantDash = !isDash; }
        if (sv.length % 2) sv.push(0);
      }
      const period = sv ? sv.reduce((p, v) => p + v, 0) : 0;
      for (let k = Math.min(k0, k1); k <= Math.max(k0, k1); k++) {
        if (out.length > 4000) return out;
        const px = b[0] + k * o[0], py = b[1] + k * o[1];
        // 중심에서 가장 가까운 선 위 점
        const t = (cx - px) * ca + (cy - py) * sa;
        const mx = px + t * ca, my = py + t * sa;
        const ph = period ? ((((t - rad) % period) + period) % period) : 0;
        out.push({ x1: mx - rad * ca, y1: my - rad * sa, x2: mx + rad * ca, y2: my + rad * sa, dash: sv, phase: ph });
      }
    }
    return out;
  }

  // ── DXF R2000 writer (빈 도면 틀에 블록·엔티티를 끼워 넣는다) ─────────────────────
  const f = v => (Math.round(v * 1e6) / 1e6).toString();
  function enc(s) {
    let o = '';
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      if (c < 128) o += ch; else if (c <= 0xffff) o += '\\U+' + c.toString(16).toUpperCase().padStart(4, '0');
    }
    return o;
  }
  function sectionSymbol(h, o) {
    const u = o.unit, V = o.vex, w = o.colW * u, th = o.textH * u, E = [];
    const Y = d => -d * V * u;
    const fill = o.fill || 'hatch', hd = o.hatch || HATCH_DEF;
    for (const L of h.layers) {
      const x1 = -w / 2, x2 = w / 2, y1 = Y(L.bot), y2 = Y(L.top);
      if (fill !== 'hatch') E.push({ t: 'solid', l: 'BH-FILL-' + L.cat.key, x1, y1, x2, y2, aci: L.cat.aci, rgb: L.cat.rgb });
      if (fill !== 'color') {
        const k = hatchKey(L), d = hd[k] || HATCH_DEF[k];
        E.push({ t: 'hatch', l: 'BH-HATCH-' + L.cat.key, pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], pat: d.pat, scale: d.scale * u * (o.hatchMul || 1), angle: d.angle || 0, key: k, rect: [x1, y1, x2, y2] });
      }
    }
    for (const L of h.layers) {
      E.push({ t: 'poly', l: 'BH-COL', closed: true, pts: [[-w / 2, Y(L.top)], [w / 2, Y(L.top)], [w / 2, Y(L.bot)], [-w / 2, Y(L.bot)]] });
      // 오른쪽: 경계 심도(하단) + 지층명
      const lab = L.name + (o.showUscs && L.uscs ? `(${L.uscs})` : '');
      // 얇은 층은 지층명이 경계 심도 숫자와 겹치므로 숫자 오른쪽으로 뺀다
      E.push({ t: 'text', l: 'BH-TEXT', x: w / 2 + th * (Y(L.top) - Y(L.bot) < th * 3.2 ? 3.4 : 0.6), y: (Y(L.top) + Y(L.bot)) / 2, h: th, s: lab, ha: 0, va: 2 });
      E.push({ t: 'line', l: 'BH-TEXT', x1: w / 2, y1: Y(L.bot), x2: w / 2 + th * 0.4, y2: Y(L.bot) });
      const depLab = o.depthMode === 'el' ? 'EL.' + (h.el - L.bot).toFixed(2) : L.bot.toFixed(1);
      E.push({ t: 'text', l: 'BH-DEPTH', x: w / 2 + th * 0.6, y: Y(L.bot), h: th * 0.8, s: depLab, ha: 0, va: 1 });
    }
    // 왼쪽: N치
    if (o.showN) for (const s of h.spt) {
      E.push({ t: 'line', l: 'BH-NVAL', x1: -w / 2 - th * 0.4, y1: Y(s.d), x2: -w / 2, y2: Y(s.d) });
      E.push({ t: 'text', l: 'BH-NVAL', x: -w / 2 - th * 0.6, y: Y(s.d), h: th * 0.8, s: s.text, ha: 2, va: 2 });
    }
    // 위: 공번, 지반고
    E.push({ t: 'text', l: 'BH-TEXT', x: 0, y: th * 2.0, h: th * 1.2, s: h.id, ha: 1, va: 1 });
    E.push({ t: 'text', l: 'BH-TEXT', x: 0, y: th * 0.5, h: th * 0.8, s: 'EL.' + h.el.toFixed(2), ha: 1, va: 1 });
    // 아래: 굴진심도, 기준선 이격
    E.push({ t: 'text', l: 'BH-TEXT', x: 0, y: Y(h.td) - th * 0.6, h: th * 0.8, s: 'T.D ' + h.td.toFixed(1) + 'm', ha: 1, va: 3 });
    if (h.dist != null) E.push({ t: 'text', l: h.far ? 'BH-FAR' : 'BH-TEXT', x: 0, y: Y(h.td) - th * 1.8, h: th * 0.8, s: `이격 ${h.dist.toFixed(1)}m${sideTxt(h.off) ? '(' + sideTxt(h.off) + ')' : ''}${h.far ? ' 참고' : ''}`, ha: 1, va: 3 });
    if (h.far) E.push({ t: 'poly', l: 'BH-FAR', closed: true, pts: [[-w / 2 - th * 0.3, th * 3], [w / 2 + th * 0.3, th * 3], [w / 2 + th * 0.3, Y(h.td) - th * 3], [-w / 2 - th * 0.3, Y(h.td) - th * 3]] });
    // 지하수위 ▽
    if (h.gwl != null && isFinite(h.gwl)) {
      const gy = Y(h.gwl), a = th * 0.9, x0 = w / 2 + th * 5.2;   // 지층명과 겹치지 않게 그 오른쪽에 둔다
      E.push({ t: 'line', l: 'BH-GWL', x1: -w / 2 - th, y1: gy, x2: x0 + a, y2: gy });
      E.push({ t: 'poly', l: 'BH-GWL', closed: true, pts: [[x0 - a / 2, gy + a * 0.9], [x0 + a / 2, gy + a * 0.9], [x0, gy]] });
      E.push({ t: 'text', l: 'BH-GWL', x: x0 + a * 0.7, y: gy + a * 0.45, h: th * 0.7, s: 'GL-' + h.gwl.toFixed(1), ha: 0, va: 2 });
    }
    return E;
  }
  function planSymbol(h, o) {
    const r = o.planR * o.unit, th = o.textH * o.unit;
    return [
      { t: 'circle', l: 'BH-PLAN', x: 0, y: 0, r },
      { t: 'line', l: 'BH-PLAN', x1: -r * 1.4, y1: 0, x2: r * 1.4, y2: 0 },
      { t: 'line', l: 'BH-PLAN', x1: 0, y1: -r * 1.4, x2: 0, y2: r * 1.4 },
      // 1·3사분면 채움: 부채꼴을 삼각형 8개씩으로 근사
      ...[0, Math.PI].flatMap(a0 => Array.from({ length: 8 }, (_, i) => {
        const a = a0 + i * Math.PI / 16, b = a + Math.PI / 16;
        return { t: 'tri', l: 'BH-PLAN', pts: [[0, 0], [r * Math.cos(a), r * Math.sin(a)], [r * Math.cos(b), r * Math.sin(b)]], aci: 7 };
      })),
      { t: 'text', l: 'BH-PLAN-TXT', x: r * 1.6, y: th * 0.6, h: th, s: h.id, ha: 0, va: 1 },
      { t: 'text', l: 'BH-PLAN-TXT', x: r * 1.6, y: -th * 0.6, h: th * 0.8, s: 'EL.' + h.el.toFixed(2), ha: 0, va: 3 },
    ];
  }

  // 엔티티 → 그룹 코드 쌍. ctx = {h: () => 새 핸들, owner}
  function emit(out, e, ctx, dx = 0, dy = 0) {
    const g = (c, v) => out.push([c, v]);
    const head = (type, extra) => { g(0, type); g(5, ctx.h()); g(330, ctx.owner); g(100, 'AcDbEntity'); g(8, e.l); if (e.aci != null && type !== 'HATCH') g(62, e.aci); if (extra) g(100, extra); };
    const P = (c, x, y) => { g(c, f(x + dx)); g(c + 10, f(y + dy)); g(c + 20, 0); };
    if (e.t === 'line') { head('LINE', 'AcDbLine'); P(10, e.x1, e.y1); P(11, e.x2, e.y2); }
    else if (e.t === 'circle') { head('CIRCLE', 'AcDbCircle'); P(10, e.x, e.y); g(40, f(e.r)); }
    else if (e.t === 'solid' || e.t === 'tri') {
      head('SOLID', 'AcDbTrace');
      const q = e.t === 'tri' ? [e.pts[0], e.pts[1], e.pts[2], e.pts[2]] : [[e.x1, e.y1], [e.x2, e.y1], [e.x1, e.y2], [e.x2, e.y2]];
      q.forEach((p, i) => P(10 + i, p[0], p[1]));
    } else if (e.t === 'poly') {
      head('LWPOLYLINE', 'AcDbPolyline'); g(90, e.pts.length); g(70, e.closed ? 1 : 0);
      for (const [x, y, b] of e.pts) { g(10, f(x + dx)); g(20, f(y + dy)); if (b) g(42, String(b)); }
    } else if (e.t === 'insert') {
      head('INSERT', 'AcDbBlockReference'); g(2, enc(e.name)); P(10, e.x, e.y);
    } else if (e.t === 'text') {
      head('TEXT', 'AcDbText'); P(10, e.x, e.y); g(40, f(e.h)); g(1, enc(e.s)); g(7, 'BH_KOR');
      if (e.ha) g(72, e.ha);
      if (e.ha || e.va) P(11, e.x, e.y);
      g(100, 'AcDbText'); if (e.va) g(73, e.va);
    } else if (e.t === 'hatch') {
      const def = DXFLIB.PATTERNS[e.pat]; if (!def) return;
      head('HATCH', 'AcDbHatch'); g(10, 0); g(20, 0); g(30, 0); g(210, 0); g(220, 0); g(230, 1);
      g(2, e.pat); g(70, 0); g(71, 0); g(91, 1); g(92, 3); g(72, 0); g(73, 1); g(93, e.pts.length);
      for (const [x, y] of e.pts) { g(10, f(x + dx)); g(20, f(y + dy)); }
      g(97, 0); g(75, 1); g(76, 1); g(52, f(e.angle || 0)); g(41, f(e.scale)); g(77, 0); g(78, def.length);
      const R = (e.angle || 0) * Math.PI / 180, c = Math.cos(R), sn = Math.sin(R), rv = v => [v[0] * c - v[1] * sn, v[0] * sn + v[1] * c];
      for (const [a0, base, off, dash] of def) {
        const b = rv(base), o = rv(off);
        g(53, f(a0 + (e.angle || 0))); g(43, f(b[0] * e.scale)); g(44, f(b[1] * e.scale)); g(45, f(o[0] * e.scale)); g(46, f(o[1] * e.scale));
        g(79, dash.length); for (const d of dash) g(49, f(d * e.scale));
      }
      g(98, 0);
    }
  }

  function dxfDoc(blocks, inserts, loose, ext, unit) {
    const lines = DXFLIB.TEMPLATE.split(/\r?\n/);
    const pairs = [];
    for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1]]);
    const find = (from, c, v) => { for (let i = from; i < pairs.length; i++) if (pairs[i][0] === String(c) && pairs[i][1] === v) return i; return -1; };
    let seedIdx = find(0, 9, '$HANDSEED') + 1, next = parseInt(pairs[seedIdx][1], 16);
    const h = () => (next++).toString(16).toUpperCase();
    // 블록 레코드 표
    const brT = find(0, 2, 'BLOCK_RECORD'), brHandle = pairs[brT + 1][1];
    const msRec = find(brT, 2, '*Model_Space'); let msHandle = null;
    for (let i = msRec; i > brT; i--) if (pairs[i][0] === '5') { msHandle = pairs[i][1]; break; }
    const brEnd = find(brT, 0, 'ENDTAB');
    const recs = [], blks = [], ents = [];
    for (const b of blocks) {
      const rh = h();
      recs.push(['0', 'BLOCK_RECORD'], ['5', rh], ['330', brHandle], ['100', 'AcDbSymbolTableRecord'], ['100', 'AcDbBlockTableRecord'], ['2', enc(b.name)], ['340', '0']);
      const tmp = [];
      tmp.push([0, 'BLOCK'], [5, h()], [330, rh], [100, 'AcDbEntity'], [8, '0'], [100, 'AcDbBlockBegin'], [2, enc(b.name)], [70, 0], [10, 0], [20, 0], [30, 0], [3, enc(b.name)], [1, '']);
      for (const e of b.ents) emit(tmp, e, { h, owner: rh });
      tmp.push([0, 'ENDBLK'], [5, h()], [330, rh], [100, 'AcDbEntity'], [8, '0'], [100, 'AcDbBlockEnd']);
      blks.push(...tmp);
    }
    for (const i of inserts) ents.push([0, 'INSERT'], [5, h()], [330, msHandle], [100, 'AcDbEntity'], [8, i.layer], [100, 'AcDbBlockReference'], [2, enc(i.name)], [10, f(i.x)], [20, f(i.y)], [30, 0]);
    for (const e of loose) emit(ents, e, { h, owner: msHandle });
    // 끼워 넣기 (뒤에서부터)
    const blkSec = find(0, 2, 'BLOCKS'), blkEnd = find(blkSec, 0, 'ENDSEC');
    const entSec = find(0, 2, 'ENTITIES'), entEnd = find(entSec, 0, 'ENDSEC');
    pairs.splice(entEnd, 0, ...ents.map(([c, v]) => [String(c), String(v)]));
    pairs.splice(blkEnd, 0, ...blks.map(([c, v]) => [String(c), String(v)]));
    pairs.splice(brEnd, 0, ...recs);
    // 블록 레코드 개수(70)
    for (let i = brT; i < brT + 8; i++) if (pairs[i][0] === '70') { pairs[i][1] = String(parseInt(pairs[i][1], 10) + blocks.length); break; }
    // 헤더: 핸들 시드, 단위, 범위
    seedIdx = find(0, 9, '$HANDSEED') + 1; pairs[seedIdx][1] = next.toString(16).toUpperCase();
    const iu = find(0, 9, '$INSUNITS'); if (iu >= 0) pairs[iu + 1][1] = String(unit === 1 ? 6 : unit === 1000 ? 4 : unit === 100 ? 5 : 0);
    const setPt = (name, x, y) => { const i = find(0, 9, name); if (i < 0) return; for (let j = i + 1; j < i + 4; j++) { if (pairs[j][0] === '10') pairs[j][1] = f(x); if (pairs[j][0] === '20') pairs[j][1] = f(y); } };
    setPt('$EXTMIN', ext[0], ext[1]); setPt('$EXTMAX', ext[2], ext[3]);
    return pairs.map(([c, v]) => (c.length < 3 ? c.padStart(3, ' ') : c) + '\r\n' + v).join('\r\n') + '\r\n';
  }

  const DEF = { fill: 'hatch', hatchMul: 1, unit: 1, vex: 1, colW: 1.0, textH: 0.3, planR: 0.5, showN: true, showUscs: true, depthMode: 'depth', interp: true, ground: true };
  // 블록 이름: 공번에서 CAD 금지문자 제거
  const bname = (p, id) => p + String(id).replace(/[<>\/\\":;?*|=,`\s]/g, '_');

  // 단면도: x = (측점 − 기준측점)·unit, y = EL·V·unit
  // ── 기준선(가시설 라인 등) 투영: 꺾인 폴리선에서 가장 가까운 구간을 골라 측점·이격거리 계산 ──
  // pts = [[x,y],...], sta0 = 시점 측점. 반환 {sta, off(+좌/−우, 진행방향 기준), dist, seg, outside, fx, fy}
  function projectToLine(pts, x, y, sta0 = 0) {
    let best = null, acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
      if (L2 === 0) continue;
      const tr = ((x - ax) * dx + (y - ay) * dy) / L2, t = Math.min(1, Math.max(0, tr));
      const fx = ax + t * dx, fy = ay + t * dy, dist = Math.hypot(x - fx, y - fy);
      const cross = (dx * (y - ay) - dy * (x - ax)) / L;   // + 좌측
      if (!best || dist < best.dist - 1e-9) best = { sta: sta0 + acc + t * L, off: cross, dist, seg: i, fx, fy,
        outside: (i === 0 && tr < 0) || (i === pts.length - 2 && tr > 1) };
      acc += L;
    }
    return best;
  }
  function parseLine(text) {
    const pts = [];
    for (const r of splitRaw(text)) { const x = parseFloat(r[0]), y = parseFloat(r[1]); if (isFinite(x) && isFinite(y)) pts.push([x, y]); }
    return pts;
  }
  // 시추공 복사본에 측점·이격을 채운다. limit 초과 = far (mode 'skip'이면 단면에서 빠짐, 'dash'면 점선 참고 표시)
  function alignHoles(holes, line, opt = {}) {
    const lim = isFinite(opt.limit) ? opt.limit : Infinity, warns = [];
    const out = holes.map(h => {
      const c = { ...h };
      if (!(line && line.length > 1) || !isFinite(h.x) || !isFinite(h.y)) { if (line && line.length > 1) warns.push(`시추공 ${h.id}: 좌표가 없어 기준선에 투영하지 못했습니다.`); return c; }
      const p = projectToLine(line, h.x, h.y, opt.sta0 || 0);
      Object.assign(c, { sta: p.sta, off: p.off, dist: p.dist, foot: [p.fx, p.fy], outside: p.outside, far: p.dist > lim });
      if (p.outside) warns.push(`시추공 ${h.id}: 기준선 ${p.seg === 0 ? '시점' : '종점'} 바깥입니다(끝점까지 ${p.dist.toFixed(1)} m).`);
      if (c.far) warns.push(`시추공 ${h.id}: 이격 ${p.dist.toFixed(1)} m > 한계 ${lim} m → ${opt.farMode === 'skip' ? '제외' : '점선(참고) 표시'}.`);
      return c;
    });
    return { holes: out, warns };
  }
  const sideTxt = off => off > 0 ? '좌' : off < 0 ? '우' : '';

  function sectionLayout(holes, opt) {
    const o = { ...DEF, ...opt }, u = o.unit, V = o.vex;
    const hs = holes.filter(h => isFinite(h.sta) && isFinite(h.el) && h.layers.length && !(h.far && o.farMode === 'skip')).sort((a, b) => a.sta - b.sta);
    const s0 = isFinite(o.staRef) ? o.staRef : 0;
    const items = hs.map(h => ({ h, x: (h.sta - s0) * u, y: h.el * V * u, name: bname('BH_', h.id), ents: sectionSymbol(h, o) }));
    const loose = [];
    const near = items.filter(i => !i.h.far);
    if (o.ground && near.length > 1) loose.push({ t: 'poly', l: 'BH-GROUND', closed: false, pts: near.map(i => [i.x, i.y]) });
    // 인접 공 사이 같은 분류의 하단 경계를 잇는 추정선 (첫 출현 기준)
    if (o.interp) for (let k = 1; k < near.length; k++) {
      const A = near[k - 1], B = near[k], w = o.colW * u / 2;
      const seen = new Set();
      for (const La of A.h.layers) {
        const k = La.cat.key;
        if (seen.has(k) || !B.h.layers.some(L => L.cat.key === k)) continue; seen.add(k);
        // 각 공에서 그 분류의 마지막 층 하단끼리 잇는다 (협재층 대비)
        const lastA = [...A.h.layers].reverse().find(L => L.cat.key === k);
        const lastB = [...B.h.layers].reverse().find(L => L.cat.key === k);
        loose.push({ t: 'line', l: 'BH-INTERP', x1: A.x + w, y1: (A.h.el - lastA.bot) * V * u, x2: B.x - w, y2: (B.h.el - lastB.bot) * V * u, cat: k });
      }
    }
    return { items, loose, o };
  }
  function bounds(items, loose, pad) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const P = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    for (const it of items) for (const e of it.ents) {
      if (e.pts) e.pts.forEach(p => P(p[0] + it.x, p[1] + it.y));
      else if (e.t === 'text' || e.t === 'circle') { P(e.x + it.x, e.y + it.y); }
      else { P(e.x1 + it.x, e.y1 + it.y); P(e.x2 + it.x, e.y2 + it.y); }
    }
    for (const e of loose) { if (e.pts) e.pts.forEach(p => P(p[0], p[1])); else { P(e.x1, e.y1); P(e.x2, e.y2); } }
    if (!isFinite(x0)) return [0, 0, 1, 1];
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  }
  function sectionDXF(holes, opt) {
    const { items, loose, o } = sectionLayout(holes, opt);
    const ext = bounds(items, loose, o.textH * o.unit * 5);
    return dxfDoc(items.map(i => ({ name: i.name, ents: i.ents })), items.map(i => ({ name: i.name, x: i.x, y: i.y, layer: '0' })), loose, ext, o.unit);
  }
  function planLayout(holes, opt) {
    const o = { ...DEF, ...opt };
    const items = holes.filter(h => isFinite(h.x) && isFinite(h.y)).map(h => ({ h, x: h.x * o.unit, y: h.y * o.unit, name: bname('BHP_', h.id), ents: planSymbol(h, o) }));
    return { items, o };
  }
  function planLoose(holes, o) {
    const u = o.unit, th = o.textH * u, L = [];
    if (o.line && o.line.length > 1) {
      L.push({ t: 'poly', l: 'BH-ALIGN', closed: false, pts: o.line.map(p => [p[0] * u, p[1] * u]) });
      for (const h of holes) if (h.foot) {
        L.push({ t: 'line', l: h.far ? 'BH-FAR' : 'BH-OFFSET', x1: h.x * u, y1: h.y * u, x2: h.foot[0] * u, y2: h.foot[1] * u });
        L.push({ t: 'text', l: h.far ? 'BH-FAR' : 'BH-OFFSET', x: h.foot[0] * u, y: h.foot[1] * u - th * 0.4, h: th * 0.7, s: `${fmtSta(h.sta)} L=${h.dist.toFixed(1)}`, ha: 1, va: 3 });
      }
    }
    return L;
  }
  function fmtSta(m) { if (!isFinite(m)) return ''; const k = Math.floor(m / 1000 + 1e-9), r = m - k * 1000; return `${k}+${r.toFixed(1).padStart(5, '0')}`; }
  function planDXF(holes, opt) {
    const { items, o } = planLayout(holes, opt);
    const loose = planLoose(holes, o);
    const ext = bounds(items, loose, o.textH * o.unit * 5);
    return dxfDoc(items.map(i => ({ name: i.name, ents: i.ents })), items.map(i => ({ name: i.name, x: i.x, y: i.y, layer: '0' })), loose, ext, o.unit);
  }


  // ── 표준표 v0.1 (BHSTD) ─ 한 파일, 첫 칸 = 행 종류. 쉼표 구분, 따옴표 없음(필드 안 쉼표는 ';'로 바꿈) ──
  // H,공번,X,Y,측점(m),지반고EL(m),굴진심도(m),좌표계,조사일
  // L,공번,상단심도,하단심도,분류코드,지층명,통일분류,기재사항
  // S,공번,시험심도(m),타격회수,관입깊이(cm)
  // W,공번,지하수위심도(m),측정일
  const STD_VER = '0.1';
  const STD_HEAD = [
    `#BHSTD,${STD_VER}`,
    '#H,공번,X,Y,측점,지반고,굴진심도,좌표계,조사일',
    '#L,공번,상단심도,하단심도,분류코드,지층명,통일분류,기재사항',
    '#S,공번,시험심도,타격회수,관입깊이',
    '#W,공번,지하수위심도,측정일',
    '#분류코드: ' + CATS.map(c => c.key + '=' + c.name).join(' '),
  ];
  const cell = v => (v == null || (typeof v === 'number' && !isFinite(v))) ? '' : String(v).replace(/[,\r\n]/g, ';').trim();
  const num = (v, d = 3) => (v == null || !isFinite(v)) ? '' : String(Math.round(v * 10 ** d) / 10 ** d);
  function toStd(holes, meta = {}) {
    const out = STD_HEAD.slice();
    if (meta.ascii) out[0] += ',ASCII(\\U+XXXX)';
    for (const h of holes) out.push(['H', h.id, num(h.x), num(h.y), num(h.sta), num(h.el), num(h.td), meta.crs || h.crs || '', h.date || ''].map(cell).join(','));
    for (const h of holes) for (const L of h.layers) out.push(['L', h.id, num(L.top), num(L.bot), L.cat.key, L.name, L.uscs, L.desc].map(cell).join(','));
    for (const h of holes) for (const t of h.spt) out.push(['S', h.id, num(t.d), t.blows, num(t.pen, 1)].map(cell).join(','));
    for (const h of holes) if (h.gwl != null && isFinite(h.gwl)) out.push(['W', h.id, num(h.gwl), h.gwlDate || ''].map(cell).join(','));
    const txt = out.join('\r\n') + '\r\n';
    return meta.ascii ? enc(txt) : txt;
  }
  // N 표기 만들기: 관입깊이 30cm 이상(또는 빈칸)이면 타격수, 미만이면 "타격수/관입cm"
  const nText = (blows, pen) => (!isFinite(pen) || pen >= 30) ? String(blows) : `${blows}/${+pen}`;
  function fromStd(text) {
    const H = [], L = [], S = [], extra = new Map();
    const gw = new Map(); const errs = [];
    String(text || '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim(); if (!line || line.startsWith('#')) return;
      const c = line.split(',').map(x => x.trim());
      switch (c[0].toUpperCase()) {
        case 'H': H.push(c); extra.set(c[1], { crs: c[7] || '', date: c[8] || '' }); break;
        case 'L': L.push(c); break;
        case 'S': S.push(c); break;
        case 'W': gw.set(c[1], { d: c[2], date: c[3] || '' }); break;
        default: errs.push(`${i + 1}행: 알 수 없는 행 종류 "${c[0]}"`);
      }
    });
    const holeT = H.map(c => [c[1], c[2], c[3], c[4], c[5], gw.has(c[1]) ? gw.get(c[1]).d : '', c[6]].join('\t')).join('\n');
    const layT = L.map(c => [c[1], c[3], c[5], c[6], c[7] || '', c[4]].join('\t')).join('\n');
    const sptT = S.map(c => [c[1], c[2], nText(+c[3], c[4] === '' ? NaN : +c[4])].join('\t')).join('\n');
    const r = build(holeT, layT, sptT);
    // 상단심도 연속성 검사 (표준표에는 상단이 명시돼 있음)
    for (const c of L) {
      const h = r.holes.find(x => x.id === c[1]); if (!h) continue;
      const Ly = h.layers.find(x => x.bot === parseFloat(c[3]));
      if (Ly && c[2] !== '' && Math.abs(Ly.top - parseFloat(c[2])) > 1e-6) r.errors.push(`시추공 ${h.id}: ${c[2]}~${c[3]} m 층의 상단이 위 층 하단(${Ly.top} m)과 맞지 않습니다(빈 구간 또는 겹침).`);
    }
    for (const h of r.holes) { Object.assign(h, extra.get(h.id) || {}); if (gw.has(h.id)) h.gwlDate = gw.get(h.id).date; }
    r.errors.unshift(...errs);
    return r;
  }


  // ── 열 매핑 (엑셀·공공 CSV 붙여넣기 → 표준 열) ─────────────────────────────
  const FIELDS = {
    hole: [['id', '공번', /공번|시추공코드|시추공|공명|hole|^bh/i], ['x', 'X(가로)', /^x$|가로|동향|easting|x좌표/i], ['y', 'Y(세로)', /^y$|세로|북향|northing|y좌표/i],
      ['sta', '측점', /측점|sta|station|추가거리/i], ['el', '지반고', /지반고|표고|^el|elev|지표고/i], ['gwl', '지하수위', /지하수/i],
      ['td', '굴진심도', /굴진|시추심도|총심도|t\.?d|공저/i]],
    layer: [['id', '공번', /공번|시추공코드|시추공|공명|hole|^bh/i], ['top', '상단심도', /상단|시작|from/i], ['bot', '하단심도', /하단|종료|^to$|심도|depth/i],
      ['name', '지층명', /지층명|지층|토질명|명칭|layer|stratum/i], ['uscs', '통일분류', /통일|uscs/i], ['desc', '기재사항', /기재|설명|desc|색|비고/i], ['code', '분류코드', /코드|code/i]],
    spt: [['id', '공번', /공번|시추공코드|시추공|공명|hole|^bh/i], ['d', '시험심도', /시험심도|심도|depth/i], ['n', 'N 표기', /^n$|n치|n값|^n\s*\(/i],
      ['blows', '타격회수', /타격/i], ['pen', '관입깊이(cm)', /관입/i]],
  };
  function guessMap(headers, kind) {
    const map = {}, used = new Set();
    for (const [k, , re] of FIELDS[kind]) {
      const i = headers.findIndex((h, j) => !used.has(j) && re.test(h));
      if (i >= 0) { map[k] = i; used.add(i); }
    }
    return map;
  }
  function splitRaw(text) {
    const lines = String(text || '').split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#'));
    const sep = lines.some(l => l.includes('\t')) ? '\t' : ',';
    return lines.map(l => l.split(sep).map(c => c.trim().replace(/^"(.*)"$/, '$1')));
  }
  // 매핑 적용 → build()가 받는 TSV
  function applyMap(rows, map, kind) {
    const g = (r, k) => map[k] == null ? '' : (r[map[k]] ?? '');
    return rows.map(r => {
      if (kind === 'hole') return ['id', 'x', 'y', 'sta', 'el', 'gwl', 'td'].map(k => g(r, k)).join('\t');
      if (kind === 'layer') return [g(r, 'id'), g(r, 'bot'), g(r, 'name'), g(r, 'uscs'), g(r, 'desc'), g(r, 'code')].join('\t');
      let n = g(r, 'n');
      if (!n && g(r, 'blows') !== '') { const b = parseFloat(g(r, 'blows')), p = parseFloat(g(r, 'pen')); n = nText(b, p); }
      return [g(r, 'id'), g(r, 'd'), n].join('\t');
    }).join('\n');
  }
  // 지층 두께 요약표(시추공 1행, "매립층_두께(m)" 같은 열) → 지층 TSV. 대표 N치는 기재사항에 남긴다.
  function fromThicknessTable(rows, idCol) {
    const head = rows[0], out = [];
    const cols = CATS.filter(c => c.key !== 'ETC').map(c => ({ c, t: head.findIndex(h => h.includes(c.name) && /두께/.test(h)), n: head.findIndex(h => h.includes(c.name) && /N/i.test(h)) })).filter(x => x.t >= 0);
    for (const r of rows.slice(1)) {
      let z = 0;
      for (const { c, t, n } of cols) {
        const th = parseFloat(r[t]); if (!(th > 0)) continue;
        z = Math.round((z + th) * 1000) / 1000;
        out.push([r[idCol], z, c.name, '', n >= 0 && r[n] ? '대표N=' + r[n] : '', c.key].join('\t'));
      }
    }
    return { tsv: out.join('\n'), found: cols.map(x => x.c.name) };
  }

  const api = { projectToLine, parseLine, alignHoles, planLoose, fmtSta, HATCH_DEF, hatchKey, hatchLines, PATTERNS: DXFLIB.PATTERNS, FIELDS, guessMap, splitRaw, applyMap, fromThicknessTable, toStd, fromStd, nText, STD_VER, CATS, classify, parseTable, parseStation, parseN, build, sectionSymbol, planSymbol, sectionLayout, planLayout, sectionDXF, planDXF, dxfDoc, bname, enc, bounds, DEF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BH = api;
})(this);
