// 붙이기 연습용 가상 횡단도 두 장(0+060, 0+140)을 sample/out에 만든다. 실제 횡단도 대신 쓴다. 실행: node tools/practice_section.js
const fs = require('fs'), path = require('path'), B = require('../js/borehole.js');
const E = [], put = (x0, y0, sta, fh, g) => {                                // y0 = 그 횡단에서 EL.0이 놓일 도면 y
  const X = x => x0 + x, Y = el => y0 + el, L = (l, a, b) => E.push({ t: 'line', l, x1: X(a[0]), y1: Y(a[1]), x2: X(b[0]), y2: Y(b[1]) });
  E.push({ t: 'poly', l: 'BH-GROUND', closed: false, pts: g.map(p => [X(p[0]), Y(p[1])]) });
  L('BH-COL', [0, fh - 12], [0, fh + 14]); L('BH-COL', [-6, fh], [6, fh]);     // 중심선, 계획 노면
  L('BH-COL', [-6, fh], [-6 - 8, fh + 8]); L('BH-COL', [6, fh], [6 + 6, fh - 4]);
  E.push({ t: 'text', l: 'BH-TEXT', x: X(1), y: Y(fh) + 0.4, h: 0.5, s: `F.H ${fh.toFixed(2)}`, ha: 0, va: 1 }, { t: 'text', l: 'BX-TITLE', x: X(0), y: Y(fh - 14), h: 0.8, s: `가상 횡단 STA.${sta}`, ha: 1, va: 3 });
};
put(500, 200, '0+060', 61.10, [[-30, 72], [-12.2, 66], [0, 62.5], [15, 58], [30, 55]]);
put(600, 170, '0+140', 59.90, [[-30, 73], [-2.4, 64.2], [0, 63.5], [20, 58], [39.6, 53.6], [50, 51]]);
const out = path.join(__dirname, '..', 'sample', 'out'); fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '연습용_가상횡단도.dxf'), B.dxfDoc([], [], E, [465, 210, 655, 290], 1));
