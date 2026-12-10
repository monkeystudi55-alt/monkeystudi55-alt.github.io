/* 보고서 양식 자동화 엔진 (HWPX·DOCX). 브라우저 안에서만 동작하며 파일을 서버로 보내지 않는다.
   표시 문법 (양식 안에 그대로 입력)
     {{이름}}              일괄 변수. 문서 어디서나(본문·표·머리말) 같은 값으로 바뀐다
     {{#단면}} … {{/단면}}  반복 블록. 표시만 있는 문단 두 개 사이의 문단·표를 항목 수만큼 복제한다
     표 칸 안의 {{#단면}}    그 표의 행을 항목 수만큼 복제한다 (총괄표용)
     {{번호}}              반복 안에서 1, 2, 3 … 자동 번호
     {{?지진}} … {{/지진}}  조건부 블록. 켜면 남기고 끄면 지운다. {{!지진}}은 반대
   반복 안의 이름은 먼저 그 항목의 값을, 없으면 일괄 변수를 쓴다. {{단면수}}처럼 '블록이름+수'는 항목 수가 자동으로 들어간다 */
(function (G) {
  'use strict';
  const NS = { hp: 'http://www.hancom.co.kr/hwpml/2011/paragraph', w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', w14: 'http://schemas.microsoft.com/office/word/2010/wordml' };
  const MK = /\{\{\s*([#\/?!]?)\s*([^{}#\/?!\s][^{}]*?)\s*\}\}/g;
  const ALONE = /^\{\{\s*([#\/?!])\s*([^{}#\/?!\s][^{}]*?)\s*\}\}$/;
  const XMLDECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';
  const TRUE = /^(y|yes|o|true|1|예|네|있음|적용|on|ㅇ|v|✓|✔)$/i;

  /* ---------------- 형식별 차이 ---------------- */
  const HWPX = {
    kind: 'hwpx', ns: NS.hp, P: 'p', T: 't', TR: 'tr', TC: 'tc', TBL: 'tbl',
    mainParts: n => /^Contents\/section\d+\.xml$/i.test(n),
    sideParts: n => /^Contents\/masterpage\d+\.xml$/i.test(n),
    root: d => d.documentElement,
    /* 구역 정의·단 정의·머리말 같은 조판 부호가 든 문단은 지우지 않고 글자만 비운다 */
    protectedP(p) { for (const r of kids(p, NS.hp, 'run')) for (const c of r.children) { if (c.namespaceURI !== NS.hp) continue; if (c.localName === 'secPr') return true; if (c.localName === 'ctrl' && [...c.children].some(x => STRIP_CTRL.has(x.localName))) return true } return false },
    fixClone(node, st) {
      // 복제본에서는 구역 정의·단 정의·머리말/꼬리말·쪽 번호 부호를 뺀다 (원본에 한 번만 있어야 함)
      for (const e of [...node.getElementsByTagNameNS(NS.hp, 'secPr')]) e.remove();
      for (const e of [...node.getElementsByTagNameNS(NS.hp, 'ctrl')]) if ([...e.children].some(x => STRIP_CTRL.has(x.localName))) e.remove();
      // 표·그림·도형 id를 새로 매긴다 (한글은 개체 id 중복을 싫어한다). id와 instid는 한글처럼 같게 둔다
      const all = [node, ...node.getElementsByTagName('*')];
      for (const e of all) if (e.hasAttribute('zOrder') && /^\d+$/.test(e.getAttribute('id') || '')) { const v = String(++st.id); e.setAttribute('id', v); if (e.hasAttribute('instid')) e.setAttribute('instid', v) }
      const map = {};
      for (const e of all) if (e.localName === 'fieldBegin') { const v = String(++st.id); if (e.hasAttribute('id')) map[e.getAttribute('id')] = v, e.setAttribute('id', v); if (e.hasAttribute('fieldid')) e.setAttribute('fieldid', String(++st.id)) }
      for (const e of all) if (e.localName === 'fieldEnd' && map[e.getAttribute('beginIDRef')]) e.setAttribute('beginIDRef', map[e.getAttribute('beginIDRef')]);
    },
    maxId(docs) { let m = 1000; for (const d of docs) for (const e of d.getElementsByTagName('*')) for (const a of ['id', 'instid']) { const v = e.getAttribute(a); if (v && /^\d{1,10}$/.test(v) && (e.hasAttribute('zOrder') || e.localName === 'fieldBegin')) m = Math.max(m, +v) } return m },
    /* 표 행을 n개로 늘린 뒤 행 주소·행 수·표 높이를 고친다 */
    rowFix(tbl, r, n, h) {
      for (const tr of kids(tbl, NS.hp, 'tr')) for (const tc of kids(tr, NS.hp, 'tc')) { const a = kids(tc, NS.hp, 'cellAddr')[0]; if (!a) continue; const ra = +a.getAttribute('rowAddr'); if (tc.__clone != null) a.setAttribute('rowAddr', String(r + tc.__clone)); else if (ra > r) a.setAttribute('rowAddr', String(ra + n - 1)) }
      tbl.setAttribute('rowCnt', String(+tbl.getAttribute('rowCnt') + n - 1));
      const sz = kids(tbl, NS.hp, 'sz')[0]; if (sz) sz.setAttribute('height', String(Math.max(0, +sz.getAttribute('height') + (n - 1) * h)));
      for (const z of tbl.getElementsByTagNameNS(NS.hp, 'cellzone')) { const s = +z.getAttribute('startRowAddr'), e = +z.getAttribute('endRowAddr'); if (s > r) z.setAttribute('startRowAddr', String(s + n - 1)); if (e >= r) z.setAttribute('endRowAddr', String(Math.max(s > r ? s + n - 1 : s, e + n - 1))) }
    },
    rowCheck(tbl, tr) {
      const r = rowAddrOf(tr); if (r == null) return '행 주소를 읽지 못했습니다';
      for (const tc of kids(tr, NS.hp, 'tc')) { const sp = kids(tc, NS.hp, 'cellSpan')[0]; if (sp && +sp.getAttribute('rowSpan') > 1) return '세로로 병합된 칸이 있는 행은 반복할 수 없습니다' }
      for (const t2 of kids(tbl, NS.hp, 'tr')) { if (t2 === tr) break; for (const tc of kids(t2, NS.hp, 'tc')) { const a = kids(tc, NS.hp, 'cellAddr')[0], sp = kids(tc, NS.hp, 'cellSpan')[0]; if (a && sp && +a.getAttribute('rowAddr') + +sp.getAttribute('rowSpan') - 1 >= r) return '위 행에서 세로 병합된 칸이 이 행까지 내려와 반복할 수 없습니다' } }
      return null;
    },
    rowHeight(tr) { let h = 0; for (const tc of kids(tr, NS.hp, 'tc')) { const s = kids(tc, NS.hp, 'cellSz')[0]; if (s) h = Math.max(h, +s.getAttribute('height') || 0) } return h },
    /* 줄 배치 캐시(linesegarray)를 지운다. 한글이 열 때 다시 배치한다. 글자가 바뀐 문서에 옛 캐시가 남으면 글자가 겹쳐 보일 수 있다 */
    /* 줄 배치 캐시: 바뀐 문단·캐시 없는 문단만 다시 계산한다 (layout.js). 한글 2014는 캐시가 없으면 줄 높이를 0으로 그린다 */
    finish(d, doc) {
      if (G.HWPXLAYOUT) { const r = G.HWPXLAYOUT.relayout(d, doc && doc.header); return r.made + r.fixed }
      let n = 0; for (const e of [...d.getElementsByTagNameNS(NS.hp, 'linesegarray')]) { e.remove(); n++ } return n;
    },
  };
  const STRIP_CTRL = new Set(['colPr', 'header', 'footer', 'pageNum', 'pageHiding', 'pageNumCtrl']);
  function rowAddrOf(tr) { for (const tc of kids(tr, NS.hp, 'tc')) { const a = kids(tc, NS.hp, 'cellAddr')[0]; if (a) return +a.getAttribute('rowAddr') } return null }

  const DOCX = {
    kind: 'docx', ns: NS.w, P: 'p', T: 't', TR: 'tr', TC: 'tc', TBL: 'tbl',
    mainParts: n => n === 'word/document.xml',
    sideParts: n => /^word\/(header|footer)\d*\.xml$/.test(n) || n === 'word/footnotes.xml' || n === 'word/endnotes.xml',
    root: d => d.getElementsByTagNameNS(NS.w, 'body')[0],
    protectedP(p) { const pPr = kids(p, NS.w, 'pPr')[0]; return !!(pPr && kids(pPr, NS.w, 'sectPr').length) },
    fixClone(node, st) {
      for (const e of [...node.getElementsByTagNameNS(NS.w, 'sectPr')]) e.remove();
      for (const n of ['bookmarkStart', 'bookmarkEnd', 'commentRangeStart', 'commentRangeEnd', 'commentReference']) for (const e of [...node.getElementsByTagNameNS(NS.w, n)]) e.remove();
      for (const e of [node, ...node.getElementsByTagName('*')]) { e.removeAttributeNS(NS.w14, 'paraId'); e.removeAttributeNS(NS.w14, 'textId') }
      for (const e of node.getElementsByTagNameNS(NS.wp, 'docPr')) e.setAttribute('id', String(++st.id));
    },
    maxId(docs) { let m = 1000; for (const d of docs) for (const e of d.getElementsByTagNameNS(NS.wp, 'docPr')) m = Math.max(m, +e.getAttribute('id') || 0); return m },
    rowFix() {}, rowCheck() { return null }, rowHeight() { return 0 },
    finish() { return 0 },
  };

  /* ---------------- DOM 도우미 ---------------- */
  function kids(e, ns, ln) { return [...e.children].filter(c => c.namespaceURI === ns && c.localName === ln) }
  function nearest(n, A, ln) { let x = n.parentNode; while (x && !(x.nodeType === 1 && x.namespaceURI === A.ns && x.localName === ln)) x = x.parentNode; return x }
  function isP(n, A) { return n && n.nodeType === 1 && n.namespaceURI === A.ns && n.localName === A.P }
  /* 문단 자신의 글자 노드 (안에 든 표·글상자의 문단은 제외) */
  function ownTexts(p, A) {
    const out = [];
    for (const t of p.getElementsByTagNameNS(A.ns, A.T)) { if (nearest(t, A, A.P) !== p) continue; const w = t.ownerDocument.createTreeWalker(t, 4); let n; while ((n = w.nextNode())) out.push(n) }
    return out;
  }
  function textOf(p, A) { return ownTexts(p, A).map(n => n.data).join('') }
  function allP(root, A) { const a = [...root.getElementsByTagNameNS(A.ns, A.P)]; if (isP(root, A)) a.unshift(root); return a }
  function markerOf(n, A) { if (!isP(n, A)) return null; const m = textOf(n, A).trim().match(ALONE); return m ? { k: m[1], name: m[2].trim() } : null }
  /* 글자 노드 여러 개에 걸친 [s,e) 구간을 val로 바꾼다. 서식(run)은 첫 노드의 것을 따른다 */
  function splice(ns, s, e, val, A) {
    let pos = 0, put = false;
    for (const n of ns) {
      const a = pos, b = a + n.data.length; pos = b;
      if (e <= a || s >= b) continue;
      n.data = n.data.slice(0, Math.max(s, a) - a) + (put ? '' : val) + n.data.slice(Math.min(e, b) - a); put = true;
      if (A.kind === 'docx' && n.parentNode && n.parentNode.localName === 't') n.parentNode.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    }
  }
  /* 문단 안 표시를 fn(k,name)의 결과로 바꾼다. null이면 그대로 둔다 */
  function replaceIn(p, A, fn) {
    const ns = ownTexts(p, A); if (!ns.length) return 0;
    const full = ns.map(n => n.data).join(''); if (full.indexOf('{{') < 0) return 0;
    let c = 0;
    for (const m of [...full.matchAll(MK)].reverse()) {
      const v = fn(m[1], m[2].trim()); if (v == null) continue;
      let e = m.index + m[0].length, val = String(v);
      if (OPT.josa && m[1] === '' && val) { const j = josa(val, full.slice(e)); if (j) { e += j[0].length; val += j[1]; if (j[0] !== j[1]) OPT.josaFixed++ } }
      splice(ns, m.index, e, val, A); c++;
    }
    if (c) p.__dirty = true;
    return c;
  }
  /* ---------------- 판정 칸: {{판정(우기,1.3)}} → O.K / N.G. 여러 조건은 ;로 (모두 만족해야 O.K). 기준 앞에 <= 를 붙이면 이하 ---------------- */
  const FN = /^판정\s*\((.+)\)$/;
  function judgeRefs(name) { const m = name.match(FN); return m ? m[1].split(/[;；]/).map(x => x.split(',')[0].trim()).filter(Boolean) : null }
  function judge(name, get) {
    const m = name.match(FN); if (!m) return undefined; let ok = true;
    for (const part of m[1].split(/[;；]/)) {
      const [f, lim0] = part.split(',').map(x => (x || '').trim()); if (!f || !lim0) return null;
      const le = /^(<=|≤|이하)/.test(lim0), lim = parseFloat(lim0.replace(/^(<=|>=|≤|≥|이하|이상)/, '')), v = parseFloat(String(get(f) == null ? '' : get(f)).replace(/,/g, ''));
      if (isNaN(v) || isNaN(lim)) return null;
      if (le ? !(v <= lim) : !(v >= lim)) ok = false;
    }
    return ok ? OPT.ok : OPT.ng;
  }
  /* ---------------- 조사 자동 맞춤: {{공법}}을 → 값 끝 글자 받침에 따라 을/를 ---------------- */
  const OPT = { josa: true, josaFixed: 0, ok: 'O.K', ng: 'N.G' };
  const PAIRS = [['으로', '로'], ['은', '는'], ['을', '를'], ['과', '와'], ['이', '가']];
  const UNIT = { m: 0, mm: 0, cm: 0, km: 0, kn: 1, t: 1, ton: 1, kpa: 0, mpa: 0, pa: 0, '%': 0, '°': 0, 'kn/m2': 0, 'kn/m3': 0, 'm/s': 0, 'm/day': 0, 'mm/hr': 0, 'mm/day': 0, sec: 1, hr: 0, day: 0, ea: 0 };
  /* 0 받침 없음, 1 받침 있음, 2 ㄹ 받침, null 모름 */
  function finalOf(v) {
    let s = String(v).trim().replace(/[\s)\]'"’”.,]+$/, ''); if (!s) return null;
    const unit = s.match(/(?:\d|\s)([a-z%°\/0-9]+)$/i); if (unit && UNIT[unit[1].toLowerCase()] != null) return UNIT[unit[1].toLowerCase()];
    const ch = s[s.length - 1], c = ch.charCodeAt(0);
    if (c >= 0xAC00 && c <= 0xD7A3) { const f = (c - 0xAC00) % 28; return f === 0 ? 0 : f === 8 ? 2 : 1 }
    if (/\d/.test(ch)) { if (/[1-9]0{1,3}$/.test(s) && !/\.\d*$/.test(s)) { const z = s.match(/0+$/)[0].length; return z >= 1 ? 1 : 0 } return [1, 2, 0, 1, 0, 0, 1, 2, 2, 0][+ch] }  // 영일이삼사오육칠팔구, 십·백·천
    if (/[a-z]/i.test(ch)) { if (/ng$/i.test(s)) return 1; return /[lL]/.test(ch) ? 2 : /[mnMN]/.test(ch) ? 1 : 0 }
    return null;
  }
  function josa(val, rest) {
    for (const [a, b] of PAIRS) for (const w of [a, b]) {
      if (!rest.startsWith(w)) continue;
      const after = rest.slice(w.length);
      if ((a === '이') ? !/^($|[\s,.)\]'"”’·:;])/.test(after) : !/^($|[\s,.)\]'"”’·:;]|서|써|부터|도|만|의)/.test(after)) continue;
      const f = finalOf(val); if (f == null) return null;
      const pick = a === '으로' ? (f === 1 ? a : b) : (f === 0 ? b : a);
      return [w, pick];
    }
    return null;
  }
  function sameAttrs(a, b) { const at = t => (t.match(/\s[^\s=]+="[^"]*"/g) || []).map(x => x.trim()).sort().join(' '); return at(a) === at(b) && a.split(/[\s>]/)[0] === b.split(/[\s>]/)[0] }
  function blankP(p, A) { for (const n of ownTexts(p, A)) n.data = ''; p.__dirty = true }
  function elems(root) { return [...root.children] }

  /* 형제 목록에서 짝이 맞는 첫 영역 {i,j,k,name} (표시 문단 i와 j) */
  function firstRegion(list, A, kinds) {
    for (let i = 0; i < list.length; i++) {
      const m = markerOf(list[i], A); if (!m || !kinds.includes(m.k)) continue;
      let depth = 0;
      for (let j = i + 1; j < list.length; j++) { const q = markerOf(list[j], A); if (!q || q.name !== m.name) continue; if (q.k === '/') { if (depth === 0) return { i, j, k: m.k, name: m.name }; depth-- } else depth++ }
      return { i, j: -1, k: m.k, name: m.name };
    }
    return null;
  }

  /* ---------------- 열기·살펴보기 ---------------- */
  async function open(file, buf) {
    const name = file.name || file;
    const ext = (name.match(/\.(\w+)$/) || [])[1];
    const lower = (ext || '').toLowerCase();
    if (lower === 'hwp') throw new Error('구형 한글 파일(.hwp)은 읽을 수 없습니다. 한글에서 [다른 이름으로 저장] → 파일 형식 "한글 표준 문서(*.hwpx)"로 저장한 뒤 넣어 주세요.');
    if (lower === 'doc') throw new Error('구형 Word 파일(.doc)은 읽을 수 없습니다. Word에서 .docx로 저장한 뒤 넣어 주세요.');
    const files = await G.ZIP.unzip(buf);
    const has = n => files.some(f => f.name === n);
    let A;
    if (has('mimetype') && /hwp\+zip/.test(new TextDecoder().decode(files.find(f => f.name === 'mimetype').data))) A = HWPX;
    else if (has('word/document.xml')) A = DOCX;
    else if (files.some(f => /^Contents\/section\d+\.xml$/.test(f.name))) A = HWPX;
    else throw new Error('HWPX 또는 DOCX 문서가 아닙니다');
    const dec = new TextDecoder(), parts = [];
    for (const f of files) if (A.mainParts(f.name) || A.sideParts(f.name)) {
      const d = new DOMParser().parseFromString(dec.decode(f.data).replace(/^\uFEFF/, ''), 'application/xml');
      if (d.getElementsByTagName('parsererror').length) throw new Error(f.name + ' 를 읽지 못했습니다 (XML 오류)');
      const txt = dec.decode(f.data), mm = txt.match(/^\uFEFF?\s*(<\?xml[^>]*\?>)?\s*(<[A-Za-z][^>]*>)/);
      parts.push({ f, d, main: A.mainParts(f.name), decl: mm && mm[1] || XMLDECL, rootTag: mm && mm[2] });
    }
    parts.sort((a, b) => a.f.name.localeCompare(b.f.name, 'en', { numeric: true }));
    let header = null;
    const hf = A === HWPX && files.find(f => /^Contents\/header\.xml$/i.test(f.name));
    if (hf) { const hd = new DOMParser().parseFromString(dec.decode(hf.data).replace(/^\uFEFF/, ''), 'application/xml'); if (!hd.getElementsByTagName('parsererror').length) header = hd }
    return { name, A, files, parts, header };
  }

  /* 양식 안 표시를 모아 입력 칸을 만든다 */
  function scan(doc) {
    const { A } = doc, vars = new Map(), conds = new Map(), blocks = new Map(), issues = [];
    const blk = n => { if (!blocks.has(n)) blocks.set(n, { name: n, fields: new Map(), conds: new Map(), body: 0, rows: 0 }); return blocks.get(n) };
    const inside = new Set();
    for (const part of doc.parts) {
      if (!part.main) continue;
      const root = A.root(part.d); if (!root) continue;
      const list = elems(root);
      // 본문 반복 블록
      const stack = [];
      for (const n of list) {
        const m = markerOf(n, A);
        if (m && m.k === '#') { stack.push(m.name); blk(m.name).body++; continue }
        if (m && m.k === '/' && stack.length && stack[stack.length - 1] === m.name) { stack.pop(); continue }
        if (m && m.k === '/' && stack.includes(m.name)) { issues.push(`{{/${m.name}}} 앞에 닫히지 않은 블록이 있습니다`); while (stack.length && stack.pop() !== m.name); continue }
        if (stack.length) { const b = blk(stack[stack.length - 1]); for (const p of allP(n, A)) { inside.add(p); collect(p, A, b.fields, b.conds) } }
      }
      if (stack.length) issues.push(`{{#${stack.join('}}, {{#')}}}의 끝 표시 {{/${stack[stack.length - 1]}}}가 없습니다`);
      // 표 행 반복
      for (const tr of root.getElementsByTagNameNS(A.ns, A.TR)) {
        const ps = allP(tr, A).filter(p => nearest(p, A, A.TR) === tr);
        const nm = rowMarker(ps, A); if (!nm) continue;
        const b = blk(nm); b.rows++;
        for (const p of ps) { inside.add(p); collect(p, A, b.fields, b.conds) }
      }
    }
    for (const part of doc.parts) { const root = part.main ? A.root(part.d) : part.d.documentElement; if (!root) continue; for (const p of allP(root, A)) if (!inside.has(p)) collect(p, A, vars, conds) }
    for (const part of doc.parts) if (part.main) for (const n of elems(A.root(part.d) || part.d.documentElement)) { const m = markerOf(n, A); if (m && (m.k === '?' || m.k === '!') && !inside.has(n)) conds.set(m.name, (conds.get(m.name) || 0) + 1) }
    for (const b of blocks.values()) { b.fields.delete('번호'); for (const k of [...b.fields.keys()]) if (vars.has(k)) b.fields.delete(k); for (const k of [...b.conds.keys()]) if (conds.has(k)) b.conds.delete(k) }
    for (const b of blocks.keys()) { vars.delete(b); conds.delete(b) }
    const auto = new Set([...blocks.keys()].map(b => b + '수').filter(k => vars.has(k)));
    return { kind: A.kind, vars: [...vars.keys()], auto: [...auto], conds: [...conds.keys()], blocks: [...blocks.values()].map(b => ({ name: b.name, fields: [...b.fields.keys()], conds: [...b.conds.keys()], body: b.body, rows: b.rows })), issues };
  }
  function collect(p, A, vars, conds) {
    for (const m of textOf(p, A).matchAll(MK)) { const k = m[1], n = m[2].trim(), refs = k === '' && judgeRefs(n); if (refs) { for (const r of refs) vars.set(r, (vars.get(r) || 0) + 1); continue } if (k === '') vars.set(n, (vars.get(n) || 0) + 1); else if (k === '?' || k === '!') conds.set(n, (conds.get(n) || 0) + 1) }
  }
  function rowMarker(ps, A) { for (const p of ps) { const m = textOf(p, A).match(/\{\{\s*#\s*([^{}#\/?!\s][^{}]*?)\s*\}\}/); if (m) return m[1].trim() } return null }

  /* ---------------- 채우기 ---------------- */
  /* values = { vars:{이름:값}, conds:{이름:true/false}, blocks:{블록:[{열:값}, …]}, blankUnknown:true } */
  async function fill(doc, values) {
    const { A } = doc, rep = { vars: new Set(), unknown: new Set(), blocks: {}, rows: {}, warn: [], caches: 0 };
    const V = Object.assign({}, values.vars || {}), C = values.conds || {}, B = values.blocks || {};
    for (const b of Object.keys(B)) if (V[b + '수'] == null || V[b + '수'] === '') V[b + '수'] = String(B[b].length);
    const blank = values.blankUnknown !== false; OPT.josa = values.josa !== false; OPT.josaFixed = 0; OPT.ok = values.ok || 'O.K'; OPT.ng = values.ng || 'N.G';
    const st = { id: A.maxId(doc.parts.map(p => p.d)) };
    const truthy = v => v === true || TRUE.test(String(v == null ? '' : v).trim());
    for (const part of doc.parts) {
      const d = part.d;
      if (part.main) {
        const root = A.root(d);
        // 1) 본문 반복 블록: 항목마다 복제하고 항목 값부터 채운다
        for (let guard = 0; guard < 500; guard++) {
          const list = elems(root), r = firstRegion(list, A, ['#']); if (!r) break;
          if (r.j < 0) { rep.warn.push(`{{#${r.name}}}의 끝 표시 {{/${r.name}}}가 없어 반복하지 않았습니다`); stripMarker(list[r.i], A); continue }
          const items = B[r.name] || [], body = list.slice(r.i + 1, r.j);
          if (!B[r.name]) rep.warn.push(`반복 블록 '${r.name}'의 항목이 없어 블록을 지웠습니다`);
          items.forEach((it, k) => {
            let clones = body.map(n => { const c = n.cloneNode(true); A.fixClone(c, st); return c });
            const scope = Object.assign({ 번호: String(k + 1) }, it);
            const itemFn = itemFill(scope, V, rep);
            for (const c of clones) for (const p of allP(c, A)) replaceIn(p, A, itemFn);
            clones = condList(clones, A, nm => nm in it ? truthy(it[nm]) : undefined, rep, false);
            for (const c of clones) root.insertBefore(c, list[r.j]);
          });
          rep.blocks[r.name] = items.length;
          for (const n of body) n.remove();
          removeMarker(list[r.i], A); removeMarker(list[r.j], A);
        }
        // 2) 표 행 반복
        for (let guard = 0; guard < 500; guard++) {
          let hit = null;
          for (const tr of root.getElementsByTagNameNS(A.ns, A.TR)) { const ps = allP(tr, A).filter(p => nearest(p, A, A.TR) === tr); const nm = rowMarker(ps, A); if (nm) { hit = { tr, nm, ps }; break } }
          if (!hit) break;
          const { tr, nm } = hit, tbl = nearest(tr, A, A.TBL), items = B[nm];
          const strip = (p) => replaceIn(p, A, (k, n) => (k === '#' || k === '/') && n === nm ? '' : null);
          const why = !items ? `표 행 반복 '${nm}'의 항목이 없습니다` : A.rowCheck(tbl, tr);
          if (why) { rep.warn.push(why + ' (표시만 지웠습니다)'); for (const p of hit.ps) strip(p); continue }
          const r0 = A.kind === 'hwpx' ? rowAddrOf(tr) : 0, h = A.rowHeight(tr);
          items.forEach((it, k) => {
            const c = tr.cloneNode(true); A.fixClone(c, st);
            const scope = Object.assign({ 번호: String(k + 1) }, it);
            const itemFn = itemFill(scope, V, rep);
            for (const p of allP(c, A)) { strip(p); replaceIn(p, A, itemFn) }
            for (const tc of kids(c, A.ns, A.TC)) tc.__clone = k;
            tr.parentNode.insertBefore(c, tr);
          });
          if (A.kind === 'hwpx') { tr.remove(); A.rowFix(tbl, r0, items.length, h); tbl.__dirty = true; for (const t of tbl.getElementsByTagNameNS(A.ns, A.TC)) delete t.__clone }
          else tr.remove();
          rep.rows[nm] = items.length;
        }
        // 3) 일괄 조건부 블록
        const list = elems(root), keep = new Set(condList(list, A, nm => nm in C ? truthy(C[nm]) : undefined, rep, true));
        for (const n of list) if (!keep.has(n)) n.remove();
      }
      // 4) 일괄 변수 (본문, 표, 머리말·꼬리말, 바탕쪽)
      const root = part.main ? A.root(d) : d.documentElement;
      for (const p of allP(root, A)) {
        if (!p.parentNode) continue;
        const t = textOf(p, A).trim(), m = t.match(/^\{\{\s*([^{}#\/?!\s][^{}]*?)\s*\}\}$/);
        if (m && V[m[1].trim()] != null && /\n/.test(String(V[m[1].trim()])) && p.parentNode) {
          // 값이 여러 줄이고 표시만 있는 문단이면 줄마다 문단을 만든다 (문단 서식 유지)
          const lines = String(V[m[1].trim()]).replace(/\r/g, '').split('\n'); rep.vars.add(m[1].trim());
          for (const line of lines) { const c = p.cloneNode(true); if (A.kind === 'hwpx') A.fixClone(c, st); replaceIn(c, A, () => line); c.__dirty = true; p.parentNode.insertBefore(c, p) }
          p.remove(); continue;
        }
        replaceIn(p, A, (k, n) => {
          if (k !== '') { if (k === '#' || k === '/' || k === '?' || k === '!') { rep.unknown.add(k + n); return blank ? '' : null } return null }
          const j = judge(n, f => V[f]); if (j) return j; if (j === null) { rep.unknown.add(n); return blank ? '' : null }
          const v = V[n];
          if (v != null && v !== '') { rep.vars.add(n); return String(v).replace(/[\r\n]+/g, ' ') }
          rep.unknown.add(n); return blank ? '' : null;
        });
      }
      rep.caches += A.finish(d, doc);
      let xml = new XMLSerializer().serializeToString(d).replace(/^<\?xml[^>]*\?>\s*/, '');
      // 뿌리 요소의 이름공간 선언 순서를 원본 그대로 둔다 (브라우저가 순서를 바꿔 씀)
      if (part.rootTag) xml = xml.replace(/^<[A-Za-z][^>]*>/, t => sameAttrs(t, part.rootTag) ? part.rootTag : t);
      part.f.data = part.decl + xml;
    }
    if (A.kind === 'hwpx') {
      const pv = doc.files.find(f => f.name === 'Preview/PrvText.txt');
      if (pv) { const main = doc.parts.filter(p => p.main); const txt = main.map(p => allP(A.root(p.d), A).map(q => textOf(q, A)).filter(Boolean).join('\r\n')).join('\r\n'); pv.data = txt.slice(0, 1000) }
    }
    const files = doc.files.slice();
    const blob = await G.ZIP.pack(files, A.kind === 'hwpx' ? 'application/hwp+zip' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    return { blob, report: { vars: [...rep.vars], unknown: [...rep.unknown], blocks: rep.blocks, rows: rep.rows, warn: rep.warn, caches: rep.caches, josa: OPT.josaFixed } };
  }
  /* 반복 항목 안의 채우기: 항목 값 → (판정은 항목 값, 없으면 일괄 값으로 계산). 나머지는 일괄 단계로 넘긴다 */
  function itemFill(scope, V, rep) {
    const get = f => scope[f] != null && scope[f] !== '' ? scope[f] : V[f];
    return (k, n) => {
      if (k !== '') return null;
      const j = judge(n, get); if (j !== undefined) return j;
      if (scope[n] != null && scope[n] !== '') { rep.vars.add(n); return String(scope[n]) }
      return null;
    };
  }
  /* 조건부 블록을 풀어 남길 노드 목록을 돌려준다. test(name)이 undefined면 그 조건은 그대로 둔다(나중 단계용) */
  function condList(list, A, test, rep, final) {
    let out = list.slice();
    for (let guard = 0; guard < 500; guard++) {
      let r = null;
      for (let i = 0; i < out.length && !r; i++) {
        const m = markerOf(out[i], A); if (!m || (m.k !== '?' && m.k !== '!')) continue;
        const v = test(m.name); if (v === undefined && !final) continue;
        let depth = 0, j = -1;
        for (let q = i + 1; q < out.length; q++) { const z = markerOf(out[q], A); if (!z || z.name !== m.name) continue; if (z.k === '/') { if (!depth) { j = q; break } depth-- } else if (z.k === '?' || z.k === '!') depth++ }
        r = { i, j, m, v };
      }
      if (!r) break;
      const { i, j, m } = r;
      if (j < 0) { rep.warn.push(`{{${m.k}${m.name}}}의 끝 표시 {{/${m.name}}}가 없어 표시만 지웠습니다`); blankOrDrop(out, i, A); out = out.filter(Boolean); continue }
      let on = r.v; if (on === undefined) { on = false; rep.warn.push(`조건 '${m.name}' 값이 없어 끈 것으로 보았습니다`) }
      if (m.k === '!') on = !on;
      const end = out[j];
      if (!on) for (let q = i + 1; q < j; q++) { if (A.protectedP(out[q])) blankP(out[q], A); else out[q] = null }
      blankOrDrop(out, out.indexOf(end), A); blankOrDrop(out, i, A);
      out = out.filter(Boolean);
    }
    return out;
  }
  function blankOrDrop(arr, i, A) { if (A.protectedP(arr[i])) blankP(arr[i], A); else arr[i] = null }
  function removeMarker(p, A) { if (A.protectedP(p)) blankP(p, A); else p.remove() }
  function stripMarker(p, A) { if (A.protectedP(p)) blankP(p, A); else p.remove() }

  /* ---------------- 결과 미리보기 (글자만) ---------------- */
  function outline(doc, max) {
    const { A } = doc, out = [];
    for (const part of doc.parts) {
      if (!part.main) continue;
      for (const n of elems(A.root(part.d))) {
        if (out.length >= (max || 400)) break;
        if (!isP(n, A)) { if (n.localName === A.TBL) out.push({ t: 'tbl', rows: tblRows(n, A) }); continue }
        const tx = textOf(n, A); if (tx.trim()) out.push({ t: 'p', text: tx });
        for (const tb of n.getElementsByTagNameNS(A.ns, A.TBL)) if (nearest(tb, A, A.P) === n) out.push({ t: 'tbl', rows: tblRows(tb, A) });
      }
    }
    return out;
  }
  function tblRows(tb, A) { return kids(tb, A.ns, A.TR).map(tr => kids(tr, A.ns, A.TC).map(tc => allP(tc, A).filter(p => nearest(p, A, A.TC) === tc).map(p => textOf(p, A)).join(' '))) }

  /* 양식만 남기기: 표시({{…}})는 두고 나머지 글자·숫자를 ○로 가린 사본 (양식 세팅을 남에게 맡길 때 내용 노출 방지) */
  async function mask(doc) {
    const { A } = doc; let n = 0;
    for (const part of doc.parts) {
      const root = part.main ? A.root(part.d) : part.d.documentElement;
      for (const p of allP(root, A)) {
        const ns = ownTexts(p, A); if (!ns.length) continue;
        const full = ns.map(x => x.data).join(''), keep = new Uint8Array(full.length);
        for (const m of full.matchAll(MK)) keep.fill(1, m.index, m.index + m[0].length);
        let pos = 0;
        for (const x of ns) { let o = ''; for (let i = 0; i < x.data.length; i++) { const ch = x.data[i]; if (!keep[pos + i] && /[\p{L}\p{N}]/u.test(ch)) { o += '○'; n++ } else o += ch } pos += x.data.length; x.data = o }
      }
      let xml = new XMLSerializer().serializeToString(part.d).replace(/^<\?xml[^>]*\?>\s*/, '');
      if (part.rootTag) xml = xml.replace(/^<[A-Za-z][^>]*>/, t => sameAttrs(t, part.rootTag) ? part.rootTag : t);
      part.f.data = part.decl + xml;
    }
    // 미리보기 글자·그림과 문서 속성(작성자 등)도 지운다
    for (const f of doc.files) {
      if (f.name === 'Preview/PrvText.txt') f.data = '';
      if (/^(docProps\/core\.xml|Contents\/content\.hpf)$/.test(f.name)) f.data = new TextDecoder().decode(f.data instanceof Uint8Array ? f.data : new TextEncoder().encode(f.data)).replace(/(<(?:dc:creator|cp:lastModifiedBy|dc:title|dc:subject|cp:keywords|dc:description|opf:title)>)[^<]*/g, '$1').replace(/(<opf:meta name="(?:creator|lastsaveby|subject|description|keyword)" content="text">)[^<]*/g, '$1');
    }
    const blob = await G.ZIP.pack(doc.files.slice(), A.kind === 'hwpx' ? 'application/hwp+zip' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    return { blob, masked: n };
  }

  /* 값은 그대로 두고 줄 배치 캐시만 채운다 (한글 2014용 예시 만들기·진단) */
  async function relayout(doc) {
    const { A } = doc; let n = 0;
    for (const part of doc.parts) {
      n += A.finish(part.d, doc);
      let xml = new XMLSerializer().serializeToString(part.d).replace(/^<\?xml[^>]*\?>\s*/, '');
      if (part.rootTag) xml = xml.replace(/^<[A-Za-z][^>]*>/, t => sameAttrs(t, part.rootTag) ? part.rootTag : t);
      part.f.data = part.decl + xml;
    }
    return { blob: await G.ZIP.pack(doc.files.slice(), A.kind === 'hwpx' ? 'application/hwp+zip' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), made: n };
  }

  G.TPL = { open, mask, relayout, scan, fill, outline, NS, _lib: { ownTexts, splice, allP, textOf, kids, nearest, isP, markerOf, rowAddrOf, sameAttrs, MK }, _test: { judge, HWPX, DOCX, textOf, allP, finalOf, josa } };
})(typeof window !== 'undefined' ? window : globalThis);
