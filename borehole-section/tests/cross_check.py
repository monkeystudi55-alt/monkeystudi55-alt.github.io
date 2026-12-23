# 다른 방법으로 다시 계산해 대조한다: ezdxf로 임의 선형 DXF를 만들고, 중심선을 1cm로 잘게 나눠 최단거리를 찾은 값과 js/align.js 결과를 비교.
# 이어서 표본 DXF 4개를 ezdxf 검사(audit)에 넣고, 블록 안 시추 심볼의 실제 EL을 도면에서 거꾸로 읽어 확인한다.
# 실행: node tests/test.js && python3 tests/cross_check.py   (pip install ezdxf numpy)
import json, math, os, random, subprocess, sys, tempfile
import ezdxf, numpy as np
from ezdxf.math import bulge_to_arc
HERE = os.path.dirname(os.path.abspath(__file__)); random.seed(7)
JS = '''const A=require(process.argv[1]),fs=require('fs');const j=JSON.parse(fs.readFileSync(process.argv[2]));
const r=j.map(c=>{const d=A.alignmentFromDXF(A.decodeDXF(new Uint8Array(fs.readFileSync(c.dxf))));return {len:d.al.length,p:c.pts.map(q=>{const a=A.project(d.al,q[0],q[1]);return [a.sta,a.off]})}});console.log(JSON.stringify(r))'''
def dense(v, ds=0.01):
    P = []
    for (x0, y0, b), (x1, y1, _) in zip(v, v[1:]):
        if abs(b) < 1e-12:
            n = max(2, int(math.hypot(x1-x0, y1-y0)/ds)); t = np.linspace(0, 1, n); P.append(np.c_[x0+(x1-x0)*t, y0+(y1-y0)*t])
        else:
            c, a, e, r = bulge_to_arc((x0, y0), (x1, y1), b)
            if e < a: e += 2*math.pi
            n = max(2, int(r*(e-a)/ds)); t = np.linspace(a, e, n); q = np.c_[c.x+r*np.cos(t), c.y+r*np.sin(t)]
            P.append(q if b > 0 else q[::-1])
    P = np.vstack(P); d = np.hypot(*np.diff(P, axis=0).T); return P, np.r_[0, np.cumsum(d)]
cases, ref = [], []; tmp = tempfile.mkdtemp()
for k in range(12):
    x, y, a, v = 200000+random.uniform(0, 5000), 450000+random.uniform(0, 5000), random.uniform(0, 6.28), []
    for i in range(6):
        v.append((x, y, random.choice([0, 0, random.uniform(-.35, .35)]))); a += random.uniform(-.6, .6); L = random.uniform(25, 90); x += L*math.cos(a); y += L*math.sin(a)
    v.append((x, y, 0)); doc = ezdxf.new(random.choice(['R2000', 'R2010', 'R2018'])); doc.modelspace().add_lwpolyline(v, format='xyb'); f = f'{tmp}/{k}.dxf'; doc.saveas(f)
    P, S = dense(v); pts, rr = [], []
    for _ in range(40):
        i = random.randrange(len(P)); q = P[i]+np.array([random.uniform(-35, 35), random.uniform(-35, 35)]); D = np.hypot(*(P-q).T); j = int(D.argmin())
        if j in (0, len(P)-1): continue
        t = P[min(j+1, len(P)-1)]-P[j-1]; side = (q[0]-P[j][0])*t[1]-(q[1]-P[j][1])*t[0]; pts.append(q.tolist()); rr.append((S[j], math.copysign(D[j], side)))
    cases.append({'dxf': f, 'pts': pts}); ref.append((S[-1], rr))
json.dump(cases, open(tmp+'/c.json', 'w'))
out = json.loads(subprocess.check_output(['node', '-e', JS, os.path.join(HERE, '..', 'js', 'align.js'), tmp+'/c.json']))
n = bad = 0; ms = mo = 0
for (L, rr), o in zip(ref, out):
    if abs(L-o['len']) > .01: bad += 1; print('길이', L, o['len'])
    for (s, d), (s2, d2) in zip(rr, o['p']):
        n += 1; es, ed = abs(s-s2), abs(d-d2)
        if es > .03 or ed > .01: bad += 1; print('불일치', s, s2, d, d2)
        else: ms, mo = max(ms, es), max(mo, ed)
print(f'임의 선형 12개, 점 {n}개 대조: 불일치 {bad}, 최대 차이 측점 {ms*1000:.1f}mm, 이격 {mo*1000:.1f}mm')
# 뒤집힌(돌출 -Z) 폴리선과 호: 실제 좌표로 읽는지
doc = ezdxf.new('R2010'); m = doc.modelspace(); v = [(-10, 0, .3), (-60, 20, 0), (-90, 70, 0)]
m.add_lwpolyline(v, format='xyb', dxfattribs={'extrusion': (0, 0, -1)}); m.add_arc((-500, 0), 50, 30, 200, dxfattribs={'extrusion': (0, 0, -1)}); doc.saveas(tmp+'/m.dxf')
got = json.loads(subprocess.check_output(['node', '-e', "const A=require(process.argv[1]);const d=A.readDXF(require('fs').readFileSync(process.argv[2],'latin1'));console.log(JSON.stringify(d.paths.map(p=>{const a=A.makeAlignment(p.pts);return [a.segs[0].x0,a.segs[0].y0,a.segs[0].cx,a.segs[0].cy,a.length]})))", os.path.join(HERE, '..', 'js', 'align.js'), tmp+'/m.dxf']))
for g, e in zip(got, m):
    if e.dxftype() == 'LWPOLYLINE': c, *_ = bulge_to_arc((-10, 0), (-60, 20), .3); w = e.ocs().to_wcs((c.x, c.y, 0)); s = e.ocs().to_wcs((-10, 0, 0))
    else: w = e.ocs().to_wcs((-500, 0, 0)); s = e.start_point
    err = math.dist(g[:2], (s.x, s.y))+math.dist(g[2:4], (w.x, w.y)); bad += err > 1e-6; print(f'뒤집힌 {e.dxftype()}: 시작점·중심 차이 {err:.1e}')
# 표본 DXF
O = os.path.join(HERE, '..', 'sample', 'out'); EL = {'NB-1': 66.4, 'NB-2': 58.9, 'NB-3': 64.75, 'NB-4': 53.2, 'NB-5': 61.1, 'NB-6': 55.6}
for f, V, U in [('횡단_계획고기준.dxf', 1, 1), ('횡단_기준EL.dxf', 1, 1), ('횡단_mm_수직2배.dxf', 2, 1000), ('평면확인.dxf', 1, 1)]:
    d = ezdxf.readfile(os.path.join(O, f)); a = d.audit(); e = len(a.errors)+len(a.fixes); bad += e; m = 0
    for ins in d.modelspace().query('INSERT'):
        if not ins.dxf.name.startswith('BX_'): continue
        b = d.blocks[ins.dxf.name]; tick = [t for t in b.query('TEXT[layer=="BX-EL"]')]
        z = {round(float(t.dxf.text.replace('EL.(-)', '-').replace('EL.', '')), 3): t.dxf.align_point.y for t in tick}; e0, y0 = min(z.items())
        for h in b.query('INSERT'):
            el = e0+(h.dxf.insert.y-y0)/V/U; m += 1
            if abs(el-EL[h.dxf.name[3:]]) > 1e-5: bad += 1; print('EL 불일치', f, h.dxf.name, el)
    print(f'{f}: 검사 오류 {e}, 눈금으로 다시 읽은 시추공 지반고 {m}개 일치')
sys.exit(1 if bad else 0)
