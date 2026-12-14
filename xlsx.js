/* ============================================================
   Excel (.xlsx) writer — no dependencies
   ------------------------------------------------------------
   A CSV opens in Excel, but it cannot carry formatting, column widths, frozen
   headers, or numbers that are actually numbers. A club officer asking for
   "excel view" means a file that opens looking like a spreadsheet.

   An .xlsx is a ZIP of XML parts. This writes the four that matter (content
   types, workbook, worksheet, styles) plus a shared-strings-free inline string
   form, so no lookup table is needed. Node's zlib does the compression.
   ============================================================ */
'use strict';
const zlib = require('zlib');

/* ------------------------------------------------------------- ZIP ---- */
/* A minimal ZIP writer: local header + data per entry, then the central
   directory. Enough for Excel, which is the only consumer. */
function crc32(buf) {
  let table = crc32._t;
  if (!table) {
    table = crc32._t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xFF];
  return (crc ^ -1) >>> 0;
}

function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() / 2)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  files.forEach(f => {
    const name = Buffer.from(f.name, 'utf8');
    const raw = Buffer.from(f.data, 'utf8');
    /* Deflate, but fall back to store if deflate comes out larger — for tiny
       parts it sometimes does, and Excel does not care either way. */
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const body = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0, 6);            // flags
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);           // extra
    chunks.push(local, name, body);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);              // version made by
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(dosTime, 12);
    cd.writeUInt16LE(dosDate, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);

    offset += local.length + name.length + body.length;
  });

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([Buffer.concat(chunks), centralBuf, end]);
}

/* ----------------------------------------------------------- XML ---- */
/* Escapes text for XML and strips the control characters Excel refuses to
   open (anything below 0x20 except tab/newline). A stray 0x1B from a pasted
   answer is enough to make Excel declare the file corrupt. */
function xesc(v) {
  return String(v == null ? '' : v)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function colName(n) {
  let s = '';
  n += 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/* Decide a cell's type. Phone numbers, registration ids and anything with a
   leading zero must stay text or Excel eats the zero and turns 98470… into
   scientific notation — the classic reason a phone column is useless after
   export. */
function cellType(value, forced) {
  if (forced) return forced;
  if (value == null || value === '') return 'blank';
  if (typeof value === 'number') return 'number';
  const s = String(value);
  if (/^-?\d+(\.\d+)?$/.test(s) && s.length <= 11 && !/^0\d/.test(s)) return 'number';
  if (/^(true|false)$/i.test(s)) return 'bool';
  return 'text';
}

/**
 * build({ name, columns, rows, sheetName, title })
 *   columns: [{ key, label, type? }]
 *   rows:    [{ key: value }]
 *   frozen:  lock the header row (default true)
 */
function build(opts) {
  const columns = opts.columns || [];
  const rows = opts.rows || [];
  const sheetName = String(opts.sheetName || 'Sheet1').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet1';

  /* Column widths from the widest thing that will appear in them, capped so
     one long answer cannot make a column 400 characters wide. */
  const widths = columns.map(c => {
    let w = String(c.label || '').length;
    rows.slice(0, 400).forEach(r => {
      const v = r[c.key];
      const len = String(v == null ? '' : v).length;
      if (len > w) w = len;
    });
    return Math.max(9, Math.min(42, w + 3));
  });

  const sheetRows = [];
  /* Row 1: header, bold and frozen. */
  sheetRows.push('<row r="1" ht="22" customHeight="1">' + columns.map((c, i) =>
    `<c r="${colName(i)}1" t="inlineStr" s="1"><is><t>${xesc(c.label)}</t></is></c>`
  ).join('') + '</row>');

  rows.forEach((r, ri) => {
    const rowNum = ri + 2;
    sheetRows.push(`<row r="${rowNum}">` + columns.map((c, ci) => {
      const ref = colName(ci) + rowNum;
      const v = r[c.key];
      const t = cellType(v, c.type === 'text' ? 'text' : null);
      if (t === 'blank') return '';
      if (t === 'number') return `<c r="${ref}"><v>${Number(v)}</v></c>`;
      if (t === 'bool') return `<c r="${ref}" t="b"><v>${/^true$/i.test(String(v)) ? 1 : 0}</v></c>`;
      /* An answer beginning with = + - @ is a formula injection attempt if it
         ever gets imported; prefixing an apostrophe keeps it as text. */
      const safe = /^[=+\-@]/.test(String(v)) ? "'" + v : v;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xesc(safe)}</t></is></c>`;
    }).join('') + '</row>');
  });

  const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[i]}" customWidth="1"/>`).join('');
  const lastRef = colName(Math.max(0, columns.length - 1)) + Math.max(1, rows.length + 1);

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${lastRef}"/>
<sheetViews><sheetView workbookViewId="0" tabSelected="1">${opts.frozen === false ? '' : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="17"/>
<cols>${cols}</cols>
<sheetData>${sheetRows.join('')}</sheetData>
<autoFilter ref="A1:${lastRef}"/>
</worksheet>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0E6A50"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
</cellXfs>
</styleSheet>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${xesc(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  return zip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: sheet }
  ]);
}

module.exports = { build, zip, crc32, cellType, colName, xesc };
