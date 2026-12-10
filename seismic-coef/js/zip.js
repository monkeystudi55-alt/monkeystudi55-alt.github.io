/* zip 읽기·쓰기 (브라우저 내장 압축 사용, 라이브러리 없음). 강우 앱의 zipPack/unzip을 다듬어 옮김 */
(function (G) {
  'use strict';
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 } })();
  const pipe = async (data, t) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(t)).arrayBuffer());

  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break }
    if (e < 0) throw new Error('압축(zip) 문서가 아닙니다. 한글은 .hwpx, Word는 .docx로 저장해 주세요');
    const n = dv.getUint16(e + 10, true); let o = dv.getUint32(e + 16, true); const out = [], dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(o, true) !== 0x02014b50) throw new Error('zip 목록을 읽지 못했습니다');
      const m = dv.getUint16(o + 10, true), cs = dv.getUint32(o + 20, true), nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
      const name = dec.decode(u8.subarray(o + 46, o + 46 + nl)); o += 46 + nl + xl + cl; if (name.endsWith('/')) continue;
      const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u8.subarray(ds, ds + cs); let data;
      if (m === 0) data = raw.slice();
      else if (m === 8) { if (!G.DecompressionStream) throw new Error('이 브라우저는 압축 해제를 지원하지 않습니다. 최신 Chrome·Edge·Safari를 써 주세요'); data = await pipe(raw, new DecompressionStream('deflate-raw')) }
      else throw new Error('지원하지 않는 압축 방식입니다 (' + m + ')');
      out.push({ name, data });
    }
    return out;
  }

  /* files=[{name,data(문자열|Uint8Array)}], 순서 유지. mimetype은 항상 무압축(HWPX·ODF 규칙) */
  async function pack(files, type) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF, dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = CRC(data); let body = data, m = 0;
      const fl = /[^\x00-\x7f]/.test(f.name) ? 0x0800 : 0;
      const store = f.name === 'mimetype' || /\.(png|jpe?g|gif|zip)$/i.test(f.name);
      if (!store && G.CompressionStream && data.length > 64) { try { const z = await pipe(data, new CompressionStream('deflate-raw')); if (z.length < data.length) { body = z; m = 8 } } catch (e) { } }
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, fl, true); h.setUint16(8, m, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, body);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, fl, true); c.setUint16(10, m, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      cen.push(new Uint8Array(c.buffer), name); off += 30 + name.length + body.length;
    }
    const csz = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: type || 'application/zip' });
  }

  /* ---------------- 엑셀(xlsx) 읽기·쓰기: 입력값 주고받기용 ---------------- */
  const SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  async function readXlsx(buf) {
    const files = await unzip(buf), dec = new TextDecoder(), get = n => { const f = files.find(x => x.name === n); return f ? new DOMParser().parseFromString(dec.decode(f.data), 'application/xml') : null };
    const wb = get('xl/workbook.xml'); if (!wb) throw new Error('엑셀(.xlsx) 파일이 아닙니다');
    const rels = get('xl/_rels/workbook.xml.rels'), relMap = {};
    if (rels) for (const r of rels.getElementsByTagName('Relationship')) relMap[r.getAttribute('Id')] = r.getAttribute('Target');
    const sst = get('xl/sharedStrings.xml'), strs = sst ? [...sst.getElementsByTagNameNS(SS, 'si')].map(si => [...si.getElementsByTagNameNS(SS, 't')].map(t => t.textContent).join('')) : [];
    const sheets = {};
    for (const s of wb.getElementsByTagNameNS(SS, 'sheet')) {
      const rid = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); let t = relMap[rid] || ''; t = t.replace(/^\/?xl\//, '').replace(/^\//, '');
      const d = get('xl/' + t); if (!d) continue;
      const rows = [];
      for (const c of d.getElementsByTagNameNS(SS, 'c')) {
        const ref = c.getAttribute('r') || '', m = ref.match(/^([A-Z]+)(\d+)$/); if (!m) continue;
        const col = [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1, row = +m[2] - 1, ty = c.getAttribute('t');
        const v = c.getElementsByTagNameNS(SS, 'v')[0]; let val = '';
        if (ty === 's') val = strs[+(v && v.textContent)] || '';
        else if (ty === 'inlineStr') val = [...c.getElementsByTagNameNS(SS, 't')].map(t => t.textContent).join('');
        else if (ty === 'b') val = v && v.textContent === '1' ? 'Y' : 'N';
        else if (v) { val = v.textContent; if (ty !== 'str' && ty !== 'e' && /^-?\d+(\.\d+)?(E-?\d+)?$/i.test(val)) val = String(Number(Number(val).toPrecision(12))) }
        (rows[row] = rows[row] || [])[col] = val;
      }
      sheets[s.getAttribute('name')] = Array.from(rows, r => Array.from(r || [], x => x == null ? '' : x));
    }
    return sheets;
  }
  /* sheets=[{name, rows:[[...]], widths:[...]}] 모든 칸을 '텍스트' 서식으로 (날짜·숫자 자동 변환 방지) */
  async function writeXlsx(sheets) {
    const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const col = i => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s };
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const files = [
      { name: '[Content_Types].xml', data: H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' },
      { name: '_rels/.rels', data: H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: H + `<workbook xmlns="${SS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` + sheets.map((s, i) => `<sheet name="${X(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', data: H + `<styleSheet xmlns="${SS}"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs></styleSheet>` },
    ];
    sheets.forEach((s, i) => {
      const n = Math.max(1, ...s.rows.map(r => r.length));
      const cols = '<cols>' + Array.from({ length: n }, (_, k) => `<col min="${k + 1}" max="${k + 1}" width="${(s.widths && s.widths[k]) || 14}" style="1" customWidth="1"/>`).join('') + '</cols>';
      const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => `<c r="${col(ci)}${ri + 1}" s="${ri === 0 ? 2 : 1}" t="inlineStr"><is><t xml:space="preserve">${X(v == null ? '' : v)}</t></is></c>`).join('') + '</row>').join('');
      files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: H + `<worksheet xmlns="${SS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${rows}</sheetData></worksheet>` });
    });
    return pack(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  G.ZIP = { unzip, pack, readXlsx, writeXlsx, CRC };
})(typeof window !== 'undefined' ? window : globalThis);
