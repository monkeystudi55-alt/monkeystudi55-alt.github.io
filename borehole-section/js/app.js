// 화면. 자료는 변수 S에만 두고 어디에도 저장·전송하지 않는다. localStorage에는 CFG(설정)만 넣는다.
(function () {
  'use strict';
  const A = window.BXAlign, B = window.BH, X = window.BXSection, I = window.BXInput, H = window.BXHatch, D = window.BX_SAMPLE;
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const KEY = 'bx-section-settings', CFG0 = { interval: 20, offL: 50, offR: 50, ahead: '', mode: 'nearest', scale: 200, vex: 1, unit: 1, showN: true, showUscs: false, hatchBy: 'name' };
  let CFG = { ...CFG0 };
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in CFG0) if (typeof v[k] === typeof CFG0[k] || k === 'ahead') CFG[k] = v[k] ?? CFG0[k]; } catch (e) { /* 저장된 설정을 못 읽으면 기본값 */ }
  const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(CFG)); } catch (e) { /* 저장이 막힌 브라우저 */ } };

  const S = {
    line: null,            // { pts, texts, warns, chains, from }
    rev: false, flipLine: false, al: null, secs: [], badSta: [],
    raw: [], res: null, flipHole: null, plan: new Map(),
    drop: new Set(), pick: new Map(), baseEl: '',
    L: null, cur: null, view: null, box: null, boxOn: false, zoom: 1,
  };
  const val = id => $(id).value.trim(), n = (v, d) => { const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : d; };
  let tt; const toast = m => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); };
  const warnBox = (list, extra = '') => list.length ? `<div class="warn">${list.length === 1 ? esc(list[0]) : `<ul>${list.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`}${extra}</div>` : '';
  const side = v => Math.abs(v) < 0.05 ? '중심' : (v < 0 ? '좌 ' : '우 ') + Math.abs(v).toFixed(1) + 'm';

  // ── 1. 측선 ────────────────────────────────────────────────────────────────
  // 붙여넣은 좌표가 측량 순서(북, 동)인지: 평면직각좌표에서 북은 동보다 훨씬 크다
  const looksNE = pts => { const m = i => pts.map(p => p[i]).sort((a, b) => a - b)[pts.length >> 1], a = m(0), b = m(1); return (a > 250000 && a < 800000 && b > 90000 && b < 310000 && a - b > 50000) || (a > 1450000 && b > 700000 && b < 1400000); };
  function setLine(o) { S.line = o; S.rev = false; S.flipLine = !!o && o.from === 'text' && looksNE(o.pts); S.view = null; S.pick.clear(); update(); }
  async function loadLine(file) {
    try {
      const d = A.alignmentFromDXF(A.decodeDXF(new Uint8Array(await file.arrayBuffer())), 0);
      if (!d.al) throw new Error(d.warns.join(' '));
      $('linePts').value = ''; setLine({ from: 'dxf', name: file.name, chains: d.chains, pts: d.chains[0].pts, texts: d.texts, warns: d.warns });
    } catch (e) { $('lineOut').innerHTML = warnBox([`측선을 읽지 못했습니다. ${e.message}`]); }
  }
  function lineText() {
    const t = val('linePts'); if (!t) return setLine(null);
    const r = A.ptsFromText(t); if (r.pts.length < 2) { S.line = null; S.al = null; update(); $('lineOut').innerHTML = warnBox(['좌표를 두 줄 이상 넣어 주세요.']); return; }
    setLine({ from: 'text', pts: r.pts, texts: [], chains: null, warns: r.bad.length ? [`${r.bad.join(', ')}번째 줄은 좌표로 읽지 못해 건너뛰었습니다.`] : [] });
  }
  function buildLine() {
    S.al = null; S.secs = []; S.badSta = []; const L = S.line; if (!L) return;
    let pts = L.pts; if (S.flipLine) pts = pts.map(p => [p[1], p[0], -(p[2] || 0)]); if (S.rev) pts = A.reversePts(pts);
    const s0 = A.parseSta(val('sta0') || '0'); S.al = A.makeAlignment(pts, isFinite(s0) ? s0 : 0);
    const extra = val('extra').split(/[,\n;]+/).map(s => s.trim()).filter(Boolean), st = extra.map(A.parseSta);
    const r = A.stations(S.al, Math.max(0.5, n(CFG.interval, 20)), st.filter(isFinite)); S.secs = r.list; S.badSta = [...extra.filter((e, i) => !isFinite(st[i])), ...r.outOfRange.map(v => A.fmtSta(v))];
  }
  function showLine() {
    const L = S.line, al = S.al; if (!al) { $('lineOut').innerHTML = ''; return; }
    const arcs = al.segs.filter(g => g.r).length, w = [...L.warns];
    if (S.badSta.length) w.push(`추가 측점 ${S.badSta.join(', ')}은(는) 측선 범위 밖이거나 읽을 수 없어 뺐습니다.`);
    let h = `<div class="good">길이 <b>${al.length.toFixed(1)}m</b>, 측점 ${A.fmtSta(al.sta0)} ~ ${A.fmtSta(+al.sta1.toFixed(2))}, 곡선 ${arcs}곳, 횡단 ${S.secs.length}개 <button class="btn sm" data-act="rev">시점·종점 바꾸기</button></div>`;
    if (L.chains && L.chains.length > 1) h += `<label class="f" style="margin-top:8px"><span>측선으로 쓸 선</span><select id="chain">${L.chains.slice(0, 30).map((c, i) => `<option value="${i}"${c.pts === L.pts ? ' selected' : ''}>${i + 1}번째로 긴 선, ${c.length.toFixed(1)}m</option>`).join('')}</select></label>`;
    if (L.from === 'text') h += S.flipLine ? `<div class="warn">첫 칸이 북(측량 X), 둘째 칸이 동(측량 Y)인 순서로 읽었습니다. <button class="btn sm" data-act="flipLine">동·북 순서로 바꾸기</button></div>` : `<p class="note">첫 칸을 도면 X(동), 둘째 칸을 도면 Y(북)로 읽었습니다. <button class="btn sm" data-act="flipLine">북·동 순서로 바꾸기</button></p>`;
    const c = A.checkStaTexts(al, L.texts);
    if (c.verdict === 'ok') h += `<p class="note ok">도면에 적힌 측점 글자 ${c.n}개와 맞습니다.</p>`;
    if (c.verdict === 'reversed') h += `<div class="warn">도면에 적힌 측점이 반대 방향으로 커집니다. 좌우가 뒤집힐 수 있습니다. <button class="btn sm" data-act="rev">시점·종점 바꾸기</button></div>`;
    if (c.verdict === 'shifted') h += `<div class="warn">도면에 적힌 측점보다 ${c.shift > 0 ? '크게' : '작게'} ${Math.abs(c.shift).toFixed(1)}m 어긋납니다. <button class="btn sm" data-act="shift" data-v="${al.sta0 - Math.round(c.shift * 10) / 10}">시작 측점을 ${A.fmtSta(+(al.sta0 - c.shift).toFixed(1))}(으)로</button></div>`;
    $('lineOut').innerHTML = h + warnBox(w);
    if ($('chain')) $('chain').onchange = e => { L.pts = L.chains[+e.target.value].pts; S.view = null; S.pick.clear(); update(); };
  }

  // ── 2. 시추자료 ─────────────────────────────────────────────────────────────
  function setHoles(sheets) {
    S.raw = sheets; S.res = sheets.length ? I.read(sheets) : null; S.flipHole = null; S.drop.clear(); S.pick.clear(); S.view = null;
    if (S.res && S.res.plan.length) { S.plan = new Map(S.res.plan.map(p => [Math.round(p[0] * 1000), p[1]])); $('planText').value = S.res.plan.map(p => `${A.fmtSta(p[0])}\t${p[1]}`).join('\n'); $('planCard').open = true; }
    update();
  }
  async function loadHoles(files) {
    const sheets = [], errs = [];
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        if (/\.xls$/i.test(f.name)) throw new Error('옛 엑셀(.xls)은 읽지 못합니다. 엑셀에서 .xlsx로 저장해 주세요');
        if (/\.xlsx$/i.test(f.name)) for (const [name, rows] of Object.entries(await window.ZIP.readXlsx(buf))) sheets.push({ name, rows });
        else sheets.push({ name: f.name, rows: I.cells(I.decodeText(new Uint8Array(buf))) });
      } catch (e) { errs.push(`${f.name}: ${e.message}`); }
    }
    $('holeText').value = ''; if (sheets.length) setHoles(sheets); if (errs.length) $('holeOut').insertAdjacentHTML('afterbegin', warnBox(errs));
  }
  const drawable = () => {
    if (!S.res) return [];
    return S.res.holes.filter(h => !h.bad).map(h => S.flipHole ? { ...h, x: h.y, y: h.x } : h);
  };
  function showHoles() {
    const r = S.res; if (!r) { $('holeOut').innerHTML = ''; return; }
    const bad = r.holes.filter(h => h.bad), ids = [...new Set(r.issues.map(i => i.id))];
    let h = r.holes.length ? `<div class="good">시추공 <b>${r.holes.length}공</b>, 지층 ${r.holes.reduce((a, k) => a + k.layers.length, 0)}개, N값 ${r.holes.reduce((a, k) => a + k.spt.length, 0)}개를 읽었습니다.${bad.length ? ` <span class="ng">${bad.length}공은 그릴 수 없습니다.</span>` : ''}</div>`
      : warnBox(['시추공을 찾지 못했습니다. 첫 줄에 공번, X, Y, 지반고 같은 머리글이 있어야 합니다. 양식을 받아 비교해 보세요.']);
    if (r.unread.length && r.holes.length) h += warnBox([`공번 칸이 없어 읽지 않은 표: ${r.unread.join(', ')}`]);
    if (S.flipHole) h += `<div class="warn">X·Y를 바꿔 읽었습니다. 적힌 대로면 측선에서 멀리 떨어지고, 바꾸면 측선 옆에 놓입니다. <button class="btn sm" data-act="flipHole">적힌 대로 읽기</button></div>`;
    else if (r.holes.length && S.al) h += `<p class="note">X를 동, Y를 북으로 읽었습니다. <button class="btn sm" data-act="flipHole">X·Y 바꿔 읽기</button></p>`;
    if (r.issues.length) h += `<details${r.issues.length < 8 || bad.length ? ' open' : ''}><summary>검토 필요 ${r.issues.length}건 (값은 고치지 않았습니다)</summary><ul class="tight">${ids.map(id => `<li><b>${esc(id || '전체')}</b> ${r.issues.filter(i => i.id === id).map(i => (i.level === 'bad' ? '<span class="ng">그릴 수 없음</span> ' : '') + esc(i.msg)).join(' / ')}</li>`).join('')}</ul></details>`;
    $('holeOut').innerHTML = h;
  }
  function planText() {
    const r = I.readPlan($('planText').value); S.plan = new Map(r.rows.map(p => [Math.round(p[0] * 1000), p[1]]));
    update();
  }
  function showPlanEl() {
    const n0 = S.plan.size; if (!n0) { $('planOut').innerHTML = ''; return; }
    const hit = S.secs.filter(s => S.plan.has(Math.round(s.sta * 1000))).length;
    $('planOut').innerHTML = `<p class="note">계획고 ${n0}개를 읽었고, 횡단 ${S.secs.length}개 가운데 ${hit}개에 맞았습니다.${S.secs.length && hit < S.secs.length ? ' 나머지 횡단은 기준 EL로 붙입니다. 사이 값을 어림해 넣지는 않습니다.' : ''}</p>`;
  }

  // ── 3. 계산 ────────────────────────────────────────────────────────────────
  function update() {
    buildLine(); const holes0 = drawable();
    if (S.al && S.res && S.flipHole === null && holes0.length) { const c = A.checkSwap(S.al, holes0); S.flipHole = !!(c && c.suspect); }
    showLine(); showHoles(); showPlanEl();
    const holes = drawable(), ready = !!(S.al && holes.length);
    $('c3').hidden = $('c4').hidden = !ready; if (!ready) { S.L = null; return; }
    const interval = Math.max(0.5, n(CFG.interval, 20)), base = n(S.baseEl, null);
    S.L = X.layout(S.al, holes, {
      sections: S.secs, interval, planEl: S.plan, offLeft: n(CFG.offL, 50), offRight: n(CFG.offR, 50), aheadLimit: CFG.ahead === '' ? null : n(CFG.ahead, null), mode: CFG.mode,
      drop: S.drop, pick: S.pick, scale: Math.max(10, n(CFG.scale, 200)), vex: Math.max(0.1, n(CFG.vex, 1)), unit: CFG.unit, baseEl: base, showN: CFG.showN, showUscs: CFG.showUscs, hatchBy: CFG.hatchBy,
    });
    $('ahead').placeholder = `간격의 절반(${interval / 2})`;
    if (!S.L.sections.some(s => s.sta === S.cur)) S.cur = S.L.sections.length ? S.L.sections[0].sta : null;
    drawPlan(); drawList(); drawSec();
  }

  // ── 평면도 ─────────────────────────────────────────────────────────────────
  const inRange = r => r.cand && r.cand.length > 0, isOn = r => r.placed.length > 0;
  function fit(w, h) {
    const o = S.L.opt, m = Math.max(o.offLeft, o.offRight), P = S.secs.flatMap(s => { const rx = Math.sin(s.dir), ry = -Math.cos(s.dir); return [[s.x - rx * o.offLeft, s.y - ry * o.offLeft], [s.x + rx * o.offRight, s.y + ry * o.offRight]]; });
    for (const r of S.L.rows) if (isFinite(r.dist) && r.dist < m * 2) P.push([r.hole.x, r.hole.y]);
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = 34;
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: Math.min((w - pad * 2) / Math.max(x1 - x0, 1), (h - pad * 2) / Math.max(y1 - y0, 1)) };
  }
  let PX = null;                                                              // 화면 ↔ 좌표
  function drawPlan() {
    const box = $('planBox'), w = Math.max(300, box.clientWidth), h = Math.round(Math.min(560, Math.max(300, w * 0.55)));
    if (!S.view) { S.view = fit(w, h); S.view.fit = true; } else if (S.view.fit) { S.view = fit(w, h); S.view.fit = true; }
    const v = S.view, tx = x => (w / 2 + (x - v.cx) * v.k), ty = y => (h / 2 - (y - v.cy) * v.k), al = S.al, o = S.L.opt, p2 = (x, y) => tx(x).toFixed(1) + ' ' + ty(y).toFixed(1);
    PX = { w, h, inv: (px, py) => [v.cx + (px - w / 2) / v.k, v.cy - (py - h / 2) / v.k], tx, ty };
    const N = Math.min(600, Math.max(40, Math.ceil(al.length / 4))), pts = Array.from({ length: N + 1 }, (_, i) => A.pointAt(al, al.sta0 + (al.sta1 - al.sta0) * i / N)), off = (q, d) => [q.x + Math.sin(q.dir) * d, q.y - Math.cos(q.dir) * d];
    const band = [...pts.map(q => off(q, -o.offLeft)), ...pts.map(q => off(q, o.offRight)).reverse()].map(q => p2(...q)).join('L');
    let s = `<path d="M${band}Z" fill="var(--band)"/>`;
    const used = new Set(S.L.sections.map(k => k.sta)), gapPx = S.secs.length > 1 ? al.length / (S.secs.length - 1) * v.k : 99, every = Math.max(1, Math.ceil(46 / Math.max(gapPx, 1)));
    S.secs.forEach((q, i) => {
      const u = used.has(q.sta), a = off(q, -(u ? o.offLeft : 3 / v.k * 2)), b = off(q, u ? o.offRight : 3 / v.k * 2), cur = q.sta === S.cur;
      if (cur) { const t = o.aheadLimit, dx = Math.cos(q.dir) * t, dy = Math.sin(q.dir) * t; s += `<path d="M${p2(a[0] - dx, a[1] - dy)}L${p2(b[0] - dx, b[1] - dy)}L${p2(b[0] + dx, b[1] + dy)}L${p2(a[0] + dx, a[1] + dy)}Z" fill="var(--orange)" fill-opacity=".16"/>`; }
      s += `<path d="M${p2(...a)}L${p2(...b)}" stroke="${cur ? 'var(--orange)' : 'var(--sub)'}" stroke-width="${cur ? 2 : u ? 1 : .8}" fill="none"/>`;
      if (u || cur || i % every === 0) { const e = off(q, (u ? o.offRight : 0) + 9 / v.k); if (u && (gapPx > 26 || cur) || (!u && gapPx * every > 40)) s += `<text x="${tx(e[0]).toFixed(1)}" y="${(ty(e[1]) + 4).toFixed(1)}" font-size="11" fill="${cur ? 'var(--orange)' : 'var(--sub)'}" text-anchor="${Math.sin(q.dir) >= 0 ? 'start' : 'end'}"${cur ? ' font-weight="700"' : ''}>${A.fmtSta(q.sta)}</text>`; }
    });
    s += `<path d="M${pts.map(q => p2(q.x, q.y)).join('L')}" fill="none" stroke="var(--ink)" stroke-width="2.4"/>`;
    { const e = pts[N], a = -e.dir * 180 / Math.PI; s += `<path d="M0 0L-13 -6L-13 6Z" fill="var(--ink)" transform="translate(${p2(e.x, e.y)}) rotate(${a.toFixed(1)})"/>`; }
    for (const r of S.L.rows) for (const p of r.placed) { const q = S.secs.find(k => k.sta === p.sta), e = off(q, p.lat); s += `<path d="M${p2(r.hole.x, r.hole.y)}L${p2(...e)}" stroke="var(--orange)" stroke-width="1.4" stroke-dasharray="4 3" fill="none"/><circle cx="${tx(e[0]).toFixed(1)}" cy="${ty(e[1]).toFixed(1)}" r="2.4" fill="var(--orange)"/>`; }
    S.L.rows.forEach((r, i) => {
      if (!isFinite(r.hole.x) || !isFinite(r.hole.y)) return;
      const x = tx(r.hole.x), y = ty(r.hole.y), on = isOn(r), far = !inRange(r); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
      s += `<g class="${far ? '' : 'hole'}" data-i="${i}"${far ? ' opacity=".55"' : ''}>${far ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="17" fill="transparent"/>`}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${far ? 4 : 6.5}" fill="${on ? 'var(--orange)' : 'var(--bg)'}" stroke="${far ? 'var(--sub)' : 'var(--ink)'}" stroke-width="1.6"/>`
        + `<text x="${(x + 10).toFixed(1)}" y="${(y - 7).toFixed(1)}" font-size="12.5" font-weight="${on ? 700 : 400}" fill="${on ? 'var(--ink)' : 'var(--sub)'}" paint-order="stroke" stroke="var(--bg)" stroke-width="3"${on || far ? '' : ' text-decoration="line-through"'}>${esc(r.id)}</text></g>`;
    });
    s += '<rect id="rubber" fill="var(--orange)" fill-opacity=".15" stroke="var(--orange)" stroke-width="1.5" hidden/>';
    box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="측선과 시추공 평면도" style="touch-action:${S.boxOn || !v.fit ? 'none' : 'pan-y'};cursor:${S.boxOn ? 'crosshair' : v.fit ? 'default' : 'grab'}">${s}</svg><div class="zoom"><button data-z="0.7" aria-label="축소">−</button><button data-z="1.4" aria-label="확대">+</button><button data-z="0" aria-label="전체 보기">⤢</button></div>`;
  }
  const evXY = e => { const r = $('planBox').querySelector('svg').getBoundingClientRect(); return [(e.clientX - r.left) * PX.w / r.width, (e.clientY - r.top) * PX.h / r.height]; };
  function zoomAt(f, px, py) { const v = S.view, a = PX.inv(px, py); v.k *= f; v.fit = false; v.cx = a[0] - (px - PX.w / 2) / v.k; v.cy = a[1] + (py - PX.h / 2) / v.k; drawPlan(); }
  let drag = null;
  $('planBox').addEventListener('click', e => { const z = e.target.closest('[data-z]'); if (!z) return; const f = +z.dataset.z; if (!f) { S.view = null; drawPlan(); } else zoomAt(f, PX.w / 2, PX.h / 2); });
  $('planBox').addEventListener('pointerdown', e => { if (e.target.closest('.zoom') || e.button) return; const p = evXY(e); drag = { p, last: p, moved: false, i: (e.target.closest('.hole') || { dataset: {} }).dataset.i, cx: S.view.cx, cy: S.view.cy }; if (S.boxOn || !S.view.fit) $('planBox').setPointerCapture(e.pointerId); });
  $('planBox').addEventListener('pointermove', e => {
    if (!drag) return; const p = evXY(e); drag.last = p; if (Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) > 5) drag.moved = true; if (!drag.moved) return;
    if (S.boxOn) { const r = $('rubber'); r.removeAttribute('hidden'); r.setAttribute('x', Math.min(p[0], drag.p[0])); r.setAttribute('y', Math.min(p[1], drag.p[1])); r.setAttribute('width', Math.abs(p[0] - drag.p[0])); r.setAttribute('height', Math.abs(p[1] - drag.p[1])); }
    else if (!S.view.fit) { S.view.cx = drag.cx - (p[0] - drag.p[0]) / S.view.k; S.view.cy = drag.cy + (p[1] - drag.p[1]) / S.view.k; drawPlan(); }
  });
  const up = e => {
    if (!drag) return; const d = drag; drag = null;
    if (e.type === 'pointercancel') { const r = $('rubber'); if (r) r.setAttribute('hidden', ''); return; }
    if (!d.moved) { if (d.i != null) toggleHole(S.L.rows[+d.i]); return; }
    if (S.boxOn) {
      const x0 = Math.min(d.p[0], d.last[0]), x1 = Math.max(d.p[0], d.last[0]), y0 = Math.min(d.p[1], d.last[1]), y1 = Math.max(d.p[1], d.last[1]);
      S.box = S.L.rows.filter(r => inRange(r)).filter(r => { const x = PX.tx(r.hole.x), y = PX.ty(r.hole.y); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }).map(r => r.id); boxBar();
    }
  };
  $('planBox').addEventListener('pointerup', up); $('planBox').addEventListener('pointercancel', up);
  $('planBox').addEventListener('wheel', e => { if (!e.ctrlKey && S.view.fit) return; e.preventDefault(); const p = evXY(e); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...p); }, { passive: false });
  function boxBar() {
    const b = $('boxBar'), k = S.box; b.hidden = !S.boxOn;
    b.innerHTML = !k ? '평면도에서 고를 곳을 네모로 끌어 주세요.' : !k.length ? '네모 안에 범위에 든 시추공이 없습니다. 다시 끌어 주세요.' : `<span><b>${k.length}공</b> (${esc(k.slice(0, 6).join(', '))}${k.length > 6 ? ' …' : ''})</span><button class="btn sm" data-box="only">이 공만 넣기</button><button class="btn sm" data-box="add">넣기</button><button class="btn sm" data-box="del">빼기</button>`;
  }
  $('boxBar').addEventListener('click', e => {
    const a = e.target.dataset.box; if (!a) return; const set = new Set(S.box);
    for (const r of S.L.rows) { if (!inRange(r)) continue; if (set.has(r.id)) a === 'del' ? S.drop.add(r.id) : turnOn(r); else if (a === 'only') S.drop.add(r.id); }
    S.box = null; update(); boxBar();
  });
  $('boxMode').onclick = () => { S.boxOn = !S.boxOn; S.box = null; $('boxMode').classList.toggle('on', S.boxOn); $('boxMode').setAttribute('aria-pressed', S.boxOn); $('boxMode').textContent = S.boxOn ? '끌어서 고르기 끝내기' : '평면도에서 끌어서 고르기'; boxBar(); drawPlan(); };

  // ── 넣고 빼기 ──────────────────────────────────────────────────────────────
  // 공을 다시 켰는데 켜진 횡단이 하나도 없으면, 횡단별로 고른 것을 지우고 규칙대로 돌린다
  function turnOn(r) { S.drop.delete(r.id); if (!r.cand.some(c => c.on)) for (const c of r.cand) S.pick.delete(A.pickKey(r.id, c.sta)); }
  function toggleHole(r) { if (!inRange(r)) return; if (isOn(r)) S.drop.add(r.id); else turnOn(r); const id = r.id; update(); const q = S.L.rows.find(k => k.id === id); toast(isOn(q) ? `${id} 넣음: ${q.placed.map(p => A.fmtSta(p.sta)).join(', ')}` : `${id} 뺌`); }
  function toggleAt(id, sta) {
    const r = S.L.rows.find(k => k.id === id), c = r.cand.find(k => k.sta === sta), on = r.placed.some(p => p.sta === sta);
    if (r.dropped) { S.drop.delete(id); for (const k of r.cand) S.pick.set(A.pickKey(id, k.sta), k.sta === sta); } else if (!on === c.auto) S.pick.delete(A.pickKey(id, sta)); else S.pick.set(A.pickKey(id, sta), !on);
    if (!on) S.cur = sta; update();
  }
  function drawList() {
    const rows = [...S.L.rows].map((r, i) => ({ r, i })).sort((a, b) => (a.r.sta ?? 1e12) - (b.r.sta ?? 1e12)), near = rows.filter(k => inRange(k.r)), far = rows.filter(k => !inRange(k.r)), on = near.filter(k => isOn(k.r)).length;
    $('pickSum').textContent = `범위 안 ${near.length}공 가운데 ${on}공 넣음`;
    const pos = r => r.sta == null ? '' : `${A.fmtSta(+r.sta.toFixed(1))} · ${side(r.off)}`;
    $('holeList').innerHTML = near.map(({ r, i }) => `<div class="hrow${isOn(r) ? '' : ' off'}${r.placed.some(p => p.sta === S.cur) ? ' cur' : ''}"><label><input type="checkbox" data-i="${i}"${isOn(r) ? ' checked' : ''}>${esc(r.id)}</label><span class="pos">${pos(r)}</span><span class="chips">${[...r.cand].sort((a, b) => a.sta - b.sta).map(c => { const y = r.placed.some(p => p.sta === c.sta); return `<button class="chip${y ? ' on' : ''}" data-id="${esc(r.id)}" data-sta="${c.sta}" aria-pressed="${y}" title="${y ? '누르면 이 횡단에서 뺍니다' : '누르면 이 횡단에 넣습니다'}">${A.fmtSta(c.sta)} <small>${c.ahead >= 0 ? '앞' : '뒤'} ${Math.abs(c.ahead).toFixed(1)}m</small></button>`; }).join('')}${r.notes.filter(t => !/사용자가/.test(t)).map(t => `<span class="why">${esc(t)}</span>`).join('')}</span></div>`).join('') || '<div class="hrow"><span class="why">범위 안에 시추공이 없습니다. 거리를 늘려 보세요.</span></div>';
    $('farBox').hidden = !far.length; $('farBox').querySelector('summary').textContent = `범위 밖이라 빠진 ${far.length}공`;
    $('farList').innerHTML = far.map(({ r }) => `<div class="hrow off"><span>${esc(r.id)}</span><span class="pos">${pos(r)}</span><span class="why">${esc(r.reason || '')}</span></div>`).join('');
  }
  $('holeList').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) toggleAt(c.dataset.id, +c.dataset.sta); });
  $('holeList').addEventListener('change', e => { if (e.target.dataset.i != null) toggleHole(S.L.rows[+e.target.dataset.i]); });
  $('allOn').onclick = () => { S.drop.clear(); S.pick.clear(); update(); }; $('allOff').onclick = () => { for (const r of S.L.rows) if (inRange(r)) S.drop.add(r.id); update(); };

  // ── 4. 횡단 미리보기 (DXF로 나가는 도형을 그대로 그린다) ──────────────────────
  const COLOR = { 'BX-BASE': 'var(--red)', 'BX-EL': 'var(--sub)', 'BX-ELLINE': 'var(--blue)', 'BX-NOTE': 'var(--note)', 'BH-DEPTH': 'var(--sub)', 'BH-NVAL': 'var(--red)', 'BH-GWL': 'var(--blue)' };
  function svgEnts(ents, blocks, sw) {
    const f = v => (+v).toFixed(3); let s = '';
    for (const e of ents) {
      const c = COLOR[e.l] || 'var(--ink)', w = /^BH-HATCH/.test(e.l) ? sw * .7 : sw;
      if (e.t === 'line') s += `<path d="M${f(e.x1)} ${f(-e.y1)}L${f(e.x2)} ${f(-e.y2)}" stroke="${c}" stroke-width="${w}"/>`;
      else if (e.t === 'poly') s += `<path d="M${e.pts.map(p => f(p[0]) + ' ' + f(-p[1])).join('L')}${e.closed ? 'Z' : ''}" stroke="${c}" stroke-width="${w}"/>`;
      else if (e.t === 'circle') s += `<circle cx="${f(e.x)}" cy="${f(-e.y)}" r="${f(e.r)}" stroke="${c}" stroke-width="${w}"/>`;
      else if (e.t === 'dot') s += `<circle cx="${f(e.x)}" cy="${f(-e.y)}" r="${f(e.r)}" fill="${c}"/>`;
      else if (e.t === 'text') s += `<text x="${f(e.x)}" y="${f(-e.y + [0, 0, .36, .82][e.va || 0] * e.h)}" font-size="${f(e.h * 1.3)}" fill="${c}" text-anchor="${['start', 'middle', 'end'][e.ha || 0]}">${esc(e.s)}</text>`;
      else if (e.t === 'insert') { const b = blocks.find(k => k.name === e.name); if (b) s += `<g transform="translate(${f(e.x)} ${f(-e.y)})">${svgEnts(b.ents, blocks, sw)}</g>`; }
    }
    return s;
  }
  function drawSec() {
    const L = S.L, nEmpty = L.empty.length, k = L.sections.find(s => s.sta === S.cur);
    $('secSum').textContent = `시추공이 놓인 횡단 ${L.sections.length}개`;
    $('secChips').innerHTML = L.sections.map(s => `<button class="chip sec${s.sta === S.cur ? ' on' : ''}" data-sta="${s.sta}">${A.fmtSta(s.sta)} <small>${s.items.length}공</small></button>`).join('') + (nEmpty ? `<span class="note">시추공이 없는 횡단 ${nEmpty}개는 만들지 않습니다</span>` : '');
    $('dlSec').disabled = $('dlPlan').disabled = !L.sections.length;
    if (!k) { $('secBox').innerHTML = '<p class="note" style="padding:20px">넣은 시추공이 없습니다. 위에서 시추공을 켜 주세요.</p>'; $('secHoles').innerHTML = ''; $('outWarn').innerHTML = ''; return; }
    const u = L.opt.unit, pad = 1.2 * u, [x0, y0, x1, y1] = k.box, w = x1 - x0 + pad * 2, h = y1 - y0 + pad * 2, cw = Math.max(280, $('secBox').clientWidth || 600), th = L.opt.textMm * L.opt.scale / 1000 * u;
    const px = Math.max(Math.min(cw / w, 560 / h), 9 / th) * S.zoom;             // 글자가 9픽셀보다 작아지지 않게
    $('secBox').innerHTML = `<svg width="${(w * px).toFixed(0)}" height="${(h * px).toFixed(0)}" viewBox="${x0 - pad} ${-y1 - pad} ${w} ${h}" fill="none" style="margin:0 auto" role="img" aria-label="${A.fmtSta(k.sta)} 횡단">${svgEnts(k.ents, L.holeBlocks, (1.1 / px).toFixed(4) * 1)}</svg>`;
    const b = $('secBox'), left = Math.min(0, k.items[0].lat * u - 9 * th);              // 화면보다 넓으면 가장 왼쪽 시추공부터 보인다
    b.scrollLeft = Math.max(0, (left - x0 + pad) * px);
    $('secHoles').innerHTML = k.items.map(i => `<button class="chip on" data-id="${esc(i.row.id)}" data-sta="${k.sta}" title="이 횡단에서 뺍니다">${esc(i.row.id)} 빼기 ✕</button>`).join('');
    const w1 = []; for (const s of L.sections) for (const [a, c] of s.overlap) w1.push(`${A.fmtSta(s.sta)} 횡단에서 ${a}와 ${c}가 가까워 글자가 겹칩니다.`);
    for (const s of L.sections) if (Math.abs(s.kink || 0) > 0.05) w1.push(`${A.fmtSta(s.sta)}는 측선이 꺾이는 곳이라 앞뒤 방향의 가운데로 잘랐습니다.`);
    $('outWarn').innerHTML = warnBox(w1.slice(0, 8));
  }
  $('secChips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) { S.cur = +c.dataset.sta; drawSec(); drawPlan(); drawList(); } });
  $('secHoles').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) toggleAt(c.dataset.id, +c.dataset.sta); });
  $('szIn').onclick = () => { S.zoom = Math.min(6, S.zoom * 1.3); drawSec(); }; $('szOut').onclick = () => { S.zoom = Math.max(0.25, S.zoom / 1.3); drawSec(); };

  const save = (data, name, type) => { const a = document.createElement('a'), url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); toast(`${name} 저장`); };
  $('dlSec').onclick = () => save(X.sectionsDXF(S.L), '횡단_시추공.dxf', 'application/dxf');
  $('dlPlan').onclick = () => save(X.planDXF(S.al, S.L, S.secs), '평면확인.dxf', 'application/dxf');
  $('dlCsv').onclick = () => { const bad = S.res.holes.filter(h => h.bad).map(h => ({ id: h.id, hole: h, placed: [], cand: [], notes: [], reason: h.bad })); save(X.resultCSV({ ...S.L, rows: [...S.L.rows, ...bad] }), '투영결과.csv', 'text/csv'); };
  const demo = () => I.read([{ name: '예제', rows: I.cells(D.STD) }]).holes, xl = async (h, p, name) => save(await window.ZIP.writeXlsx(I.template(h, p)), name);
  $('tplBlank').onclick = () => xl([], [], '시추자료_양식.xlsx'); $('tplDemo').onclick = () => xl(demo(), D.PLAN, '시추자료_예제.xlsx');
  $('demo').onclick = () => {
    if ((S.line || S.res) && !confirm('지금 넣은 자료를 지우고 예제를 넣을까요?')) return;
    $('linePts').value = ''; $('holeText').value = ''; $('sta0').value = '0+000'; $('extra').value = '';
    S.line = { from: 'demo', pts: D.LINE, texts: [], chains: null, warns: ['가상 예제입니다. 실제 현장이 아닙니다.'] }; S.rev = S.flipLine = false;
    CFG.offL = CFG.offR = 40; CFG.interval = 20; fill(); setHoles([{ name: '예제', rows: I.cells(D.STD) }, { name: '계획고', rows: [['측점', '계획고'], ...D.PLAN.map(p => [A.fmtSta(p[0]), String(p[1])])] }]);
    $('c3').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  };

  // ── 입력 연결 ──────────────────────────────────────────────────────────────
  const later = (fn, ms = 350) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
  $('linePts').oninput = later(lineText); $('sta0').oninput = $('extra').oninput = later(() => { S.pick.clear(); update(); });
  $('holeText').oninput = later(() => { const t = $('holeText').value; setHoles(t.trim() ? [{ name: '붙여넣기', rows: I.cells(t) }] : []); });
  $('planText').oninput = later(planText); $('baseEl').oninput = later(() => { S.baseEl = val('baseEl'); update(); });
  for (const id of ['interval', 'offL', 'offR', 'ahead', 'scale', 'vex']) $(id).oninput = later(() => { const v = val(id); if (id === 'ahead' && v === '') CFG.ahead = ''; else { const x = parseFloat(v); if (!(x >= 0) || (x === 0 && id !== 'ahead')) return; CFG[id] = x; } if (id === 'interval') S.pick.clear(); saveCfg(); update(); });
  for (const id of ['mode', 'hatchBy']) $(id).onchange = () => { CFG[id] = $(id).value; if (id === 'mode') S.pick.clear(); saveCfg(); update(); };
  $('unit').onchange = () => { CFG.unit = +$('unit').value; saveCfg(); update(); };
  for (const id of ['showN', 'showUscs']) $(id).onchange = () => { CFG[id] = $(id).checked; saveCfg(); update(); };
  function fill() { for (const id of ['interval', 'offL', 'offR', 'ahead', 'mode', 'scale', 'vex', 'unit', 'hatchBy']) $(id).value = CFG[id]; $('showN').checked = CFG.showN; $('showUscs').checked = CFG.showUscs; }
  $('resetCfg').onclick = () => { try { localStorage.removeItem(KEY); } catch (e) { /* 저장이 막힌 브라우저 */ } CFG = { ...CFG0 }; fill(); update(); toast('저장된 설정을 지웠습니다'); };
  document.addEventListener('click', e => {
    const a = e.target.dataset && e.target.dataset.act; if (!a) return;
    if (a === 'rev') { S.rev = !S.rev; S.pick.clear(); } if (a === 'flipLine') { S.flipLine = !S.flipLine; S.view = null; S.flipHole = S.res ? null : S.flipHole; } if (a === 'flipHole') { S.flipHole = !S.flipHole; S.view = null; } if (a === 'shift') { $('sta0').value = A.fmtSta(+(+e.target.dataset.v).toFixed(1)); S.pick.clear(); }
    update();
  });
  for (const [box, input, fn] of [['dropLine', 'fileLine', f => loadLine(f[0])], ['dropHole', 'fileHole', f => loadHoles([...f])]]) {
    $(input).onchange = e => { if (e.target.files.length) fn(e.target.files); e.target.value = ''; };
    $(box).addEventListener('dragover', e => { e.preventDefault(); $(box).classList.add('over'); }); $(box).addEventListener('dragleave', () => $(box).classList.remove('over'));
    $(box).addEventListener('drop', e => { e.preventDefault(); $(box).classList.remove('over'); if (e.dataTransfer.files.length) fn(e.dataTransfer.files); });
  }
  // 네모 밖에 놓친 파일을 브라우저가 열어 버리면 넣은 자료가 사라진다
  for (const t of ['dragover', 'drop']) window.addEventListener(t, e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  window.addEventListener('beforeunload', e => { if ((S.line && S.line.from !== 'demo') || (S.res && S.raw[0].name !== '예제')) e.preventDefault(); });
  let lw = innerWidth; window.addEventListener('resize', later(() => { if (innerWidth !== lw) { lw = innerWidth; if (S.L) { drawPlan(); drawSec(); } } }, 150));

  // 지층 무늬표
  $('sym').innerHTML = Object.keys(H.SYM).map(k => `<div><svg width="44" height="92" viewBox="-1 -1 46 94" fill="none">${svgEnts(H.draw(k, 0, 0, 44, 92, 'BH-HATCH-X'), [], 1.3)}<rect width="44" height="92" stroke="var(--ink)" stroke-width="1.4"/></svg><b>${/^[A-Z]{2}$/.test(k) && !['RS', 'WR', 'SR', 'MR', 'HR', 'XR'].includes(k) ? k : ''}</b> ${esc(H.SYM[k].name)}</div>`).join('');

  // ── 자료 보호 ──────────────────────────────────────────────────────────────
  // 통신 기록은 페이지가 다 열린 뒤부터 센다. 아래 전송 시험은 따로 적는다
  let reqs = 0, testing = false; const log = [];
  const guard = () => { $('gReq').textContent = `${reqs}건`; $('gReq').className = reqs ? 'ng' : 'ok'; $('gNet').textContent = navigator.onLine ? '연결됨' : '끊김'; $('gList').innerHTML = log.map(t => `<li>${esc(t)}</li>`).join(''); };
  addEventListener('load', () => setTimeout(() => {
    if (!window.PerformanceObserver) return;
    new PerformanceObserver(l => { for (const r of l.getEntries()) if (!testing && !/^(blob|data):/.test(r.name)) { reqs++; log.push(`나간 요청: ${r.name}`); } guard(); }).observe({ type: 'resource' });
  }, 0));
  addEventListener('online', guard); addEventListener('offline', guard);
  $('gBtn').onclick = async () => {
    // 내용이 없는 요청을 이 사이트 주소로 네 가지 방법으로 보내 본다. 규칙이 살아 있으면 모두 브라우저 안에서 막힌다
    testing = true; log.length = 0; const url = 'https://tools.geoenghub.com/borehole-section/blocked-test', out = [], wait = ms => new Promise(r => setTimeout(r, ms));
    const viol = async fn => { let hit = false; const f = () => { hit = true; }; document.addEventListener('securitypolicyviolation', f); try { await Promise.race([fn(), wait(1500)]); } catch (e) { /* 막히면 오류가 난다 */ } await wait(120); document.removeEventListener('securitypolicyviolation', f); return hit; };
    out.push(['파일 전송(fetch)', await viol(() => fetch(url, { method: 'POST' }))]);
    out.push(['몰래 보내기(sendBeacon)', await viol(async () => navigator.sendBeacon(url))]);
    out.push(['그림 주소로 보내기(img)', await viol(() => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = url + '.png'; }))]);
    out.push(['실시간 연결(WebSocket)', await viol(async () => { const s = new WebSocket(url.replace('https', 'wss')); s.onerror = () => {}; })]);
    const okN = out.filter(o => o[1]).length; $('gTest').textContent = okN === out.length ? `${okN}가지 모두 막힘` : `${out.length - okN}가지가 막히지 않음`; $('gTest').className = okN === out.length ? 'ok' : 'ng';
    for (const [m, b] of out) log.push(`${m}: ${b ? '브라우저가 막음' : '막히지 않음'}`); guard(); await wait(300); testing = false;
  };
  if (location.protocol === 'file:') { $('offline').removeAttribute('href'); $('offline').textContent = '오프라인 파일(지금 이 파일)'; $('offline').removeAttribute('download'); document.querySelector('.top a').href = 'https://tools.geoenghub.com/'; }
  fill(); guard();
})();
