// A small Word (.docx) writer. No outside packages: a .docx file is a zip of a few XML parts,
// and the zip and the escaping are the ones the Excel writer (xlsx.js) already uses. It writes
// what a call sheet and a credits list need: paragraphs, runs of text and tables.
//
// Sizes: twips (a twentieth of a point, 1440 to the inch) for widths, margins and spacing;
// points for text; eighths of a point for the weight of a line. Colours are six hex digits.
const XL = require('./xlsx');

const esc = XL.esc;
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const half = (pt) => Math.max(2, Math.round(Number(pt) * 2)); // Word counts text size in half points
const tw = (n) => Math.max(0, Math.round(Number(n) || 0));
const hex = (c) => (/^[0-9A-Fa-f]{6}$/.test(String(c || '')) ? String(c).toUpperCase() : 'auto');

// A run of text. o: b, i, caps, font, color, spacing (between letters, in points), size (points).
// A line break or a tab in the text is Word's own break or tab.
function run(text, o = {}) {
  const pr =
    (o.font ? `<w:rFonts w:ascii="${esc(o.font)}" w:hAnsi="${esc(o.font)}" w:cs="${esc(o.font)}"/>` : '') +
    (o.b ? '<w:b/><w:bCs/>' : '') +
    (o.i ? '<w:i/><w:iCs/>' : '') +
    (o.caps ? '<w:caps/>' : '') +
    (o.color ? `<w:color w:val="${hex(o.color)}"/>` : '') +
    (o.spacing ? `<w:spacing w:val="${Math.round(o.spacing * 20)}"/>` : '') +
    (o.size ? `<w:sz w:val="${half(o.size)}"/><w:szCs w:val="${half(o.size)}"/>` : '');
  const body = String(text == null ? '' : text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .split('\t')
        .map((s) => (s ? `<w:t xml:space="preserve">${esc(s)}</w:t>` : ''))
        .join('<w:tab/>')
    )
    .join('<w:br/>');
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${body}</w:r>`;
}

// A paragraph of runs. o: align ('center' or 'right'), before and after (twips), keepNext (stay
// on the page of the next paragraph), line (an exact height, for a spacer), tabRight (a tab stop
// at that place, for text on the right of the same line), border.bottom { sz, color }.
function para(runs, o = {}) {
  const b = o.border && o.border.bottom;
  const pr =
    (o.keepNext ? '<w:keepNext/>' : '') +
    (b ? `<w:pBdr><w:bottom w:val="single" w:sz="${tw(b.sz) || 4}" w:space="1" w:color="${hex(b.color)}"/></w:pBdr>` : '') +
    (o.tabRight ? `<w:tabs><w:tab w:val="right" w:pos="${tw(o.tabRight)}"/></w:tabs>` : '') +
    `<w:spacing w:before="${tw(o.before)}" w:after="${tw(o.after)}"${o.line ? ` w:line="${tw(o.line)}" w:lineRule="exact"` : ''}/>` +
    (o.align === 'center' || o.align === 'right' ? `<w:jc w:val="${o.align}"/>` : '');
  return `<w:p><w:pPr>${pr}</w:pPr>${(runs || []).join('')}</w:p>`;
}
// A thin empty line. Two tables with nothing between them would run together into one.
const spacer = (height = 60) => para([], { line: Math.max(20, height) });

// Column widths in twips, from weights, adding up to the whole width.
function widths(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const w = weights.map((x) => Math.floor((total * x) / sum));
  w[w.length - 1] += total - w.reduce((a, b) => a + b, 0);
  return w;
}

const SIDES = ['top', 'left', 'bottom', 'right'];
const line = (side, sz, color) =>
  color ? `<w:${side} w:val="single" w:sz="${tw(sz)}" w:space="0" w:color="${hex(color)}"/>` : `<w:${side} w:val="nil"/>`;
// A table. cols: the column widths in twips. rows: [{ head, cells: [{ body, fill, borders, valign, span }] }]:
// body is the cell's paragraphs, fill a background colour, borders { top, left, bottom, right }
// each { sz, color } (no colour: no line), valign 'bottom' or 'center', span the number of
// columns the cell takes. A head row comes again at the top of each page the table runs onto.
// o.border: the colour of the lines (none when left out), o.sz: their weight, o.margin { top,
// bottom, left, right }: the room inside each cell.
function table(cols, rows, o = {}) {
  const sz = o.sz || 4;
  const m = o.margin || {};
  const cell = (c, ws) => {
    const bd = c.borders
      ? `<w:tcBorders>${SIDES.filter((s) => s in c.borders)
          .map((s) => line(s, (c.borders[s] || {}).sz || sz, (c.borders[s] || {}).color))
          .join('')}</w:tcBorders>`
      : '';
    const pr =
      `<w:tcW w:w="${ws.reduce((a, b) => a + b, 0)}" w:type="dxa"/>` +
      (ws.length > 1 ? `<w:gridSpan w:val="${ws.length}"/>` : '') +
      bd +
      (c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(c.fill)}"/>` : '') +
      (c.valign === 'bottom' || c.valign === 'center' ? `<w:vAlign w:val="${c.valign}"/>` : '');
    return `<w:tc><w:tcPr>${pr}</w:tcPr>${c.body || para([])}</w:tc>`;
  };
  const tr = rows
    .map((r) => {
      const cells = [];
      let at = 0;
      for (const c of r.cells || []) {
        if (at >= cols.length) break;
        const span = Math.max(1, Math.min(cols.length - at, Math.round(Number(c.span) || 1)));
        cells.push(cell(c, cols.slice(at, at + span)));
        at += span;
      }
      for (; at < cols.length; at++) cells.push(cell({}, [cols[at]]));
      return `<w:tr><w:trPr><w:cantSplit/>${r.head ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
    })
    .join('');
  const lines = [...SIDES, 'insideH', 'insideV'].map((s) => line(s, sz, o.border)).join('');
  const mar = ['top', 'left', 'bottom', 'right'].map((s) => `<w:${s} w:w="${tw(m[s])}" w:type="dxa"/>`).join('');
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${cols.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${lines}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/><w:tblCellMar>${mar}</w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${tr}</w:tbl>`
  );
}

// The whole file, as the bytes to save. o: title (in the file's properties), body (paragraphs
// and tables), page { w, h } and margin in twips, font and size (points) of ordinary text, and
// footer: [left, right], the small grey line at the foot of every page.
function doc(o) {
  const pg = o.page || { w: 12240, h: 15840 };
  const mg = o.margin == null ? 720 : tw(o.margin);
  const font = esc(o.font || 'Arial');
  const when = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const foot = o.footer
    ? para([run(o.footer.filter((x) => x != null).join('\t'), { size: 7, color: '888888' })], { tabRight: pg.w - 2 * mg })
    : para([]);
  const files = [
    [
      '[Content_Types].xml',
      XML +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
        '</Types>',
    ],
    [
      '_rels/.rels',
      XML +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>` +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        `<Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/>` +
        '</Relationships>',
    ],
    [
      'word/document.xml',
      XML +
        `<w:document ${W} ${R}><w:body>${o.body || ''}${spacer(20)}` +
        `<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="${tw(pg.w)}" w:h="${tw(pg.h)}"/>` +
        `<w:pgMar w:top="${mg}" w:right="${mg}" w:bottom="${mg}" w:left="${mg}" w:header="360" w:footer="360" w:gutter="0"/>` +
        '</w:sectPr></w:body></w:document>',
    ],
    [
      'word/_rels/document.xml.rels',
      XML +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        `<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/>` +
        `<Relationship Id="rId2" Type="${REL}/settings" Target="settings.xml"/>` +
        `<Relationship Id="rId3" Type="${REL}/footer" Target="footer1.xml"/>` +
        '</Relationships>',
    ],
    [
      'word/styles.xml',
      XML +
        `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>` +
        `<w:rFonts w:ascii="${font}" w:eastAsia="${font}" w:hAnsi="${font}" w:cs="${font}"/>` +
        `<w:sz w:val="${half(o.size || 11)}"/><w:szCs w:val="${half(o.size || 11)}"/><w:lang w:val="en-US"/>` +
        '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
        '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/>' +
        '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
        '</w:styles>',
    ],
    [
      'word/settings.xml',
      XML +
        `<w:settings ${W}><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>` +
        '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>',
    ],
    ['word/footer1.xml', XML + `<w:ftr ${W} ${R}>${foot}</w:ftr>`],
    [
      'docProps/core.xml',
      XML +
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        `<dc:title>${esc(o.title || '')}</dc:title><dc:creator>EF Komanda</dc:creator>` +
        `<dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified>` +
        '</cp:coreProperties>',
    ],
    [
      'docProps/app.xml',
      XML +
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>EF Komanda</Application></Properties>',
    ],
  ];
  return XL.zip(files);
}

module.exports = { run, para, spacer, widths, table, doc };
