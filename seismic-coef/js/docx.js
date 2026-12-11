/* 간단한 DOCX 작성기: 제목·문단·표(가로·세로 병합)·그림. 외부 라이브러리 없이 ZIP.pack 사용. */
(function (G) {
  const X = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const TW = 9638; // A4 본문 폭(twip): 210mm - 좌우 20mm
  const EMU_MM = 36000;
  function run(t, o = {}) {
    const rpr = (o.b ? '<w:b/>' : '') + (o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : '') + (o.color ? `<w:color w:val="${o.color}"/>` : '');
    return `<w:r>${rpr ? '<w:rPr>' + rpr + '</w:rPr>' : ''}<w:t xml:space="preserve">${X(t)}</w:t></w:r>`;
  }
  function para(t, style, o = {}) {
    const ppr = (style ? `<w:pStyle w:val="${style}"/>` : '') + (o.keep ? '<w:keepNext/>' : '') + (o.sp ? `<w:spacing w:before="${o.sp[0]}" w:after="${o.sp[1]}"/>` : '') + (o.jc ? `<w:jc w:val="${o.jc}"/>` : '');
    return `<w:p>${ppr ? '<w:pPr>' + ppr + '</w:pPr>' : ''}${o.raw ? t : run(t, o)}</w:p>`;
  }
  function drawing(img, id) {
    const cx = Math.round(img.w * EMU_MM), cy = Math.round(img.h * EMU_MM);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="그림 ${id}" descr="${X(img.alt || '')}"/>` +
      `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${img.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  // grid: 행 목록, 칸 = null(덮임) | {t|img, cs, rs, head, left}
  function table(grid, ratio, ctx) {
    const ws = ratio.map(r => Math.round(TW * r / ratio.reduce((a, b) => a + b, 0)));
    const ncol = ratio.length, cover = grid.map(() => new Array(ncol).fill(null));
    grid.forEach((row, r) => row.forEach((c, k) => { if (c && (c.rs || 1) > 1) for (let i = 1; i < c.rs; i++) cover[r + i][k] = c }));
    const bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('');
    let o = `<w:tbl><w:tblPr><w:tblW w:w="${TW}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${bd}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
    grid.forEach((row, r) => {
      o += `<w:tr>${r === 0 && row.every(c => !c || c.head) ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}`;
      for (let k = 0; k < ncol; k++) {
        const c = row[k];
        if (!c) {
          const v = cover[r][k];
          if (v) { const cs = v.cs || 1; o += `<w:tc><w:tcPr><w:tcW w:w="${ws.slice(k, k + cs).reduce((a, b) => a + b, 0)}" w:type="dxa"/>${cs > 1 ? `<w:gridSpan w:val="${cs}"/>` : ''}<w:vMerge/>${v.head ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}</w:tcPr><w:p/></w:tc>`; k += cs - 1 }
          continue;
        }
        const cs = c.cs || 1, w = ws.slice(k, k + cs).reduce((a, b) => a + b, 0);
        const pr = `<w:tcW w:w="${w}" w:type="dxa"/>${cs > 1 ? `<w:gridSpan w:val="${cs}"/>` : ''}${(c.rs || 1) > 1 ? '<w:vMerge w:val="restart"/>' : ''}${c.head ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}<w:vAlign w:val="center"/>`;
        const body = c.img ? para(drawing(c.img, ++ctx.id), 'Cell', { raw: 1 }) : para(ctx.v(c.t), 'Cell', { b: c.head, jc: c.left ? 'left' : 'center' });
        o += `<w:tc><w:tcPr>${pr}</w:tcPr>${body}</w:tc>`;
        k += cs - 1;
      }
      o += '</w:tr>';
    });
    return o + '</w:tbl>';
  }
  async function build(blocks, vars, images) {
    const v = s => String(s).replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k) => vars[k] != null ? vars[k] : '');
    const ctx = { id: 0, v }, media = [];
    images.forEach((im, i) => { im.rid = 'rIdImg' + (i + 1); media.push({ name: `word/media/image${i + 1}.jpg`, data: im.data }) });
    const img = k => images.find(i => i.key === k);
    let body = '';
    for (const b of blocks) {
      const [k] = b;
      if (k === 'title') body += para(v(b[1]), 'Title');
      else if (k === 'h1') body += para(v(b[1]), 'Heading1');
      else if (k === 'h2') body += para(v(b[1]), 'Heading2');
      else if (k === 'p') body += para(v(b[1]), 'Body');
      else if (k === 'note') body += para(v(b[1]), 'Note');
      else if (k === 'cap') body += para(v(b[1]), 'Caption');
      else if (k === 'img') { const im = img(b[1]); if (im) body += para(drawing(im, ++ctx.id), 'Figure', { raw: 1 }) }
      else if (k === 'grid') {
        const g = b[1].map(row => row.map(c => c && c.imgKey ? Object.assign({}, c, { img: img(c.imgKey) || null, t: img(c.imgKey) ? null : '' }) : c));
        body += table(g, b[2], ctx) + para('', 'After');
      }
    }
    const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1134" w:bottom="1418" w:left="1134" w:header="851" w:footer="851" w:gutter="0"/></w:sectPr>';
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const st = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${extra}<w:pPr>${ppr}</w:pPr>${rpr ? '<w:rPr>' + rpr + '</w:rPr>' : ''}</w:style>`;
    const styles = H + `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:eastAsia="Malgun Gothic" w:hAnsi="Malgun Gothic" w:cs="Malgun Gothic"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
      st('Title', 'Title', '<w:jc w:val="center"/><w:spacing w:before="0" w:after="480"/>', '<w:b/><w:sz w:val="32"/><w:szCs w:val="32"/>') +
      st('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="480" w:after="200"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="26"/><w:szCs w:val="26"/>') +
      st('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="280" w:after="140"/><w:ind w:left="200"/><w:outlineLvl w:val="1"/>', '<w:b/><w:sz w:val="22"/><w:szCs w:val="22"/>') +
      st('Body', 'Body Text', '<w:spacing w:before="0" w:after="160" w:line="360" w:lineRule="auto"/><w:ind w:left="200"/><w:jc w:val="both"/>', '') +
      st('Note', 'Note', '<w:spacing w:before="60" w:after="240"/><w:ind w:left="200"/>', '<w:color w:val="444444"/><w:sz w:val="18"/><w:szCs w:val="18"/>') +
      st('Caption', 'caption', '<w:keepNext/><w:jc w:val="center"/><w:spacing w:before="200" w:after="120"/>', '<w:b/><w:sz w:val="19"/><w:szCs w:val="19"/>') +
      st('Figure', 'Figure', '<w:keepNext/><w:jc w:val="center"/><w:spacing w:before="200" w:after="60"/>', '') +
      st('Cell', 'Table Cell', '<w:jc w:val="center"/><w:spacing w:before="0" w:after="0" w:line="260" w:lineRule="auto"/>', '<w:sz w:val="19"/><w:szCs w:val="19"/>') +
      st('After', 'After Table', '<w:spacing w:before="0" w:after="200"/>', '<w:sz w:val="8"/>') +
      '</w:styles>';
    const doc = H + `<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;
    const rels = H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      images.map((im, i) => `<Relationship Id="${im.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.jpg"/>`).join('') + '</Relationships>';
    const ct = H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    const root = H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    return G.ZIP.pack([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: root }, { name: 'word/document.xml', data: doc }, { name: 'word/_rels/document.xml.rels', data: rels }, { name: 'word/styles.xml', data: styles }, ...media],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
  G.DOCX = { build };
})(window);
