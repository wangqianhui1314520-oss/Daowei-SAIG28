import { makePart, validateDesign, type Design } from './model';
import type {
  IDxf,
  IEntity,
  IArcEntity,
  ILwpolylineEntity,
  ITextEntity,
  IMtextEntity,
  IInsertEntity,
} from 'dxf-parser';

type Vec = { x: number; y: number };
type Stroke = { a: Vec; b: Vec; kind: string; name: string; angle?: number };
export const units = [
  { code: 4, label: '毫米', value: 0.001 },
  { code: 5, label: '厘米', value: 0.01 },
  { code: 6, label: '米', value: 1 },
  { code: 1, label: '英寸', value: 0.0254 },
  { code: 2, label: '英尺', value: 0.3048 },
];

export async function parseCad(text: string) {
  if (!/\bENTITIES\b/i.test(text) || !/\bEOF\b/i.test(text) || text.includes('\0'))
    throw new Error('请另存为未加密的 ASCII DXF 文件');
  const { default: DxfParser } = await import('dxf-parser');
  const doc = new DxfParser().parseSync(text);
  if (!doc) throw new Error('DXF 文件格式有误');
  return collect(doc);
}
function collect(doc: IDxf) {
  const strokes: Stroke[] = [];
  let visited = 0,
    ignored = 0;
  function push(a: Vec, b: Vec, kind = 'wall', name = '墙体', angle = 0) {
    if (strokes.length >= 1000) throw new Error('DXF 展开后超过 1000 个构件，请分层精简后导入');
    if (![a.x, a.y, b.x, b.y, angle].every(Number.isFinite)) throw new Error('图元坐标无效');
    if (a.x !== b.x || a.y !== b.y) strokes.push({ a, b, kind, name, angle });
  }
  function visit(entities: IEntity[], map: (v: Vec) => Vec, depth = 0) {
    if (depth > 12) throw new Error('图块嵌套过深');
    for (const entity of entities) {
      if (++visited > 10000) throw new Error('图元数量过多，请精简文件');
      if (entity.inPaperSpace || entity.visible === false) continue;
      const name = entity.layer && entity.layer !== '0' ? entity.layer.slice(0, 30) : '墙体';
      switch (entity.type) {
        case 'LINE':
        case 'LWPOLYLINE':
        case 'POLYLINE':
        case '3DFACE': {
          const line = entity as ILwpolylineEntity;
          const vs = line.vertices || [];
          for (let i = 1; i < vs.length; i++) push(map(vs[i - 1]), map(vs[i]), 'wall', name);
          if ((line.shape || entity.type === '3DFACE') && vs.length > 2)
            push(map(vs[vs.length - 1]), map(vs[0]), 'wall', name);
          break;
        }
        case 'CIRCLE':
        case 'ARC': {
          const {
            center: { x, y },
            radius: r,
            startAngle: start,
            endAngle: end,
          } = entity as IArcEntity;
          if (entity.type === 'CIRCLE')
            push(map({ x: x - r, y: y - r }), map({ x: x + r, y: y + r }), 'column', '圆柱');
          else {
            const sweep = end - start + (end <= start ? 2 * Math.PI : 0),
              steps = Math.min(36, Math.max(2, Math.ceil(sweep * 6)));
            const at = (i: number) =>
              map({
                x: x + r * Math.cos(start + (i * sweep) / steps),
                y: y + r * Math.sin(start + (i * sweep) / steps),
              });
            for (let i = 1; i <= steps; i++) push(at(i - 1), at(i), 'wall', name);
          }
          break;
        }
        case 'TEXT':
        case 'MTEXT': {
          const label = entity as ITextEntity & IMtextEntity;
          const a = label.startPoint || label.position,
            h = label.textHeight || label.height || 1;
          const content = label.text?.replace(/\\P/g, ' ').trim().slice(0, 32);
          if (content && a)
            push(
              map(a),
              map({ x: a.x + h * content.length, y: a.y + h }),
              'text',
              content,
              -(label.rotation || 0),
            );
          break;
        }
        case 'INSERT': {
          const ref = entity as IInsertEntity;
          const block = doc.blocks?.[ref.name];
          if (!block?.entities || block.xrefPath) {
            ignored++;
            break;
          }
          const rad = ((ref.rotation || 0) * Math.PI) / 180,
            s = Math.sin(rad),
            c = Math.cos(rad);
          visit(
            block.entities,
            (p) => {
              const x = (p.x - (block.position?.x || 0)) * (ref.xScale || 1),
                y = (p.y - (block.position?.y || 0)) * (ref.yScale || 1);
              return map({ x: ref.position.x + x * c - y * s, y: ref.position.y + x * s + y * c });
            },
            depth + 1,
          );
          break;
        }
        default:
          ignored++;
      }
    }
  }
  visit(doc.entities || [], (p) => p);
  if (!strokes.length) throw new Error('未找到模型空间内支持的 DXF 图元');
  const points = strokes.flatMap((s) => [s.a, s.b]);
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x0 = Math.min(...xs),
    y0 = Math.max(...ys);
  const width = Math.max(...xs) - x0,
    depth = y0 - Math.min(...ys);
  const unit =
    units.find((u) => u.code === doc.header?.$INSUNITS)?.value ??
    (Math.max(width, depth) > 1000 ? 0.001 : 1);
  return { strokes, x0, y0, width, depth, unit, ignored };
}
export type Cad = Awaited<ReturnType<typeof parseCad>>;

export function cadPlan(cad: Cad, scale: number, name: string): Design {
  const width = Math.max(1, cad.width * scale),
    depth = Math.max(1, cad.depth * scale);
  if (width > 1000 || depth > 1000) throw new Error('图纸超过 1000 米，请核对图纸单位');
  const items = cad.strokes.map(({ a, b, kind, name, angle }) => {
    const dx = (b.x - a.x) * scale,
      dy = (a.y - b.y) * scale;
    const x = ((a.x + b.x) / 2 - cad.x0) * scale + (width - cad.width * scale) / 2;
    const y = (cad.y0 - (a.y + b.y) / 2) * scale + (depth - cad.depth * scale) / 2;
    const w = kind === 'wall' ? Math.hypot(dx, dy) : Math.abs(dx);
    const d = kind === 'wall' ? 0.1 : Math.abs(dy);
    return makePart(kind, x, y, {
      name,
      w: Math.max(0.01, w),
      d: Math.max(0.01, d),
      angle: kind === 'wall' ? (Math.atan2(dy, dx) * 180) / Math.PI : angle,
    });
  });
  return validateDesign({ name, width, depth, items });
}
