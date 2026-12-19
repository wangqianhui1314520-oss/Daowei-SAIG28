import { lazy, Suspense } from 'react';
import { Boxes, GraduationCap } from 'lucide-react';
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Map as MapIcon,
  LayoutList,
  ClipboardList,
  Clock3,
  ScanLine,
  Check,
  QrCode,
  HelpCircle,
  Plus,
  CircleCheck,
  CircleDashed,
  TriangleAlert,
  ChevronDown,
  ChevronRight,
  Search,
  FileDown,
  ImagePlus,
  Camera,
  ListRestart,
  Pencil,
  PanelTop,
  X,
  Fullscreen,
  MapPin,
  ArrowRight,
  Move,
  LoaderCircle,
  Layers,
  History,
  Settings2,
  CircleDot,
  FlaskConical,
} from 'lucide-react';
import { type Snapshot, type Point, type State, label, api, requirements } from './dw/types';
import Worker from './dw/Worker';
import ThemeSwitch from './dw/ThemeSwitch';
import Plan from './dw/Plan';
import { jpeg, actual, reference } from './dw/media';
import { Modal, Share, PointForm, Help } from './dw/Forms';
import { sceneUrl } from './dw/scene';
const Studio = lazy(() => import('./studio/Studio'));
const states: State[] = ['done', 'missing', 'issue', 'review'];
const icons = { done: CircleCheck, missing: CircleDashed, issue: TriangleAlert, review: Clock3 };
const view =
  location.pathname === '/m' ? 'worker' : location.pathname === '/r' ? 'reader' : 'admin';
const fmt = (s: string) =>
  new Date(s).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
function Tag({ state }: { state: State }) {
  return (
    <span className={'tag ' + state}>
      <i />
      {label[state]}
    </span>
  );
}
export default function App() {
  const [snap, set] = useState<Snapshot>(),
    [err, error] = useState(''),
    [toast, say] = useState('');
  const timer = useRef<number>(0),
    counter = useRef(0);
  const id = useRef(new URLSearchParams(location.search).get('p') || '');
  const notify = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    say(text);
    timer.current = window.setTimeout(() => say(''), 3400);
  }, []);
  const refresh = useCallback(async (newId?: string) => {
    if (newId) {
      id.current = newId;
      if (view === 'admin') history.replaceState(null, '', '/?p=' + encodeURIComponent(newId));
    }
    const current = ++counter.current;
    try {
      const res: Snapshot = await api(
        'state?' + new URLSearchParams({ as: view, projectId: id.current }),
      );
      if (current !== counter.current) return;
      id.current = res.project.id;
      error('');
      set(res);
    } catch (e) {
      if (current !== counter.current) return;
      const msg = (e as Error).message;
      if (/扫码|过期|切换/.test(msg)) set(undefined);
      error(msg);
      set((prev) => (prev ? { ...prev, connected: false } : prev));
    }
  }, []);
  useEffect(() => {
    let handle = 0;
    async function init() {
      if (location.hash.length > 1) {
        const token = location.hash.slice(1);
        history.replaceState(null, '', location.pathname + location.search);
        try {
          const r = await api('join', { token });
          id.current = r.projectId;
        } catch (e) {
          error((e as Error).message);
          return;
        }
      }
      await refresh();
      handle = window.setInterval(() => {
        if (document.visibilityState !== 'hidden') void refresh();
      }, 2000);
    }
    void init();
    const focus = () => void refresh();
    window.addEventListener('focus', focus);
    return () => {
      clearInterval(handle);
      window.removeEventListener('focus', focus);
    };
  }, [refresh]);
  if (!snap)
    return (
      <div className="loading">
        <ScanLine size={40} />
        <h2>到位 · 现场验收</h2>
        <p>{err || '正在连接项目工作台…'}</p>
        {err && (
          <button className="btn" onClick={() => location.reload()}>
            重新连接
          </button>
        )}
      </div>
    );
  if (snap.role === 'worker')
    return <Worker key={snap.project.id} project={snap.project} onRefresh={() => void refresh()} />;
  return (
    <>
      <Panel key={snap.project.id} data={snap} notify={notify} refresh={refresh} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
type Popup =
  | ''
  | 'help'
  | 'share'
  | 'edit'
  | 'decision'
  | 'preview'
  | 'projects'
  | 'settings'
  | 'samples'
  | 'history';
function Panel({
  data,
  refresh,
  notify,
}: {
  data: Snapshot;
  refresh: (id?: string) => Promise<void>;
  notify: (s: string) => void;
}) {
  const { project: pr, role, mode } = data;
  const { points } = pr,
    admin = role === 'admin';
  const [design, enter] = useState<'off' | 'edit' | 'train'>('off');
  const [offer, offerTour] = useState(() => !localStorage.getItem('dw-contest-intro'));
  function visit(training = false) {
    localStorage.setItem('dw-contest-intro', 'seen');
    offerTour(false);
    enter(training ? 'train' : 'edit');
  }
  const [pick, select] = useState(points[0]?.id || ''),
    [filter, filterBy] = useState<State | 'all'>('all'),
    [list, table] = useState(!admin);
  const [popup, open] = useState<Popup>(''),
    [query, search] = useState(''),
    [zone, area] = useState(''),
    [draft, edit] = useState<Point>(),
    [placing, locate] = useState(''),
    [reason, note] = useState(''),
    [decision, decide] = useState<State>('issue'),
    [name, rename] = useState(''),
    [locked, lock] = useState(false);
  const [version, stamp] = useState(0);
  const floorInput = useRef<HTMLInputElement>(null),
    fileInput = useRef<HTMLInputElement>(null);
  const stats = Object.fromEntries(
    states.map((k) => [k, points.filter((p) => p.status === k).length]),
  );
  const ratio = points.length ? Math.round((stats.done / points.length) * 1000) / 10 : 0;
  const visible = points.filter(
    (p) =>
      (filter === 'all' || filter === p.status) &&
      (!zone || zone === p.zone) &&
      [p.id, p.name, p.owner, p.zone].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pt = (popup || placing ? points : visible).find((p) => p.id === pick) || visible[0];
  const head = pt?.history[0],
    ref = admin && pt ? reference(pt, pr) : '',
    shot = head ? actual(pt, head.photo) : '';
  const close = () => {
    open('');
    edit(undefined);
  };
  function all() {
    search('');
    area('');
    filterBy('all');
  }
  function choose(id: string) {
    select(id);
    if (window.innerWidth < 950 && admin)
      setTimeout(
        () =>
          document.getElementById('detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        30,
      );
  }
  function statusFilter(v: State | 'all') {
    all();
    filterBy(v === filter ? 'all' : v);
  }
  async function run(fn: () => Promise<void>) {
    if (locked) return;
    lock(true);
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function send(path: string, body: object, success: string) {
    const result = await api(path, { ...body, projectId: pr.id });
    close();
    locate('');
    await refresh(path === 'create' ? result.id : undefined);
    notify(success);
  }
  const base = pt ? { id: pt.id, rev: pt.rev } : {};
  function review(s: State) {
    if (!pt) return;
    stamp(pt.rev);
    select(pt.id);
    note(s === 'issue' && pt.status === 'issue' ? pt.reason : '');
    decide(s);
    open('decision');
  }
  function setPoint(p: Point) {
    select(p.id);
    edit(p);
    open('edit');
  }
  function place(coords: { x: number; y: number }) {
    if (placing === '+') {
      let n = points.length + 1;
      while (points.some((p) => p.id === 'P' + String(n).padStart(2, '0'))) n++;
      const empty = {
        ...coords,
        id: 'P' + String(n).padStart(2, '0'),
        zone: '现场区',
        name: '',
        owner: '现场组',
        title: '',
        color: '',
        notes: '',
        ref: '',
        left: false,
        right: false,
        status: 'missing' as State,
        reason: '',
        history: [],
        rev: 0,
      };
      locate('');
      edit(empty);
      open('edit');
    } else if (pt)
      void run(() => send('point', { ...pt, history: undefined, ...coords }, '位置已更新'));
  }
  function startPlace(id: string) {
    all();
    table(false);
    close();
    locate(id);
  }
  async function submit(file: File | string) {
    if (!pt) return;
    const photo = await jpeg(file, 1280);
    all();
    select(pt.id);
    await send(
      'submit',
      {
        id: pt.id,
        photo,
        worker: typeof file === 'string' ? '演示组' : '现场组',
        requestId: crypto.randomUUID(),
        capturedAt: new Date().toISOString(),
      },
      '打卡已收到，现场看板已同步',
    );
  }
  function ai() {
    return run(() =>
      send('analyze', { id: pt.id, rev: pt.rev, photoId: head?.id }, '已提交本机核对'),
    );
  }
  const photoView = (full = false) => (
    <div className={'pair' + (full ? ' big' : '')}>
      {[ref, shot].map((src, i) => (
        <button
          key={i}
          className="photo"
          disabled={!src || full}
          onClick={() => {
            select(pt.id);
            open('preview');
          }}
        >
          {src ? (
            <img src={src} alt={i ? '现场照片' : '设计效果图'} />
          ) : (
            <div className="noimg">
              <Camera />
              {i ? '待拍照' : '暂无效果图'}
            </div>
          )}
          <span>{i ? '现场照片' : '设计效果图'}</span>
          {src && !full && <Fullscreen size={15} />}
        </button>
      ))}
    </div>
  );
  const score = (
    <div className="stats">
      <button className="total" onClick={all}>
        <div
          className="ring"
          style={{
            background: 'conic-gradient(var(--th-008472) ' + ratio + '%, var(--th-e5efec) 0)',
          }}
        >
          <span>
            <Check size={22} strokeWidth={3} />
          </span>
        </div>
        <div>
          <small>验收进度</small>
          <b>
            {ratio}
            <em>%</em>
          </b>
        </div>
      </button>
      {states.map((s) => {
        const I = icons[s];
        return (
          <button
            key={s}
            className={'score ' + s + (s === filter ? ' chosen' : '')}
            onClick={() => statusFilter(s)}
          >
            <i>
              <I />
            </i>
            <div>
              <small>{s === 'issue' ? '效果不符' : label[s]}</small>
              <b>
                {stats[s]}
                <em> / {points.length}</em>
              </b>
            </div>
          </button>
        );
      })}
    </div>
  );
  const rows = (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>点位名称</th>
            <th>分区</th>
            <th>班组</th>
            <th>状态</th>
            <th>最新验收意见</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((p) => (
            <tr
              key={p.id}
              className={admin && pt?.id === p.id ? 'now' : ''}
              onClick={() => choose(p.id)}
            >
              <td>
                <button>
                  <small>{p.id}</small>
                  {p.name}
                </button>
              </td>
              <td>{p.zone}</td>
              <td>{p.owner}</td>
              <td>
                <Tag state={p.status} />
              </td>
              <td>{p.reason || '尚未打卡'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (admin && design !== 'off')
    return (
      <Suspense fallback={<div className="loading">空间设计加载中…</div>}>
        <Studio
          key={design}
          project={pr}
          training={design === 'train'}
          practice={visit}
          exit={(published, id) => {
            enter('off');
            if (published) {
              all();
              table(false);
              void refresh(id);
              notify('空间设计已发布，点位和地图已同步');
            }
          }}
        />
      </Suspense>
    );
  return (
    <div className="desk">
      <header className="bar">
        <div className="work row">
          <div className="brand">
            <span>
              <ScanLine size={26} />
              <Check size={15} strokeWidth={3.5} />
            </span>
            到位
          </div>
          <nav className="row">
            <button className={!list ? 'tabon' : ''} onClick={() => table(false)}>
              <MapIcon />
              现场地图
            </button>
            <button
              className={list ? 'tabon' : ''}
              onClick={() => {
                locate('');
                table(true);
              }}
            >
              <LayoutList />
              点位清单
            </button>
            {admin && (
              <button style={{ color: 'var(--th-007967)', fontWeight: 700 }} onClick={() => visit()}>
                <Boxes />
                空间设计
              </button>
            )}
          </nav>
          <div className="row actions">
            <ThemeSwitch />
            {admin && (
              <button className="icon" title="使用说明" onClick={() => open('help')}>
                <HelpCircle />
              </button>
            )}
            {admin && (
              <button
                className="btn"
                onClick={() => {
                  if (pt) select(pt.id);
                  open('share');
                }}
              >
                <QrCode />
                手机打卡
              </button>
            )}
            <button
              className="primary"
              disabled={locked}
              onClick={() =>
                run(async () => {
                  const r = await import('./dw/report');
                  await r.downloadReport(pr);
                  notify('已生成进度表 · 不含现场照片');
                })
              }
            >
              <FileDown />
              导出报表
            </button>
          </div>
        </div>
      </header>
      <main className="work">
        {admin && offer && (
          <div className="dw-offer">
            <GraduationCap />
            <div>
              <strong>第一次使用空间设计？</strong> 用独立练习场试试搭展位、看 3D 和发布验收点。
            </div>
            <button className="primary" onClick={() => visit(true)}>
              开始引导
            </button>
            <button
              title="跳过引导"
              onClick={() => {
                localStorage.setItem('dw-contest-intro', 'seen');
                offerTour(false);
              }}
            >
              跳过
            </button>
          </div>
        )}
        <div className="row project">
          <button className="title" onClick={() => open('projects')} disabled={!admin}>
            {pr.name}
            {admin && <ChevronDown />}
          </button>
          {pr.demo && <span className="demo">演示项目</span>}
          <div className="row connection">
            <i className={data.connected ? 'online' : ''} />
            {data.connected
              ? admin
                ? mode === 'local'
                  ? '本机核对 · 照片仅限项目内'
                  : '人工验收'
                : '只读进度'
              : '连接中断 · 正在重试'}
          </div>
        </div>
        {score}
        <div className={'layout' + (!admin ? ' reader' : '')}>
          <section className="card maincard">
            <header className="row toolbox">
              <h2>
                {list ? <ClipboardList /> : <Layers />}
                {list ? '点位清单' : '会场平面图'}
              </h2>
              <span className="count">
                {visible.length} / {points.length}
              </span>
              <div className="row end tools">
                {!placing && (
                  <>
                    <label className="search">
                      <Search size={16} />
                      <input
                        placeholder="搜索点位"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="筛选分区"
                      value={zone}
                      onChange={(e) => area(e.target.value)}
                    >
                      <option value="">全部分区</option>
                      {Array.from(new Set(points.map((p) => p.zone))).map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </select>
                    {admin && (
                      <button className="light" onClick={() => open('settings')}>
                        <Settings2 />
                        布置地图
                      </button>
                    )}
                  </>
                )}
                {placing && (
                  <button className="light" onClick={() => locate('')}>
                    <X />
                    取消落点
                  </button>
                )}
              </div>
            </header>
            {placing && (
              <div className="placinginfo">
                在图上点按或拖动，{placing === '+' ? '新增点位' : '移动 ' + placing}。
              </div>
            )}
            {!list && (
              <Plan
                project={pr}
                selected={pt?.id || ''}
                visible={visible.map((p) => p.id)}
                select={choose}
                placing={placing}
                place={place}
              />
            )}
            {list && !!visible.length && rows}
            {!visible.length && !placing && (
              <div className="empty">
                {!points.length ? '当前项目还没有点位' : '没有符合条件的点位'}{' '}
                <button className="link" onClick={() => (points.length ? all() : startPlace('+'))}>
                  {points.length ? '清除筛选' : admin ? '添加首个点位' : ''}
                </button>
              </div>
            )}
            <div className="row legend">
              <button className={filter === 'all' ? 'strong' : ''} onClick={all}>
                全部
              </button>
              {states.map((s) => (
                <button
                  key={s}
                  className={filter === s ? 'strong' : ''}
                  onClick={() => statusFilter(s)}
                >
                  <Tag state={s} />
                </button>
              ))}
              {admin && (
                <button className="link end" onClick={() => startPlace('+')}>
                  <Plus />
                  新增点位
                </button>
              )}
            </div>
          </section>
          {admin && (
            <aside className="card detail" id="detail">
              {pt ? (
                <>
                  <div className="row">
                    <span className="id">{pt.id}</span>
                    <h2>{pt.name}</h2>
                    <Tag state={pt.status} />
                    <button className="icon end" title="编辑点位" onClick={() => setPoint(pt)}>
                      <Pencil />
                    </button>
                  </div>
                  <div className="row met">
                    <MapPin />
                    {pt.zone}
                    <span>/</span>
                    {pt.owner}
                    <button
                      className="link end"
                      onClick={() => {
                        select(pt.id);
                        startPlace(pt.id);
                      }}
                    >
                      <Move />
                      移位
                    </button>
                  </div>
                  {photoView()}
                  <div className="standard">
                    <h4>验收标准</h4>
                    {requirements(pt)}
                  </div>
                  <div className={'finding ' + pt.status}>
                    <div className="row">
                      <ScanLine size={18} />
                      <b>
                        {head?.busy
                          ? '本机核对中…'
                          : pt.status === 'issue'
                            ? '发现不符'
                            : pt.status === 'done'
                              ? '验收通过'
                              : pt.status === 'review'
                                ? '待负责人复核'
                                : '尚未打卡'}
                      </b>
                      <small className="end">{head?.engine || ''}</small>
                    </div>
                    <p>
                      {head?.busy
                        ? '照片已保存，识别后自动刷新。'
                        : pt.reason || '请按效果图拍摄全景，并保留画面边界。'}
                    </p>
                    {head?.observed && <small>{head.observed}</small>}
                  </div>
                  <div className="row record">
                    <button
                      className="link"
                      disabled={!head}
                      onClick={() => {
                        select(pt.id);
                        open('history');
                      }}
                    >
                      <History />
                      记录 ({pt.history.length})<ChevronRight />
                    </button>
                    <small className="end">{head && fmt(head.at)}</small>
                  </div>
                  {head && (
                    <div className="row verdict">
                      <button className="btn" onClick={() => review('issue')}>
                        <ListRestart />
                        要求整改
                      </button>
                      <button className="primary" onClick={() => review('done')}>
                        <Check />
                        确认通过
                      </button>
                    </div>
                  )}
                  <div className="row extra">
                    <button className="link" onClick={() => fileInput.current?.click()}>
                      <Camera />
                      {head ? '上传补拍' : '上传打卡'}
                    </button>
                    {pr.demo && (
                      <button
                        className="link"
                        onClick={() => {
                          select(pt.id);
                          open('samples');
                        }}
                      >
                        <FlaskConical />
                        模拟打卡
                      </button>
                    )}
                    {head && !head.photo.startsWith('sample:') && mode !== 'off' && (
                      <button
                        className="link"
                        disabled={head.busy}
                        onClick={() => {
                          void ai();
                        }}
                      >
                        {head.busy ? <LoaderCircle /> : <ScanLine />}
                        本机重核
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="blank">
                  <CircleDot />
                  <h3>请在地图中选择点位</h3>
                  <p>查看实拍、效果图和验收意见</p>
                </div>
              )}
            </aside>
          )}
        </div>
        <footer className="row">
          <span>{pr.demo ? '演示数据与预置画面为合成示意 · ' : ''}项目内部使用 · 报表不含照片</span>
          <span className="end">到位 / 现场验收 &nbsp; 1.0</span>
        </footer>
      </main>{' '}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void run(() => submit(f));
          e.target.value = '';
        }}
      />
      <input
        ref={floorInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f)
            void run(async () => {
              await send('floor', { photo: await jpeg(f, 2400) }, '新平面图已载入，请核对点位位置');
              table(false);
            });
          e.target.value = '';
        }}
      />
      {popup === 'help' && (
        <Modal name="使用说明" close={close}>
          <Help />
        </Modal>
      )}
      {popup === 'settings' && (
        <Modal name="布置地图" close={close}>
          <div className="options">
            <button onClick={() => startPlace('+')}>
              <Plus />
              在地图新增点位
              <ArrowRight />
            </button>
            <button onClick={() => floorInput.current?.click()}>
              <ImagePlus />
              导入会场平面图（JPG / PNG）
              <ArrowRight />
            </button>
            {pr.floor && (
              <button onClick={() => run(() => send('floor', { photo: '' }, '恢复示意底图'))}>
                <PanelTop />
                恢复示意底图
              </button>
            )}
            {pt && (
              <button
                onClick={() => {
                  select(pt.id);
                  startPlace(pt.id);
                }}
              >
                <Move />
                移动 {pt.id} · {pt.name}
              </button>
            )}
            <button
              onClick={() => {
                close();
                visit();
              }}
            >
              <Boxes />
              空间设计 · 绘图、导入和三维预览
            </button>
            <button onClick={() => open('projects')}>
              <Layers />
              新建或切换项目
            </button>
          </div>
          <p className="subtext">
            坐标按平面图百分比保存。换图后请检查位置；逐点编辑效果图和验收标准。
          </p>
        </Modal>
      )}
      {popup === 'projects' && (
        <Modal name="项目管理" close={close}>
          <div className="options">
            {data.projects.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  close();
                  void refresh(item.id);
                }}
              >
                {item.name}
                {item.id === pr.id && <Check />}
              </button>
            ))}
          </div>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => send('create', { name }, '已新建空白项目'));
            }}
          >
            <label>
              新建项目
              <input
                value={name}
                onChange={(e) => rename(e.target.value)}
                required
                maxLength={40}
                placeholder="例如：市集开幕式"
              />
            </label>
            <div className="row">
              <button className="primary">
                <Plus />
                创建空白项目
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => run(() => send('create', { demo: true }, '已生成独立的演示项目'))}
              >
                复制初始演示
              </button>
            </div>
          </form>
        </Modal>
      )}
      {popup === 'share' && (
        <Modal name="连接项目成员" close={close}>
          <Share project={pr} pid={pt?.id || ''} notify={notify} />
        </Modal>
      )}
      {popup === 'edit' && draft && (
        <Modal name={draft.rev ? '编辑点位' : '新增点位'} close={close}>
          <PointForm
            point={draft}
            project={pr}
            onSave={(next, design) =>
              run(async () => {
                await send(
                  'point',
                  { ...next, history: undefined, add: !next.rev, design },
                  '已保存点位',
                );
                all();
                select(next.id.toUpperCase());
              })
            }
            remove={() => {
              if (confirm('移除此未打卡点位？'))
                void run(() => send('retire', { id: draft.id }, '已移除点位'));
            }}
          />
        </Modal>
      )}
      {popup === 'decision' && pt && (
        <Modal name={pt.id + ' · ' + pt.name} close={close}>
          <div className="toggle">
            {(['issue', 'review', 'done'] as State[]).map((s) => (
              <button
                key={s}
                className={decision === s ? 'sel' : ''}
                onClick={() => {
                  decide(s);
                  note('');
                }}
              >
                {s === 'done' ? '验收通过' : s === 'issue' ? '要求整改' : '要求补拍'}
              </button>
            ))}
          </div>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await send(
                  'review',
                  { ...base, rev: version, status: decision, reason },
                  '已同步验收意见',
                );
                all();
              });
            }}
          >
            <label>
              复核意见
              <textarea
                maxLength={240}
                rows={4}
                value={reason}
                onChange={(e) => note(e.target.value)}
                placeholder={decision === 'issue' ? '请说明不符之处及整改方法' : '补充说明（选填）'}
                required={decision === 'issue'}
              />
            </label>
            <button className="primary" disabled={locked}>
              提交复核结果
            </button>
          </form>
        </Modal>
      )}
      {popup === 'preview' && pt && (
        <Modal name={pt.name + ' · 图像对照'} wide close={close}>
          {photoView(true)}
          <p className="subtext">{requirements(pt)}</p>
          <p>{pt.reason}</p>
        </Modal>
      )}
      {popup === 'history' && pt && (
        <Modal name={pt.name + ' · 打卡记录'} close={close}>
          <div className="timeline">
            {pt.history.map((h, i) => (
              <div key={h.id}>
                <img src={actual(pt, h.photo)} />
                <div>
                  <Tag state={h.status} />
                  <small>
                    {' '}
                    {i ? '' : '最新 · '}
                    {fmt(h.at)} · {h.worker}
                  </small>
                  <p>{h.reason}</p>
                  {h.previousChecks?.map((d, j) => (
                    <small key={'before' + j}>标准变更前 · {d}</small>
                  ))}
                  {h.decisions?.map((d, j) => (
                    <small key={j}>{d}</small>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {popup === 'samples' && pt && (
        <Modal name={pt.id + ' · 选择模拟现场'} close={close}>
          <p className="subtext">
            选中的合成示意图将作为一次新打卡，经过与真实照片相同的验收流程。原记录保留。
          </p>
          <div className="samples">
            {(['wrong', 'match', 'missing'] as const).map((v, i) =>
              v === 'missing' && !pt.left && !pt.right ? null : (
                <button
                  key={v}
                  disabled={locked}
                  onClick={() => run(() => submit(sceneUrl(pt, v)))}
                >
                  <img src={sceneUrl(pt, v)} />
                  {['错字与错色', '按设计搭建', '少装立牌'][i]}
                </button>
              ),
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
