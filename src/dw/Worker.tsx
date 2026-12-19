import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CloudUpload,
  Expand,
  Images,
  LoaderCircle,
  MapPin,
  RefreshCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react';
import { createPhotoModel } from '../entities/photo/model';
import type { PhotoRecord } from '../entities/photo/types';
import {
  createPhotoFromFile,
  deletePhoto,
  listPhotosByInspection,
} from '../services/db/photoRepository';
import { requirements as criteria, type Point, type Project } from './types';
import { sceneUrl } from './scene';
import ThemeSwitch from './ThemeSwitch';
import './Worker.css';

type Props = { project: Project; onRefresh: () => void };
type Filter = 'all' | Point['status'];
type Sheet = 'help' | 'name' | 'queue' | 'point' | null;
type Fault = { message: string; automatic: boolean };
type Upload = PhotoRecord & { memory?: boolean };
const states = { all: '全部', missing: '缺项', issue: '不符', review: '待复核', done: '已完成' };
const kind = 'dw-worker-v1';

// Convert once. Dropping EXIF also keeps camera location metadata off the server.
async function compress(file: File): Promise<File> {
  if (!file.size || file.size > 45 * 1024 * 1024) throw Error('请选择小于 45 MB 的照片。');
  if (/svg|video/i.test(file.type)) throw Error('请使用 JPG、PNG 等照片文件。');
  const url = URL.createObjectURL(file);
  const img = new Image();
  try {
    img.src = url;
    await img.decode().catch(() => {
      throw Error('这张照片无法解码，请重拍或换用 JPG 照片。');
    });
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext('2d');
    if (!ctx) throw Error('相机内存不足，请重新打开页面。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) throw Error('照片处理失败，请重拍。');
    return new File([blob], 'checkin.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function asDataURL(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error('照片读取失败'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

// The repository's nanoid is created once at capture time, not on each upload attempt.
// The server also checks it for requests repeated after a lost response.
type Delivery = Fault | { receipt: string };
const inflight = new Map<string, Promise<Delivery>>();
async function post(item: Upload): Promise<Delivery> {
  const { projectId, id, worker, capturedAt } = item.attributes;
  const abort = new AbortController();
  const timeout = window.setTimeout(() => abort.abort(), 25000);
  try {
    const photo = await asDataURL(item.blob);
    const res = await fetch('/api/submit', {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'error',
      signal: abort.signal,
      headers: { 'Content-Type': 'application/json', 'X-DW': '1' },
      body: JSON.stringify({ projectId, id, photo, requestId: item.id, worker, capturedAt }),
    });
    const response = await res.json().catch(() => ({}));
    if (!res.ok || response?.ok !== true) {
      const message = [401, 403].includes(res.status)
        ? '请用本浏览器重新扫码授权后重试'
        : String(response?.error || '暂未收到回执');
      return { message, automatic: res.status >= 500 || [408, 429].includes(res.status) };
    }
    if (!item.memory) {
      try {
        await deletePhoto(item.id);
      } catch {
        return { message: '已送达，本机缓存未清理，请重试', automatic: false };
      }
    }
    return {
      receipt: response.archived
        ? '已送达，归入历史记录'
        : response.duplicate
          ? '已送达，无需重复提交'
          : '已送达，等待验收',
    };
  } catch {
    return { message: '未连接到项目电脑，将自动重试', automatic: true };
  } finally {
    window.clearTimeout(timeout);
  }
}
function sendOnce(item: Upload) {
  const existing = inflight.get(item.id);
  if (existing) return existing;
  const promise = post(item).finally(() => inflight.delete(item.id));
  inflight.set(item.id, promise);
  return promise;
}

function Poster({ point, demo }: { point: Point; demo: boolean }) {
  const [bad, setBad] = useState('');
  const src = point.ref || (demo ? sceneUrl(point) : '');
  return src && src !== bad ? (
    <img alt={point.name + '效果图'} src={src} onError={() => setBad(src)} />
  ) : (
    <span className="dwW-blank">
      <MapPin size={24} />
      {point.id}
    </span>
  );
}

export default function Worker(props: Props) {
  return <WorkerProject key={props.project.id} {...props} />;
}

function WorkerProject({ project, onRefresh }: Props) {
  const { points } = project;
  const scope = 'dw28:contest:' + project.id;
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(scope + ':nickname') || '现场组';
    } catch {
      return '现场组';
    }
  });
  // A point QR selects one exact code; free-text search is only for the full list.
  const [direct, setDirect] = useState(
    () => new URLSearchParams(location.search).get('point')?.trim().toUpperCase() || '',
  );
  const [q, setQ] = useState('');
  const [zone, setZone] = useState('');
  const [status, setStatus] = useState<Filter>('all');
  const [lesson, teach] = useState(() => {
    try {
      return Number(localStorage.getItem('dw-field-tip-contest') || 1);
    } catch {
      return 1;
    }
  });
  function hint(n: number) {
    teach(n);
    try {
      localStorage.setItem('dw-field-tip-contest', String(n));
    } catch {
      // A browser blocking storage must still allow the photo to be submitted.
    }
  }
  function showAll() {
    if (direct) {
      const url = new URL(location.href);
      url.searchParams.delete('point');
      history.replaceState(history.state, '', url);
      setDirect('');
    }
    setQ('');
    setZone('');
    setStatus('all');
  }
  const [sheet, setSheet] = useState<Sheet>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState('');
  const [uploading, setUploading] = useState('');
  const [faults, setFaults] = useState<Record<string, Fault>>({});
  const [fallback, setFallback] = useState<Upload[]>([]);
  const [notice, setNotice] = useState<{ message: string; error?: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const preparing = useRef(false);
  const live = useRef(false);
  const current = points.find((p) => p.id === selected);
  const pending = useLiveQuery(async () => {
    try {
      const records = await listPhotosByInspection(scope);
      return records.filter(
        (item) => item.type === kind && item.attributes.projectId === project.id,
      );
    } catch {
      return null;
    }
  }, [scope]);
  const queue: Upload[] = [...(pending || []), ...fallback].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const next = queue.find((item) => !faults[item.id]);
  const hasErrors = queue.some((item) => faults[item.id]);
  const counts = {
    all: points.length,
    missing: 0,
    review: 0,
    done: 0,
    issue: 0,
  };
  for (const p of points) counts[p.status]++;
  const pct = counts.all ? Math.round((counts.done / counts.all) * 1000) / 10 : 0;
  const zones = [...new Set(points.map((p) => p.zone).filter(Boolean))];
  const filtered = points.filter((p) => {
    if (direct) return p.id === direct;
    const label = [p.id, p.name, p.owner, p.zone, p.title].join(' ').toLowerCase();
    return (
      (!zone || p.zone === zone) &&
      (status === 'all' || status === p.status) &&
      label.includes(q.trim().toLowerCase())
    );
  });
  function retry() {
    setFaults({});
  }
  function close() {
    setSheet(null);
  }
  useEffect(() => {
    live.current = true;
    const timer = window.setInterval(() => {
      setFaults((old) =>
        Object.values(old).some((f) => f.automatic)
          ? Object.fromEntries(Object.entries(old).filter(([, f]) => !f.automatic))
          : old,
      );
    }, 18000);
    window.addEventListener('online', retry);
    return () => {
      live.current = false;
      clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), notice.error ? 6500 : 4100);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (sheet) {
      if (!d.open) d.showModal();
    } else if (d.open) d.close();
  }, [sheet]);

  const pump = useEffectEvent(async () => {
    if (uploading || !next) return;
    const id = String(next.attributes.id);
    const point = points.find((p) => p.id === id);
    if (!point || point.name !== next.attributes.pointName) {
      setFaults((old) => ({
        ...old,
        [next.id]: { automatic: false, message: '点位已变更，请确认后重新打卡' },
      }));
      return;
    }
    setUploading(next.id);
    const result = await sendOnce(next);
    if (!live.current) return;
    if ('automatic' in result) {
      setFaults((old) => ({ ...old, [next.id]: result }));
    } else {
      if (next.memory) setFallback((current) => current.filter((i) => i.id !== next.id));
      // Dexie notifies React asynchronously; skip this item until that notification.
      setFaults((old) => ({ ...old, [next.id]: { message: '', automatic: false } }));
      setNotice({ message: id + ' ' + point.name + ' · ' + result.receipt });
      onRefresh();
    }
    setUploading('');
  });
  useEffect(() => {
    void pump();
  }, [next?.id, uploading]);

  async function capture(file: File, p: Point) {
    if (preparing.current || queue.some((record) => record.attributes.id === p.id)) return;
    preparing.current = true;
    setBusy(p.id);
    setNotice(null);
    close();
    try {
      const capturedAt = new Date().toISOString();
      const input = {
        file: await compress(file),
        type: kind,
        inspectionId: scope,
        attributes: {
          id: p.id,
          pointName: p.name,
          worker: name,
          projectId: project.id,
          capturedAt,
        },
      };
      try {
        await createPhotoFromFile(input);
      } catch {
        // Some private browsers do not support IndexedDB. Keep the live tab usable.
        const temporary = await createPhotoModel(input);
        setFallback((old) => [...old, { ...temporary, memory: true }]);
      }
    } catch (e) {
      setNotice({
        message: e instanceof Error ? e.message : '照片处理失败，请重新拍摄',
        error: true,
      });
    } finally {
      preparing.current = false;
      setBusy('');
    }
  }

  async function discard(item: Upload) {
    if (uploading === item.id || !confirm('移除此照片的本机待传副本？未送达的照片会丢失。')) return;
    if (item.memory) setFallback((old) => old.filter((r) => r.id !== item.id));
    else await deletePhoto(item.id);
  }

  function actions(p: Point) {
    const queued = queue.find((record) => record.attributes.id === p.id);
    if (queued)
      return (
        <div className="dwW-actions">
          <button type="button" className="dwW-hold" onClick={() => setSheet('queue')}>
            {queued.id === uploading ? (
              <LoaderCircle className="dwW-spin" size={18} />
            ) : (
              <CloudUpload size={18} />
            )}
            {queued.id === uploading ? '正在上传' : '照片待传'}
            <ChevronRight size={16} />
          </button>
        </div>
      );
    const processing = busy === p.id;
    const disabled = !!busy || pending === undefined;
    return (
      <div className="dwW-actions">
        {[true, false].map((camera) => (
          <label key={camera ? 'shot' : 'album'} className={camera ? 'dwW-shutter' : 'dwW-album'}>
            <input
              type="file"
              accept="image/*"
              capture={camera ? 'environment' : undefined}
              disabled={disabled}
              aria-label={p.id + (camera ? ' 拍照打卡' : ' 从相册上传')}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (file) {
                  hint(0);
                  void capture(file, p);
                }
              }}
            />
            {camera ? (
              <>
                {processing ? (
                  <LoaderCircle size={18} className="dwW-spin" />
                ) : (
                  <Camera size={18} />
                )}
                {processing
                  ? '处理照片…'
                  : p.status === 'missing'
                    ? '拍照打卡'
                    : p.status === 'issue'
                      ? '整改补拍'
                      : '重新拍照'}
              </>
            ) : (
              <>
                <Images size={17} />
                相册
              </>
            )}
          </label>
        ))}
      </div>
    );
  }

  function instructions(p: Point) {
    return p.reason && ['review', 'issue'].includes(p.status) ? (
      <div className={'dwW-reason dwW-' + p.status}>
        <CircleAlert size={15} />
        <span>{p.reason}</span>
      </div>
    ) : null;
  }

  return (
    <div className="dwW-root">
      <header className="dwW-nav">
        <div className="dwW-brand">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#007a69" />
            <path
              d="M10 7H7v4m15-4h3v4M7 21v4h4m10 0h4v-4"
              fill="none"
              stroke="#a1e8d5"
              strokeWidth="2.1"
            />
            <path d="m10 15 4.5 4.5L23 11" stroke="white" strokeWidth="3" fill="none" />
          </svg>
          到位<span>现场打卡</span>
        </div>
        <button
          type="button"
          className="dwW-user"
          onClick={() => setSheet('name')}
          aria-label="编辑打卡人"
        >
          <UserRound size={15} />
          <span>{name}</span>
          <ChevronDown size={13} />
        </button>
        <button
          type="button"
          className="dwW-help"
          aria-label="打卡帮助"
          onClick={() => setSheet('help')}
        >
          <CircleHelp size={21} />
        </button>
      </header>
      <div className="dwW-pad">
        <section className="dwW-banner">
          <div className="dwW-title">
            {project.name}
            {project.demo && (
              <small style={{ fontSize: 11, marginLeft: 10, fontWeight: 400, opacity: 0.88 }}>
                合成演示
              </small>
            )}
          </div>
          <div className="dwW-total">
            <strong>{counts.done}</strong>
            <span>/ {counts.all} 点已验收</span>
            <b>{pct}%</b>
          </div>
          <div className="dwW-bar">
            <i style={{ width: pct + '%' }} />
          </div>
        </section>
        {!!queue.length && (
          <button
            type="button"
            className={'dwW-queue' + (hasErrors ? ' dwW-warn' : '')}
            onClick={() => setSheet('queue')}
          >
            {hasErrors ? <WifiOff size={17} /> : <CloudUpload size={17} />}
            <span>
              {queue.length} 张待传 ·{' '}
              {fallback.length
                ? '仅在本页保存，请勿关闭'
                : hasErrors
                  ? '查看状态或重试'
                  : '已保存在本机'}
            </span>
            <ChevronRight size={15} />
          </button>
        )}
        {pending === null && (
          <div className="dwW-warn dwW-queue">此浏览器无法离线缓存，送达前请勿关闭页面。</div>
        )}
        {direct ? (
          <div className="dwW-filters">
            <strong style={{ alignSelf: 'center' }}>扫码点位 · {direct}</strong>
            <button type="button" onClick={showAll}>
              显示全部点位 <ChevronRight size={16} />
            </button>
          </div>
        ) : (
          <>
            <div className="dwW-filters" role="group" aria-label="验收状态">
              {(Object.keys(states) as Filter[]).map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                >
                  {states[value]}
                  <span>{counts[value]}</span>
                </button>
              ))}
            </div>
            <div className="dwW-tools">
              <label className="dwW-search">
                <Search size={17} />
                <input
                  aria-label="搜索点位"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索编号、点位或负责人"
                />
              </label>
              {q && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  className="dwW-clear"
                  onClick={() => setQ('')}
                >
                  <X size={16} />
                </button>
              )}
              <label className="dwW-zone">
                <MapPin size={15} />
                <select
                  value={zone}
                  aria-label="筛选区域"
                  onChange={(e) => setZone(e.target.value)}
                >
                  <option value="">全部区域</option>
                  {zones.map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
                <ChevronDown size={13} />
              </label>
            </div>
          </>
        )}
        {!direct && lesson > 0 && (
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'var(--th-e3f5ee)',
              color: 'var(--th-146757)',
              margin: '10px 0',
              display: 'flex',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <span style={{ flex: 1 }}>
              {lesson === 1
                ? '① 找到自己的点位，点效果图查看要求。'
                : '② 拍全标题和两侧，选定照片后自动提交，收到「已送达」即可。'}
            </span>
            <button onClick={() => hint(0)}>知道了</button>
          </div>
        )}
        <div className="dwW-cards">
          {filtered.map((p) => (
            <article className="dwW-card" key={p.id}>
              <button
                type="button"
                className="dwW-info"
                aria-label={'查看 ' + p.id + ' 效果图与要求'}
                onClick={() => {
                  if (lesson === 1) hint(2);
                  setSelected(p.id);
                  setSheet('point');
                }}
              >
                <span className="dwW-poster">
                  <Poster point={p} demo={project.demo} />
                  <span>
                    <Expand size={11} />
                    {p.ref || project.demo ? '效果图' : '验收要求'}
                  </span>
                </span>
                <span className="dwW-meta">
                  <span className="dwW-top">
                    <b>{p.id}</b>
                    <span className={'dwW-badge dwW-' + p.status}>{states[p.status]}</span>
                  </span>
                  <strong>{p.name}</strong>
                  <span className="dwW-brief">{criteria(p)}</span>
                </span>
              </button>
              {instructions(p)}
              {actions(p)}
            </article>
          ))}
          {!filtered.length && (
            <div className="dwW-empty">
              <Search size={25} />
              <p>{direct ? '此点位不存在或已移除，请向负责人核对编号。' : '这里没有匹配的点位'}</p>
              {!direct && (
                <button type="button" onClick={showAll}>
                  显示全部点位
                </button>
              )}
            </div>
          )}
        </div>
        <div className="dwW-foot">
          <ShieldCheck size={15} />
          照片仅供项目内部验收
        </div>
      </div>
      {notice && (
        <div className={'dwW-toast' + (notice.error ? ' dwW-bad' : '')} role="status">
          {notice.error ? <CircleAlert size={20} /> : <CircleCheck size={20} />}
          <span>{notice.message}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="关闭回执">
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="dwW-sheet"
        aria-labelledby="dwW-caption"
        onCancel={close}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <div className="dwW-sheetBody">
          <div className="dwW-caption">
            <strong id="dwW-caption">
              {sheet === 'point'
                ? selected + ' ' + (current?.name || '点位已移除')
                : sheet === 'queue'
                  ? '待传照片'
                  : sheet === 'name'
                    ? '打卡人'
                    : '如何打卡'}
            </strong>
            <button type="button" aria-label="关闭" onClick={close}>
              <X size={20} />
            </button>
          </div>
          {sheet === 'point' && current && (
            <>
              {(current.ref || project.demo) && (
                <div className="dwW-detail">
                  <Poster point={current} demo={project.demo} />
                </div>
              )}
              <div className="dwW-assignee">
                {current.zone}
                {current.owner && ' · 负责人 ' + current.owner}
              </div>
              <p>
                <b>验收要求</b>
                <br />
                {criteria(current)}
              </p>
              {instructions(current)}
              {actions(current)}
            </>
          )}
          {sheet === 'help' && (
            <>
              <p>
                <b>1. 找到点位</b>
                <br />
                按区域、编号或负责人筛选，点效果图可以看大图和验收要求。
              </p>
              <p>
                <b>2. 拍照打卡</b>
                <br />
                点「拍照打卡」→ 按快门 →
                使用照片。请拍全左右边界和标题。也可点相册，选中照片后自动提交。
              </p>
              <p>
                <b>3. 查看回执</b>
                <br />
                收到「已送达」才算上传成功。缺项表示未提交，待复核表示已收到，不符请按要求补拍。验收通过才计入完成数。
              </p>
              <p>断网时保留页面，恢复连接后自动补传。不要在照片中拍入无关人员或私密信息。</p>
              <div className="dwW-themeRow">
                <span>
                  界面主题
                  <small>白 / 浅 / 深，随时可切换</small>
                </span>
                <ThemeSwitch />
              </div>
            </>
          )}
          {sheet === 'name' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value =
                  String(new FormData(e.currentTarget).get('worker') || '').trim() || '现场组';
                setName(value);
                try {
                  localStorage.setItem(scope + ':nickname', value);
                } catch {
                  /* session only */
                }
                close();
              }}
            >
              <p>姓名或班组将随下一次打卡提交。</p>
              <input
                name="worker"
                maxLength={16}
                defaultValue={name}
                placeholder="现场组"
                aria-label="姓名或班组"
              />
              <button className="dwW-save" type="submit">
                <Check size={18} />
                保存
              </button>
            </form>
          )}
          {sheet === 'queue' && (
            <>
              {!queue.length && <p>照片均已送达。</p>}
              {queue.map((item) => (
                <div className="dwW-entry" key={item.id}>
                  <div>
                    <b>
                      {String(item.attributes.id)} · {String(item.attributes.pointName)}
                    </b>
                    <p>
                      {item.id === uploading ? '正在上传…' : faults[item.id]?.message || '等待上传'}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="移除本地待传副本"
                    disabled={item.id === uploading}
                    onClick={() => void discard(item)}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
              {!!queue.length && (
                <button
                  type="button"
                  className="dwW-save"
                  onClick={() => {
                    retry();
                    close();
                  }}
                >
                  <RefreshCcw size={17} />
                  立即重试
                </button>
              )}
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
