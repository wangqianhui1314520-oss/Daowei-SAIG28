import { lazy, Suspense, useState, useRef, useEffect, useEffectEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  Undo2,
  Redo2,
  Download,
  FolderOpen,
  Save,
  Layers,
  History,
  MousePointer2,
  Hand,
  Square,
  ZoomIn,
  ZoomOut,
  Maximize,
  PenTool,
  Ruler,
  MoveUpRight,
  Box,
  LayoutDashboard,
  Blocks,
  Plus,
  Send,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  X,
  Grip,
  Magnet,
  Trash2,
  GraduationCap,
  Bookmark,
  Group,
  Ungroup,
  PanelsTopLeft,
  TextCursor,
  Tag,
  Check,
  Armchair,
  BrickWall,
  Monitor,
  Flag,
  Shapes,
  Building,
  DoorOpen,
  TreePalm,
  Table2,
  PanelTop,
  Video,
  Speaker,
  Lightbulb,
  Columns2,
  ArrowLeftRight,
  Footprints,
  SquareStack,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react';
import Dexie from 'dexie';
import {
  type Design,
  type Part,
  type Spec,
  makePart,
  round,
  clamp,
  uid,
  blank,
  templates,
  template,
  fromProject,
  validateDesign,
  library,
} from './model';
import { api, type Project } from '../dw/types';
import { jpeg } from '../dw/media';
import ThemeSwitch from '../dw/ThemeSwitch';
import Board, { vector, raster } from './Board';
import { Inspector, Num } from './Inspector';
import './studio.css';
const Scene = lazy(() => import('./Scene3D'));
const Files = lazy(() => import('./Files'));
const favorites = new Dexie('daowei28-contest-components');
favorites.version(1).stores({ items: 'id' });
const stock = favorites.table<Part, string>('items');
const icons: Record<string, typeof Box> = {
  stage: PanelTop,
  screen: Monitor,
  truss: Columns2,
  light: Lightbulb,
  speaker: Speaker,
  desk: PanelsTopLeft,
  booth: Building,
  display: Box,
  sign: Flag,
  table: Table2,
  seat: Armchair,
  plant: TreePalm,
  rail: Columns2,
  exit: DoorOpen,
  fire: ShieldCheck,
  wall: BrickWall,
  window: SquareStack,
  door: DoorOpen,
  column: Square,
  stairs: Footprints,
  text: TextCursor,
  arrow: MoveUpRight,
  measure: Ruler,
  area: Square,
  polygon: Shapes,
  model: Video,
};
const tools: [string, string, typeof Box][] = [
  ['select', '选择 / 框选', MousePointer2],
  ['pan', '平移', Hand],
  ['wall', '绘制墙体', BrickWall],
  ['area', '矩形区域', Square],
  ['polygon', '多边形', PenTool],
  ['arrow', '动线箭头', MoveUpRight],
  ['measure', '测量距离', Ruler],
];
const lessons = [
  '',
  '打开「新建 / 模板」，选择创意市集',
  '在左侧组件库点选或拖入一个展柜',
  '为展柜选一个新的主色',
  '切换到 3D 预览，查看刚才放置的展柜',
  '勾选「设为验收点」',
  '点击「发布预览」，检查施工清单',
  '确认模拟发布，完成第一次空间设计',
];
const key = 'dw-studio-tutorial-contest';
type Version = { ts: number; version: number; published: number };
type View = 'new' | 'publish' | 'export' | 'history' | 'files' | 'finished' | '';
type StandardChoice = 'site' | 'design';
const rules = [
  ['title', '验收标题'],
  ['color', '背景颜色'],
  ['left', '左侧立牌'],
  ['right', '右侧立牌'],
  ['notes', '附加要求'],
] as const;
function hasRules(p: Spec) {
  return rules.some(([key]) => {
    const value = p[key];
    return typeof value === 'boolean' ? value : !!value.trim();
  });
}
function describe(value: string | boolean) {
  return typeof value === 'boolean' ? (value ? '要求' : '未要求') : value.trim() || '未填写';
}
// Compare the actual reference image, not its project-specific /api/media URL.
async function loadReference(url: string, budget = Infinity) {
  const response = await fetch(url);
  if (!response.ok) throw Error('读取现场参考图失败，请稍后重试。');
  const blob = await response.blob();
  if (blob.size * 1.4 > budget) return '';
  return new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(Error('读取现场参考图失败，请稍后重试。'));
    fr.readAsDataURL(blob);
  });
}
type Props = {
  project: Project;
  training: boolean;
  exit: (published?: boolean, id?: string) => void;
  practice: (active: boolean) => void;
};
const Busy = () => (
  <div className="st-busy">
    <LoaderCircle />
    正在加载…
  </div>
);
function Popup({
  name,
  close,
  children,
}: {
  name: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="st-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="st-dialog" role="dialog" aria-label={name}>
        <div className="st-sectionTitle">
          <h2>{name}</h2>
          <button title="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export default function Studio({ project, training, exit, practice }: Props) {
  const [plan, set] = useState<Design>(() => blank(project.name));
  const [ready, start] = useState(false),
    [error, fail] = useState('');
  const [selection, sel] = useState<string[]>([]),
    [tool, choose] = useState('select'),
    [iso, view] = useState(false),
    [panel, tab] = useState('library');
  const [grid, setGrid] = useState(1),
    [labels, tag] = useState(true),
    [zoom, scale] = useState(1),
    [snap, magnet] = useState(true);
  const [popup, open] = useState<View>(''),
    [retire, remove] = useState(false),
    [rev, stamp] = useState(0);
  const [versions, list] = useState<Version[]>([]),
    [saved, state] = useState(''),
    [busy, lock] = useState(false),
    [toast, tell] = useState('');
  const [tour, step] = useState(training ? 1 : 0),
    [mine, collect] = useState<Part[]>([]);
  const [old, undo] = useState<Design[]>([]),
    [future, redo] = useState<Design[]>([]);
  const [fit, resetFit] = useState(0);
  const version = useRef(0),
    last = useRef<Design | undefined>(undefined),
    pending = useRef(Promise.resolve()),
    input = useRef<HTMLInputElement>(null);
  const [title, rename] = useState(project.name),
    [width, size] = useState(20),
    [depth, deep] = useState(13);
  const [drawer, show] = useState('');
  const [fork, forkTo] = useState(false),
    [dest, destName] = useState('');
  const [choices, chooseStandard] = useState(new Map<string, StandardChoice>());
  const [references, setReferences] = useState(new Map<string, string>());
  const created = useRef('');
  const selected = plan.items.filter((o) => selection.includes(o.id)),
    o = selected[0],
    points = plan.items.filter((o) => o.point && !o.hidden);
  const reviewing = popup === 'publish';
  const updating = reviewing && !training && !fork;
  const other = updating
    ? project.points.filter((p) => !points.some((i) => i.point?.id === p.id))
    : [];
  const retained = other.filter((p) => !retire || p.history.length);
  const rows = reviewing
    ? points.map((item) => {
        const spec = item.point!;
        const site = updating ? project.points.find((p) => p.id === spec.id) : undefined;
        const changes = site
          ? rules.filter(([key]) => String(site[key]).trim() !== String(spec[key]).trim())
          : [];
        // An empty incoming ref keeps the existing image on the server.
        const oldImage = site?.ref ? references.get(site.ref) : undefined;
        const imageChanged = !!site && !!spec.ref && oldImage !== spec.ref;
        const different = !!changes.length || imageChanged;
        const choice = different ? choices.get(item.id) : undefined;
        const effective =
          choice === 'site' && site
            ? {
                ...spec,
                title: site.title,
                color: site.color,
                left: site.left,
                right: site.right,
                notes: site.notes,
                ref: oldImage || '',
              }
            : spec;
        return { item, spec, site, changes, imageChanged, different, choice, effective };
      })
    : [];
  const pendingChoices = rows.filter((row) => row.different && !row.choice).length;
  const total = rows.length + retained.length;
  const configured =
    rows.filter(({ effective }) => hasRules(effective)).length + retained.filter(hasRules).length;
  const stale = reviewing && !training && project.rev !== rev;
  const close = () => open('');
  const notify = (s: string) => tell(s);
  const loadFavorites = () =>
    stock
      .toArray()
      .then(collect)
      .catch(() => notify('浏览器未授予组件库本地存储权限'));
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => tell(''), 4700);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    let gone = false;
    async function init() {
      let data: Design;
      if (training) {
        const prev = JSON.parse(localStorage.getItem(key) || 'null');
        if (prev?.step && prev.plan) {
          data = validateDesign(prev.plan);
          step(prev.step);
          sel(prev.ids || []);
          view(!!prev.iso);
          if (prev.step === 7) open('publish');
        } else data = blank('独立练习场');
      } else {
        const r = await api('design?projectId=' + project.id);
        version.current = r.version;
        list(r.versions);
        if (r.plan) data = validateDesign(r.plan);
        else {
          data = fromProject(project);
          if (project.floor) data.floor = await jpeg(project.floor, 2000);
          const refs = project.points.filter((p) => p.ref);
          let budget = 24 * 1024 * 1024;
          for (const p of refs) {
            if (budget <= 0) break;
            const item = data.items.find((i) => i.point?.id === p.id);
            if (item?.point) {
              try {
                item.point.ref = await loadReference(p.ref, budget);
                budget -= item.point.ref.length;
              } catch {
                /* Existing project reference is retained server-side. */
              }
            }
          }
        }
        const focus = data.items.find((i) => i.kind === 'stage') || data.items[0];
        if (focus) sel([focus.id]);
      }
      if (!gone) {
        last.current = data;
        set(data);
        start(true);
        state(version.current ? '已保存' : '草稿');
        if (!training) void loadFavorites();
      }
    }
    void init().catch((e) => fail(e.message));
    return () => {
      gone = true;
    };
    // Only hydrate on project switch. Polling replaces the Project object every two seconds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, training]);
  function queue(d: Design, publish = false) {
    if (training) return Promise.resolve();
    const task = pending.current.then(async () => {
      if (last.current === d && !publish) return;
      state('保存中…');
      const valid = validateDesign(d);
      const photo = publish ? await raster(valid) : undefined;
      const res = await api('design', {
        projectId: project.id,
        plan: valid,
        version: version.current,
        publish,
        rev,
        retireEmpty: retire,
        photo,
        fork: publish && fork,
        name: dest,
      });
      if (res.created) {
        created.current = res.created;
        return;
      }
      version.current = res.version;
      last.current = d;
      list(res.versions);
      state('已保存');
    });
    pending.current = task.catch((e) => {
      state('保存失败');
      notify(e.message);
    });
    return task;
  }
  const autosave = useEffectEvent(() => {
    void queue(plan).catch(() => {});
  });
  useEffect(() => {
    if (!ready) return;
    if (training) {
      try {
        if (tour)
          localStorage.setItem(key, JSON.stringify({ step: tour, plan, ids: selection, iso }));
      } catch {
        /* optional practice cache */
      }
      return;
    }
    if (last.current === plan) return;
    state('待保存');
    // Never let a delayed draft overwrite the point-by-point publication choices.
    const timer = reviewing ? undefined : window.setTimeout(() => autosave(), 1200);
    const leave = (e: BeforeUnloadEvent) => {
      if (last.current !== plan) e.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeunload', leave);
    };
  }, [plan, ready, tour, training, selection, iso, reviewing]);
  useEffect(() => {
    if (!tour) return;
    const t = setTimeout(
      () =>
        document
          .querySelector('.st-target')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
      60,
    );
    return () => clearTimeout(t);
  }, [tour, popup]);
  function change(next: Design) {
    if (next.items.length > 1000) return notify('最多支持 1000 个构件');
    undo([...old.slice(-49), plan]);
    redo([]);
    set(next);
  }
  function history(back = true) {
    const next = (back ? old : future).at(-1);
    if (next) {
      undo(back ? old.slice(0, -1) : [...old, plan]);
      redo(back ? [...future, plan] : future.slice(0, -1));
      set(next);
      sel([]);
      choose('select');
    }
  }
  function replace(next: Design) {
    try {
      const v = validateDesign(next);
      change(v);
      close();
      choose('select');
      view(false);
      scale(1);
      resetFit((n) => n + 1);
      show('');
      tab('library');
      const focus = v.items.find((i) => i.kind === 'stage') || v.items[0];
      sel(focus ? [focus.id] : []);
      notify('已载入 ' + v.items.length + ' 个构件，可撤销。正式地图尚未改变。');
    } catch (e) {
      notify((e as Error).message);
    }
  }
  function patch(changes: Partial<Part>) {
    if (!o) return;
    if (training && tour !== 3 && tour !== 5) return;
    if (training && tour === 3 && !changes.color) return;
    if (training && tour === 5 && !changes.point) return;
    change({ ...plan, items: plan.items.map((i) => (i.id === o.id ? { ...i, ...changes } : i)) });
    if (tour === 3 && changes.color) {
      step(4);
      show('');
    }
    if (tour === 5 && changes.point) {
      step(6);
      show('');
    }
  }
  function update(id: string, attrs: Partial<Part>) {
    change({ ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, ...attrs } : i)) });
  }
  function insert(item: Part) {
    if (training && tour !== 2) return;
    if (plan.items.length >= 1000) return notify('构件数量已达上限');
    change({ ...plan, items: [...plan.items, item] });
    sel([item.id]);
    choose('select');
    show('props');
    if (tour === 2) step(3);
  }
  function drop(k: string, x = plan.width * 0.68, y = plan.depth * 0.86) {
    if (tour === 2 && k !== 'display') {
      notify('请先选择展柜');
      return;
    }
    const part = mine.find((f) => f.id === k);
    if (!part && !Object.hasOwn(library, k)) return;
    if (
      !part &&
      ['polygon', 'wall', 'measure', 'area', 'arrow'].includes(k) &&
      x === plan.width * 0.68
    ) {
      choose(k);
      view(false);
      show('');
      return;
    }
    const item = part
      ? {
          ...part,
          x,
          y,
          id: uid(),
          locked: false,
          hidden: false,
          point: undefined,
          group: undefined,
        }
      : makePart(k, x, y);
    insert(item);
  }
  function action(k: string) {
    const free = selected.filter((i) => !i.locked);
    if (!o || !free.length) return;
    const group = uid();
    if (k === 'favorite') {
      void stock
        .put({ ...o, id: group, locked: false, group: undefined, point: undefined })
        .then(() => {
          void loadFavorites();
          notify('已加入本机「我的组件」');
        })
        .catch(() => notify('组件存储空间不足'));
      return;
    }
    if (k === 'copy') {
      const copies = free.map((i) => ({
        ...i,
        id: uid(),
        x: clamp(i.x + 0.5, 0, plan.width),
        y: clamp(i.y + 0.5, 0, plan.depth),
        point: undefined,
        group: i.group ? group : undefined,
      }));
      change({ ...plan, items: [...plan.items, ...copies] });
      sel(copies.map((i) => i.id));
      return;
    }
    const others = plan.items.filter((i) => !free.includes(i));
    if (['delete', 'top', 'bottom'].includes(k)) {
      change({
        ...plan,
        items: k === 'delete' ? others : k === 'top' ? [...others, ...free] : [...free, ...others],
      });
      if (k === 'delete') sel([]);
      return;
    }
    const axis = k.endsWith('Y') ? 'y' : 'x';
    const sorted = [...free].sort((a, b) => a[axis] - b[axis]);
    change({
      ...plan,
      items: plan.items.map((i) => {
        if (!free.includes(i)) return i;
        if (k === 'rotate') return { ...i, angle: (i.angle + 90) % 360 };
        if (k.startsWith('align')) return { ...i, [axis]: free[0][axis] };
        if (k.startsWith('space') && free.length > 2)
          return {
            ...i,
            [axis]: round(
              sorted[0][axis] +
                ((sorted.at(-1)![axis] - sorted[0][axis]) * sorted.indexOf(i)) / (free.length - 1),
            ),
          };
        return { ...i, group: k === 'group' ? group : undefined };
      }),
    });
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        popup ||
        training ||
        busy ||
        ['SELECT', 'INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)
      )
        return;
      if (e.key === 'Escape') {
        choose('select');
        sel([]);
        show('');
      }
      if (['Delete', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        action('delete');
      }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (['z', 'y', 'd', 's'].includes(k)) {
          e.preventDefault();
          if (k === 'd') action('copy');
          else if (k === 's') void queue(plan).catch(() => {});
          else history(k === 'z' && !e.shiftKey);
        }
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function output(format: string) {
    const data = validateDesign(plan);
    if (format === 'glb') {
      const { exportGlb } = await import('./Scene3D');
      const { download } = await import('./filesExport');
      download(await exportGlb(data), plan.name + '.glb');
    } else {
      const { exportPlan } = await import('./filesExport');
      await exportPlan(data, vector(data), format);
    }
    close();
  }
  async function preview() {
    const images = new Map<string, string>();
    if (!training) {
      for (const item of points) {
        if (!item.point?.ref) continue;
        const url = project.points.find((p) => p.id === item.point?.id)?.ref;
        if (url && !images.has(url)) images.set(url, await loadReference(url));
      }
    }
    setReferences(images);
    chooseStandard(new Map());
    stamp(project.rev);
    remove(false);
    forkTo(false);
    destName(plan.name.slice(0, 40));
    open('publish');
    if (tour === 6) step(7);
  }
  function leave() {
    if (training) practice(false);
    else
      void run(async () => {
        try {
          await queue(plan);
          exit();
        } catch (e) {
          if (confirm((e as Error).message + '。放弃未保存的修改并退出？')) exit();
        }
      });
  }
  function train(t: number) {
    return tour === t ? 'st-target' : '';
  }
  const invalid = points.find(
    (i) =>
      !i.name.trim() ||
      !i.point!.zone.trim() ||
      !/^[A-Z0-9_-]{1,16}$/.test(i.point!.id) ||
      points.some((j) => j !== i && j.point!.id === i.point!.id),
  );
  const props = { plan, onClose: close, onApply: replace };
  if (error)
    return (
      <div className="loading">
        {error}
        <button onClick={() => exit()}>返回验收</button>
      </div>
    );
  if (!ready) return <Busy />;
  return (
    <div className={'studio ' + (tour ? 'st-training ' : '') + 'drawer-' + drawer}>
      <div className="st-header">
        <button className="st-back" onClick={leave} title="返回现场验收">
          <ArrowLeft />
          到位
        </button>
        <span className="st-name">
          <b>空间设计</b>
          <span>{training ? '教学沙盒' : project.name}</span>
        </span>
        {!training && (
          <>
            <button
              title="立即保存 · Ctrl S"
              className="st-save"
              onClick={() => run(() => queue(plan))}
            >
              <Save />
              {saved}
            </button>
            <button title="设计历史" onClick={() => open('history')}>
              <History />
            </button>
          </>
        )}
        <div className="st-spacer" />
        <ThemeSwitch />
        {!training && (
          <>
            <button
              className="st-learn"
              onClick={() =>
                run(async () => {
                  await queue(plan);
                  practice(true);
                })
              }
            >
              <GraduationCap />
              新手引导
            </button>
            <button className="st-btn" onClick={() => open('files')}>
              <FolderOpen />
              导入
            </button>
            <button className="st-btn" onClick={() => open('export')}>
              <Download />
              导出
            </button>
          </>
        )}
        <button
          className={'st-primary ' + train(6)}
          disabled={busy || (training && tour !== 6 && tour !== 7)}
          onClick={() => run(preview)}
        >
          <Send />
          发布预览
        </button>
      </div>
      {tour > 0 && (
        <div className="st-guide">
          <b>练习 {tour} / 7</b>
          <span>{lessons[tour]}</span>
          <button
            onClick={() => {
              localStorage.removeItem(key);
              practice(false);
            }}
          >
            跳过
          </button>
          <button onClick={leave}>稍后继续</button>
        </div>
      )}
      <div className="st-body">
        <div className="st-left">
          <button
            className={'st-new ' + train(1)}
            disabled={training && tour !== 1}
            onClick={() => {
              rename(plan.name);
              size(plan.width);
              deep(plan.depth);
              open('new');
            }}
          >
            <Plus />
            新建 / 模板
          </button>
          <div className="st-tabs">
            <button className={panel === 'library' ? 'on' : ''} onClick={() => tab('library')}>
              <Blocks />
              组件
            </button>
            <button className={panel === 'layers' ? 'on' : ''} onClick={() => tab('layers')}>
              <Layers />
              图层
            </button>
          </div>
          <div className="st-scroll">
            {panel === 'library' ? (
              <>
                {['舞美', '展陈', '建筑', '设施', '标注'].map((group) => (
                  <section key={group}>
                    <h4>{group}</h4>
                    <div className="st-picks">
                      {Object.keys(library)
                        .filter((k) => library[k][5] === group)
                        .map((k) => {
                          const Icon = icons[k] || Box;
                          return (
                            <button
                              draggable
                              key={k}
                              onDragStart={(e) => e.dataTransfer.setData('application/dw', k)}
                              className={k === 'display' ? train(2) : ''}
                              onClick={() => drop(k)}
                            >
                              <Icon />
                              {library[k][0]}
                            </button>
                          );
                        })}
                    </div>
                  </section>
                ))}
                {!training && (
                  <section>
                    <h4>我的组件</h4>
                    {mine.map((f) => (
                      <div key={f.id} className="st-layer">
                        <button
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('application/dw', f.id)}
                          onClick={() => drop(f.id)}
                        >
                          <Bookmark />
                          {f.name}
                        </button>
                        <button
                          title="移除收藏"
                          onClick={() => void stock.delete(f.id).then(loadFavorites)}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))}
                    <button className="st-btn" onClick={() => input.current?.click()}>
                      <Box />
                      导入 GLB / OBJ
                    </button>
                    <input
                      type="file"
                      accept=".glb,.obj"
                      hidden
                      ref={input}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        e.target.value = '';
                        void run(async () => {
                          const { readModel } = await import('./Scene3D');
                          const model = await readModel(f);
                          insert(
                            makePart('model', plan.width / 2, plan.depth / 2, {
                              model,
                              name: f.name.split('.')[0].slice(0, 32),
                            }),
                          );
                          view(true);
                        });
                      }}
                    />
                  </section>
                )}
              </>
            ) : (
              <>
                <h4>从上到下 · {plan.items.length} 件</h4>
                {[...plan.items].reverse().map((i) => (
                  <div key={i.id} className={'st-layer ' + (selection.includes(i.id) ? 'on' : '')}>
                    <button onClick={() => sel([i.id])}>
                      <i style={{ background: i.color }} />
                      {i.name}
                    </button>
                    <button title="锁定 / 解锁" onClick={() => update(i.id, { locked: !i.locked })}>
                      {i.locked ? <Lock /> : <Unlock />}
                    </button>
                    <button title="隐藏 / 显示" onClick={() => update(i.id, { hidden: !i.hidden })}>
                      {i.hidden ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
        <section className="st-center">
          <div className="st-tools">
            <button className="st-mobile" onClick={() => show(drawer === 'lib' ? '' : 'lib')}>
              <Blocks />
              组件
            </button>
            <div className="st-tabs">
              <button className={!iso ? 'on' : ''} onClick={() => view(false)}>
                <LayoutDashboard />
                2D 平面
              </button>
              <button
                className={(iso ? 'on ' : '') + train(4)}
                onClick={() => {
                  view(true);
                  if (tour === 4) {
                    step(5);
                    show('props');
                  }
                }}
              >
                <Box />
                3D 预览
              </button>
            </div>
            <div className="st-spacer" />
            <button
              title="撤销 Ctrl Z"
              disabled={!old.length || training}
              onClick={() => history()}
            >
              <Undo2 />
            </button>
            <button
              title="重做 Ctrl Y"
              disabled={!future.length || training}
              onClick={() => history(false)}
            >
              <Redo2 />
            </button>
            <button className="st-mobile" onClick={() => show(drawer === 'props' ? '' : 'props')}>
              属性
            </button>
          </div>
          <div className="st-area">
            {iso ? (
              <Suspense fallback={<Busy />}>
                <Scene
                  plan={plan}
                  selected={o?.id || ''}
                  onSelect={(id) => {
                    if (!tour) sel([id]);
                  }}
                />
              </Suspense>
            ) : (
              <Board
                key={fit}
                plan={plan}
                selection={selection}
                select={(ids) => {
                  if (!tour) sel(ids);
                }}
                change={(p) => {
                  if (!training) change(p);
                }}
                tool={tool}
                setTool={choose}
                grid={grid}
                snap={snap}
                labels={labels}
                zoom={zoom}
                setZoom={scale}
                drop={drop}
              />
            )}
            {!iso && !tour && (
              <div className="st-draw">
                {tools.map(([k, t, Icon]) => (
                  <button
                    className={k === tool ? 'on' : ''}
                    key={k}
                    title={t}
                    aria-label={t}
                    onClick={() => choose(k)}
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            )}
            {!iso && (
              <div className="st-zoom">
                <button title="缩小" onClick={() => scale(clamp(zoom / 1.2, 0.5, 6))}>
                  <ZoomOut />
                </button>
                {Math.round(zoom * 100)}%
                <button title="放大" onClick={() => scale(clamp(zoom * 1.2, 0.5, 6))}>
                  <ZoomIn />
                </button>
                <button
                  title="适配画布"
                  onClick={() => {
                    scale(1);
                    resetFit((n) => n + 1);
                  }}
                >
                  <Maximize />
                </button>
              </div>
            )}
          </div>
          <footer className="st-footer">
            <span>
              {plan.width} × {plan.depth} m
            </span>
            <span>
              {plan.items.length} 个构件 · {points.length} 个验收点
            </span>
            <div className="st-spacer" />
            {!iso && (
              <>
                <label>
                  <Grip />
                  <select
                    value={grid}
                    aria-label="网格"
                    onChange={(e) => setGrid(Number(e.target.value))}
                  >
                    {[0, 0.25, 0.5, 1, 2, 5, 10].map((v) => (
                      <option key={v} value={v}>
                        {v ? v + ' m' : '无网格'}
                      </option>
                    ))}
                  </select>
                </label>
                <button title="网格吸附" className={snap ? 'on' : ''} onClick={() => magnet(!snap)}>
                  <Magnet />
                  吸附
                </button>
                <button className={labels ? 'on' : ''} onClick={() => tag(!labels)}>
                  <Tag />
                  标注
                </button>
              </>
            )}
          </footer>
        </section>
        <aside className="st-right">
          <div className="st-tabs">
            <button
              className={selected.length ? 'on' : ''}
              onClick={() => {
                if (!o && plan.items[0]) sel([plan.items[0].id]);
              }}
            >
              属性
            </button>
            <button
              className={!selected.length ? 'on' : ''}
              onClick={() => {
                if (!tour) sel([]);
              }}
            >
              场地设置
            </button>
          </div>
          <div className="st-scroll">
            {selected.length > 1 ? (
              <>
                <h3>已选择 {selected.length} 个构件</h3>
                <p>锁定的构件将保持原位。</p>
                <div className="st-picks">
                  {[
                    ['group', '组合'],
                    ['ungroup', '解组'],
                    ['alignX', '纵向对齐'],
                    ['alignY', '横向对齐'],
                    ['spaceX', '水平等距'],
                    ['spaceY', '垂直等距'],
                    ['copy', '复制'],
                    ['delete', '删除'],
                  ].map(([k, t]) => (
                    <button
                      key={k}
                      disabled={k.startsWith('space') && selected.length < 3}
                      onClick={() => action(k)}
                    >
                      {k === 'group' ? (
                        <Group />
                      ) : k === 'ungroup' ? (
                        <Ungroup />
                      ) : (
                        <ArrowLeftRight />
                      )}
                      {t}
                    </button>
                  ))}
                </div>
              </>
            ) : o ? (
              <Inspector
                project={project}
                o={o}
                plan={plan}
                act={(k) => {
                  if (!tour) action(k);
                }}
                patch={patch}
                notify={notify}
                tour={tour}
              />
            ) : (
              <>
                <h3>场地设置</h3>
                <label>
                  设计名称
                  <input
                    value={plan.name}
                    onChange={(e) => change({ ...plan, name: e.target.value })}
                    maxLength={60}
                  />
                </label>
                <div className="st-fields">
                  <Num
                    label="宽度 m"
                    min={1}
                    max={1000}
                    value={plan.width}
                    onChange={(width) =>
                      change({
                        ...plan,
                        width,
                        items: plan.items.map((i) => ({
                          ...i,
                          x: round((i.x * width) / plan.width),
                        })),
                      })
                    }
                  />
                  <Num
                    label="进深 m"
                    min={1}
                    max={1000}
                    value={plan.depth}
                    onChange={(depth) =>
                      change({
                        ...plan,
                        depth,
                        items: plan.items.map((i) => ({
                          ...i,
                          y: round((i.y * depth) / plan.depth),
                        })),
                      })
                    }
                  />
                </div>
                <p>调整场地时同步缩放构件中心的相对位置，保留构件实际大小。</p>
                {plan.floor && (
                  <button className="st-btn" onClick={() => change({ ...plan, floor: undefined })}>
                    移除底图
                  </button>
                )}
                <h4>操作提示</h4>
                <p>
                  从组件库拖入构件，或点击放置。拖动圆点缩放和旋转。按住 Shift
                  多选，滚轮缩放。属性面板可精确输入米数。
                </p>
                <p>隐藏的图层不会出现在发布图或验收清单。</p>
              </>
            )}
          </div>
        </aside>
      </div>
      {popup === 'new' && (
        <Popup close={close} name="从哪里开始？">
          {!tour && (
            <>
              <label>
                设计名称
                <input value={title} onChange={(e) => rename(e.target.value)} />
              </label>
              <div className="st-fields">
                <Num label="宽度 m" min={1} max={1000} value={width} onChange={size} />
                <Num label="进深 m" min={1} max={1000} value={depth} onChange={deep} />
              </div>
              <button className="st-primary" onClick={() => replace(blank(title, width, depth))}>
                <Plus />
                空白画布
              </button>
            </>
          )}
          <h4>场地模板 · 20 × 13 m</h4>
          <div className="st-templates">
            {templates.map((name, i) => (
              <button
                key={name}
                className={!i ? train(1) : ''}
                disabled={training && i !== 0}
                onClick={() => {
                  replace(template(i));
                  if (training) {
                    step(2);
                    show('lib');
                  }
                }}
              >
                <img
                  alt=""
                  src={
                    'data:image/svg+xml;charset=utf-8,' +
                    encodeURIComponent(vector(template(i), false))
                  }
                />
                {name}
              </button>
            ))}
          </div>
          <p>
            {training
              ? '练习保存在此设备，与真实项目隔离。'
              : '替换当前设计草稿，可撤销。若是另一个施工项目，请先到现场页新建项目。'}
          </p>
        </Popup>
      )}
      {popup === 'history' && (
        <Popup name="设计版本" close={close}>
          <p>恢复操作只会更新设计草稿，不撤销现场人员的验收记录。</p>
          {!versions.length && <p>首次修改后自动保留版本。</p>}
          {versions.map((v) => (
            <button
              className="st-line"
              key={v.version}
              onClick={() =>
                run(async () => {
                  const data = await api(
                    'design?projectId=' + project.id + '&version=' + v.version,
                  );
                  if (!data.plan) throw Error('版本已失效');
                  replace(data.plan);
                })
              }
            >
              <History />v{v.version} · {v.published ? '已发布' : '草稿'} ·
              {new Date(v.ts).toLocaleString()} <span>恢复</span>
            </button>
          ))}
        </Popup>
      )}
      {popup === 'export' && (
        <Popup name="导出空间设计" close={close}>
          {Object.entries({
            zip: '工程包 · 可重新编辑',
            json: '工程数据 · 含内嵌素材',
            png: '高清平面图',
            jpg: '轻量分享图片',
            svg: '矢量平面图',
            pdf: '打印 / 另存 PDF · 含图例',
            glb: '三维场景模型',
            xlsx: '验收点位表',
          }).map(([k, t]) => (
            <button
              key={k}
              className="st-line"
              disabled={busy}
              onClick={() => run(() => output(k))}
            >
              <Download />
              <b>{k.toUpperCase()}</b>
              {t}
            </button>
          ))}
          <p>工程包含底图、贴图和设计参考，不打包现场打卡原图与密钥。进度报表请在验收页导出。</p>
        </Popup>
      )}
      {popup === 'publish' && (
        <Popup
          name={training ? '模拟发布' : fork ? '发布为新项目' : '发布至 ' + project.name}
          close={() => {
            close();
            if (training) step(6);
          }}
        >
          {!training && (
            <>
              <div className="st-tabs">
                <button className={!fork ? 'on' : ''} onClick={() => forkTo(false)}>
                  更新当前项目
                </button>
                <button className={fork ? 'on' : ''} onClick={() => forkTo(true)}>
                  另建独立项目
                </button>
              </div>
              {fork ? (
                <>
                  <label>
                    新项目名称
                    <input value={dest} onChange={(e) => destName(e.target.value)} maxLength={40} />
                  </label>
                  <p>只发布底图及所选点位，不带入旧项目的打卡记录和未绑定点位。</p>
                </>
              ) : (
                <p>
                  发布将替换现场底图，同编号更新，不清空历史。验收要求变更的已打卡点需重新复核。
                </p>
              )}
            </>
          )}
          <div className="st-publish-summary" aria-live="polite">
            <b>
              发布后 {total} 个验收点 · 新增 {rows.filter((r) => !r.site).length} 个
            </b>
            <span>
              已设标准 {configured} · 仅人工 {total - configured}
            </span>
            {!!pendingChoices && <small>未选择的点位暂按设计标准统计。</small>}
            {configured < total && (
              <small>
                仅上传参考图的点位需人工验收。填写标题、背景颜色、立牌或附加要求可供本地模型核对。
              </small>
            )}
          </div>
          {rows.map(({ item, spec, site, changes, imageChanged, different, choice, effective }) => (
            <div className="st-publish-point" key={item.id}>
              <div className="st-line">
                <b>{spec.id}</b>
                {item.name} · {item.w} × {item.d} m
                <span>
                  {spec.owner || '现场组'} · {site ? '更新' : '新增'} ·{' '}
                  {hasRules(effective) ? '已设标准' : '仅人工'}
                </span>
              </div>
              {different && site && (
                <div
                  className="st-standard-diff"
                  role="group"
                  aria-label={spec.id + ' 验收标准差异'}
                >
                  <strong>验收要求有差异 · 现场 → 设计</strong>
                  {changes.map(([key, label]) => (
                    <div key={key}>
                      {label}：{describe(site[key])} → {describe(spec[key])}
                    </div>
                  ))}
                  {imageChanged && (
                    <div className="st-reference-diff">
                      {site.ref ? (
                        <img src={site.ref} alt="现场当前参考图" />
                      ) : (
                        <span>无参考图</span>
                      )}
                      →
                      <img src={spec.ref} alt="本次设计参考图" />
                    </div>
                  )}
                  {!!site.history.length && <small>若更新标准，该点位将转为待复核。</small>}
                  <div className="st-tabs">
                    <button
                      className={choice === 'site' ? 'on' : ''}
                      aria-pressed={choice === 'site'}
                      onClick={() => chooseStandard(new Map(choices).set(item.id, 'site'))}
                    >
                      保留现场要求
                    </button>
                    <button
                      className={choice === 'design' ? 'on' : ''}
                      aria-pressed={choice === 'design'}
                      onClick={() => chooseStandard(new Map(choices).set(item.id, 'design'))}
                    >
                      确认按设计更新
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {!training && !fork && !!other.length && (
            <>
              <p>
                未绑定的原点位：{other.map((p) => p.id).join('、')}。已打卡的{' '}
                {other.filter((p) => p.history.length).length} 个点位保留原坐标和历史，请注意核对。
              </p>
              {other.some((p) => !p.history.length) && (
                <label>
                  <input
                    type="checkbox"
                    checked={retire}
                    onChange={(e) => remove(e.target.checked)}
                  />
                  移除未绑定且从未打卡的点位
                </label>
              )}
            </>
          )}
          {!total && (
            <p className="st-error">
              至少需要一个验收点。请返回设计，选中可见构件并勾选「设为验收点」。
            </p>
          )}
          {total > 150 && (
            <p className="st-error">单个项目最多 150 个验收点，请减少点位或另建项目。</p>
          )}
          {stale && <p className="st-error">现场刚刚更新，请关闭并重新打开发布预览。</p>}
          {!!pendingChoices && (
            <p className="st-error">
              还有 {pendingChoices} 个点位的验收要求不同，请逐一选择保留或更新。
            </p>
          )}
          {invalid && (
            <p className="st-error">
              请检查 {invalid.name}
              ：编号须唯一且仅含英文字母、数字、下划线或短横线，区域和名称必填。
            </p>
          )}
          <button
            className={'st-primary ' + train(7)}
            disabled={
              !total ||
              total > 150 ||
              !!pendingChoices ||
              stale ||
              !!invalid ||
              busy ||
              (fork && !dest.trim())
            }
            onClick={() =>
              run(async () => {
                if (training) {
                  localStorage.removeItem(key);
                  step(0);
                  open('finished');
                  return;
                }
                // The fork writes only the new project. Flush any debounced edits to the original.
                if (fork) await queue(plan);
                const keep = new Map(
                  rows
                    .filter((row) => row.choice === 'site')
                    .map((row) => [row.item.id, row.effective]),
                );
                await queue(
                  keep.size
                    ? {
                        ...plan,
                        items: plan.items.map((item) =>
                          keep.has(item.id) ? { ...item, point: keep.get(item.id) } : item,
                        ),
                      }
                    : plan,
                  true,
                );
                exit(true, created.current || undefined);
              })
            }
          >
            <Check />
            {training ? '确认模拟发布' : fork ? '创建并发布' : '确认发布至现场'}
          </button>
        </Popup>
      )}
      {popup === 'finished' && (
        <Popup name="已完成第一次空间设计" close={() => practice(false)}>
          <p>已练习添加构件、调整样式、查看三维模型和发布验收点。正式项目未改动。</p>
          <button className="st-primary" onClick={() => practice(false)}>
            进入正式设计
          </button>
        </Popup>
      )}
      <Suspense fallback={<Busy />}>{popup === 'files' && <Files {...props} />}</Suspense>
      {toast && (
        <div role="status" className="st-toast" onClick={() => tell('')}>
          {toast}
        </div>
      )}
      {busy && <Busy />}
    </div>
  );
}
