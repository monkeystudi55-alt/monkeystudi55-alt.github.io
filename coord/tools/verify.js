// 엔진을 proj4와 대조한다. 실행: NODE_PATH=<proj4가 설치된 node_modules> node coord/tools/verify.js
// 결과를 coord/data/verify.json 으로 저장하고, 페이지가 그 표를 그대로 보여 준다.
const path = require('path'), fs = require('fs');
const C = require('../js/coord.js');
const proj4 = require('proj4');

const B = '+towgs84=' + C.TOWGS84_BESSEL.join(',');
const DEF = {
  '5185': '+proj=tmerc +lat_0=38 +lon_0=125 +k=1 +x_0=200000 +y_0=600000 +ellps=GRS80 +units=m',
  '5186': '+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=600000 +ellps=GRS80 +units=m',
  '5187': '+proj=tmerc +lat_0=38 +lon_0=129 +k=1 +x_0=200000 +y_0=600000 +ellps=GRS80 +units=m',
  '5188': '+proj=tmerc +lat_0=38 +lon_0=131 +k=1 +x_0=200000 +y_0=600000 +ellps=GRS80 +units=m',
  '5180': '+proj=tmerc +lat_0=38 +lon_0=125 +k=1 +x_0=200000 +y_0=500000 +ellps=GRS80 +units=m',
  '5181': '+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=500000 +ellps=GRS80 +units=m',
  '5182': '+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=550000 +ellps=GRS80 +units=m',
  '5183': '+proj=tmerc +lat_0=38 +lon_0=129 +k=1 +x_0=200000 +y_0=500000 +ellps=GRS80 +units=m',
  '5184': '+proj=tmerc +lat_0=38 +lon_0=131 +k=1 +x_0=200000 +y_0=500000 +ellps=GRS80 +units=m',
  '5173': '+proj=tmerc +lat_0=38 +lon_0=125.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m ' + B,
  '5174': '+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m ' + B,
  '5175': '+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=550000 +ellps=bessel +units=m ' + B,
  '5176': '+proj=tmerc +lat_0=38 +lon_0=129.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m ' + B,
  '5177': '+proj=tmerc +lat_0=38 +lon_0=131.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m ' + B,
  '5179': '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m',
  '32652': '+proj=utm +zone=52 +ellps=WGS84 +units=m',
  '32651': '+proj=utm +zone=51 +ellps=WGS84 +units=m'
};
const WGS = '+proj=longlat +ellps=GRS80 +towgs84=0,0,0 +no_defs';

// 시험 지점: 전국에 흩어진 공개 지명 대표 위치(소수 둘째 자리 수준, 정밀 측량점 아님)
const PTS = [
  ['서울 시청 부근', 37.5663, 126.9779], ['인천 백령도', 37.9700, 124.6700], ['강릉', 37.7519, 128.8761],
  ['대전', 36.3504, 127.3845], ['계룡 두마면', 36.2737, 127.2500], ['포항 호미곶', 36.0767, 129.5670],
  ['광주', 35.1595, 126.8526], ['부산', 35.1796, 129.0756], ['목포', 34.8118, 126.3922],
  ['제주', 33.4996, 126.5312], ['서귀포 마라도', 33.1170, 126.2670], ['울릉도', 37.4844, 130.9057], ['독도', 37.2411, 131.8648]
];

const rows = [];
let worstFwd = 0, worstInv = 0, worstRound = 0;
for (const [name, lat, lon] of PTS) {
  for (const id of Object.keys(DEF)) {
    const pr = proj4(WGS, DEF[id], [lon, lat]); // [E, N]
    const me = C.fromGeo(id, lat, lon);
    const dF = Math.hypot(me.E - pr[0], me.N - pr[1]);
    const back = C.toGeo(id, pr[1], pr[0]);
    const pb = proj4(DEF[id], WGS, pr);
    const dI = C.dist(back.lat, back.lon, pb[1], pb[0]);
    const rt = C.toGeo(id, me.N, me.E);
    const dR = C.dist(rt.lat, rt.lon, lat, lon);
    worstFwd = Math.max(worstFwd, dF); worstInv = Math.max(worstInv, dI); worstRound = Math.max(worstRound, dR);
    rows.push({ name, id, lat, lon, N: +me.N.toFixed(4), E: +me.E.toFixed(4), pN: +pr[1].toFixed(4), pE: +pr[0].toFixed(4), dF, dI, dR });
  }
}
// 각 좌표계 최대 오차
const byId = {};
for (const r of rows) {
  const b = byId[r.id] || (byId[r.id] = { fwd: 0, inv: 0, rt: 0, n: 0 });
  b.fwd = Math.max(b.fwd, r.dF); b.inv = Math.max(b.inv, r.dI); b.rt = Math.max(b.rt, r.dR); b.n++;
}
// 대표 표(중부원점 GRS80)
const sample = rows.filter(r => r.id === '5186').map(r => ({ name: r.name, lat: r.lat, lon: r.lon, N: r.N, E: r.E, pN: r.pN, pE: r.pE, d: r.dF }));
// 같은 숫자를 Bessel 옛 좌표로 읽으면 얼마나 어긋나나 (착오 크기 안내용)
const shift = PTS.map(([name, lat, lon]) => {
  const g = C.fromGeo('5186', lat, lon);
  const asOld = C.toGeo('5174', g.N - 100000, g.E); // 가산값 차이를 맞춰 Bessel로 읽음
  const as2002 = C.toGeo('5181', g.N, g.E);
  return { name, besselShift: C.dist(lat, lon, asOld.lat, asOld.lon), addShift: C.dist(lat, lon, as2002.lat, as2002.lon) };
});
const out = { made: new Date().toISOString().slice(0, 10), proj4: proj4.version, points: PTS.length, worst: { fwd: worstFwd, inv: worstInv, rt: worstRound }, byId, sample, shift };
fs.mkdirSync(path.join(__dirname, '../data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../data/verify.json'), JSON.stringify(out));
console.log('proj4', proj4.version, 'points', PTS.length, 'crs', Object.keys(DEF).length);
console.log('worst fwd (m)', worstFwd.toExponential(2), 'inv (m)', worstInv.toExponential(2), 'roundtrip (m)', worstRound.toExponential(2));
for (const [id, b] of Object.entries(byId)) console.log(id.padEnd(6), b.fwd.toExponential(2), b.inv.toExponential(2), b.rt.toExponential(2));
console.log('Bessel/가산 착오 크기(m):', shift.map(s => s.name + ' ' + s.besselShift.toFixed(0) + ' / ' + s.addShift.toFixed(0)).join(', '));

// 도분초 읽기·쓰기 시험
const A = (got, exp, msg) => { if (Math.abs(got - exp) > 1e-9) { console.error('FAIL', msg, got, exp); process.exitCode = 1; } };
const P = s => (C.parseAngle(s) || { deg: NaN }).deg;
const v = 37 + 33 / 60 + 59.12 / 3600;
['37°33′59.12″N', '37°33\'59.12"N', '37 33 59.12', '37-33-59.12', '37도 33분 59.12초', 'N37 33 59.12', '37:33:59.12', '북위 37도 33분 59.12초', 'N 37°33\'59.12"'].forEach(s => A(P(s), v, s));
A(P('37.566422'), 37.566422, 'decimal'); A(P('126°58.5′E'), 126 + 58.5 / 60, 'dm');
if (C.parseAngle('37 61 00') !== null) { console.error('FAIL 61분 허용'); process.exitCode = 1; }
const f = C.fmtDMS(37.99999999, 'lat', { dec: 2 });
if (f !== '38°00′00.00″N') { console.error('FAIL carry', f); process.exitCode = 1; }
if (C.fmtDMS(v, 'lat', { style: 'kor' }) !== '북위 37도 33분 59.12초') { console.error('FAIL kor', C.fmtDMS(v, 'lat', { style: 'kor' })); process.exitCode = 1; }
if (C.fmtDMS(v, 'lat', { style: 'hyphen' }) !== '37-33-59.12') { console.error('FAIL hyphen'); process.exitCode = 1; }
const T = C.parseTable('번호\tX\tY\nBH-1\t412,345.67\t234,567.89\nBH-2\t412,400.00\t234,600.10');
if (T.valCols.join() !== '1,2' || T.nameCol !== 0 || !T.header) { console.error('FAIL table', T); process.exitCode = 1; }
console.log(process.exitCode ? '도분초·표 시험 실패' : '도분초·표 시험 통과');
if (worstFwd > 0.001 || worstInv > 0.001) { console.error('FAIL: 1 mm 초과'); process.exitCode = 1; }
