// 시추자료 표(엑셀 시트, CSV, 붙여넣은 글자)를 시추공 목록으로 바꾼다. 브라우저·Node 공용.
//
// 칸 순서와 시트 이름은 자유다. 머리글로 칸을 알아보고, 한 표에 시추공·지층·N값이 섞여 있어도 읽는다.
// 이상한 값은 고치지 않는다. issues에 '검토 필요'로 적기만 하고, 그릴 수 없는 공만 bad로 표시한다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const B = node ? require('./borehole.js') : root.BH, A = node ? require('./align.js') : root.BXAlign;

  // 머리글 → 칸. 위에서부터 먼저 맞는 것을 쓴다
  const HEAD = [
    ['id', /공번|시추공|공명|hole|^bh/i],
    ['y', /북|north|세로|^n좌표|^\(?n\)?$/i], ['x', /동(?!수)|east|가로|^e좌표|^\(?e\)?$/i],
    ['uscs', /통일|분류기호|uscs/i],
    ['blows', /타격/], ['pen', /관입량|관입깊이|관입\(/],
    ['n', /^n$|n\s*[값치]|^n\s*\(|spt|표준관입/i],
    ['td', /굴진|시추심도|총심도|시추깊이|굴착깊이|^t\.?d/i],
    ['gwl', /지하수|수위|gwl/i],
    ['thk', /두께|층후/], ['top', /상단|시작|상부|from/i], ['bot', /하단|종료|하부|^to$/i],
    ['name', /지층|토질|토층|명칭|층명|layer|stratum/i],
    ['d', /시험심도|시험깊이/], ['depth', /심도|깊이|depth/i],
    ['fh', /계획고|f\.?h|시공기면/i], ['sta', /측점|sta|no\./i],
    ['el', /지반고|표고|지표|^z$|^\(?el|elev/i],
    ['x', /^x|x좌표/i], ['y', /^y|y좌표/i],
    ['desc', /비고|기재|설명|색|note/i],
  ];
  const field = c => { const s = String(c).trim(); if (!s || /^[-+]?[\d.,\/+]+$/.test(s)) return null; const h = HEAD.find(([, re]) => re.test(s)); return h ? h[0] : null; };
  const num = v => { const s = String(v ?? '').replace(/,/g, '').replace(/^(GL|EL|DL)\.?\s*(?=[-+(]?\d)/i, '').replace(/^\(-\)\s*/, '-').replace(/\s*m$/i, '').trim(); return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN; };
  const blank = v => v == null || String(v).trim() === '';

  // 글자 → 줄·칸. 탭이 있으면 탭, 없으면 쉼표, 쉼표도 없으면 두 칸 이상 띄어쓰기
  function cells(text) {
    return String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).filter(l => !/^\s*#(?!BHSTD)/.test(l)).map(l => {
      if (l.includes('\t')) return l.split('\t');
      if (!l.includes(',')) return l.trim().split(/\s{2,}/);
      const out = []; let q = false, c = '';
      for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"') { if (q && l[i + 1] === '"') { c += '"'; i++; } else q = !q; } else if (ch === ',' && !q) { out.push(c); c = ''; } else c += ch; }
      return [...out, c];
    }).map(r => r.map(v => String(v).trim()));
  }
  // 줄 목록 → 표 목록. 머리글로 보이는 줄(아는 칸 이름이 둘 이상)이 나올 때마다 새 표가 시작된다
  function tables(rows, where) {
    const out = []; let cur = null;
    rows.forEach((r, i) => {
      if (!r || r.every(blank)) return;
      const f = r.map(field), known = new Set(f.filter(Boolean));
      if (known.size >= 2 && !r.some(c => isFinite(num(c)))) { cur = { where, map: f, head: r, rows: [] }; out.push(cur); return; }
      if (cur) cur.rows.push({ line: i + 1, r });
    });
    return out;
  }

  // sheets: [{ name, rows: [[칸, ...], ...] }]
  function read(sheets) {
    const std = sheets.find(s => s.rows.some(r => /^#BHSTD/.test(r && r[0] || '')));
    const holes = new Map(), issues = [], plan = [], unread = [];
    const say = (id, level, msg) => issues.push({ id, level, msg });
    const get = id => { if (!holes.has(id)) holes.set(id, { id, x: NaN, y: NaN, el: NaN, gwl: null, td: NaN, layers: [], spt: [], seen: 0 }); return holes.get(id); };
    if (std) {
      const r = B.fromStd(std.rows.map(x => x.join(',')).join('\n'));
      for (const h of r.holes) holes.set(h.id, { id: h.id, x: h.x, y: h.y, el: h.el, gwl: h.gwl, td: h.td, seen: 1, spt: h.spt, layers: h.layers.map(L => ({ top: L.top, bot: L.bot, name: L.name, uscs: L.uscs, desc: L.desc })) });
    }
    for (const sh of sheets) {
      if (sh === std) continue;
      const T = tables(sh.rows, sh.name); if (!T.length && sh.rows.some(r => r && !r.every(blank)) && !/요령|읽어|안내/.test(sh.name || '')) unread.push(sh.name);
      for (const t of T) {
        const at = {}; t.map.forEach((k, i) => { if (k && !(k in at)) at[k] = i; });
        if ('fh' in at && 'sta' in at && !('id' in at)) { for (const { r } of t.rows) { const s = A.parseSta(r[at.sta]), v = num(r[at.fh]); if (isFinite(s) && isFinite(v)) plan.push([s, v]); } continue; }
        if (!('id' in at)) { unread.push(t.where); continue; }
        if (t.head.some(c => /위도|경도/.test(c)) && !('x' in at)) say('', 'warn', '좌표가 위도·경도입니다. 좌표 정리 도구에서 TM 좌표로 바꿔 넣어 주세요');
        // 이름이 '심도'뿐인 칸: 지층 표면 하단심도, N값 표면 시험심도로 본다
        if ('depth' in at) { if ('name' in at && !('bot' in at)) at.bot = at.depth; else if (('n' in at || 'blows' in at) && !('d' in at)) at.d = at.depth; else if (!('name' in at) && !('td' in at)) at.td = at.depth; }
        let id = ''; const v = (r, k) => k in at ? r[at[k]] ?? '' : '';
        for (const { r, line } of t.rows) {
          if (!blank(r[at.id])) id = String(r[at.id]).trim();                  // 병합된 칸은 비어 있으므로 위 공번을 이어 쓴다
          if (!id) continue;
          const h = get(id), loc = `${t.where ? t.where + ' ' : ''}${line}줄`;
          if ((!blank(v(r, 'x')) || !blank(v(r, 'y')) || !blank(v(r, 'el'))) && !blank(r[at.id])) {
            if (h.seen++) say(id, 'warn', `공번이 두 번 나옵니다(${loc}). 처음 것을 씁니다`);
            else {
              for (const k of ['x', 'y', 'el', 'td']) { h[k] = num(v(r, k)); if (!blank(v(r, k)) && !isFinite(h[k])) say(id, 'warn', `${{ x: '동(X)', y: '북(Y)', el: '지반고', td: '굴진심도' }[k]} "${v(r, k)}"를 숫자로 읽지 못했습니다(${loc})`); }
              const g = String(v(r, 'gwl')).trim(); if (g && !/^(-|없음|무|건공|n\/?a)$/i.test(g)) { h.gwl = Math.abs(num(g)); if (!isFinite(h.gwl)) { say(id, 'warn', `지하수위 "${g}"를 읽지 못했습니다(${loc})`); h.gwl = null; } }
            }
          }
          if (!blank(v(r, 'name')) && ('bot' in at || 'thk' in at)) {
            const last = h.layers.length ? h.layers[h.layers.length - 1].bot : 0, top = 'top' in at && !blank(v(r, 'top')) ? num(v(r, 'top')) : last;
            const bot = 'bot' in at ? num(v(r, 'bot')) : top + num(v(r, 'thk'));
            h.layers.push({ top, bot, name: String(v(r, 'name')).trim(), uscs: String(v(r, 'uscs')).trim(), desc: String(v(r, 'desc')).trim(), loc });
          }
          if ('d' in at && !blank(v(r, 'd')) && (!blank(v(r, 'n')) || !blank(v(r, 'blows')))) {
            const d = num(v(r, 'd')), raw = blank(v(r, 'n')) ? (!blank(v(r, 'pen')) && num(v(r, 'pen')) !== 30 ? `${v(r, 'blows')}/${v(r, 'pen')}` : v(r, 'blows')) : v(r, 'n'), N = B.parseN(raw);
            if (!isFinite(d)) say(id, 'warn', `N값의 심도 "${v(r, 'd')}"를 읽지 못했습니다(${loc})`);
            else if (!N) say(id, 'warn', `심도 ${d}m의 N값 "${raw}"를 읽지 못했습니다(${loc}). 15 또는 50/10처럼 적어 주세요`);
            else h.spt.push({ d, ...N });
          }
        }
      }
    }
    const list = [...holes.values()];
    for (const h of list) {
      for (const L of h.layers) L.cat = B.classify(L.name);
      if (!isFinite(h.td) && h.layers.length) { h.td = Math.max(...h.layers.map(L => L.bot).filter(isFinite)); if (isFinite(h.td)) h.tdFromLayers = true; }
    }
    for (const rule of RULES) for (const h of list) rule(h, (level, msg) => { say(h.id, level, msg); if (level === 'bad') h.bad = h.bad || msg; }, list);
    return { holes: list, issues, plan, unread };
  }

  // 검토 규칙. 하나를 더하려면 (시추공, 알림, 전체) 함수를 이 목록에 넣는다.
  // 'bad'는 그릴 수 없는 공, 'warn'은 그리되 확인이 필요한 값
  const order = ['FILL', 'ALLU', 'COLL', 'RS', 'WR', 'SR', 'MR', 'HR'];
  const med = a => { const s = a.filter(isFinite).sort((p, q) => p - q); return s.length ? s[s.length >> 1] : NaN; };
  const RULES = [
    (h, say) => { if (!isFinite(h.x) || !isFinite(h.y)) say('bad', '좌표가 없어 횡단에 놓을 수 없습니다'); },
    (h, say) => { if (!isFinite(h.el)) say('bad', '지반고(EL)가 없습니다'); },
    (h, say) => { if (!h.layers.length) say('bad', '지층이 하나도 없습니다'); },
    (h, say) => { for (const L of h.layers) if (!isFinite(L.bot) || !isFinite(L.top)) return say('bad', `지층 "${L.name}"의 심도를 읽지 못했습니다${L.loc ? `(${L.loc})` : ''}`); },
    (h, say) => { for (const L of h.layers) if (L.bot <= L.top) return say('bad', `지층 "${L.name}"의 심도가 거꾸로입니다(${L.top}m 아래에 ${L.bot}m)`); },
    (h, say) => { h.layers.forEach((L, i) => { const p = h.layers[i - 1]; if (p && isFinite(p.bot) && isFinite(L.top) && Math.abs(p.bot - L.top) > 1e-6) say('warn', `${p.bot}m와 ${L.top}m 사이 지층이 ${L.top > p.bot ? '비어 있습니다' : '겹칩니다'}`); }); },
    (h, say) => { const b = h.layers.length ? h.layers[h.layers.length - 1].bot : NaN; if (!h.tdFromLayers && isFinite(h.td) && isFinite(b) && Math.abs(b - h.td) > 1e-6) say('warn', `마지막 지층 하단(${b}m)과 굴진심도(${h.td}m)가 다릅니다`); },
    (h, say) => { for (const L of h.layers) if (L.cat.key === 'ETC') say('warn', `지층명 "${L.name}"을 분류하지 못해 X 무늬로 그립니다`); },
    (h, say) => { for (let i = 1; i < h.layers.length; i++) if (order.indexOf(h.layers[i - 1].cat.key) >= 4 && order.indexOf(h.layers[i].cat.key) < 4 && h.layers[i].cat.key !== 'ETC') say('warn', `${h.layers[i].top}m에서 암 아래에 흙층(${h.layers[i].name})이 나옵니다. 협재층이면 그대로 두세요`); },
    (h, say) => { for (const s of h.spt) { const L = h.layers.find(q => s.d >= q.top && s.d < q.bot); if (L && s.blows >= 50 && (/^(CL|CH)/i.test(L.uscs) || (!L.uscs && L.cat.key === 'ALLU' && /점토$|점토층$/.test(L.name)))) say('warn', `${s.d}m 점토층인데 N값이 ${s.text}입니다`); } },
    (h, say) => { for (const s of h.spt) if (s.blows > 100) say('warn', `${s.d}m의 N값이 ${s.text}입니다. 엑셀이 50/10 같은 값을 날짜 숫자로 바꾼 것일 수 있습니다`); else if (s.blows > 50 && !s.refusal) say('warn', `${s.d}m의 N값 ${s.text}: 50회를 넘으면 보통 50/관입량(cm)으로 적습니다`); },
    (h, say) => { for (const s of h.spt) if (isFinite(h.td) && s.d > h.td) say('warn', `N값 심도 ${s.d}m가 굴진심도 ${h.td}m보다 깊습니다`); },
    (h, say) => { if (h.gwl != null && isFinite(h.td) && h.gwl > h.td) say('warn', `지하수위(${h.gwl}m)가 굴진심도(${h.td}m)보다 깊습니다`); },
    (h, say, all) => { const m = med(all.map(k => k.el)); if (all.length > 2 && Math.abs(h.el - m) > 100) say('warn', `지반고 EL.${h.el}가 다른 공(가운데 값 ${m})과 100m 넘게 다릅니다`); },
    (h, say, all) => { const x = med(all.map(k => k.x)), y = med(all.map(k => k.y)); if (all.length > 2 && Math.hypot(h.x - x, h.y - y) > 20000) say('warn', '다른 공들과 20km 넘게 떨어져 있습니다. 좌표 자릿수를 확인하세요'); },
  ];

  // 계획고 붙여넣기: 한 줄에 측점과 계획고. 머리글이 있으면 그 칸, 없으면 첫 칸과 마지막 숫자 칸
  function readPlan(text) {
    const out = [], bad = [];
    String(text || '').split(/\r?\n/).forEach((l, i) => {
      if (!l.trim() || /^\s*#/.test(l)) return;
      const c = (l.includes('\t') ? l.split('\t') : l.replace(/(\d),(?=\d{3}\b)/g, '$1').split(/[,\s]+/)).map(s => s.trim()).filter(Boolean);
      const s = A.parseSta(/^(sta|no)\.?$/i.test(c[0]) ? c[1] : c[0]), v = num(c[c.length - 1]);
      if (c.length > 1 && isFinite(s) && isFinite(v)) out.push([s, v]); else if (out.length) bad.push(i + 1);
    });
    return { rows: out, bad };
  }
  function decodeText(bytes) { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\ufeff/, ''); } catch (e) { return new TextDecoder('euc-kr').decode(bytes); } }

  // 표준 양식. fill에 시추공 목록을 주면 그 값으로 채운다
  function template(holes = [], plan = []) {
    const n = v => v == null || !isFinite(v) ? '' : String(v);
    return [
      { name: '시추공', widths: [12, 16, 16, 12, 14, 12], rows: [['공번', '도면 X(동)', '도면 Y(북)', '지반고 EL', '지하수위(GL-m)', '굴진심도(m)'], ...holes.map(h => [h.id, h.x.toFixed(3), h.y.toFixed(3), n(h.el), n(h.gwl), n(h.td)])] },
      { name: '지층', widths: [12, 14, 18, 12, 30], rows: [['공번', '하단심도(m)', '지층명', '통일분류', '비고'], ...holes.flatMap(h => h.layers.map(L => [h.id, n(L.bot), L.name, L.uscs || '', L.desc || '']))] },
      { name: 'N값', widths: [12, 14, 12], rows: [['공번', '시험심도(m)', 'N값'], ...holes.flatMap(h => h.spt.map(s => [h.id, n(s.d), s.text]))] },
      { name: '계획고', widths: [14, 14], rows: [['측점', '계획고 EL'], ...plan.map(p => [A.fmtSta(p[0]), p[1].toFixed(3)])] },
      { name: '작성요령', widths: [96], rows: [['작성요령'], ['시추공: 한 공에 한 줄. 좌표는 CAD 도면의 X(동쪽 값), Y(북쪽 값)입니다. 측량 성과표의 X(북), Y(동)를 넣어도 측선과 견주어 알려 드립니다.'], ['지층: 위에서 아래 순서로, 그 지층이 끝나는 심도를 적습니다. 공번은 첫 줄에만 적고 아래를 비워도 됩니다.'], ['N값: 15 또는 50/10(50회에 10cm 관입)처럼 적습니다. 엑셀이 50/10을 날짜로 바꾸지 않도록 이 양식의 칸은 모두 텍스트로 되어 있습니다.'], ['계획고: 넣지 않아도 됩니다. 넣은 횡단은 계획고 점이 붙이는 기준점이 됩니다.'], ['굴진심도를 비우면 마지막 지층의 하단심도를 씁니다. 지하수위가 없으면 비워 둡니다.']] },
    ];
  }
  const api = { read, cells, tables, readPlan, decodeText, template, RULES };
  if (node) module.exports = api; else root.BXInput = api;
})(this);
