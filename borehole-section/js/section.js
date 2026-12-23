// 시추공을 횡단마다 모아 DXF로 내보낸다. 브라우저·Node 공용.
//
// 횡단 하나 = 블록 하나(BX_측점). 블록 삽입점이 곧 붙이는 기준점이다.
//  - 계획고를 넣은 횡단: 중심선 위 계획고 점
//  - 계획고가 없는 횡단: 중심선 위 기준 EL 점(기준 EL 수평선도 함께 그림)
// EL 눈금은 두 경우 모두 그린다. 계획고가 도면과 다르면 눈금이 어긋나 바로 보인다.
// 시추 심볼은 각자 자기 지반고(EL)대로 놓고 횡단 지반선에 맞춰 옮기지 않는다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const A = node ? require('./align.js') : root.BXAlign, B = node ? require('./borehole.js') : root.BH;

  const DEF = {
    scale: 200,        // 출력 축척 1:scale. 글자와 기둥 크기를 정한다
    vex: 1,            // 수직 과장
    unit: 1,           // 도면 단위: 1 = m, 1000 = mm
    textMm: 2.2,       // 종이 위 글자 높이(mm)
    colMm: 5,          // 종이 위 기둥 폭(mm)
    elStep: 0,         // EL 눈금 간격(m), 0 = 자동
    baseEl: null,      // 기준 EL, null = 자동
    baseLine: false,   // 계획고가 있어도 기준 EL 수평선을 그림
    offLimit: 50, aheadLimit: null, mode: 'nearest',   // offLeft·offRight를 주면 좌우 한계를 따로 쓴다
    drop: null, pick: null,                            // 사용자가 뺀 공, 횡단별로 넣고 뺀 것 (align.js assign 참고)
    columns: 4, showN: true, showUscs: false,
    hatchBy: 'name',   // 지층 무늬: 'name' 지층명 우선, 'soil' 토질(통일분류) 우선
    hatch: null,
  };
  const niceStep = r => r > 60 ? 20 : r > 24 ? 10 : r > 10 ? 5 : 2;
  const elTxt = (v, d = 0) => (v < 0 ? 'EL.(-)' : 'EL.') + Math.abs(v).toFixed(d);
  const sideTxt = v => Math.abs(v) < 0.05 ? '중심' : (v < 0 ? '좌 ' : '우 ') + Math.abs(v).toFixed(1) + 'm';

  // 배정 결과 → 횡단별 그림(블록 좌표: x = 우 +, y = (EL − 기준 EL)·과장)
  // planEl: Map(측점 mm 정수 → 계획고)
  function layout(al, holes, opt = {}) {
    const o = { ...DEF, ...opt }, secs = opt.sections, plan = opt.planEl || new Map();
    const interval = opt.interval > 0 ? opt.interval : 20;
    if (o.aheadLimit == null) o.aheadLimit = interval / 2;
    const good = holes.filter(h => isFinite(h.el) && h.layers && h.layers.length);
    const res = A.assign(al, secs, good, { ...o, drop: o.drop || undefined, pick: o.pick || undefined });
    for (const h of holes) if (!good.includes(h)) res.rows.push({ id: h.id, hole: h, placed: [], cand: [], notes: [], reason: !isFinite(h.el) ? '지반고 없음' : '지층 없음' });

    const u = o.unit, V = o.vex, mm = o.scale / 1000, th = o.textMm * mm, w = o.colMm * mm;
    const symOpt = { ...B.DEF, unit: u, vex: V, colW: w, textH: th, hatchMul: o.scale / 200, showN: o.showN, showUscs: o.showUscs, hatchBy: o.hatchBy, hatch: o.hatch || undefined };
    const holeBlocks = new Map(), used = new Map();
    const symName = h => {
      if (holeBlocks.has(h)) return holeBlocks.get(h).name;
      let n = B.bname('BH_', h.id), k = 2; while (used.has(n)) n = B.bname('BH_', h.id) + '_' + k++;
      used.set(n, 1); holeBlocks.set(h, { name: n, ents: B.sectionSymbol(h, symOpt) }); return n;
    };

    const out = [], empty = [];
    for (const s of secs) {
      const items = res.bySec.get(s.sta) || [];
      if (!items.length) { empty.push(s.sta); continue; }
      const fh = plan.get(Math.round(s.sta * 1000)), hasFh = isFinite(fh);
      let top = Math.max(...items.map(i => i.row.hole.el)), bot = Math.min(...items.map(i => i.row.hole.el - i.row.hole.td));
      if (hasFh) { top = Math.max(top, fh); bot = Math.min(bot, fh); }
      const step = o.elStep > 0 ? o.elStep : niceStep(top - bot);
      const e0 = Math.floor(bot / step - 1e-9) * step, e1 = Math.ceil(top / step + 1e-9) * step;
      const base = isFinite(o.baseEl) && o.baseEl !== null ? o.baseEl : Math.floor((top + bot) / 2 / step + 0.5) * step;
      const ref = hasFh ? fh : base, Y = el => (el - ref) * V * u;
      const E = [], exL = Math.max(...items.map(i => -i.lat), 5) + w * 2, exR = Math.max(...items.map(i => i.lat), 5) + w * 2;
      // 중심선과 EL 눈금
      E.push({ t: 'line', l: 'BX-EL', x1: 0, y1: Y(e0), x2: 0, y2: Y(e1) });
      // 중심선 가까이에 시추공이 있으면 글자가 겹치므로 눈금 글자를 왼쪽 끝으로 뺀다(중심선 눈금선은 그대로 둔다)
      const tk = w * 0.35, zone = w / 2 + th * 7, busyL = items.some(i => i.lat < w && i.lat > -zone - th * 5), busyR = items.some(i => i.lat > -w && i.lat < zone + th * 9);
      const lx = busyL ? -(Math.max(...items.map(i => -i.lat), 0) + zone) : 0;
      if (busyL) E.push({ t: 'line', l: 'BX-EL', x1: lx * u, y1: Y(e0), x2: lx * u, y2: Y(e1) });
      for (let k = 0, el = e0; el <= e1 + 1e-9; el = e0 + ++k * step) {
        E.push({ t: 'line', l: 'BX-EL', x1: -tk * u, y1: Y(el), x2: tk * u, y2: Y(el) });
        if (busyL) E.push({ t: 'line', l: 'BX-EL', x1: (lx - tk) * u, y1: Y(el), x2: lx * u, y2: Y(el) });
        E.push({ t: 'text', l: 'BX-EL', x: (lx - tk * 1.4) * u, y: Y(el), h: th * 0.8 * u, s: elTxt(el), ha: 2, va: 2 });
      }
      // 기준 EL 수평선
      if (!hasFh || o.baseLine) {
        E.push({ t: 'line', l: 'BX-ELLINE', x1: -exL * u, y1: Y(base), x2: exR * u, y2: Y(base) });
        E.push({ t: 'text', l: 'BX-ELLINE', x: exR * u, y: Y(base) + th * 0.3 * u, h: th * 0.8 * u, s: elTxt(base, base % 1 ? 2 : 0), ha: 2, va: 1 });
      }
      // 붙이는 기준점: 원 + 십자
      const r = w * 0.25 * u;
      E.push({ t: 'circle', l: 'BX-BASE', x: 0, y: 0, r }, { t: 'line', l: 'BX-BASE', x1: -r * 1.8, y1: 0, x2: r * 1.8, y2: 0 }, { t: 'line', l: 'BX-BASE', x1: 0, y1: -r * 1.8, x2: 0, y2: r * 1.8 });
      // 기준점 글자: 오른쪽이 비었으면 오른쪽, 아니면 중심선 위로 올린다
      E.push({ t: 'text', l: 'BX-BASE', x: busyR ? 0 : r * 2.2, y: busyR ? Y(e1) + th * 0.8 * u : th * 0.25 * u, h: th * 0.8 * u, s: hasFh ? `계획고 ${elTxt(fh, 2)}` : `기준 ${elTxt(base, base % 1 ? 2 : 0)}`, ha: busyR ? 1 : 0, va: 1 });
      // 시추공: 블록 + 실제 측점·이격·끌어온 거리
      const overlap = []; let prev = null;
      for (const it of items) {
        const h = it.row.hole, x = it.lat * u, y = Y(h.el), g = th * u;
        E.push({ t: 'insert', l: '0', name: symName(h), x, y });
        E.push({ t: 'text', l: 'BX-NOTE', x, y: y + g * 5.0, h: g * 0.8, s: `STA.${A.fmtSta(+it.row.sta.toFixed(1))}`, ha: 1, va: 1 });
        E.push({ t: 'text', l: 'BX-NOTE', x, y: y + g * 3.8, h: g * 0.8, s: `${sideTxt(it.lat)}, 투영 ${Math.abs(it.ahead).toFixed(1)}m`, ha: 1, va: 1 });
        if (prev && it.lat - prev.lat < w + th * 8) overlap.push([prev.row.id, it.row.id]);
        prev = it;
      }
      const title = `STA.${A.fmtSta(s.sta)}`;
      const yTop = Math.max(Y(e1) + th * 2 * u, ...items.map(i => Y(i.row.hole.el) + th * 6 * u)), yBot = Math.min(Y(e0), ...items.map(i => Y(i.row.hole.el - i.row.hole.td) - th * 2.5 * u));
      E.push({ t: 'text', l: 'BX-TITLE', x: 0, y: yBot - th * 1.2 * u, h: th * 1.6 * u, s: title, ha: 1, va: 3 });
      const padX = (w / 2 + th * 7) * u;
      out.push({
        sta: s.sta, name: B.bname('BX_', A.fmtSta(s.sta)), ents: E, items, overlap, ref, refKind: hasFh ? 'plan' : 'base', planEl: hasFh ? fh : null, kink: s.kink,
        box: [Math.min(-padX, -exL * u, (lx - tk - th * 5) * u, ...items.map(i => i.lat * u - padX)), yBot - th * 4 * u, Math.max(padX, exR * u, ...items.map(i => i.lat * u + padX)), yTop],
      });
    }
    // 도면 배치: 왼쪽 아래에서 위로, 한 열에 rowsPer개씩
    const gap = th * 6 * u, n = Math.max(1, Math.ceil(out.length / o.columns));
    let X = 0;
    for (let c = 0; c * n < out.length; c++) {
      const col = out.slice(c * n, (c + 1) * n), L = Math.max(...col.map(k => -k.box[0])), R = Math.max(...col.map(k => k.box[2])); let yy = 0;
      for (const k of col) { k.px = X + L; k.py = yy - k.box[1]; yy = k.py + k.box[3] + gap; }
      X += L + R + gap;
    }
    return { sections: out, empty, rows: res.rows, holeBlocks: [...holeBlocks.values()], opt: o };
  }

  const pageBounds = (secs, pad) => {
    if (!secs.length) return [0, 0, 1, 1];
    return [Math.min(...secs.map(s => s.px + s.box[0])) - pad, Math.min(...secs.map(s => s.py + s.box[1])) - pad, Math.max(...secs.map(s => s.px + s.box[2])) + pad, Math.max(...secs.map(s => s.py + s.box[3])) + pad];
  };
  function sectionsDXF(L) {
    const blocks = [...L.holeBlocks, ...L.sections.map(s => ({ name: s.name, ents: s.ents }))];
    return B.dxfDoc(blocks, L.sections.map(s => ({ name: s.name, x: s.px, y: s.py, layer: '0' })), [], pageBounds(L.sections, 1), L.opt.unit);
  }

  // 평면 확인도(실제 좌표): 측선, 측점, 횡단선, 시추공, 끌어온 자취
  function planDXF(al, L, allSecs) {
    const o = L.opt, u = o.unit, th = o.textMm * o.scale / 1000 * 2 * u, E = [], lim = v => v > 0 && isFinite(v) ? v : 50, WL = lim(o.offLeft != null ? o.offLeft : o.offLimit), WR = lim(o.offRight != null ? o.offRight : o.offLimit), W = Math.max(WL, WR);
    E.push({ t: 'poly', l: 'BH-ALIGN', closed: false, pts: al.pts.map(p => [p[0] * u, p[1] * u, p[2] || 0]) });
    const usedSta = new Set(L.sections.map(s => s.sta));
    for (const s of allSecs) {
      const rx = Math.sin(s.dir), ry = -Math.cos(s.dir), big = usedSta.has(s.sta), kl = big ? WL : Math.min(WL, 5), k = big ? WR : Math.min(WR, 5);
      E.push({ t: 'line', l: usedSta.has(s.sta) ? 'BX-SECT' : 'BX-STA', x1: (s.x - rx * kl) * u, y1: (s.y - ry * kl) * u, x2: (s.x + rx * k) * u, y2: (s.y + ry * k) * u });
      E.push({ t: 'text', l: 'BX-STA', x: (s.x + rx * k) * u, y: (s.y + ry * k) * u, h: th * 0.7, s: A.fmtSta(s.sta), ha: 0, va: 2 });
    }
    for (const r of L.rows) for (const p of r.placed) {
      const s = allSecs.find(q => q.sta === p.sta);
      E.push({ t: 'line', l: 'BX-PROJ', x1: r.hole.x * u, y1: r.hole.y * u, x2: (s.x + Math.sin(s.dir) * p.lat) * u, y2: (s.y - Math.cos(s.dir) * p.lat) * u });
    }
    const items = L.rows.filter(r => isFinite(r.hole.x) && isFinite(r.hole.y) && isFinite(r.hole.el))
      .map((r, i) => ({ name: B.bname('BHP_', r.id) + (L.rows.findIndex(q => q.id === r.id) < L.rows.indexOf(r) ? '_' + i : ''), ents: B.planSymbol(r.hole, { planR: o.scale / 1000 * 3, unit: u, textH: th / u }), x: r.hole.x * u, y: r.hole.y * u }));
    return B.dxfDoc(items.map(i => ({ name: i.name, ents: i.ents })), items.map(i => ({ name: i.name, x: i.x, y: i.y, layer: '0' })), E, B.bounds(items, E.filter(e => e.t !== 'text' && e.t !== 'circle'), W * u), u);
  }

  // 투영 결과표 (CSV): 도면과 숫자로 대조할 수 있게
  function resultCSV(L) {
    const q = s => /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s, n = (v, d = 2) => isFinite(v) ? (+v).toFixed(d) : '';
    const out = ['공번,동(E),북(N),지반고,시추공 측점,중심선 최단거리(우+),넣은 횡단,횡단선 위 위치(우+),앞뒤로 끌어온 거리(앞+),비고'];
    for (const r of L.rows) {
      const head = [r.id, n(r.hole.x, 3), n(r.hole.y, 3), n(r.hole.el), r.sta == null ? '' : A.fmtSta(+r.sta.toFixed(2)), n(r.off)];
      if (!r.placed.length) out.push([...head, '', '', '', '제외: ' + r.reason + (r.notes.length ? ' / ' + r.notes.join(' / ') : '')].map(q).join(','));
      // 앞 = 시추공이 횡단보다 측점이 큰 쪽에 있음
      for (const p of r.placed) out.push([...head, A.fmtSta(p.sta), n(p.lat), n(p.ahead), r.notes.join(' / ')].map(q).join(','));
    }
    return '\ufeff' + out.join('\r\n') + '\r\n';
  }

  const api = { DEF, layout, sectionsDXF, planDXF, resultCSV, pageBounds };
  if (node) module.exports = api; else root.BXSection = api;
})(this);
