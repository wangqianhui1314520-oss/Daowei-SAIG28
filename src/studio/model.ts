import type { Point, Project } from '../dw/types';
export type Spec = Pick<
  Point,
  'id' | 'owner' | 'zone' | 'title' | 'color' | 'left' | 'right' | 'notes' | 'ref'
>;
export type Part = {
  id: string;
  kind: string;
  name: string;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  angle: number;
  color: string;
  opacity: number;
  hidden?: boolean;
  locked?: boolean;
  group?: string;
  texture?: string;
  model?: string;
  vertices?: [number, number][];
  point?: Spec;
};
export interface Design {
  width: number;
  depth: number;
  name: string;
  items: Part[];
  floor?: string;
}
export const palette = [
  '#10866f',
  '#467bc1',
  '#d78639',
  '#8967b8',
  '#d85352',
  '#597580',
  '#95aa60',
  '#1f3739',
];
export const library: Record<string, [string, number, number, number, number, string]> = {
  stage: ['主舞台', 6, 2.8, 0.6, 0, '舞美'],
  screen: ['LED 屏', 4, 0.25, 2.5, 1, '舞美'],
  truss: ['桁架', 4, 0.4, 3.5, 5, '舞美'],
  light: ['灯光', 0.55, 0.5, 0.9, 2, '舞美'],
  speaker: ['音响', 0.65, 0.6, 1.4, 7, '舞美'],
  booth: ['标准展位', 3, 3, 2.4, 2, '展陈'],
  desk: ['签到台', 3, 1, 1.1, 1, '展陈'],
  display: ['展柜', 1.8, 0.7, 1.5, 3, '展陈'],
  sign: ['立牌', 1, 0.34, 2, 3, '展陈'],
  table: ['桌子', 1.6, 0.8, 0.78, 2, '设施'],
  seat: ['座椅', 0.55, 0.55, 0.86, 5, '设施'],
  plant: ['绿植', 0.75, 0.75, 1.3, 6, '设施'],
  rail: ['围栏', 2, 0.14, 1, 5, '设施'],
  exit: ['安全出口', 1.6, 0.38, 2.3, 0, '设施'],
  fire: ['灭火器', 0.4, 0.35, 0.72, 4, '设施'],
  wall: ['墙体', 4, 0.18, 3, 5, '建筑'],
  door: ['门', 1, 0.2, 2.2, 5, '建筑'],
  window: ['窗', 1.8, 0.2, 1.5, 1, '建筑'],
  column: ['立柱', 0.6, 0.6, 3, 5, '建筑'],
  stairs: ['楼梯', 1.8, 2, 0.9, 5, '建筑'],
  area: ['矩形区域', 4, 3, 0.02, 1, '标注'],
  polygon: ['异形区', 3, 2, 0.02, 0, '标注'],
  arrow: ['动线', 3, 0.44, 0.02, 0, '标注'],
  text: ['文字', 2, 0.55, 0.02, 7, '标注'],
  measure: ['标尺', 3, 0.25, 0.02, 5, '标注'],
  model: ['模型', 1, 1, 1, 5, '模型'],
};
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + Math.random().toString(36).slice(2);
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const round = (v: number) => Math.round(v * 1000) / 1000;
export function makePart(kind: string, x: number, y: number, changes: Partial<Part> = {}): Part {
  if (!Object.hasOwn(library, kind)) kind = 'area';
  const [name, w, d, h, c] = library[kind];
  return {
    id: uid(),
    kind,
    x: round(x),
    y: round(y),
    w,
    d,
    h,
    color: palette[c],
    name,
    angle: 0,
    opacity: 1,
    ...changes,
  };
}
export function spec(id: string): Spec {
  return {
    id,
    owner: '现场组',
    zone: '现场区',
    color: '',
    title: '',
    left: false,
    right: false,
    notes: '',
    ref: '',
  };
}
export function nextSpec(plan: Design, project?: Project): Spec {
  const used = new Set([
    ...plan.items.map((i) => i.point?.id),
    ...(project?.points.map((p) => p.id) ?? []),
  ]);
  for (let i = 1; ; i++) {
    const code = 'P' + String(i).padStart(2, '0');
    if (!used.has(code)) return spec(code);
  }
}
export function validateDesign(raw: unknown): Design {
  const a = raw as Design;
  function num(v: number, min = 0.01, max = 1500) {
    if (!Number.isFinite(v) || v < min || v > max) throw Error('请检查场地或构件尺寸、位置');
    return round(v);
  }
  function str(s: string | undefined, n = 60) {
    return typeof s === 'string'
      ? s
          .trim()
          .replace(/\p{Cc}/gu, ' ')
          .slice(0, n)
      : '';
  }
  function image(v?: string) {
    if (!v) return undefined;
    if (
      typeof v !== 'string' ||
      v.length > 7e6 ||
      !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v)
    )
      throw Error('请使用内嵌的 JPG、PNG 或 WebP 图片（5 MB 内）');
    return v;
  }
  if (!a || !Array.isArray(a.items) || a.items.length > 1000)
    throw Error('工程格式不正确或超过 1000 个构件');
  const width = num(a.width, 1, 1000),
    depth = num(a.depth, 1, 1000);
  const ids = new Set<string>();
  const items = a.items.map((o) => {
    if (!o || !Object.hasOwn(library, o.kind)) throw Error('工程包含未知构件');
    const id = str(o.id, 96) || uid();
    if (ids.has(id)) throw Error('工程内部构件 ID 重复');
    ids.add(id);
    const b = makePart(o.kind, num(o.x, 0, width), num(o.y, 0, depth), {
      id,
      name: str(o.name, 32) || library[o.kind][0],
      w: num(o.w),
      d: num(o.d),
      h: num(o.h, 0),
      angle: num(o.angle ?? 0, -36000, 36000) % 360,
      color: /^#[\da-f]{6}$/i.test(o.color) ? o.color : palette[0],
      opacity: num(o.opacity ?? 1, 0, 1),
      hidden: !!o.hidden,
      locked: !!o.locked,
      group: str(o.group, 96),
      texture: image(o.texture),
    });
    if (o.model) {
      if (
        o.model.length > 11200000 ||
        !/^data:model\/(?:gltf-binary|obj);base64,[A-Za-z0-9+/]+=*$/.test(o.model)
      )
        throw Error('三维模型格式错误或大于 8 MB');
      b.model = o.model;
    }
    if (o.vertices) {
      if (!Array.isArray(o.vertices) || o.vertices.length > 2000 || o.vertices.length < 3)
        throw Error('多边形需 3–2000 个顶点');
      b.vertices = o.vertices.map(([x, y]) => [num(x, 0, 1), num(y, 0, 1)]);
    }
    if (o.point) {
      const p = o.point;
      b.point = {
        id: str(p.id, 16).toUpperCase(),
        owner: str(p.owner, 24),
        zone: str(p.zone, 20),
        color: str(p.color, 14),
        title: str(p.title),
        notes: str(p.notes, 150),
        left: !!p.left,
        right: !!p.right,
        ref: image(p.ref) || '',
      };
    }
    return b;
  });
  const result = { width, depth, items, name: str(a.name) || '新场地', floor: image(a.floor) };
  if (new Blob([JSON.stringify(result)]).size > 32 * 1024 * 1024)
    throw Error('设计超过 32 MB，请压缩图片或精简模型');
  return result;
}
export const blank = (name = '新场地', width = 20, depth = 13): Design => ({
  name,
  width,
  depth,
  items: [],
});
export function fromProject(pr: Project): Design {
  const plan = blank(pr.name, 24, 15);
  plan.items = pr.points.map((p) => {
    const kind = /舞台/.test(p.name)
      ? 'stage'
      : /展位|体验/.test(p.name)
        ? 'booth'
        : /门头/.test(p.name)
          ? 'door'
          : /出口/.test(p.name)
            ? 'exit'
            : /牌/.test(p.name)
              ? 'sign'
              : 'desk';
    const { id, zone, owner, color, title, left, right, notes } = p;
    const index = ['绿色', '蓝色', '橙色', '紫色', '红色'].indexOf(color);
    return makePart(kind, p.x * 0.24, p.y * 0.15, {
      name: p.name,
      color: palette[index] || palette[0],
      point: { id, zone, owner, color, title, left, right, notes, ref: '' },
    });
  });
  return plan;
}
export const templates = [
  '创意市集',
  '商业展会',
  '发布会',
  '演唱会',
  '商场快闪',
  '校园活动',
  '户外节庆',
  '婚礼宴会',
];
export function template(index: number): Design {
  const a = blank(templates[index], 20, 13);
  function place(k: string, x: number, y: number, opt: Partial<Part> = {}) {
    a.items.push(makePart(k, x, y, opt));
  }
  const hue = palette[[0, 1, 1, 3, 4, 6, 2, 4][index]];
  place('stage', 10, 2.1, { color: hue, w: index === 3 ? 10 : 6 });
  place('screen', 10, 0.75, {
    name: templates[index],
    color: hue,
    w: index === 3 ? 9.5 : 5.8,
    h: 3.2,
  });
  place('desk', 5.5, 11.5);
  if ([1, 4, 6].includes(index)) {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++)
        place(index === 4 ? 'display' : 'booth', 3.2 + i * 4.5, 5.4 + j * 3.5, {
          name: '展区 ' + (1 + j * 4 + i),
          w: 2.8,
          d: 2.6,
          color: j ? hue : palette[2],
        });
    if (index === 6) for (let i = 0; i < 3; i++) place('table', 11 + i * 2.8, 11.4);
  } else {
    for (const x of [2.5, 17.5])
      for (let j = 0; j < 2; j++)
        place(
          index === 0 ? 'booth' : index === 5 ? 'desk' : index === 7 ? 'plant' : 'speaker',
          x,
          3.5 + 4.6 * j,
          { color: x < 10 ? palette[2] : palette[3] },
        );
    if (index === 7)
      for (let j = 0; j < 2; j++)
        for (const x of [5, 8, 12, 15]) {
          place('table', x, 5.6 + j * 3, { color: hue });
          for (const dx of [-0.5, 0.5])
            for (const dy of [-0.85, 0.85])
              place('seat', x + dx, 5.6 + j * 3 + dy, { angle: dy > 0 ? 180 : 0 });
        }
    else
      for (let r = 0; r < (index === 3 ? 6 : 5); r++)
        for (let i = 0; i < 10; i++)
          place('seat', 10 + (i < 5 ? -1 : 1) * (0.9 + (i % 5) * 0.82), 5 + 0.91 * r, {
            angle: 180,
          });
  }
  if (index === 3 || index === 2) place('truss', 10, 0.35, { w: 11 });
  for (const x of [1, 19]) for (const y of [1, 12]) place('plant', x, y);
  place('arrow', 10, 11.6, { angle: -90, w: 2 });
  place('exit', 17, 12.5);
  return a;
}
