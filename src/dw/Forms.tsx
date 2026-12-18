import { useEffect, useState } from 'react';
import {
  X,
  Download,
  Plus,
  Trash2,
  ArrowUpRight,
  ImagePlus,
  Check,
  QrCode,
  ScanLine,
  MapPinned,
  FileCheck2,
} from 'lucide-react';
import { api, type Point, type Project, requirements } from './types';
import { reference, jpeg } from './media';
export function Modal({
  name,
  close,
  children,
  wide = false,
}: {
  name: string;
  close: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [close]);
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={name}
        className={'box ' + (wide ? 'wide' : '')}
      >
        <header>
          <h2>{name}</h2>
          <button className="icon" onClick={close} title="关闭">
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Share({
  project,
  pid,
  notify,
}: {
  project: Project;
  pid: string;
  notify: (s: string) => void;
}) {
  const [role, which] = useState('worker'),
    [base, network] = useState(''),
    [point, pick] = useState(''),
    [rev, tick] = useState(0);
  const [result, set] = useState<{
    selection: string;
    qr: string;
    target: string;
    base: string;
    bases: string[];
  }>();
  const selection = JSON.stringify([project.id, role, base, point, rev]);
  const info = result?.selection === selection ? result : undefined;
  useEffect(() => {
    let valid = true;
    set(undefined);
    api('share?' + new URLSearchParams({ projectId: project.id, base, role, point }))
      .then((r) => {
        if (valid) set({ ...r, selection });
      })
      .catch((e) => notify(e.message));
    return () => {
      valid = false;
    };
  }, [role, point, base, project.id, rev, selection, notify]);
  return (
    <div className="share">
      <div className="toggle">
        <button className={role === 'worker' ? 'sel' : ''} onClick={() => which('worker')}>
          师傅打卡
        </button>
        <button
          className={role === 'reader' ? 'sel' : ''}
          onClick={() => {
            which('reader');
            pick('');
          }}
        >
          只读进度
        </button>
      </div>
      <div className="qr">{info && <img alt="项目临时授权码" src={info.qr} />}</div>
      <h3>{project.name}</h3>
      {role === 'worker' && pid && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!point}
            onChange={(e) => pick(e.target.checked ? pid : '')}
          />
          扫码直接打开 {pid} 的点位卡
        </label>
      )}
      {info && (
        <>
          <select
            aria-label="选择网络地址"
            value={info.base}
            onChange={(e) => network(e.target.value)}
          >
            {info.bases.map((a, i) => (
              <option key={a} value={a}>
                {i ? '局域网' : '本机预览'} · {a}
              </option>
            ))}
          </select>
          <p className="subtext">
            {info.base.includes('127.0.0.1')
              ? '当前为本机预览。手机接入请使用局域网启动并选择 Wi-Fi 地址。'
              : '手机与电脑接入同一可信 Wi-Fi，用系统浏览器扫码。'}{' '}
            仅转交本项目成员，链接 12 小时有效，重启失效。
            {role === 'reader' ? '只读页不含施工照片。' : ''}
          </p>
          <div className="row ctr">
            <a className="btn" href={info.target} target="_blank" rel="noreferrer">
              <ArrowUpRight />
              打开预览
            </a>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(info.target);
                  notify('已复制项目链接');
                } catch {
                  window.prompt('复制项目链接', info.target);
                }
              }}
            >
              复制链接
            </button>
            <a
              className="icon"
              download={'到位-' + role + '.png'}
              href={info.qr}
              title="下载二维码"
            >
              <Download />
            </a>
          </div>
          <button
            className="link"
            onClick={() => {
              if (confirm('撤销本项目所有旧链接和已扫码的访问权限？'))
                api('revoke', { projectId: project.id })
                  .then(() => tick(rev + 1))
                  .catch((e) => notify(e.message));
            }}
          >
            撤销旧码并重新生成
          </button>
        </>
      )}
    </div>
  );
}
export function PointForm({
  point,
  project,
  onSave,
  remove,
}: {
  point: Point;
  project: Project;
  onSave: (p: Point, design: string) => void;
  remove: () => void;
}) {
  const [draft, set] = useState(point),
    [image, setImage] = useState(''),
    [error, err] = useState('');
  const field = (
    key: 'id' | 'name' | 'zone' | 'title' | 'color' | 'owner' | 'notes',
    title: string,
    maxLength: number,
    required = false,
  ) => (
    <label>
      {title}
      <input
        maxLength={maxLength}
        required={required}
        disabled={key === 'id' && !!point.rev}
        value={draft[key]}
        onChange={(e) =>
          set({ ...draft, [key]: key === 'id' ? e.target.value.toUpperCase() : e.target.value })
        }
      />
    </label>
  );
  const pic = image || reference(draft, project);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft, image);
      }}
      className="form"
    >
      <div className="two">
        {field('id', '点位编号 *', 16, true)}
        {field('name', '点位名称 *', 32, true)}
        {field('zone', '分区 *', 20, true)}
        {field('owner', '负责班组', 24)}
      </div>
      <label className="filebox">
        {pic ? <img src={pic} /> : <ImagePlus />}
        <span>
          {pic ? '更换设计效果图' : '上传设计效果图'}
          <small>主色和大标题可辅助核对；立牌与细节请人工确认。</small>
        </span>
        <input
          hidden
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
              jpeg(f)
                .then((s) => {
                  setImage(s);
                  err('');
                })
                .catch(() => err('请使用清晰的 JPG 或 PNG'));
          }}
        />
      </label>
      <div className="two">
        {field('title', '应有标题', 60)}
        {field('color', '背景主色，如蓝色', 14)}
      </div>
      <div className="row">
        {(['left', 'right'] as const).map((k, i) => (
          <label className="check" key={k}>
            <input
              type="checkbox"
              checked={draft[k]}
              onChange={(e) => set({ ...draft, [k]: e.target.checked })}
            />
            要求{i ? '右' : '左'}侧立牌
          </label>
        ))}
      </div>
      {field('notes', '其他验收要求（选填）', 150)}
      <div className="subtext">{error || requirements(draft)}</div>
      <div className="row end">
        {point.rev > 0 && !point.history.length && (
          <button className="link danger" type="button" onClick={remove}>
            <Trash2 />
            移除
          </button>
        )}
        <button className="primary">
          <Check />
          保存点位
        </button>
      </div>
    </form>
  );
}
export function Help() {
  return (
    <div className="tips">
      {[
        [
          MapPinned,
          '准备会场',
          '在项目名旁切换或新建项目。点「布置地图」导入平面图，选「新增点位」再点地图落位，上传效果图并填写标题、主色等验收项。',
        ],
        [
          QrCode,
          '师傅打卡',
          '手机连同一 Wi-Fi，扫描项目码。点点位的拍照按钮 → 拍摄 → 使用照片。已打开的页面断网时保留待传记录，恢复后重试。',
        ],
        [
          ScanLine,
          '核对差异',
          '本机查显著色差，支持中文 OCR 的 Windows 还可辅助核对大标题。相似色、遮挡、立牌和细节需人工复核。可从示例点位的「模拟打卡」试用自制样例。',
        ],
        [
          FileCheck2,
          '验收与交付',
          '只统计每点最新有效一条，缺项表示未打卡。整改后重拍，记录留档。下载 Excel 或发只读进度码，均不包含现场照片。',
        ],
        [
          Plus,
          '照片仅限本项目',
          '负责人仅在本机操作。参赛版关闭云端传输，照片只在项目内部使用。演示项目中的预置材料是合成示意，无真实施工影像。',
        ],
      ].map(([Icon, title, desc]) => (
        <div key={String(title)}>
          <Icon />
          <div>
            <h3>{String(title)}</h3>
            <p>{String(desc)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
