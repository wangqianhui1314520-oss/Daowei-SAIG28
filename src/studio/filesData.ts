import JSZip from 'jszip';
import { makePart, validateDesign, type Design, type Part } from './model';

export const MiB = 1024 * 1024;
export const designLimit = 32 * MiB;
export async function openZip(file: File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  if (Object.keys(zip.files).length > 2048) throw new Error('压缩包包含过多文件');
  return zip;
}

// Only read fixed, known entries. Limit inflated bytes as they stream, independent of archive metadata.
function readText(entry: JSZip.JSZipObject | null, limit: number): Promise<string> {
  if (!entry || entry.dir || entry.name !== entry.unsafeOriginalName)
    throw new Error('文件包缺少有效的设计或表格数据');
  type TextEntry = JSZip.JSZipObject & {
    internalStream: (type: 'uint8array') => JSZip.JSZipStreamHelper<Uint8Array>;
  };
  const source = (entry as TextEntry).internalStream('uint8array');
  return new Promise((resolve, reject) => {
    let size = 0,
      content = '';
    const decoder = new TextDecoder('utf-8', { fatal: true });
    source
      .on('data', (chunk) => {
        size += chunk.length;
        try {
          if (size > limit) throw new Error('文件解压后的数据过大，请精简后重试');
          content += decoder.decode(chunk, { stream: true });
        } catch (e) {
          source.pause();
          reject(e);
        }
      })
      .on('error', reject)
      .on('end', () => {
        try {
          resolve(content + decoder.decode());
        } catch (e) {
          reject(e);
        }
      })
      .resume();
  });
}

export async function readProject(file: File) {
  const text = /\.zip$/i.test(file.name)
    ? await readText((await openZip(file)).file('design.json'), designLimit)
    : await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    throw new Error('设计 JSON 格式有误');
  }
  return validateDesign(data);
}

function parseXml(xml: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('工作表包含不支持的声明');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('工作表 XML 损坏');
  return doc;
}
function tags(node: Element | Document, name: string) {
  return Array.from(node.getElementsByTagNameNS('*', name));
}
export async function readWorkbook(file: File) {
  const zip = await openZip(file);
  const shared = zip.file('xl/sharedStrings.xml');
  const pool = shared
    ? tags(parseXml(await readText(shared, 3 * MiB)), 'si').map((el) => el.textContent || '')
    : [];
  const rows = tags(parseXml(await readText(zip.file('xl/worksheets/sheet1.xml'), 5 * MiB)), 'row');
  if (rows.length > 2500) throw new Error('请移除空行或拆分表格，每次最多导入 1000 个点位');
  return rows.map((row) => {
    const line: string[] = [];
    for (const cell of tags(row, 'c')) {
      const col = (cell.getAttribute('r') || '').match(/^[A-Z]+/)?.[0];
      const i = col
        ? Array.from(col).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
        : line.length;
      if (i >= 100) continue;
      const type = cell.getAttribute('t');
      // Never evaluate formulas or resolve links.
      if (tags(cell, 'f').length) throw new Error('请将工作表公式粘贴为值后再导入');
      const value = tags(cell, 'v')[0]?.textContent || '';
      line[i] = (
        type === 's'
          ? pool[Number(value)] || ''
          : type === 'inlineStr'
            ? cell.textContent || ''
            : value
      ).trim();
    }
    return line;
  });
}

export async function readPlain(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}

export function csvRows(text: string) {
  const sep = text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let line: string[] = [],
    field = '',
    quoted = false;
  text = text.replace(/\r\n?/g, '\n') + '\n';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === sep || char === '\n')) {
      line.push(field.trim());
      field = '';
      if (char === '\n') {
        rows.push(line);
        line = [];
      }
    } else field += char;
  }
  if (quoted) throw new Error('CSV 中有未关闭的引号');
  return rows;
}
const columns = [
  '编号',
  '名称',
  'X',
  'Y',
  '负责人',
  '区域',
  '标题',
  '主色',
  '左立牌',
  '右立牌',
  '验收要求',
];

export function tableParts(rows: string[][], plan: Design) {
  const data = rows.filter((row) => row.some(Boolean));
  const headers =
    data.shift()?.map((x) => x.toLowerCase().replace(/\s|[（(](m|米)[）)]/g, '')) || [];
  const find = (...names: string[]) => headers.findIndex((h) => names.includes(h));
  const indexes = [
    find('编号', '点位编号', 'id'),
    find('名称', '点位名称', 'name'),
    find('x', 'x坐标', '横坐标'),
    find('y', 'y坐标', '纵坐标'),
    find('负责人', 'owner'),
    find('区域', '分区', 'zone'),
    find('标题', 'title'),
    find('主色', '颜色', 'color'),
    find('左立牌', 'left'),
    find('右立牌', 'right'),
    find('验收要求', '验收标准', '备注', 'notes'),
  ];
  if (indexes.slice(0, 4).includes(-1))
    throw new Error('首行缺少「编号、名称、X、Y」列，请按模板填写');
  if (!data.length || data.length > 1000) throw new Error('请填写 1–1000 个点位');
  const seen = new Set<string>();
  return data.map((row, i) => {
    const cells = indexes.map((j) => row[j] || '');
    const [code, name, xText, yText, owner, zone, title, color, left, right, notes] = cells;
    const id = code.toUpperCase(),
      x = Number(xText),
      y = Number(yText);
    const line = '第 ' + (i + 2) + ' 行：';
    if (!/^[A-Z0-9_-]{1,16}$/.test(id))
      throw new Error(line + '编号须为 1–16 位字母、数字、短横线或下划线');
    if (seen.has(id)) throw new Error(line + '编号重复 ' + id);
    seen.add(id);
    if (!name) throw new Error(line + '名称为空');
    if (!xText || !yText || !(x >= 0 && y >= 0 && x <= plan.width && y <= plan.depth))
      throw new Error(line + '坐标需在当前场地内（单位：米）');
    const max = [16, 32, 32, 32, 24, 20, 60, 14, 8, 8, 150];
    cells.forEach((c, k) => {
      if (c.length > max[k] || /[\r\n\t]/.test(c))
        throw new Error(line + columns[k] + '含换行或超过 ' + max[k] + ' 字');
    });
    const yes = (s: string) => /^(是|有|true|1|y|yes|√|✓)$/i.test(s);
    const point = {
      id,
      owner: owner || '现场组',
      zone: zone || '主场',
      title,
      color,
      left: yes(left),
      right: yes(right),
      notes,
      ref: '',
    };
    const side = Math.min(0.8, Math.min(plan.width, plan.depth) / 16);
    return makePart('sign', x, y, { name, w: side, d: side, point });
  });
}

export function appendTable(plan: Design, items: Part[]): Design {
  const ids = new Set(plan.items.map((i) => i.point?.id.toUpperCase()));
  const conflict = items.find((i) => ids.has(i.point?.id));
  if (conflict) throw new Error('与场地已有点位重复：' + conflict.point?.id + '，请修改编号');
  return validateDesign({ ...plan, items: [...plan.items, ...items] });
}

// Minimal, offline XLSX. Text is stored literally (inlineStr), not as formulas.
export async function workbook(items: Part[]) {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
      mime +
      'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' +
      mime +
      'worksheet+xml"/></Types>',
  );
  function link(target: string, type: string) {
    return (
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
      rel +
      '/' +
      type +
      '" Target="' +
      target +
      '"/></Relationships>'
    );
  }
  zip.file('_rels/.rels', link('xl/workbook.xml', 'officeDocument'));
  zip.file('xl/_rels/workbook.xml.rels', link('worksheets/sheet1.xml', 'worksheet'));
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns="' +
      main +
      '" xmlns:r="' +
      rel +
      '"><sheets><sheet name="点位" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  const rows: (string | number)[][] = [columns];
  for (const item of items) {
    const p = item.point;
    if (p)
      rows.push([
        p.id,
        item.name,
        item.x,
        item.y,
        p.owner,
        p.zone,
        p.title,
        p.color,
        p.left ? '是' : '否',
        p.right ? '是' : '否',
        p.notes,
      ]);
  }
  const body = rows
    .map(
      (line, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        line
          .map((v, k) => {
            const ref = String.fromCharCode(65 + k) + (i + 1);
            return typeof v === 'number'
              ? '<c r="' + ref + '"><v>' + v + '</v></c>'
              : '<c r="' +
                  ref +
                  '" t="inlineStr"><is><t>' +
                  v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
                  '</t></is></c>';
          })
          .join('') +
        '</row>',
    )
    .join('');
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet xmlns="' +
      main +
      '"><cols><col min="1" max="10" width="16" customWidth="1"/><col min="11" max="11" width="48" customWidth="1"/></cols><sheetData>' +
      body +
      '</sheetData></worksheet>',
  );
  return zip.generateAsync({ type: 'blob', mimeType: mime + 'sheet', compression: 'DEFLATE' });
}
