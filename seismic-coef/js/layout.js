/* HWPX 줄 배치 캐시(hp:linesegarray) 다시 쓰기.
   왜: 한글 2014는 캐시가 없는 문단을 높이 0으로 그려 글자가 한곳에 겹치고 표가 서로 겹친다(태영 님 화면, 2026-11-29).
   한글 2024는 캐시가 없으면 스스로 배치하지만, 캐시가 있으면 줄 높이·줄 시작 위치를 캐시에서 가져오고 위치·폭만 다시 계산한다
   (python-hwpx layout/line_cache.py 설명). 그래서 버전과 관계없이 '한글이 썼을 법한 캐시'를 넣는 것이 안전하다.
   규칙
   - 글자가 바뀐 문단(엔진이 __dirty 표시)과 캐시가 없는 문단만 새로 계산한다. 나머지는 사용자의 한글이 쓴 캐시를 그대로 둔다.
   - 글자만 있는 문단: 글꼴별 글자 폭으로 줄을 나눠 줄마다 lineseg를 쓴다.
   - 표·그림만 있는 문단(글자처럼 취급): 개체 높이만큼 한 줄.
   - 그 밖의 복잡한 문단(글자+개체, 탭, 조판 부호): 옛 캐시가 있으면 두고, 없으면 글자 기준 한 줄 이상으로 추정.
   - 표 칸 내용이 칸 높이보다 크면 칸·표 높이를 늘린다. */
(function (G) {
  'use strict';
  const HP = 'http://www.hancom.co.kr/hwpml/2011/paragraph', HH = 'http://www.hancom.co.kr/hwpml/2011/head', HC = 'http://www.hancom.co.kr/hwpml/2011/core';
  const kids = (e, ns, ln) => [...e.children].filter(c => c.namespaceURI === ns && c.localName === ln);
  const kid = (e, ns, ln) => kids(e, ns, ln)[0];
  const num = (e, a, d) => { const v = e && e.getAttribute(a); return v == null || v === '' ? d : +v };

  /* ---------- 머리 정보(header.xml)에서 글자·문단 모양 ---------- */
  function readHeader(hd) {
    const H = { fonts: {}, char: {}, para: {} };
    if (!hd) return H;
    for (const ff of hd.getElementsByTagNameNS(HH, 'fontface')) { const m = H.fonts[ff.getAttribute('lang')] = {}; for (const f of kids(ff, HH, 'font')) m[f.getAttribute('id')] = f.getAttribute('face') }
    for (const c of hd.getElementsByTagNameNS(HH, 'charPr')) {
      const fr = kid(c, HH, 'fontRef'), ra = kid(c, HH, 'ratio'), sp = kid(c, HH, 'spacing'), rs = kid(c, HH, 'relSz');
      const lang = l => ({ face: (H.fonts[l.toUpperCase()] || {})[fr ? fr.getAttribute(l) : '0'] || '함초롬바탕', ratio: num(ra, l, 100) / 100, spacing: num(sp, l, 0) / 100, rel: num(rs, l, 100) / 100 });
      H.char[c.getAttribute('id')] = { h: num(c, 'height', 1000), hangul: lang('hangul'), latin: lang('latin'), bold: !!kid(c, HH, 'bold') };
    }
    for (const p of hd.getElementsByTagNameNS(HH, 'paraPr')) {
      // 한글 2016 이후는 hp:switch/hp:case 안에, 한글 2014는 바로 아래에 margin·lineSpacing을 쓴다
      const cs = [...p.getElementsByTagNameNS(HP, 'case')].find(c => c.getElementsByTagNameNS(HH, 'lineSpacing').length);
      const holder = cs || p, mg = holder.getElementsByTagNameNS(HH, 'margin')[0], ls = holder.getElementsByTagNameNS(HH, 'lineSpacing')[0];
      const mv = n => { const e = mg && mg.getElementsByTagNameNS(HC, n)[0]; if (!e) return 0; const v = num(e, 'value', 0); return e.getAttribute('unit') === 'CHAR' ? v * 1000 / 200 : v };
      const br = p.getElementsByTagNameNS(HH, 'breakSetting')[0];
      H.para[p.getAttribute('id')] = { left: mv('left'), right: mv('right'), indent: mv('intent'), lsType: ls ? ls.getAttribute('type') : 'PERCENT', lsVal: ls ? num(ls, 'value', 160) : 160,
        breakHangul: !br || br.getAttribute('breakNonLatinWord') !== 'KEEP_WORD', breakLatin: !!br && br.getAttribute('breakLatinWord') === 'BREAK_WORD' };
    }
    return H;
  }

  /* ---------- 글자 폭 ---------- */
  const F = () => G.HWPX_FACES;
  let GI = null;
  function adv(face, ch) {
    const T = F(); if (!GI) { GI = new Map(); [...T.glyphs].forEach((c, i) => GI.set(c, i)) }
    const f = T.faces[face] || T.faces[face && face.replace(/체$/, '')] || T.faces['함초롬바탕'], [upm, hang, space, arr] = f, c = ch.charCodeAt(0);
    if (ch === ' ' || ch === ' ') return space / upm;
    if ((c >= 0xAC00 && c <= 0xD7A3) || (c >= 0x3131 && c <= 0x318E) || (c >= 0x1100 && c <= 0x11FF)) return hang / upm;
    const i = GI.get(ch); if (i != null && arr[i]) return arr[i] / upm;
    if ((c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3000 && c <= 0x30FF) || (c >= 0xFF00 && c <= 0xFFEF)) return hang / upm;
    return 0.55;
  }
  const isHangulCh = ch => /[ᄀ-ᇿㄱ-ㆎ가-힣一-鿿]/.test(ch);
  function charW(ch, cp) { const L = isHangulCh(ch) ? cp.hangul : cp.latin, h = cp.h * L.rel; return h * (adv(L.face, ch) * L.ratio + L.spacing) * (cp.bold ? 1.02 : 1) }
  const NO_START = new Set('!%),.:;?]}¢°’”‰′″℃〉》」』】〕…·、。>^~');

  function spacingOf(pp, h) {
    if (!pp) return Math.round(h * 0.6);
    switch (pp.lsType) {
      case 'FIXED': return Math.max(0, Math.round(pp.lsVal - h));
      case 'BETWEEN_LINES': return Math.round(pp.lsVal);
      case 'AT_LEAST': return Math.max(0, Math.round(pp.lsVal - h));
      default: return Math.round(h * (pp.lsVal - 100) / 100);
    }
  }

  /* 문단의 내용 분류: text(글자만), obj(글자처럼 놓인 표·그림만), mixed */
  function classify(p) {
    let text = false, obj = [], other = false;
    for (const c of p.children) {
      if (c.namespaceURI !== HP) { other = true; continue }
      if (c.localName === 'linesegarray') continue;
      if (c.localName !== 'run') { other = true; continue }
      for (const r of c.children) {
        if (r.localName === 't') { for (const n of r.childNodes) { if (n.nodeType === 3) { if (n.data.length) text = true } else if (n.nodeType === 1) other = true } }
        else if (r.localName === 'secPr') continue;   // 구역 정의: 폭 0 (한글 2014도 textpos 0부터 셈)
        else if (r.localName === 'ctrl' && [...r.children].every(x => ['colPr', 'header', 'footer', 'pageNum', 'pageHiding', 'pageNumCtrl', 'newNum'].includes(x.localName))) continue;
        else if (['tbl', 'pic', 'container', 'rect', 'ellipse', 'line', 'equation', 'ole', 'polygon', 'arc', 'curve'].includes(r.localName)) obj.push(r);
        else other = true;
      }
    }
    if (other) return { kind: 'mixed', obj };
    if (obj.length && !text) return { kind: 'obj', obj };
    if (obj.length) return { kind: 'mixed', obj };
    return { kind: 'text', obj };
  }
  function objH(o) { const sz = kid(o, HP, 'sz'), om = kid(o, HP, 'outMargin'), pos = kid(o, HP, 'pos'); if (pos && pos.getAttribute('treatAsChar') !== '1') return 0; return num(sz, 'height', 0) + num(om, 'top', 0) + num(om, 'bottom', 0) }

  /* 글자만 있는 문단을 줄로 나눈다 → [{pos, h}] */
  function breakLines(p, H, avail, pp) {
    const chars = [];
    for (const r of kids(p, HP, 'run')) { const cp = H.char[r.getAttribute('charPrIDRef')] || H.char['0'] || { h: 1000, hangul: { face: '함초롬바탕', ratio: 1, spacing: 0, rel: 1 }, latin: { face: '함초롬바탕', ratio: 1, spacing: 0, rel: 1 } }; for (const t of kids(r, HP, 't')) for (const ch of t.textContent) chars.push({ ch, w: charW(ch, cp), h: cp.h }) }
    const firstRun = kid(p, HP, 'run'), base = (H.char[firstRun && firstRun.getAttribute('charPrIDRef')] || { h: 1000 }).h;
    if (!chars.length) return [{ pos: 0, h: base }];
    const lines = []; let start = 0, w = 0, lastBreak = -1;
    const first = Math.max(0, pp ? pp.indent : 0), rest = Math.max(0, pp ? -pp.indent : 0);
    const room = () => avail - (lines.length ? rest : first);
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (c.ch === ' ') { w += c.w; lastBreak = i + 1; continue }   // 줄 끝 공백은 넘쳐도 된다
      const canBreakBefore = i > start && !NO_START.has(c.ch) && (chars[i - 1].ch === ' ' || (pp ? pp.breakHangul : true) && (isHangulCh(c.ch) || isHangulCh(chars[i - 1].ch)) || (pp && pp.breakLatin));
      if (canBreakBefore) lastBreak = i;
      if (w + c.w > room() && i > start) {
        const b = lastBreak > start ? lastBreak : i;
        lines.push({ pos: start, h: Math.max(...chars.slice(start, b).map(x => x.h)) });
        start = b; lastBreak = -1; w = chars.slice(b, i + 1).reduce((a, x) => a + x.w, 0); continue;
      }
      w += c.w;
    }
    lines.push({ pos: start, h: Math.max(...chars.slice(start).map(x => x.h), 0) || base });
    return lines;
  }

  function writeSegs(p, segs) {
    const d = p.ownerDocument, pre = p.lookupPrefix(HP) || 'hp';
    for (const e of kids(p, HP, 'linesegarray')) e.remove();
    const arr = d.createElementNS(HP, pre + ':linesegarray');
    for (const s of segs) { const e = d.createElementNS(HP, pre + ':lineseg'); for (const k of ['textpos', 'vertpos', 'vertsize', 'textheight', 'baseline', 'spacing', 'horzpos', 'horzsize', 'flags']) e.setAttribute(k, String(Math.round(s[k]))); arr.appendChild(e) }
    p.appendChild(arr);
  }
  const segHeight = p => { const a = kid(p, HP, 'linesegarray'); if (!a) return 0; return kids(a, HP, 'lineseg').reduce((s, e) => s + num(e, 'vertsize', 0) + num(e, 'spacing', 0), 0) };

  /* 한 문단 배치. 표가 들어 있으면 칸 안을 먼저. 반환: 이 문단이 차지하는 높이 */
  function layoutP(p, ctx, avail, vpos) {
    const pp = ctx.H.para[p.getAttribute('paraPrIDRef')], cls = classify(p);
    let tblChanged = false;
    for (const o of cls.obj) if (o.localName === 'tbl') tblChanged = layoutTable(o, ctx) || tblChanged;
    const has = !!kid(p, HP, 'linesegarray'), need = !has || p.__dirty || tblChanged;
    if (!need) { ctx.kept++; return segHeight(p) }
    const left = pp ? pp.left : 0, right = pp ? pp.right : 0, width = Math.max(1000, Math.floor((avail - left - right) / 4) * 4), flags = 393216;  // 한글은 폭을 4 단위로 내림
    let segs;
    if (cls.kind === 'text') {
      const lines = breakLines(p, ctx.H, width, pp); let y = vpos;
      segs = lines.map((L, i) => { const sp = spacingOf(pp, L.h), hp = left + (i === 0 ? Math.max(0, pp ? pp.indent : 0) : Math.max(0, pp ? -pp.indent : 0)); const s = { textpos: L.pos, vertpos: y, vertsize: L.h, textheight: L.h, baseline: L.h * 0.85, spacing: sp, horzpos: hp, horzsize: Math.max(0, width - (hp - left)), flags }; y += L.h + sp; return s });
    } else if (cls.kind === 'obj') {
      const h = Math.max(...cls.obj.map(objH), 0) || 1000, cp = ctx.H.char[(kid(p, HP, 'run') || p).getAttribute('charPrIDRef')] || { h: 1000 }, sp = spacingOf(pp, cp.h);
      const floating = cls.obj.every(o => { const ps = kid(o, HP, 'pos'); return ps && ps.getAttribute('treatAsChar') !== '1' });
      segs = [{ textpos: 0, vertpos: vpos, vertsize: h, textheight: h, baseline: h * 0.85, spacing: sp, horzpos: left, horzsize: floating ? 0 : width, flags }];
    } else {
      if (has && !tblChanged) { ctx.kept++; return segHeight(p) }      // 복잡한 문단: 한글이 쓴 캐시 유지
      if (has && tblChanged) {                                          // 표가 커진 문단: 첫 줄 높이만 표에 맞춘다
        const a = kid(p, HP, 'linesegarray'), s0 = kid(a, HP, 'lineseg'), h = Math.max(...cls.obj.map(objH), num(s0, 'vertsize', 0));
        if (s0) { s0.setAttribute('vertsize', String(h)); s0.setAttribute('textheight', String(h)); s0.setAttribute('baseline', String(Math.round(h * 0.85))) }
        ctx.fixed++; return segHeight(p);
      }
      const cp = ctx.H.char[(kid(p, HP, 'run') || p).getAttribute('charPrIDRef')] || { h: 1000 }, h = Math.max(cp.h, ...cls.obj.map(objH)), sp = spacingOf(pp, cp.h);
      segs = [{ textpos: 0, vertpos: vpos, vertsize: h, textheight: h, baseline: h * 0.85, spacing: sp, horzpos: left, horzsize: width, flags }];
    }
    writeSegs(p, segs); ctx.made++;
    return segs.reduce((s, x) => s + x.vertsize + x.spacing, 0);
  }

  /* 표 칸 안 문단을 배치하고 표 전체 높이(hp:sz)를 다시 잡는다. 칸 높이(cellSz)는 사용자가 정한 '최소 높이'라 건드리지 않는다
     (한글 2014 저장 파일: cellSz 282인데 실제 행은 1282 → 한글이 내용에 맞춰 늘린다). 반환: 표 높이가 바뀌었는지 */
  function layoutTable(tbl, ctx) {
    const inM = kid(tbl, HP, 'inMargin'), rows = kids(tbl, HP, 'tr');
    let changed = !!tbl.__dirty, spans = false;
    const need = new Map();
    for (const tr of rows) for (const tc of kids(tr, HP, 'tc')) {
      const sub = kid(tc, HP, 'subList'), sz = kid(tc, HP, 'cellSz'), sp = kid(tc, HP, 'cellSpan'), addr = kid(tc, HP, 'cellAddr');
      if (!sub || !sz) continue;
      const m = tc.getAttribute('hasMargin') === '1' ? kid(tc, HP, 'cellMargin') : inM;
      const avail = num(sz, 'width', 0) - num(m, 'left', 510) - num(m, 'right', 510);
      let y = 0, lastSp = 0;
      for (const p of kids(sub, HP, 'p')) { const before = ctx.made + ctx.fixed; y += layoutP(p, ctx, avail, y); if (ctx.made + ctx.fixed !== before) changed = true; lastSp = lastSpacing(p) }
      if (sp && num(sp, 'rowSpan', 1) > 1) { spans = true; continue }
      const r = num(addr, 'rowAddr', 0), h = Math.max(num(sz, 'height', 0), y - lastSp + num(m, 'top', 141) + num(m, 'bottom', 141));
      need.set(r, Math.max(need.get(r) || 0, h));
    }
    if (!spans && changed) {
      let total = 0; for (const v of need.values()) total += v;
      const sz = kid(tbl, HP, 'sz');
      if (sz && total) sz.setAttribute('height', String(Math.round(total)));
    }
    return changed;
  }
  function floatH(p) {
    let h = 0;
    for (const r of kids(p, HP, 'run')) for (const o of r.children) {
      const pos = kid(o, HP, 'pos'), sz = kid(o, HP, 'sz'), om = kid(o, HP, 'outMargin');
      if (!pos || !sz || pos.getAttribute('treatAsChar') === '1' || pos.getAttribute('vertRelTo') !== 'PARA') continue;
      if (!/TOP_AND_BOTTOM|TIGHT|SQUARE/.test(o.getAttribute('textWrap') || '')) continue;
      h = Math.max(h, num(pos, 'vertOffset', 0) + num(sz, 'height', 0) + num(om, 'top', 0) + num(om, 'bottom', 0));
    }
    return h;
  }
  function lastSpacing(p) { const a = kid(p, HP, 'linesegarray'); const l = a && kids(a, HP, 'lineseg').pop(); return l ? num(l, 'spacing', 0) : 0 }

  /* 줄 위치(vertpos)를 위에서부터 차례로 다시 매긴다. 본문은 쪽 높이를 넘으면 0부터 (한글은 쪽마다 vertpos를 0부터 씀) */
  function stack(container, pageH) {
    let y = 0;
    for (const p of kids(container, HP, 'p')) {
      if (pageH && p.getAttribute('pageBreak') === '1' && y > 0) y = 0;
      const a = kid(p, HP, 'linesegarray'); if (!a) continue;
      let y0 = null;
      for (const l of kids(a, HP, 'lineseg')) {
        const h = num(l, 'vertsize', 0), sp = num(l, 'spacing', 0);
        if (pageH && y > 0 && y + h > pageH) y = 0;
        if (y0 == null) y0 = y;
        l.setAttribute('vertpos', String(Math.round(y))); y += h + sp;
      }
      // 글자처럼 취급하지 않은 표·그림(문단 기준 위치)은 그 높이만큼 다음 문단을 민다
      // (한글 2014 저장 파일: 표 문단 vertpos 1600, 다음 문단 4730 = 1600 + 표 2564 + 바깥 여백 283×2)
      const fh = floatH(p); if (fh && y0 != null) y = Math.max(y, y0 + fh);
    }
  }

  /* 구역(section) 하나. 반환: {made, kept, fixed} */
  function relayout(secDoc, headerDoc) {
    const H = readHeader(headerDoc), ctx = { H, made: 0, kept: 0, fixed: 0 };
    const root = secDoc.documentElement, pps = kids(root, HP, 'p');
    let width = 42520;
    const pg = secDoc.getElementsByTagNameNS(HP, 'pagePr')[0];
    if (pg) { const mg = kid(pg, HP, 'margin'); width = num(pg, 'width', 59528) - num(mg, 'left', 8504) - num(mg, 'right', 8504) - num(mg, 'gutter', 0) }
    const col = secDoc.getElementsByTagNameNS(HP, 'colPr')[0], cc = num(col, 'colCount', 1);
    if (cc > 1) width = Math.floor((width - num(col, 'sameGap', 0) * (cc - 1)) / cc);
    let pageH = 0;
    if (pg) { const mg = kid(pg, HP, 'margin'); pageH = num(pg, 'height', 84186) - num(mg, 'top', 5668) - num(mg, 'bottom', 4252) - num(mg, 'header', 4252) - num(mg, 'footer', 4252) }
    let y = 0; for (const p of pps) y += layoutP(p, ctx, width, y);
    // 머리말·꼬리말·글상자 안 문단도 캐시가 없거나 바뀌었으면 채운다
    for (const sub of secDoc.getElementsByTagNameNS(HP, 'subList')) {
      const host = sub.parentNode; if (host && host.localName === 'tc') continue;
      let yy = 0, w = num(sub, 'textWidth', 0) || width; for (const p of kids(sub, HP, 'p')) yy += layoutP(p, ctx, w, yy);
    }
    if (ctx.made + ctx.fixed) { for (const sub of secDoc.getElementsByTagNameNS(HP, 'subList')) stack(sub, 0); stack(root, pageH > 10000 ? pageH : 0) }
    return ctx;
  }

  G.HWPXLAYOUT = { relayout, readHeader, _breakLines: breakLines, _charW: charW };
})(typeof window !== 'undefined' ? window : globalThis);
