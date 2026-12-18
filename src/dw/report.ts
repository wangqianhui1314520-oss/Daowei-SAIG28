import JSZip from 'jszip';
import { label, requirements, type Project, type Point, type State } from './types.ts';

// Browser-side, offline XLSX snapshot. No macros, formulas, links, pictures, credentials,
// model prompts, floor plan data or personal check-in history enter the workbook.
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const tabs = ['项目总览', '点位明细', '整改清单'];
const columns = 'ABCDEFGH';
const colors = { done: '067652', issue: 'AE372A', missing: '495F78', review: '955B02' };
const action = {
  issue: '按要求整改后重拍',
  review: '请负责人复核，必要时补拍',
  missing: '现场确认并补打卡',
  done: '已验收',
};
const priority = { issue: 0, review: 1, missing: 2, done: 3 };

type Value = string | number;
type Entry = { point: Point; state: State; reason: string; at: string; zone: string };
type Row = { items: Value[]; styles: number[]; height?: number; merge?: boolean };
type Page = { rows: Row[]; widths: number[]; accent: string; filter?: number };

function escapeXML(value: string): string {
  return value
    // Reject XML 1.0 control characters but keep tabs and newlines in cell text.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
    .replace(/_x([0-9a-f]{4})_/gi, '_x005F_x$1_')
    .replaceAll('&', '&amp;')
    .replaceAll('>', '&gt;')
    .replaceAll('<', '&lt;');
}

function beijing(iso: string | number): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return '—';
  return new Date(time + 8 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
}

// Emit numeric data only from our counters; all project text is explicitly inlineStr,
// including strings starting with =, -, +, @ or text containing XML-looking tags.
function cell(address: string, value: Value, style: number): string {
  const start = `<c r="${address}" s="${style}"`;
  if (typeof value === 'number') return `${start} t="n"><v>${value}</v></c>`;
  return `${start} t="inlineStr"><is><t xml:space="preserve">${escapeXML(value)}</t></is></c>`;
}

function styleSheet() {
  // Chinese type and named styles, indexed once for all three sheets.
  const fonts = [
    ['203548', 11, false],
    ['FFFFFF', 16, true],
    ['50647C', 10, false],
    ['FFFFFF', 11, true],
    ['183B62', 12, true],
    ['1651AA', 19, true],
    ...Object.values(colors).map((c) => [c, 11, true]),
  ].map(
    ([color, size, bold]) =>
      `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Microsoft YaHei"/><family val="2"/></font>`,
  );
  const fills = ['none', 'gray125'].map((v) => `<fill><patternFill patternType="${v}"/></fill>`);
  for (const rgb of [
    '163656',
    'EFF4FA',
    '315C88',
    'FFFFFF',
    'F5F8FC',
    'E2EEFF',
    'E2F6EF',
    'FEEBE6',
    'EBF0F5',
    'FFF2D4',
  ]) {
    fills.push(
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`,
    );
  }
  function format(font: number, fill: number, left = false, pct = false) {
    return `<xf numFmtId="${pct ? 164 : 0}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="${left ? 'left' : 'center'}" vertical="center" wrapText="1"${left ? ' indent="1"' : ''}/></xf>`;
  }
  const formats = [
    format(0, 0),
    format(1, 2, true),
    format(2, 3, true),
    format(3, 4), // 0–3: base, title, caption, column headers
    format(0, 5),
    format(0, 6),
    format(0, 5, true),
    format(0, 6, true), // 4–7: body, alternating, centred or left
    format(4, 7),
    format(4, 7, false, true),
    format(5, 7),
    format(5, 7, false, true), // 8–11: subtotals and KPIs
    format(6, 8),
    format(7, 9),
    format(8, 10),
    format(9, 11), // 12–15: done, issue, missing, review
    format(0, 5, false, true),
    format(0, 6, false, true), // 16–17: percentages
  ];
  return (
    XML +
    `<styleSheet xmlns="${MAIN}">` +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts>' +
    `<fonts count="${fonts.length}">${fonts.join('')}</fonts>` +
    `<fills count="${fills.length}">${fills.join('')}</fills>` +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${formats.length}">${formats.join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
  );
}
const badge: Record<State, number> = { done: 12, issue: 13, missing: 14, review: 15 };

function measuredHeight(row: Row, widths: number[]) {
  if (row.height) return row.height;
  let lines = 1;
  row.items.forEach((v, i) => {
    const width = row.merge ? widths.reduce((a, b) => a + b) : widths[i];
    const count = String(v)
      .split(/\r?\n/)
      .reduce((sum, part) => {
        const units = Array.from(part).reduce(
          (n, c) => n + (c.charCodeAt(0) > 255 ? 2.3 : 1.15),
          0,
        );
        return sum + Math.max(1, Math.ceil(units / (width - 4)));
      }, 0);
    lines = Math.max(lines, count);
  });
  return Math.min(408, 14 + 18 * lines);
}

function sheet({ rows, widths, accent, filter }: Page) {
  const merges: string[] = [];
  const body = rows.map((row, idx) => {
    const n = idx + 1;
    if (row.merge) merges.push(`<mergeCell ref="A${n}:H${n}"/>`);
    const values = row.items
      .map((value, i) => cell(columns[i] + n, value, row.styles[i] ?? row.styles[0] ?? 0))
      .join('');
    return `<row r="${n}" ht="${measuredHeight(row, widths)}" customHeight="1">${values}</row>`;
  });
  const cols = widths.map(
    (width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`,
  );
  const pane = filter
    ? `<pane xSplit="2" ySplit="${filter}" topLeftCell="C${filter + 1}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C${filter + 1}" sqref="C${filter + 1}"/>`
    : '';
  return (
    XML +
    `<worksheet xmlns="${MAIN}">` +
    `<sheetPr><tabColor rgb="FF${accent}"/><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<dimension ref="A1:H${rows.length}"/>` +
    `<sheetViews><sheetView showGridLines="0" zoomScale="90" workbookViewId="0">${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="22"/>' +
    `<cols>${cols.join('')}</cols><sheetData>${body.join('')}</sheetData>` +
    (filter ? `<autoFilter ref="A${filter}:H${rows.length}"/>` : '') +
    `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` +
    '<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>' +
    '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
    '<headerFooter><oddFooter>&amp;L到位    项目内部使用&amp;R第 &amp;P 页 / 共 &amp;N 页</oddFooter></headerFooter></worksheet>'
  );
}

function banner(content: string, style = 2, height?: number): Row {
  return { items: [content], styles: [style], merge: true, height };
}
function header(items: string[]): Row {
  return { items, styles: [3], height: 30 };
}

function overview(entries: Entry[], title: Row[]): Page {
  const zones = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (!zones.has(entry.zone)) zones.set(entry.zone, []);
    zones.get(entry.zone)!.push(entry);
  }
  function totals(group: Entry[]) {
    const counts = { done: 0, issue: 0, missing: 0, review: 0 };
    for (const item of group) counts[item.state]++;
    const n = group.length;
    return [
      n,
      counts.done,
      counts.missing,
      counts.issue,
      counts.review,
      n - counts.done,
      n ? counts.done / n : '—',
    ];
  }
  const [n, done, missing, issue, review, todo, rate] = totals(entries);
  const rows: Row[] = [
    ...title,
    { items: [], styles: [], height: 9 },
    header(['验收完成率', '点位总数', '已打卡', '已完成', '缺项', '不符', '待复核', '未完成']),
    {
      items: [
        rate,
        n,
        entries.filter((e) => e.state !== 'missing').length,
        done,
        missing,
        issue,
        review,
        todo,
      ],
      styles: [11, 10, 10, 12, 14, 13, 15, 10],
      height: 42,
    },
    { items: [], styles: [], height: 14 },
    header([
      '施工区域',
      '点位总数',
      label.done,
      label.missing,
      label.issue,
      label.review,
      '未完成',
      '验收完成率',
    ]),
  ];
  let idx = 0;
  for (const [zone, group] of zones) {
    const alt = idx++ % 2;
    rows.push({ items: [zone, ...totals(group)], styles: [...Array(7).fill(4 + alt), 16 + alt] });
  }
  rows.push(
    {
      items: ['全场合计', n, done, missing, issue, review, todo, rate],
      styles: [8, 8, 8, 8, 8, 8, 8, 9],
      height: 34,
    },
    { items: [], styles: [], height: 12 },
    banner(
      '统计口径 每个点位只记一次，重拍不增加点位数。验收完成率 = 已完成点位数 ÷ 全部点位数。',
    ),
    banner('处理顺序 先整改不符项，再核查待复核项。缺项表示还没有有效打卡记录，请联系现场确认。'),
  );
  return { rows, widths: [22, 15, 15, 15, 15, 15, 15, 18], accent: '1754AB' };
}

function detail(entries: Entry[], title: Row[], openOnly: boolean): Page {
  const selected = openOnly
    ? entries
        .filter((e) => e.state !== 'done')
        .sort((a, b) => priority[a.state] - priority[b.state])
    : entries;
  const rows = [
    ...title,
    header([
      '点位编号',
      '点位名称',
      '施工区域',
      '责任人 / 班组',
      '验收状态',
      '最近打卡时间',
      openOnly ? '当前问题' : '验收要求',
      openOnly ? '处理建议' : '当前结论',
    ]),
  ];
  selected.forEach(({ point: p, state, reason, at, zone }, i) => {
    const bg = 4 + (i % 2);
    rows.push({
      items: [
        p.id,
        p.name,
        zone,
        p.owner || '待指派',
        label[state],
        at,
        openOnly ? reason : requirements(p),
        openOnly ? action[state] : reason,
      ],
      styles: [bg, bg, bg, bg, badge[state], bg, bg + 2, bg + 2],
    });
  });
  if (!selected.length)
    rows.push(
      banner(entries.length ? '所有点位已完成，目前没有待处理事项。' : '当前项目尚未建立点位。'),
    );
  return {
    rows,
    widths: [14, 19, 16, 19, 13, 23, 39, openOnly ? 27 : 44],
    accent: openOnly ? 'CD602D' : '067652',
    filter: selected.length ? 3 : undefined,
  };
}

export async function buildReport(project: Project): Promise<Uint8Array> {
  const exported = beijing(Date.now());
  const makeTitle = (idx: number) => [
    banner(`到位    /    ${tabs[idx]}      ·      ${project.name}`, 1, 44),
    banner(
      `${project.demo ? '演示项目' : '项目内部'}  / 导出于 ${exported}（北京时间）  / 按点位最新验收状态统计，报告不含照片`,
    ),
  ];
  // No iteration over submissions when summing: a re-shoot changes one point only.
  const entries: Entry[] = project.points.map((point) => {
    const latest = point.history?.[0];
    const checkedAt = latest?.at || point.lastCheckinAt;
    const state = point.status ?? latest?.status ?? 'missing';
    return {
      point,
      state,
      zone: point.zone || '未分区',
      at: checkedAt ? beijing(checkedAt) : '—',
      reason:
        point.reason ||
        latest?.reason ||
        (state === 'missing' ? '尚未收到有效打卡' : state === 'done' ? '验收通过' : action[state]),
    };
  });
  const pages = [
    overview(entries, makeTitle(0)),
    detail(entries, makeTitle(1), false),
    detail(entries, makeTitle(2), true),
  ];
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    XML +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      `<Override PartName="/xl/workbook.xml" ContentType="${MIME}sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${MIME}styles+xml"/>` +
      pages
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${MIME}worksheet+xml"/>`,
        )
        .join('') +
      '</Types>',
  );
  zip.file(
    '_rels/.rels',
    XML +
      `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    XML +
      `<Relationships xmlns="${PKG}">` +
      pages
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join('') +
      `<Relationship Id="rId4" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file(
    'xl/workbook.xml',
    XML +
      `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>` +
      tabs
        .map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('') +
      '</sheets></workbook>',
  );
  zip.file('xl/styles.xml', styleSheet());
  pages.forEach((page, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheet(page)));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function downloadReport(project: Project): Promise<void> {
  const data = await buildReport(project);
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: MIME + 'sheet' }));
  const link = document.createElement('a');
  link.href = url;
  const safeName = project.name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').slice(0, 65);
  link.download = `到位-${safeName}-施工进度表-${beijing(Date.now()).replace(/[ :]/g, '')}.xlsx`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
