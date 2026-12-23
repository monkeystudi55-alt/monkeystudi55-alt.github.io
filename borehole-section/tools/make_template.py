# DXF R2000 틀(빈 도면 + 고정 레이어·문자 스타일·선종류)과 ISO 해치 패턴 정의를 JS로 내보낸다.
# 실행: python3 tools/make_template.py  (ezdxf 1.4, MIT)  → js/dxf_template.js
import ezdxf, json, os
from ezdxf.tools import pattern
CATS = [('FILL',33),('ALLU',51),('COLL',43),('RS',41),('WR',31),('SR',141),('MR',151),('HR',161),('ETC',8)]
LAYERS = [('BH-COL',7),('BH-TEXT',7),('BH-DEPTH',8),('BH-NVAL',1),('BH-GWL',5),('BH-INTERP',8),('BH-GROUND',3),('BH-PLAN',7),('BH-PLAN-TXT',7),('BH-ALIGN',6),('BH-OFFSET',8),('BH-FAR',8),
  # 횡단 투영: 기준점, EL 눈금, 기준 EL 수평선, 제목, 투영 주기, 측점·횡단선(평면)
  ('BX-BASE',1),('BX-EL',8),('BX-ELLINE',4),('BX-TITLE',7),('BX-NOTE',30),('BX-STA',8),('BX-SECT',9),('BX-PROJ',30)]
d = ezdxf.new('R2000', setup=False)
d.linetypes.add('DASHED', pattern=[0.75, 0.5, -0.25], description='Dashed __ __ __')
for n, c in LAYERS: d.layers.add(n, color=c, linetype='DASHED' if n in ('BH-INTERP','BH-FAR','BX-PROJ') else 'Continuous')
for k, c in CATS:
    d.layers.add('BH-FILL-' + k, color=c)
    d.layers.add('BH-HATCH-' + k, color=7, lineweight=9)   # 실제 주상도처럼 검정 가는 선. 색은 도면층에서 바꾼다
d.styles.add('BH_KOR', font='malgun.ttf')
d.header['$INSUNITS'] = 6
import io
s = io.StringIO(); d.write(s); txt = s.getvalue()
PATS = ['ANSI31','ANSI32','ANSI33','ANSI34','ANSI37','ANSI38','AR-SAND','AR-CONC','CLAY','DASH','DOTS','EARTH','GRAVEL','SACNCR','BRSTONE','HONEY','SWAMP','LINE','CROSS','NET','SQUARE','ESCHER']
pats = {p: [[l[0], list(l[1]), list(l[2]), list(l[3])] for l in pattern.ISO_PATTERN[p]] for p in PATS}
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','js','dxf_template.js'),'w',encoding='utf-8').write(
 '// 자동 생성: tools/make_template.py (ezdxf ' + ezdxf.__version__ + ', MIT). 손으로 고치지 말 것.\n'
 '// DXF R2000 빈 도면 틀 + acadiso.pat 계열 ISO 해치 패턴 정의(각도, 기준점, 오프셋, 대시)\n'
 '(function (root) {\n  const T = ' + json.dumps(txt) + ';\n  const P = ' + json.dumps(pats, separators=(',',':')) + ';\n'
 "  const api = { TEMPLATE: T, PATTERNS: P };\n  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BH_DXF = api;\n})(this);\n")
print(len(txt), 'template chars;', len(json.dumps(pats)), 'pattern chars')
