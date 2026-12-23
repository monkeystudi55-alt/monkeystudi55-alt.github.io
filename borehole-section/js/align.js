// 측선(선형) 읽기와 시추공 투영 계산. 브라우저·Node 공용, 외부 라이브러리 없음.
//
// 좌표 약속
//  - 안에서는 CAD 좌표만 쓴다: x = 동(E), y = 북(N). 측량 관례(X = 북, Y = 동)는 입력 단계에서 바꿔 넣는다.
//  - 측점은 폴리선을 따라 잰 길이(m). 좌/우는 측점이 커지는 방향을 보고 정한다. 우 = +, 좌 = −.
//  - 호는 직선으로 쪼개지 않고 호 그대로 계산한다.
(function (root) {
  const EPS = 1e-9, TAU = Math.PI * 2;
  const hyp = Math.hypot;
  const normA = a => { a %= TAU; return a < 0 ? a + TAU : a; };              // 0 ≤ a < 2π
  const angDiff = (a, b) => { let d = normA(a - b); return d > Math.PI ? d - TAU : d; }; // −π < d ≤ π

  // ── 선형 만들기 ─────────────────────────────────────────────────────────────
  // pts = [[x, y, bulge?], ...]  bulge = tan(중심각/4), + 는 반시계(진행 방향의 왼쪽으로 휨)
  function makeAlignment(pts, sta0 = 0) {
    const segs = []; let s = sta0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay, b = 0] = pts[i], [bx, by] = pts[i + 1], ch = hyp(bx - ax, by - ay);
      if (ch < 1e-6) continue;                                              // 겹친 꼭짓점
      if (Math.abs(b) < 1e-9) {
        segs.push({ type: 'line', x0: ax, y0: ay, x1: bx, y1: by, L: ch, s0: s, d0: Math.atan2(by - ay, bx - ax), d1: Math.atan2(by - ay, bx - ax) });
      } else {
        const sweep = 4 * Math.atan(b), r = ch / (2 * Math.abs(Math.sin(sweep / 2)));
        // 현의 중점에서 중심까지: 왼쪽 법선 방향으로 h = (ch/2)/tan(sweep/2)
        const h = (ch / 2) / Math.tan(sweep / 2), nx = -(by - ay) / ch, ny = (bx - ax) / ch;
        const cx = (ax + bx) / 2 + nx * h, cy = (ay + by) / 2 + ny * h, a0 = Math.atan2(ay - cy, ax - cx), q = Math.sign(sweep) * Math.PI / 2;
        segs.push({ type: 'arc', x0: ax, y0: ay, x1: bx, y1: by, cx, cy, r, a0, sweep, L: r * Math.abs(sweep), s0: s, d0: a0 + q, d1: a0 + sweep + q });
      }
      s += segs[segs.length - 1].L;
    }
    if (!segs.length) return null;
    // 접선이 이어지지 않는 꺾임점
    const kinks = [];
    for (let i = 1; i < segs.length; i++) {
      const d = angDiff(segs[i].d0, segs[i - 1].d1);
      if (Math.abs(d) > 0.05 * Math.PI / 180) kinks.push({ sta: segs[i].s0, deg: d * 180 / Math.PI, x: segs[i].x0, y: segs[i].y0 });
    }
    return { segs, sta0, sta1: s, length: s - sta0, kinks, pts };
  }

  // 진행 방향을 뒤집는다 (벌지는 앞 꼭짓점에 붙으므로 한 칸 밀고 부호를 바꾼다)
  function reversePts(pts) {
    const n = pts.length;
    return pts.map((_, i) => { const p = pts[n - 1 - i], prev = pts[n - 2 - i]; return [p[0], p[1], prev && prev[2] ? -prev[2] : 0]; });
  }

  const segPoint = (g, t) => {                                              // t = 구간 안 길이
    if (g.type === 'line') { const k = t / g.L; return [g.x0 + (g.x1 - g.x0) * k, g.y0 + (g.y1 - g.y0) * k, g.d0]; }
    const a = g.a0 + g.sweep * (t / g.L);
    return [g.cx + g.r * Math.cos(a), g.cy + g.r * Math.sin(a), a + Math.sign(g.sweep) * Math.PI / 2];
  };
  // 측점 → 중심선 좌표와 방향. 꺾임점이면 앞뒤 방향의 평균(이등분)을 쓰고 kink에 꺾인 각을 넣는다.
  function pointAt(al, sta) {
    const tol = 1e-6;
    if (sta < al.sta0 - tol || sta > al.sta1 + tol) return null;
    let i = al.segs.findIndex(g => sta <= g.s0 + g.L + tol); if (i < 0) i = al.segs.length - 1;
    const g = al.segs[i], t = Math.min(g.L, Math.max(0, sta - g.s0));
    let [x, y, dir] = segPoint(g, t), kink = 0;
    const nx = al.segs[i + 1];
    if (nx && Math.abs(sta - nx.s0) <= tol) { const d = angDiff(nx.d0, g.d1); if (Math.abs(d) > 0.05 * Math.PI / 180) { dir = g.d1 + d / 2; kink = d * 180 / Math.PI; } }
    return { sta, x, y, dir, kink };
  }

  // 점에서 중심선까지 최단거리 → 측점, 이격(우 +), 시·종점 바깥 여부
  function project(al, x, y) {
    let best = null; const all = [];
    al.segs.forEach((g, i) => {
      let t, raw;                                                           // raw = 구간 밖으로 나간 길이(m), 안이면 0
      if (g.type === 'line') {
        const ux = (g.x1 - g.x0) / g.L, uy = (g.y1 - g.y0) / g.L, q = (x - g.x0) * ux + (y - g.y0) * uy;
        t = Math.min(g.L, Math.max(0, q)); raw = q - t;
      } else {
        const sg = Math.sign(g.sweep), full = Math.abs(g.sweep), a = hyp(x - g.cx, y - g.cy) < EPS ? 0 : normA(sg * (Math.atan2(y - g.cy, x - g.cx) - g.a0));
        if (a <= full) { t = a * g.r; raw = 0; }
        else {                                                              // 호 밖: 가까운 끝점
          const d0 = hyp(x - g.x0, y - g.y0), d1 = hyp(x - g.x1, y - g.y1);
          if (d0 <= d1) { t = 0; raw = (x - g.x0) * Math.cos(g.d0) + (y - g.y0) * Math.sin(g.d0); }
          else { t = g.L; raw = (x - g.x1) * Math.cos(g.d1) + (y - g.y1) * Math.sin(g.d1); }
        }
      }
      const [fx, fy, dir] = segPoint(g, t), dist = hyp(x - fx, y - fy);
      const c = { sta: g.s0 + t, dist, fx, fy, seg: i, dir, raw };
      all.push(c); if (!best || dist < best.dist - 1e-9) best = c;
    });
    // 좌우: 꺾임점이 수선 발이면 이등분 방향으로 판단
    const p = pointAt(al, best.sta) || best, side = (x - best.fx) * Math.sin(p.dir) - (y - best.fy) * Math.cos(p.dir);
    const outside = best.seg === 0 && best.sta - al.sta0 < 1e-9 && best.raw < -1e-6 ? 'start'
      : best.seg === al.segs.length - 1 && al.sta1 - best.sta < 1e-9 && best.raw > 1e-6 ? 'end' : null;
    // 거의 같은 거리의 다른 구간(되돌아 나가는 노선 등)이 있으면 알린다
    const alt = all.find(c => c !== best && c.dist < best.dist * 1.1 + 0.5 && Math.abs(c.sta - best.sta) > Math.max(20, best.dist * 1.5)) || null;
    return { sta: best.sta, off: side >= 0 ? best.dist : -best.dist, dist: best.dist, fx: best.fx, fy: best.fy, outside, alt };
  }

  // ── 횡단 측점 ───────────────────────────────────────────────────────────────
  // 시점, 간격의 배수, 종점, 그리고 직접 넣은 측점(플러스 측점)
  function stations(al, interval, extra = []) {
    const set = new Map(), add = (s, k) => { if (s < al.sta0 - 1e-6 || s > al.sta1 + 1e-6) return false; const key = Math.round(s * 1000); if (!set.has(key)) set.set(key, { sta: key / 1000, kind: k }); return true; };
    const bad = [];
    add(al.sta0, 'start');
    if (interval > 0) for (let k = Math.ceil(al.sta0 / interval - 1e-9); k * interval <= al.sta1 + 1e-6; k++) add(k * interval, 'step');
    for (const s of extra) if (!add(s, 'extra')) bad.push(s);
    add(al.sta1, 'end');
    return { list: [...set.values()].sort((a, b) => a.sta - b.sta).map(o => ({ ...pointAt(al, Math.min(al.sta1, Math.max(al.sta0, o.sta))), sta: o.sta, kind: o.kind })), outOfRange: bad };
  }

  // 횡단면에 직각 투영. lat = 횡단선 위 위치(우 +), ahead = 횡단면에서 앞(측점 증가)으로 떨어진 거리
  function toSection(sec, x, y) {
    const dx = x - sec.x, dy = y - sec.y, c = Math.cos(sec.dir), s = Math.sin(sec.dir);
    return { lat: dx * s - dy * c, ahead: dx * c + dy * s };
  }

  // 시추공 → 횡단 배정
  // opt: { offLimit 좌우 이격 한계, aheadLimit 앞뒤 거리 한계, mode 'nearest' | 'all' }
  //  nearest = 시추공 측점에서 가장 가까운 횡단 한 곳 / all = 앞뒤 거리 한계 안에 드는 횡단 모두
  // 사용자가 고른 것은 opt.drop(통째로 뺄 공번 Set)과 opt.pick(Map: pickKey → true 넣기 / false 빼기)으로 받는다.
  // pick이 없는 칸은 규칙(mode)대로 정한다. 좌우 한계는 offLeft·offRight로 따로 줄 수 있고, 없으면 offLimit을 쓴다.
  const pickKey = (id, sta) => id + '|' + Math.round(sta * 1000);
  function assign(al, secs, holes, opt) {
    const lim = v => v > 0 ? v : Infinity, offL = lim(opt.offLeft != null ? opt.offLeft : opt.offLimit), offR = lim(opt.offRight != null ? opt.offRight : opt.offLimit);
    const ahL = opt.aheadLimit >= 0 ? opt.aheadLimit : Infinity, drop = opt.drop || new Set(), pick = opt.pick || new Map();
    const rows = [], bySec = new Map(secs.map(s => [s.sta, []]));
    for (const h of holes) {
      const row = { id: h.id, hole: h, placed: [], cand: [], dropped: drop.has(h.id), reason: null, notes: [] }; rows.push(row);
      if (!isFinite(h.x) || !isFinite(h.y)) { row.reason = '좌표 없음'; continue; }
      const p = project(al, h.x, h.y); Object.assign(row, { sta: p.sta, off: p.off, dist: p.dist, foot: [p.fx, p.fy], outside: p.outside });
      if (p.outside) row.notes.push(p.outside === 'start' ? '측선 시점 바깥' : '측선 종점 바깥');
      if (p.alt) row.notes.push(`다른 구간(측점 ${fmtSta(p.alt.sta)}, ${p.alt.dist.toFixed(1)}m)과 거리가 비슷함`);
      const L = p.off < 0 ? offL : offR;
      if (p.dist > L + 1e-9) { row.reason = `중심선에서 ${p.dist.toFixed(1)}m (${offL === offR ? '' : p.off < 0 ? '좌 ' : '우 '}한계 ${L}m)`; continue; }
      const c = secs.map(s => ({ s, ds: Math.abs(s.sta - p.sta), ...toSection(s, h.x, h.y) })).sort((a, b) => a.ds - b.ds || a.s.sta - b.s.sta);
      if (!c.length) { row.reason = '횡단 측점 없음'; continue; }
      // 멀리 떨어진 횡단면의 연장선이 우연히 지나가는 경우를 막기 위해 측점 차이도 3배까지만 본다
      const ok = c.filter((k, i) => Math.abs(k.ahead) <= ahL + 1e-9 && (i === 0 || k.ds <= 3 * ahL + 1e-9));
      if (!ok.length) { row.reason = `가장 가까운 횡단 ${fmtSta(c[0].s.sta)}에서 앞뒤로 ${Math.abs(c[0].ahead).toFixed(1)}m (한계 ${ahL}m)`; continue; }
      row.cand = ok.map(k => {
        const auto = opt.mode === 'all' || k === c[0], u = pick.get(pickKey(h.id, k.s.sta));
        return { sta: k.s.sta, lat: k.lat, ahead: k.ahead, auto, on: u === undefined ? auto : u };
      });
      if (row.dropped) { row.reason = '사용자가 뺌'; continue; }
      const on = row.cand.filter(k => k.on);
      if (!on.length) { row.reason = row.cand.some(k => k.auto) ? '사용자가 뺌' : `가장 가까운 횡단 ${fmtSta(c[0].s.sta)}에서 앞뒤로 ${Math.abs(c[0].ahead).toFixed(1)}m (한계 ${ahL}m)`; continue; }
      if (opt.mode !== 'all' && c[1] && Math.abs(c[1].ds - c[0].ds) < 1e-6) row.notes.push(`${fmtSta(c[0].s.sta)}와 ${fmtSta(c[1].s.sta)}의 한가운데라 앞 측점에 넣음`);
      for (const k of row.cand) if (k.on !== k.auto) row.notes.push(`${fmtSta(k.sta)} 횡단은 사용자가 ${k.on ? '넣음' : '뺌'}`);
      for (const k of on) { const o = { sta: k.sta, lat: k.lat, ahead: k.ahead, row }; row.placed.push(o); bySec.get(k.sta).push(o); }
    }
    for (const v of bySec.values()) v.sort((a, b) => a.lat - b.lat);
    return { rows, bySec };
  }
  function checkSwap(al, holes) {
    const hs = holes.filter(h => isFinite(h.x) && isFinite(h.y)); if (!hs.length) return null;
    const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    const asIs = med(hs.map(h => project(al, h.x, h.y).dist)), swapped = med(hs.map(h => project(al, h.y, h.x).dist));
    return { asIs, swapped, suspect: asIs > 1000 && swapped < asIs / 10 };
  }

  // ── 측점 표기 ───────────────────────────────────────────────────────────────
  function fmtSta(m) {
    if (!isFinite(m)) return '';
    const neg = m < 0, v = Math.round(Math.abs(m) * 1000), k = Math.floor(v / 1e6), r = (v - k * 1e6) / 1000;
    const [i, d] = r.toFixed(3).replace(/\.?0+$/, '').split('.');
    return `${neg ? '-' : ''}${k}+${i.padStart(3, '0')}${d ? '.' + d : ''}`;
  }
  function parseSta(s) {
    const t = String(s ?? '').replace(/^\s*(STA\.?|NO\.?)\s*/i, '').replace(/[\s,]/g, '');
    const m = t.match(/^(-?)(\d+)\+(\d+(?:\.\d+)?)$/);
    if (m) return (m[1] ? -1 : 1) * (parseInt(m[2], 10) * 1000 + parseFloat(m[3]));
    return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
  }

  // ── DXF에서 측선 읽기 ───────────────────────────────────────────────────────
  // 바이트 → 글자. 2007 이전 한글 도면은 CP949, 이후는 UTF-8
  function decodeDXF(bytes) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
    if (/^AC10\d\d/.test(head)) throw new Error('DWG 파일입니다. CAD에서 DXF로 저장해 주세요.');
    if (head.startsWith('AutoCAD Binary DXF')) throw new Error('이진 DXF입니다. CAD에서 ASCII DXF로 저장해 주세요.');
    const ver = (head.match(/\$ACADVER\s+1\s+(AC\d+)/) || [])[1], cp = (head.match(/\$DWGCODEPAGE\s+3\s+(\S+)/) || [])[1] || '';
    if (ver && ver < 'AC1021' && /949|johab|ksc/i.test(cp)) return new TextDecoder('euc-kr').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('euc-kr').decode(bytes); }
  }
  const unesc = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

  function readDXF(text) {
    const ln = String(text).split(/\r\n|\r|\n/), ents = []; let i = 0, sec = null, cur = null, pend = false;
    for (; i + 1 < ln.length; i += 2) {
      const c = parseInt(ln[i], 10), v = ln[i + 1];
      if (Number.isNaN(c)) throw new Error(`DXF ${i + 1}행을 읽을 수 없습니다.`);
      if (c === 0) {
        const t = v.trim(); cur = null;
        if (t === 'SECTION') pend = true; else if (t === 'ENDSEC') sec = null;
        else if (sec === 'ENTITIES') { cur = { type: t, g: [] }; ents.push(cur); }
      } else if (pend && c === 2) { sec = v.trim(); pend = false; } else if (cur) cur.g.push([c, v]);
    }
    const num = (e, c, d = 0) => { const p = e.g.find(q => q[0] === c); return p ? parseFloat(p[1]) : d; };
    const str = (e, c) => { const p = e.g.find(q => q[0] === c); return p ? p[1].trim() : ''; };
    const paths = [], texts = [], skipped = {};
    for (let k = 0; k < ents.length; k++) {
      const e = ents[k], layer = str(e, 8), mir = num(e, 230, 1) < 0;       // 뒤집힌 개체(돌출 −Z)는 x와 도는 방향이 반대
      const mx = x => mir ? -x : x;
      if (num(e, 67) === 1) continue;                                       // 배치(종이) 공간
      if (e.type === 'LINE') paths.push({ layer, type: 'LINE', pts: [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]] });
      else if (e.type === 'LWPOLYLINE') {
        const pts = []; for (const [c, v] of e.g) { if (c === 10) pts.push([mx(parseFloat(v)), 0, 0]); else if (c === 20 && pts.length) pts[pts.length - 1][1] = parseFloat(v); else if (c === 42 && pts.length) pts[pts.length - 1][2] = parseFloat(v) * (mir ? -1 : 1); }
        if (num(e, 70) & 1 && pts.length) pts.push([pts[0][0], pts[0][1]]);
        paths.push({ layer, type: 'LWPOLYLINE', pts });
      } else if (e.type === 'POLYLINE') {
        const fl = num(e, 70), pts = [];
        while (ents[k + 1] && ents[k + 1].type === 'VERTEX') { const w = ents[++k]; if (!(num(w, 70) & 16)) pts.push([mx(num(w, 10)), num(w, 20), num(w, 42) * (mir ? -1 : 1)]); }
        if (fl & (16 | 64)) { skipped['3D 메시'] = (skipped['3D 메시'] || 0) + 1; continue; }
        if (fl & 1 && pts.length) pts.push([pts[0][0], pts[0][1]]);
        paths.push({ layer, type: fl & 8 ? '3DPOLY' : 'POLYLINE', pts });
      } else if (e.type === 'ARC') {
        const cx = num(e, 10), cy = num(e, 20), r = num(e, 40), a0 = num(e, 50) * Math.PI / 180, sw = normA(num(e, 51) * Math.PI / 180 - a0) || TAU;
        const P = a => [mx(cx + r * Math.cos(a)), cy + r * Math.sin(a)], b = Math.tan(sw / 4) * (mir ? -1 : 1);
        paths.push({ layer, type: 'ARC', pts: [[...P(a0), b], P(a0 + sw)] });
      } else if (e.type === 'TEXT' || e.type === 'MTEXT') {
        const s = unesc(e.type === 'MTEXT' ? e.g.filter(q => q[0] === 3 || q[0] === 1).map(q => q[1]).join('') : str(e, 1)).replace(/\\[A-Za-z][^;\\]*;|[{}]/g, '').trim();
        const al = e.type === 'TEXT' && (num(e, 72) || num(e, 73)) && e.g.some(q => q[0] === 11);
        texts.push({ s, x: mx(num(e, al ? 11 : 10)), y: num(e, al ? 21 : 20), layer });
      } else if (!['SEQEND', 'VERTEX', 'ATTRIB', 'POINT'].includes(e.type)) skipped[e.type] = (skipped[e.type] || 0) + 1;
    }
    return { paths: paths.filter(p => p.pts.length > 1), texts, skipped };
  }

  // 끝점이 맞닿은 선·호를 이어 붙인다. 갈라지는 곳에서는 멈춘다.
  function joinPaths(paths, tol = 0.01) {
    const pool = paths.map(p => p.pts), out = [];
    const same = (a, b) => hyp(a[0] - b[0], a[1] - b[1]) <= tol, end = p => p[p.length - 1];
    while (pool.length) {
      let c = pool.shift();
      for (let grown = true; grown;) {
        grown = false;
        for (const tail of [true, false]) {
          const at = tail ? end(c) : c[0], hits = pool.filter(p => same(p[0], at) || same(end(p), at));
          if (hits.length !== 1) continue;
          let q = hits[0]; pool.splice(pool.indexOf(q), 1);
          if (tail) { if (!same(q[0], at)) q = reversePts(q); c = [...c.slice(0, -1), ...q]; }
          else { if (!same(end(q), at)) q = reversePts(q); c = [...q.slice(0, -1), ...c]; }
          grown = true;
        }
      }
      out.push(c);
    }
    return out.map(pts => ({ pts, length: makeAlignment(pts)?.length || 0 })).filter(o => o.length > 0).sort((a, b) => b.length - a.length);
  }

  // DXF 글자 → 측선 후보와 안내
  function alignmentFromDXF(text, sta0 = 0) {
    const d = readDXF(text), chains = joinPaths(d.paths), warns = [];
    if (d.skipped.SPLINE) warns.push(`스플라인 ${d.skipped.SPLINE}개는 읽지 않았습니다. CAD에서 PEDIT로 폴리선으로 바꿔 주세요.`);
    if (d.skipped.INSERT) warns.push(`블록 ${d.skipped.INSERT}개는 읽지 않았습니다. 측선이 블록 안에 있으면 분해해 주세요.`);
    if (!chains.length) return { al: null, chains, texts: d.texts, warns: [...warns, 'DXF에서 선을 찾지 못했습니다.'] };
    if (chains.length > 1) warns.push(`이어지지 않은 선이 ${chains.length}개 있어 가장 긴 것(${chains[0].length.toFixed(1)}m)을 측선으로 썼습니다.`);
    const al = makeAlignment(chains[0].pts, sta0);
    if (al.kinks.length) warns.push(`접선이 이어지지 않는 꺾임점이 ${al.kinks.length}곳 있습니다. 꺾임점에 걸린 횡단은 앞뒤 방향의 가운데로 그립니다.`);
    return { al, chains, texts: d.texts, warns };
  }

  // 꼭짓점 좌표 글자 붙여넣기: 한 줄에 x y. 탭으로 나뉜 표는 천 단위 쉼표를 허용하고, 맨 앞 순번 열은 뺀다.
  function ptsFromText(text) {
    const rows = [], bad = [];
    String(text || '').split(/\r?\n/).forEach((l, i) => {
      if (!l.trim() || /^\s*#/.test(l)) return;
      const v = l.includes('\t') ? l.split('\t').map(c => c.replace(/,/g, '').trim()).filter(c => c !== '').map(Number).filter(isFinite)
        : (l.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      if (v.length < 2) { if (rows.length) bad.push(i + 1); return; }        // 첫 자료 앞의 글자 줄은 머리글로 본다
      rows.push(v);
    });
    const numbered = rows.length > 1 && rows.every((v, i) => v.length > 2 && v[0] === rows[0][0] + i && rows[0][0] <= 1);
    return { pts: rows.map(v => numbered ? [v[1], v[2]] : [v[0], v[1]]), bad };
  }

  // 도면의 측점 글자를 대조용으로만 쓴다: 글자 위치를 측선에 투영해 적힌 측점과 비교
  function checkStaTexts(al, texts, near = 30) {
    const rows = [];
    for (const t of texts) {
      if (!/\d\s*\+\s*\d/.test(t.s)) continue;
      const sta = parseSta(t.s); if (!isFinite(sta)) continue;
      const p = project(al, t.x, t.y); if (p.dist > near) continue;
      rows.push({ text: t.s, sta, at: p.sta, diff: p.sta - sta });
    }
    const n = rows.length; if (n < 2) return { rows, n, verdict: n ? 'few' : 'none' };
    const med = a => [...a].sort((p, q) => p - q)[a.length >> 1];
    const shift = med(rows.map(r => r.diff)), spread = med(rows.map(r => Math.abs(r.diff - shift)));
    const ma = rows.reduce((q, r) => q + r.at, 0) / n, ms = rows.reduce((q, r) => q + r.sta, 0) / n;
    const cov = rows.reduce((q, r) => q + (r.at - ma) * (r.sta - ms), 0);
    return { rows, n, shift, spread, verdict: cov < 0 ? 'reversed' : Math.abs(shift) > 5 || spread > 5 ? 'shifted' : 'ok' };
  }

  const api = { makeAlignment, reversePts, pointAt, project, stations, toSection, assign, pickKey, checkSwap, fmtSta, parseSta, decodeDXF, readDXF, joinPaths, alignmentFromDXF, ptsFromText, checkStaTexts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BXAlign = api;
})(this);
