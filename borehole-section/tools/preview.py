# 표본 DXF를 PNG로 그려 눈으로 확인한다. 실행: python3 tools/preview.py  (pip install ezdxf matplotlib, 나눔고딕)
import os, ezdxf, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from ezdxf.addons.drawing import RenderContext, Frontend
from ezdxf.addons.drawing.matplotlib import MatplotlibBackend
from ezdxf.addons.drawing.properties import LayoutProperties
from ezdxf.addons.drawing.config import Configuration
from ezdxf.fonts import fonts
import re
fonts.build_system_font_cache()
O = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sample', 'out')
for f, w in [('횡단_계획고기준', 16), ('횡단_기준EL', 16), ('평면확인', 14)]:
    d = ezdxf.readfile(f'{O}/{f}.dxf'); d.styles.get('BH_KOR').dxf.font = 'NanumGothic.ttf'; msp = d.modelspace()
    for e in d.entitydb.values():   # AutoCAD는 \\U+XXXX를 한글로 읽는다. 그리기 도구에서는 직접 바꾼다
        if e.dxftype() == 'TEXT': e.dxf.text = re.sub(r'\\U\+([0-9A-F]{4})', lambda m: chr(int(m[1], 16)), e.dxf.text)
    fig = plt.figure(); ax = fig.add_axes([0, 0, 1, 1]); lp = LayoutProperties.from_layout(msp); lp.set_colors('#ffffff')
    Frontend(RenderContext(d), MatplotlibBackend(ax), config=Configuration(lineweight_scaling=.35)).draw_layout(msp, layout_properties=lp)
    x0, x1 = ax.get_xlim(); y0, y1 = ax.get_ylim(); fig.set_size_inches(w, w*(y1-y0)/(x1-x0)); fig.savefig(f'{O}/{f}.png', dpi=150); plt.close(fig)
