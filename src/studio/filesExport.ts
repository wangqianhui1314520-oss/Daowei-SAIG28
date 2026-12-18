import JSZip from 'jszip';
import { library, validateDesign, type Design } from './model';
import { workbook } from './filesData';
import { localSVG, renderImage } from './filesImage';

export function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.download = name.replace(/[\\/:*?"<>|]/g, '-');
  const url = URL.createObjectURL(blob);
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function printPlan(plan: Design, svg: Blob) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('请允许弹出打印窗口，然后选择“另存为 PDF”');
  popup.opener = null;
  const doc = popup.document;
  doc.title = plan.name + ' · 场地平面图';
  const style = doc.createElement('style');
  style.textContent =
    '@page{size:A4 ' +
    (plan.width >= plan.depth ? 'landscape' : 'portrait') +
    ';margin:10mm}*{box-sizing:border-box;print-color-adjust:exact}body{margin:0;color:#173336;font:12px/1.5 "Microsoft YaHei",sans-serif}h1{font-size:20px;margin:0}header,footer{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap;padding:10px 0}header{justify-content:space-between;border-bottom:2px solid #007967}footer{border-top:1px solid #ddd}img{display:block;width:100%;height:70vh;object-fit:contain;padding:12px}span{display:flex;gap:6px;align-items:center}i{width:10px;height:10px;border-radius:2px}';
  doc.head.append(style);
  const header = doc.createElement('header'),
    title = doc.createElement('h1');
  title.textContent = doc.title;
  const visible = plan.items.filter((i) => !i.hidden);
  header.append(
    title,
    plan.width +
      ' × ' +
      plan.depth +
      ' m　·　' +
      visible.filter((i) => i.point).length +
      ' 个验收点位',
  );
  const img = doc.createElement('img'),
    footer = doc.createElement('footer');
  footer.append('图例');
  const legend = new Map<string, { color: string; count: number }>();
  for (const part of visible) {
    const key = library[part.kind]?.[0] || '其他';
    const type = legend.get(key) || { color: part.color, count: 0 };
    type.count++;
    legend.set(key, type);
  }
  for (const [name, type] of legend) {
    const label = doc.createElement('span'),
      chip = doc.createElement('i');
    chip.style.background = type.color;
    label.append(chip, name + ' × ' + type.count);
    footer.append(label);
  }
  const url = URL.createObjectURL(svg);
  img.src = url;
  doc.body.append(header, img, footer);
  try {
    await img.decode();
    popup.focus();
    popup.print();
  } catch (e) {
    popup.close();
    throw e;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportPlan(plan: Design, svg: string, format: string): Promise<void> {
  const name = plan.name || '场地平面图';
  if (format === 'json')
    return download(
      new Blob([JSON.stringify(validateDesign(plan))], { type: 'application/json' }),
      name + '.json',
    );
  if (format === 'xlsx') return download(await workbook(plan.items), name + '-点位.xlsx');
  const vector = localSVG(svg);
  if (format === 'svg') return download(vector, name + '.svg');
  if (format === 'pdf') return printPlan(plan, vector);
  if (format === 'zip') {
    const zip = new JSZip();
    zip.file('design.json', JSON.stringify(validateDesign(plan)));
    zip.file('平面图.svg', await vector.text());
    zip.file('点位.xlsx', await (await workbook(plan.items)).arrayBuffer());
    return download(
      await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 3 },
      }),
      name + '.zip',
    );
  }
  if (!['png', 'jpg', 'jpeg'].includes(format)) throw new Error('请选择图片、PDF 或工程格式');
  const page = await renderImage(vector, 3600, true);
  const blob = await new Promise<Blob | null>((resolve) =>
    page.toBlob(resolve, format === 'png' ? 'image/png' : 'image/jpeg', 0.94),
  );
  if (!blob) throw new Error('图片生成失败');
  download(blob, name + '.' + format);
}
