import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  DraftingCompass,
  FileImage,
  FileSpreadsheet,
  FolderArchive,
  LoaderCircle,
  RotateCcw,
  Scan,
  UploadCloud,
  X,
} from 'lucide-react';
import { clamp, makePart, round, spec, validateDesign, type Design, type Part } from './model';
import { cadPlan, parseCad, units, type Cad } from './filesCad';
import {
  appendTable,
  csvRows,
  designLimit,
  MiB,
  readPlain,
  readProject,
  readWorkbook,
  tableParts,
  workbook,
} from './filesData';
import { download } from './filesExport';
import {
  distance,
  imageData,
  localSVG,
  readPdf,
  rectify,
  renderImage,
  type Pixel,
} from './filesImage';
import './files.css';

// eslint-disable-next-line react-refresh/only-export-components
export { exportPlan } from './filesExport';

type Props = { plan: Design; onApply: (plan: Design) => void; onClose: () => void };
type Sheet = { source: HTMLCanvasElement; pages: number; page: number; file: File };
type Load =
  | { type: 'image'; sheet: Sheet }
  | { type: 'design'; design: Design }
  | { type: 'table'; items: Part[]; design: Design }
  | { type: 'cad'; cad: Cad };
const fileTypes = '.png,.jpeg,.jpg,.webp,.bmp,.svg,.pdf,.dxf,.xlsx,.csv,.tsv,.zip,.json';
const formats = [
  { Icon: FileImage, label: '底图与纸质图', ext: 'JPG、PNG、WebP、BMP、SVG、PDF' },
  { Icon: DraftingCompass, label: 'CAD 图纸', ext: 'ASCII DXF · 可编辑构件' },
  { Icon: FileSpreadsheet, label: '批量点位', ext: 'Excel (.xlsx)、CSV、TSV' },
  { Icon: FolderArchive, label: '到位工程', ext: 'ZIP 或 JSON · 恢复设计' },
];
function explain(e: unknown) {
  if (e instanceof Error && /[\u3400-\u9fff]/.test(e.message)) return e.message;
  return '文件读取失败，请检查格式与内容，移除加密后重试。';
}
async function loadFile(file: File, plan: Design, page = 1): Promise<Load> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!file.size) throw Error('文件为空，请重新选择');
  if (file.size > (['csv', 'tsv', 'dxf', 'svg'].includes(ext) ? 8 * MiB : designLimit))
    throw Error('文件过大，CSV、TSV、DXF、SVG 上限 8 MB，其余 32 MB');
  switch (ext) {
    case 'pdf':
      return { type: 'image', sheet: { file, page, ...(await readPdf(file, page)) } };
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'bmp':
    case 'png':
    case 'svg': {
      const source = await renderImage(
        ext === 'svg' ? localSVG(await file.text()) : file,
        2600,
        ext === 'svg',
      );
      return { type: 'image', sheet: { file, page, pages: 1, source } };
    }
    case 'dxf':
      return { type: 'cad', cad: await parseCad(await readPlain(file)) };
    case 'json':
    case 'zip':
      return { type: 'design', design: await readProject(file) };
    case 'xlsx':
    case 'tsv':
    case 'csv': {
      const items = tableParts(
        ext === 'xlsx' ? await readWorkbook(file) : csvRows(await readPlain(file)),
        plan,
      );
      return { type: 'table', items, design: appendTable(plan, items) };
    }
    case 'dwg':
      throw Error('请在 CAD 中将 DWG 另存为 ASCII DXF，再导入。');
    case 'xls':
      throw Error('请将旧版 Excel 另存为 .xlsx 或 CSV 文件。');
    default:
      throw Error('文件格式不支持，请按下方类型选择。');
  }
}

function PlanPreview({ design }: { design: Design }) {
  return (
    <svg
      className="fio-map"
      viewBox={'0 0 ' + design.width + ' ' + design.depth}
      role="img"
      aria-label="导入场地预览"
    >
      <rect width={design.width} height={design.depth} fill="white" />
      {design.floor && (
        <image
          href={design.floor}
          width={design.width}
          height={design.depth}
          preserveAspectRatio="none"
        />
      )}
      {design.items
        .filter((p) => !p.hidden)
        .map((p) => (
          <g
            key={p.id}
            transform={'translate(' + p.x + ' ' + p.y + ') rotate(' + p.angle + ')'}
            fill={p.color}
            opacity={p.opacity}
            stroke={p.color}
            strokeWidth={Math.max(design.width, design.depth) / 1600}
          >
            <title>{p.name}</title>
            {p.kind === 'text' ? (
              <text fontSize={p.d} textAnchor="middle" dominantBaseline="central">
                {p.name}
              </text>
            ) : p.vertices ? (
              <polygon
                points={p.vertices
                  .map(([x, y]) => [(x - 0.5) * p.w, (y - 0.5) * p.d].join(','))
                  .join(' ')}
                fillOpacity=".4"
              />
            ) : (
              <rect
                x={-p.w / 2}
                y={-p.d / 2}
                width={p.w}
                height={p.d}
                fillOpacity={p.kind === 'wall' ? 1 : 0.68}
              />
            )}
          </g>
        ))}
    </svg>
  );
}

function TablePreview({ items }: { items: Part[] }) {
  return (
    <div className="fio-table">
      <table>
        <thead>
          <tr>
            {['编号', '名称', 'X (m)', 'Y (m)', '负责人', '区域'].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((p) => (
            <tr key={p.id}>
              <td>{p.point?.id}</td>
              <td>{p.name}</td>
              <td>{p.x}</td>
              <td>{p.y}</td>
              <td>{p.point?.owner}</td>
              <td>{p.point?.zone}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function initialCorners(c: HTMLCanvasElement) {
  return [
    [0.045, 0.045],
    [0.955, 0.045],
    [0.955, 0.955],
    [0.045, 0.955],
  ].map(([x, y]) => ({ x: x * c.width, y: y * c.height }));
}

function Markup({
  src,
  surface,
  points,
  crop,
  update,
}: {
  src: string;
  surface: HTMLCanvasElement;
  points: Pixel[];
  crop: boolean;
  update: (pts: Pixel[]) => void;
}) {
  const drag = useRef<{ id: number; index: number } | null>(null);
  const { width: w, height: h } = surface;
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp((e.clientX - box.left) / box.width, 0, 1) * w,
      y: clamp((e.clientY - box.top) / box.height, 0, 1) * h,
    };
  }
  const pct = (p: Pixel) => [(100 * p.x) / w, (100 * p.y) / h].join(',');
  function start(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    const p = point(e);
    const bounds = e.currentTarget.getBoundingClientRect();
    const dist = points.map((q) =>
      Math.hypot(((q.x - p.x) * bounds.width) / w, ((q.y - p.y) * bounds.height) / h),
    );
    const closest = dist.indexOf(Math.min(...dist));
    let i = closest,
      next = points.slice();
    if (!crop && !(dist[closest] < 16)) {
      if (points.length === 2) next = [];
      i = next.length;
    }
    next[i] = p;
    drag.current = { id: e.pointerId, index: i };
    e.currentTarget.setPointerCapture(e.pointerId);
    update(next);
  }
  return (
    <div
      className="fio-art"
      style={{ aspectRatio: w + '/' + h, width: 'min(100%, ' + (100 * w) / h + 'cqh)' }}
    >
      <img src={src} alt="图纸预览" draggable={false} />
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        onPointerDown={start}
        onPointerMove={(e) => {
          const active = drag.current;
          if (!active || active.id !== e.pointerId) return;
          const next = points.slice();
          next[active.index] = point(e);
          update(next);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        aria-label={crop ? '拖动图纸四角' : '在图纸上点选两个标尺端点'}
      >
        {crop && (
          <path
            fill="#071e2588"
            fillRule="evenodd"
            d={'M0 0H100V100H0Z M' + points.map(pct).join('L') + 'Z'}
          />
        )}
        {points.length > 1 && (
          <polyline
            points={(crop ? [...points, points[0]] : points).map(pct).join(' ')}
            stroke="#00a883"
            strokeWidth={3}
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {points.map(({ x, y }, i) => (
        <span key={i} style={{ left: (100 * x) / w + '%', top: (100 * y) / h + '%' }}>
          {crop ? i + 1 : i ? 'B' : 'A'}
        </span>
      ))}
    </div>
  );
}

function Dimensions({ design }: { design: Pick<Design, 'width' | 'depth'> }) {
  return (
    <div className="fio-size">
      <span>场地尺寸 · 米</span>
      <strong>
        {design.width} × {design.depth}
      </strong>
    </div>
  );
}

export default function Files({ plan, onApply, onClose }: Props) {
  const [load, setLoad] = useState<Load | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [unit, setUnit] = useState(1);
  const [corrected, setCorrected] = useState<HTMLCanvasElement | null>(null);
  const [corners, setCorners] = useState<Pixel[]>([]);
  const [crop, setCrop] = useState(false);
  const [marks, setMarks] = useState<Pixel[]>([]);
  const [meters, setMeters] = useState('');
  const [width, setWidth] = useState(String(plan.width));
  const [keep, setKeep] = useState(true);
  const filePicker = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const modal = useRef<HTMLDivElement>(null),
    ticket = useRef(0);
  const sheet = load?.type === 'image' ? load.sheet : null;
  const source = sheet?.source;
  const surface = crop ? source : corrected || source;
  const preview = useMemo(() => (surface ? imageData(surface) : ''), [surface]);
  const stem = name.replace(/\.[^.]+$/, '');
  const cadPreview = useMemo(() => {
    if (load?.type !== 'cad') return null;
    try {
      return { design: cadPlan(load.cad, unit, stem) };
    } catch (e) {
      return { error: explain(e) };
    }
  }, [load, unit, stem]);
  const replacement = load?.type === 'design' ? load.design : cadPreview?.design;
  const span = marks.length === 2 ? distance(marks[0], marks[1]) : 0;
  const ratio = marks.length ? Number(meters) / span : Number(width) / (surface?.width || 1);
  const size = {
    width: round((surface?.width || 0) * ratio),
    depth: round((surface?.height || 0) * ratio),
  };
  const valid = size.width >= 1 && size.width <= 1000 && size.depth >= 1 && size.depth <= 1000;
  const hint =
    marks.length === 1
      ? '再点选一个端点'
      : marks.length === 2 && span < 2
        ? '请将两点拉开一些'
        : marks.length === 2 && !(Number(meters) > 0)
          ? '请输入两点间的实际距离'
          : !valid
            ? '请将场地宽、深调整至 1–1000 米'
            : '';

  useEffect(() => {
    const prev = document.activeElement;
    const panel = modal.current;
    panel?.focus();
    function handle(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
      if (e.key !== 'Tab' || !panel) return;
      const els = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled:not([hidden]), select:enabled',
        ),
      );
      const first = els[0],
        last = els.at(-1);
      if (
        (e.shiftKey && document.activeElement === first) ||
        (!e.shiftKey && document.activeElement === last) ||
        document.activeElement === panel
      ) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    }
    window.addEventListener('keydown', handle, true);
    return () => {
      window.removeEventListener('keydown', handle, true);
      if (prev instanceof HTMLElement) prev.focus();
    };
  }, [onClose]);

  function resetMarks() {
    setMarks([]);
    setMeters('');
    setError('');
  }
  function back() {
    ++ticket.current;
    setLoad(null);
    setCorrected(null);
    setName('');
    setBusy(false);
    setError('');
  }
  async function read(file?: File, page = 1) {
    if (!file) return;
    const request = ++ticket.current;
    setBusy(true);
    setError('');
    setOver(false);
    try {
      const next = await loadFile(file, plan, page);
      if (request !== ticket.current) return;
      if (next.type === 'cad') setUnit(next.cad.unit);
      if (next.type === 'image') {
        setCrop(false);
        setCorrected(null);
        setCorners(initialCorners(next.sheet.source));
        resetMarks();
        setWidth(String(plan.width));
        setKeep(true);
      }
      setLoad(next);
      setName(file.name);
    } catch (e) {
      if (request === ticket.current) setError(explain(e));
    } finally {
      if (request === ticket.current) setBusy(false);
    }
  }
  function apply() {
    try {
      if (surface && crop) {
        setCorrected(rectify(surface, corners));
        setCrop(false);
        resetMarks();
        return;
      }
      if (surface && hint) return;
      const result = surface
        ? validateDesign({
            name: keep ? plan.name : stem,
            ...size,
            floor: preview,
            items: keep
              ? plan.items.map((p) => ({
                  ...p,
                  x: round((p.x * size.width) / plan.width),
                  y: round((p.y * size.depth) / plan.depth),
                }))
              : [],
          })
        : load?.type === 'table'
          ? load.design
          : replacement;
      if (!result) return;
      onApply(result);
      onClose();
    } catch (e) {
      setError(explain(e));
    }
  }
  async function sample() {
    try {
      const item = makePart('sign', round(plan.width * 0.5), round(plan.depth * 0.5), {
        name: '入口指引',
        point: {
          ...spec('A01'),
          owner: '布置组',
          zone: '入口区',
          left: true,
          notes: '核对指引方向与数量',
        },
      });
      download(await workbook([item]), '到位-点位导入模板.xlsx');
    } catch (e) {
      setError(explain(e));
    }
  }
  return createPortal(
    <div
      className="fio-shade"
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!busy) void read(e.dataTransfer.files[0]);
      }}
    >
      <div
        className={'fio-box' + (load ? ' fio-loaded' : '') + (over ? ' fio-over' : '')}
        ref={modal}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fio-label"
        aria-busy={busy}
      >
        <div className="fio-head">
          <span className="fio-icon">
            <UploadCloud size={21} />
          </span>
          <div>
            <h2 id="fio-label">
              {!load
                ? '导入文件'
                : sheet
                  ? '校准底图'
                  : load.type === 'table'
                    ? '核对点位'
                    : load.type === 'cad'
                      ? '核对 CAD 图纸'
                      : '恢复工程'}
            </h2>
            <p title={name}>{name || '在本机读取，确认后才会更改场地'}</p>
          </div>
          <button aria-label="关闭导入" onClick={onClose}>
            <X />
          </button>
        </div>
        <input
          type="file"
          hidden
          ref={filePicker}
          accept={fileTypes}
          aria-label="导入文件"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          type="file"
          hidden
          ref={camera}
          accept="image/*"
          capture="environment"
          aria-label="拍摄纸质图"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {!load ? (
          <div className="fio-start">
            <div className="fio-zone">
              <UploadCloud size={35} strokeWidth={1.6} />
              <h3>拖放文件到此处</h3>
              <div className="fio-actions">
                <button
                  className="fio-primary"
                  disabled={busy}
                  onClick={() => filePicker.current?.click()}
                >
                  选择文件
                </button>
                <button onClick={() => camera.current?.click()} disabled={busy}>
                  <Camera />
                  拍摄纸质图
                </button>
              </div>
              <p>支持四角透视校正和两点定标</p>
            </div>
            <div className="fio-types">
              {formats.map(({ Icon, label, ext }) => (
                <div key={label}>
                  <Icon size={20} />
                  <div>
                    <b>{label}</b>
                    <p>{ext}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="fio-template">
              <div>
                <b>从表格导入点位</b>
                <p>首行：编号、名称、X、Y。单位为米，原点在左上角。</p>
              </div>
              <button onClick={sample}>
                <Download />
                下载模板
              </button>
            </div>
          </div>
        ) : (
          <div className="fio-body">
            <div className="fio-preview">
              {surface ? (
                <Markup
                  src={preview}
                  surface={surface}
                  crop={crop}
                  points={crop ? corners : marks}
                  update={(pts) => {
                    setError('');
                    if (crop) setCorners(pts);
                    else setMarks(pts);
                  }}
                />
              ) : load.type === 'table' ? (
                <TablePreview items={load.items} />
              ) : replacement ? (
                <PlanPreview design={replacement} />
              ) : (
                <p>请调整单位后预览</p>
              )}
            </div>
            <div className="fio-options">
              {sheet && surface ? (
                <>
                  {sheet.pages > 1 && (
                    <div className="fio-pager">
                      <button
                        disabled={sheet.page === 1 || busy}
                        aria-label="上一页"
                        onClick={() => read(sheet.file, sheet.page - 1)}
                      >
                        <ChevronLeft />
                      </button>
                      第 {sheet.page} / {sheet.pages} 页
                      <button
                        disabled={sheet.page === sheet.pages || busy}
                        aria-label="下一页"
                        onClick={() => read(sheet.file, sheet.page + 1)}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  )}
                  {crop ? (
                    <>
                      <h3>四角透视校正</h3>
                      <p>拖动四个圆点到图纸的四个角。请从左上开始，按顺时针排列 1、2、3、4。</p>
                      <button
                        onClick={() => {
                          setCorners(initialCorners(sheet.source));
                          setError('');
                        }}
                      >
                        <RotateCcw />
                        重置四角
                      </button>
                      <p>完成后，请在校正后的图纸上定标。</p>
                    </>
                  ) : (
                    <>
                      <div className="fio-actions">
                        <button
                          onClick={() => {
                            setCrop(true);
                            setError('');
                          }}
                        >
                          <Scan />
                          {corrected ? '重新校正' : '四角校正'}
                        </button>
                        {corrected && (
                          <button
                            onClick={() => {
                              setCorrected(null);
                              resetMarks();
                            }}
                          >
                            还原原图
                          </button>
                        )}
                      </div>
                      <h3>两点定标</h3>
                      <p>在图中点选一段已知长度的两端，再填写实际距离。拖动端点可微调。</p>
                      {marks.length ? (
                        <>
                          <label>
                            实际距离（米）
                            <input
                              type="number"
                              step=".01"
                              min=".01"
                              value={meters}
                              placeholder="输入 AB 的距离"
                              onChange={(e) => setMeters(e.target.value)}
                            />
                          </label>
                          <button onClick={resetMarks}>
                            <RotateCcw />
                            清除定标
                          </button>
                        </>
                      ) : (
                        <label>
                          或直接输入图纸宽度（米）
                          <input
                            type="number"
                            step=".01"
                            min={1}
                            max={1000}
                            value={width}
                            onChange={(e) => setWidth(e.target.value)}
                          />
                        </label>
                      )}
                      {hint ? <p className="fio-warn">{hint}</p> : <Dimensions design={size} />}
                      {!!plan.items.length && (
                        <>
                          <label className="fio-check">
                            <input
                              type="checkbox"
                              checked={keep}
                              onChange={(e) => setKeep(e.target.checked)}
                            />
                            保留现有 {plan.items.length} 个构件
                          </label>
                          <p>
                            {keep
                              ? '按比例调整构件中心位置，实物尺寸不变。'
                              : '导入将清空当前构件。'}
                          </p>
                        </>
                      )}
                    </>
                  )}
                </>
              ) : load.type === 'table' ? (
                <>
                  <h3>新增 {load.items.length} 个点位</h3>
                  <p>按坐标放置立牌，保留原有构件和底图。</p>
                  <Dimensions design={plan} />
                  <p>导入后共 {load.design.items.filter((i) => i.point).length} 个点位。</p>
                </>
              ) : (
                <>
                  {load.type === 'cad' && (
                    <>
                      <label>
                        图纸单位
                        <select
                          value={unit}
                          onChange={(e) => {
                            setError('');
                            setUnit(Number(e.target.value));
                          }}
                        >
                          {units.map((u) => (
                            <option key={u.code} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p>
                        直线、多段线和圆弧转为墙段，圆转为立柱，文字转为标注。请核对转换后的尺寸。
                      </p>
                      {!!load.cad.ignored && (
                        <p className="fio-warn">已跳过 {load.cad.ignored} 个不支持的图元。</p>
                      )}
                    </>
                  )}
                  {replacement && (
                    <>
                      <h3>{replacement.name}</h3>
                      <Dimensions design={replacement} />
                      <p>
                        {replacement.items.length} 个构件 ·{' '}
                        {replacement.items.filter((p) => p.point).length} 个验收点位
                      </p>
                    </>
                  )}
                  <p className="fio-warn">导入后将替换当前场地及全部构件。</p>
                </>
              )}
            </div>
          </div>
        )}
        {busy ? (
          <div className="fio-status" role="status">
            <LoaderCircle size={16} />
            正在读取文件…
          </div>
        ) : (
          (error || cadPreview?.error) && (
            <div role="alert" className="fio-error">
              {error || cadPreview?.error}
            </div>
          )
        )}
        {load && (
          <div className="fio-foot">
            <button onClick={back}>
              <ChevronLeft />
              重新选择
            </button>
            <div className="fio-actions">
              <button
                onClick={() => {
                  if (crop) {
                    setCrop(false);
                    setError('');
                  } else onClose();
                }}
              >
                {crop ? '取消校正' : '取消'}
              </button>
              <button
                className="fio-primary"
                disabled={busy || Boolean(cadPreview?.error) || (!!sheet && !crop && !!hint)}
                onClick={apply}
              >
                {crop ? (
                  <>
                    <ArrowRight />
                    完成校正
                  </>
                ) : (
                  <>
                    <Check />
                    确认导入
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
