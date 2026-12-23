// node tests/test.js  — 손으로 값을 아는 배치로 투영 계산을 확인하고, 표본 DXF를 sample/out에 만든다.
const fs = require('fs'), path = require('path');
const A = require('../js/align.js'), B = require('../js/borehole.js'), X = require('../js/section.js'), S = require('../sample/sample.js');
let ok = 0, bad = 0;
const chk = (n, c, v) => { if (c) ok++; else { bad++; console.log('실패:', n, v === undefined ? '' : v); } };
const near = (n, a, b, t = 1e-6) => chk(n, Math.abs(a - b) <= t, `${a} ≠ ${b}`);

// 1. 직선: 동쪽으로 100m. (13, −5)는 측점 13, 우 5
let al = A.makeAlignment([[0, 0], [100, 0]]);
let p = A.project(al, 13, -5); near('직선 측점', p.sta, 13); near('직선 우측 +', p.off, 5);
near('직선 좌측 −', A.project(al, 13, 5).off, -5);
let secs = A.stations(al, 20).list;
chk('측점 목록 0~100', secs.map(s => s.sta).join() === '0,20,40,60,80,100', secs.map(s => s.sta));
let H = (id, x, y) => ({ id, x, y });
let r = A.assign(al, secs, [H('a', 13, -5)], { offLimit: 50, aheadLimit: 10 });
chk('0+013 → 0+020', r.rows[0].placed.length === 1 && r.rows[0].placed[0].sta === 20);
near('0+020 횡단까지 뒤로 7m', r.rows[0].placed[0].ahead, -7); near('횡단선 위치', r.rows[0].placed[0].lat, 5);
r = A.assign(al, secs, [H('a', 13, -5)], { offLimit: 50, aheadLimit: 15, mode: 'all' });
chk('겹쳐 그리기: 0+000, 0+020 두 곳', r.rows[0].placed.map(q => q.sta).join() === '0,20' || r.rows[0].placed.map(q => q.sta).join() === '20,0', r.rows[0].placed);
r = A.assign(al, secs, [H('b', 13, -60), H('c', 13, -5), H('d', 10, 3), H('e', -4, 3), H('f', NaN, 0)], { offLimit: 50, aheadLimit: 5 });
chk('좌우 한계 초과 사유', /중심선에서 60\.0m/.test(r.rows[0].reason)); chk('앞뒤 한계 초과 사유', /0\+020에서 앞뒤로 7\.0m/.test(r.rows[1].reason), r.rows[1].reason);
r = A.assign(al, secs, [H('d', 10, 3), H('e', -4, 3), H('f', NaN, 0)], { offLimit: 50, aheadLimit: 10 });
chk('한가운데는 앞 측점', r.rows[0].placed[0].sta === 0 && /한가운데/.test(r.rows[0].notes[0]));
chk('시점 바깥 표시', r.rows[1].notes[0] === '측선 시점 바깥' && r.rows[1].placed[0].ahead === -4); near('시점 바깥 이격은 횡단선 기준', r.rows[1].placed[0].lat, -3);
chk('좌표 없음', r.rows[2].reason === '좌표 없음');

// 2. 곡선: 원점 중심 R=100, 동쪽 끝에서 반시계 90° (좌곡선). 길이 157.08
al = A.makeAlignment([[100, 0, Math.tan(Math.PI / 8)], [0, 100]]);
near('호 길이', al.length, 50 * Math.PI); near('호 중심', Math.hypot(al.segs[0].cx, al.segs[0].cy), 0); near('반지름', al.segs[0].r, 100);
// 바깥쪽 30m, 각 0.5 rad → 측점 50, 우 30 (좌곡선이라 바깥이 오른쪽)
p = A.project(al, 130 * Math.cos(.5), 130 * Math.sin(.5)); near('곡선 측점', p.sta, 50); near('곡선 바깥 = 우', p.off, 30);
near('곡선 안쪽 = 좌', A.project(al, 70 * Math.cos(.5), 70 * Math.sin(.5)).off, -30);
// 측점 40 횡단면에 투영: 각 차이 0.1 rad → 앞 130·sin0.1, 위치 130·cos0.1 − 100
let t = A.toSection(A.pointAt(al, 40), 130 * Math.cos(.5), 130 * Math.sin(.5));
near('곡선 앞 거리 = 12.978', t.ahead, 130 * Math.sin(.1)); near('곡선 횡단 위치 = 29.351', t.lat, 130 * Math.cos(.1) - 100);
near('우곡선 벌지 부호', A.makeAlignment([[0, 100, -Math.tan(Math.PI / 8)], [100, 0]]).segs[0].cx, 0);
// 반원보다 큰 호(270°)
al = A.makeAlignment([[100, 0, Math.tan(3 * Math.PI / 8)], [0, -100]]); near('270° 호 길이', al.length, 150 * Math.PI, 1e-6); near('270° 호 중심', Math.hypot(al.segs[0].cx, al.segs[0].cy), 0, 1e-6);

// 3. 꺾임: 동쪽 50m 뒤 북쪽 50m. 꺾임점 횡단은 북동(45°)을 향한다
al = A.makeAlignment([[0, 0], [50, 0], [50, 50]]);
chk('꺾임 1곳 90°', al.kinks.length === 1 && Math.abs(al.kinks[0].deg - 90) < 1e-9);
near('꺾임점 이등분 방향', A.pointAt(al, 50).dir, Math.PI / 4); near('꺾임 뒤 방향', A.pointAt(al, 50.001).dir, Math.PI / 2);
p = A.project(al, 60, -10); near('볼록한 쪽은 꺾임점으로', p.sta, 50); near('볼록한 쪽 = 우', p.off, Math.hypot(10, 10));

// 4. 뒤집기
al = A.makeAlignment(S.LINE); const rv = A.makeAlignment(A.reversePts(S.LINE));
near('뒤집어도 길이 같음', rv.length, al.length); p = A.project(al, 201301, 451384); let q = A.project(rv, 201301, 451384);
near('뒤집으면 측점 = 길이 − 측점', q.sta, al.length - p.sta); near('뒤집으면 좌우 반대', q.off, -p.off);
near('가상 노선 길이 240', al.length, 240); chk('접선 이어짐', al.kinks.length === 0, al.kinks);

// 5. 시작 측점, 플러스 측점
al = A.makeAlignment([[0, 0], [95, 0]], 1003); secs = A.stations(al, 20, [1050.5, 2000]);
chk('시점·배수·플러스·종점', secs.list.map(s => A.fmtSta(s.sta)).join(' ') === '1+003 1+020 1+040 1+050.5 1+060 1+080 1+098', secs.list.map(s => A.fmtSta(s.sta)).join(' '));
chk('범위 밖 측점 알림', secs.outOfRange.join() === '2000');
chk('측점 표기', A.fmtSta(0) === '0+000' && A.fmtSta(12345.678) === '12+345.678' && A.fmtSta(999.9999) === '1+000' && A.fmtSta(-12.5) === '-0+012.5');
chk('측점 읽기', A.parseSta('STA. 0+020.50') === 20.5 && A.parseSta('No.1+020') === 1020 && A.parseSta('1,240') === 1240 && isNaN(A.parseSta('EL.70')));

// 6. X·Y 뒤바뀜
al = A.makeAlignment(S.LINE); const holes = B.fromStd(S.STD); chk('가상 시추 자료 오류 0', holes.errors.length === 0, holes.errors);
chk('정상 좌표', !A.checkSwap(al, holes.holes).suspect); chk('뒤바뀜 검출', A.checkSwap(al, holes.holes.map(h => ({ id: h.id, x: h.y, y: h.x }))).suspect);

// 7. 좌표 붙여넣기
chk('쉼표', JSON.stringify(A.ptsFromText('X,Y\n201200.5,451300.25\n201300,451400').pts) === '[[201200.5,451300.25],[201300,451400]]');
chk('탭·천 단위', JSON.stringify(A.ptsFromText('1\t201,200.5\t451,300.25\n2\t201,300\t451,400').pts) === '[[201200.5,451300.25],[201300,451400]]');
chk('CAD LIST 형식', JSON.stringify(A.ptsFromText('at point X=201200.5000 Y=451300.2500 Z=0.0000\nat point X=201300.0 Y=451400.0 Z=0.0').pts) === '[[201200.5,451300.25],[201300,451400]]');

// 8. DXF 읽기: 끊어진 LINE·ARC를 순서·방향 뒤섞어도 이어 붙인다
const g = S.geom, deg = a => a * 180 / Math.PI, a1 = Math.atan2(g.p2[1] - g.c[1], g.p2[0] - g.c[0]), a0 = Math.atan2(g.p1[1] - g.c[1], g.p1[0] - g.c[0]);
const ent = (...v) => v.map(([c, x]) => `${c}\n${x}`).join('\n');
const dxf = e => `0\nSECTION\n2\nENTITIES\n${e.join('\n')}\n0\nENDSEC\n0\nEOF\n`;
const Ln = (a, b) => ent([0, 'LINE'], [8, 'CL'], [10, a[0]], [20, a[1]], [11, b[0]], [21, b[1]]);
let d = A.alignmentFromDXF(dxf([Ln(g.p3, g.p2), ent([0, 'ARC'], [8, 'CL'], [10, g.c[0]], [20, g.c[1]], [40, g.R], [50, deg(a1)], [51, deg(a0)]), Ln([g.E0, g.N0], g.p1), Ln([0, 0], [5, 5])]));
near('LINE+ARC 이어 붙임 길이', d.al.length, 240, 1e-6); chk('이어지지 않은 선 알림', d.warns.some(w => /2개/.test(w)), d.warns); chk('이어 붙인 뒤 접선 연속', d.al.kinks.length === 0, d.al.kinks);
const same = A.project(d.al, 201352, 451398), ref = A.project(al, 201352, 451398);
chk('이어 붙인 선형의 이격 같음', Math.abs(Math.abs(same.off) - Math.abs(ref.off)) < 1e-6);
chk('스플라인 안내', A.alignmentFromDXF(dxf([ent([0, 'SPLINE'], [8, '0'])])).warns.length === 2);
let threw = ''; try { A.decodeDXF(new TextEncoder().encode('AC1032xxxxx')); } catch (e) { threw = e.message; } chk('DWG 안내', /DWG/.test(threw));
const k949 = Buffer.concat([Buffer.from('0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$DWGCODEPAGE\n3\nANSI_949\n0\nENDSEC\n'), Buffer.from([0xC3, 0xF8, 0xBC, 0xB1])]);
chk('CP949 도면 한글', A.decodeDXF(new Uint8Array(k949)).endsWith('측선'));
// 측점 글자 대조
const T = (s, x, y) => ({ s, x, y }), at = s => { const c = A.pointAt(al, s); return [c.x, c.y]; };
chk('측점 글자 일치', A.checkStaTexts(al, [0, 40, 80, 120].map(s => T('0+' + String(s).padStart(3, 0), ...at(s)))).verdict === 'ok');
chk('방향 반대', A.checkStaTexts(al, [0, 40, 80, 120].map(s => T(A.fmtSta(240 - s), ...at(s)))).verdict === 'reversed');
const sh = A.checkStaTexts(al, [0, 40, 80].map(s => T(A.fmtSta(s + 100), ...at(s)))); chk('시작 측점 어긋남', sh.verdict === 'shifted' && Math.abs(sh.shift + 100) < 1e-6, sh);

// 9. 횡단 배치와 DXF
const all = A.stations(al, 20).list, planEl = new Map(S.PLAN.map(([s, e]) => [s * 1000, e]));
const mk = o => X.layout(al, holes.holes, { sections: all, interval: 20, offLimit: 40, ...o });
const L = mk({ planEl }), L2 = mk({}), L3 = mk({ planEl, vex: 2, unit: 1000 });
const find = (l, id) => { for (const s of l.sections) for (const i of s.items) if (i.row.id === id) return { s, i }; };
for (const id of ['NB-1', 'NB-4']) {
  const { s, i } = find(L, id), ins = s.ents.find(e => e.t === 'insert' && e.name === 'BH_' + id), f3 = find(L3, id), in3 = f3.s.ents.find(e => e.t === 'insert' && e.name === 'BH_' + id);
  near(id + ' 머리 높이 = 지반고 − 계획고', ins.y, i.row.hole.el - (62 - 0.015 * s.sta), 1e-9);
  near(id + ' mm·과장 2배', in3.y, ins.y * 2000, 1e-6); near(id + ' 가로는 과장 없음', in3.x, ins.x * 1000, 1e-6);
  const f2 = find(L2, id); chk(id + ' 계획고 없으면 기준 EL', f2.s.refKind === 'base' && f2.s.ents.some(e => e.l === 'BX-ELLINE'));
  near(id + ' 기준 EL에서 높이', f2.s.ents.find(e => e.t === 'insert' && e.name === 'BH_' + id).y, i.row.hole.el - f2.s.ref, 1e-9);
}
chk('계획고 횡단에도 EL 눈금', L.sections.every(s => s.ents.filter(e => e.l === 'BX-EL' && e.t === 'text').length >= 2));
chk('이격 초과 공 제외 사유', L.rows.find(r => r.id === 'NB-7').reason?.includes('중심선에서'), L.rows.find(r => r.id === 'NB-7'));
chk('모든 공이 결과표에 있음', holes.holes.every(h => X.resultCSV(L).includes(h.id)));
const out = path.join(__dirname, '..', 'sample', 'out'); fs.mkdirSync(out, { recursive: true });
const w = (n, s) => fs.writeFileSync(path.join(out, n), s);
w('횡단_계획고기준.dxf', X.sectionsDXF(L)); w('횡단_기준EL.dxf', X.sectionsDXF(L2)); w('횡단_mm_수직2배.dxf', X.sectionsDXF(L3)); w('평면확인.dxf', X.planDXF(al, L, all)); w('투영결과.csv', X.resultCSV(L));
chk('DXF는 ASCII만', !/[^\x00-\x7f]/.test(X.sectionsDXF(L)));
console.log(X.resultCSV(L));
console.log(`${ok} 통과, ${bad} 실패`); process.exit(bad ? 1 : 0);
