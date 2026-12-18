import { useState, useEffect } from 'react';
import {
  Trash2,
  Copy,
  BookmarkPlus,
  RotateCw,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  ImagePlus,
} from 'lucide-react';
import type { Project } from '../dw/types';
import { jpeg } from '../dw/media';
import { type Design, type Part, type Spec, palette, nextSpec, clamp, round } from './model';
export function Num({
  value,
  label,
  onChange,
  min = 0.01,
  max = 1500,
  step = 0.1,
}: {
  value: number;
  label: string;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const [val, set] = useState(String(value));
  useEffect(() => {
    set(String(value));
  }, [value]);
  function apply() {
    const n = round(clamp(Number(val) || 0, min, max));
    set(String(n));
    if (n !== value) onChange(n);
  }
  return (
    <label>
      {label}
      <input
        type="number"
        value={val}
        min={min}
        max={max}
        step={step}
        onChange={(e) => set(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}
function Upload({
  label,
  handle,
  fail,
}: {
  label: string;
  handle: (v: string) => void;
  fail: (s: string) => void;
}) {
  return (
    <label className="st-upload">
      <ImagePlus />
      {label}
      <input
        hidden
        type="file"
        accept="image/*"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          e.target.value = '';
          try {
            handle(await jpeg(f));
          } catch {
            fail('图片读取失败，请重新选择');
          }
        }}
      />
    </label>
  );
}
export function Inspector({
  project,
  plan,
  o,
  patch,
  act,
  notify,
  tour,
}: {
  project: Project;
  plan: Design;
  o: Part;
  patch: (a: Partial<Part>) => void;
  act: (a: string) => void;
  notify: (s: string) => void;
  tour: number;
}) {
  const p = o.point;
  const ref = p?.ref || project.points.find((v) => v.id === p?.id)?.ref;
  function spec(v: Partial<Spec>) {
    if (p) patch({ point: { ...p, ...v } });
  }
  return (
    <>
      <div className="st-sectionTitle">
        <strong>构件属性</strong>
        <button title="锁定 / 解锁" onClick={() => patch({ locked: !o.locked })}>
          {o.locked ? <Lock /> : <Unlock />}
        </button>
      </div>
      <fieldset disabled={o.locked}>
        <input
          aria-label="构件名称"
          value={o.name}
          maxLength={32}
          placeholder="构件名称"
          onChange={(e) => patch({ name: e.target.value })}
        />
        <div className="st-fields">
          <Num label="宽度 m" value={o.w} onChange={(w) => patch({ w })} />
          <Num label="进深 m" value={o.d} onChange={(d) => patch({ d })} />
          <Num label="高度 m" value={o.h} min={0} onChange={(h) => patch({ h })} />
          <Num
            label="角度 °"
            value={o.angle}
            min={-360}
            max={360}
            step={15}
            onChange={(angle) => patch({ angle })}
          />
          <Num label="中心 X" value={o.x} min={0} max={plan.width} onChange={(x) => patch({ x })} />
          <Num label="中心 Y" value={o.y} min={0} max={plan.depth} onChange={(y) => patch({ y })} />
        </div>
        <div className={'st-colors ' + (tour === 3 ? 'st-target' : '')}>
          {palette.slice(0, 6).map((c, i) => (
            <button
              key={c}
              aria-label={['青绿', '蓝色', '橙色', '紫色', '红色', '岩灰'][i]}
              style={{ background: c }}
              onClick={() => patch({ color: c })}
            >
              {o.color === c ? '✓' : ''}
            </button>
          ))}
          <input
            type="color"
            aria-label="自定义颜色"
            value={o.color}
            onChange={(e) => patch({ color: e.target.value })}
          />
        </div>
        <label className="st-opacity">
          不透明度
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={o.opacity}
            onChange={(e) => patch({ opacity: Number(e.target.value) })}
          />
          {Math.round(o.opacity * 100)}%
        </label>
        <div className="st-pair">
          <Upload label="贴图 / Logo" handle={(texture) => patch({ texture })} fail={notify} />
          {o.texture && <button onClick={() => patch({ texture: undefined })}>移除贴图</button>}
        </div>
        <div className="st-ops">
          {[
            [Copy, '复制', 'copy'],
            [RotateCw, '旋转 90°', 'rotate'],
            [ArrowUp, '置顶', 'top'],
            [ArrowDown, '置底', 'bottom'],
            [BookmarkPlus, '存入我的组件', 'favorite'],
            [Trash2, '删除', 'delete'],
          ].map(([Icon, title, key]) => (
            <button key={String(key)} title={String(title)} onClick={() => act(String(key))}>
              <Icon />
            </button>
          ))}
        </div>
        <label className={'st-point ' + (tour === 5 ? 'st-target' : '')}>
          <input
            type="checkbox"
            checked={!!p}
            onChange={(e) =>
              patch({ point: e.target.checked ? nextSpec(plan, project) : undefined })
            }
          />
          设为验收点
        </label>
        {p && (
          <div className="st-require">
            <div className="st-fields">
              <label>
                编号
                <input
                  value={p.id}
                  maxLength={16}
                  onChange={(e) => spec({ id: e.target.value.toUpperCase() })}
                />
              </label>
              <label>
                区域
                <input
                  value={p.zone}
                  maxLength={20}
                  onChange={(e) => spec({ zone: e.target.value })}
                />
              </label>
            </div>
            <label>
              负责人 / 班组
              <input
                value={p.owner}
                maxLength={24}
                onChange={(e) => spec({ owner: e.target.value })}
              />
            </label>
            <label>
              验收标题
              <input
                value={p.title}
                maxLength={60}
                onChange={(e) => spec({ title: e.target.value })}
              />
            </label>
            <label>
              背景颜色
              <input
                value={p.color}
                maxLength={14}
                placeholder="例如：蓝色"
                onChange={(e) => spec({ color: e.target.value })}
              />
            </label>
            <div className="st-pair">
              <label>
                <input
                  type="checkbox"
                  checked={p.left}
                  onChange={(e) => spec({ left: e.target.checked })}
                />
                左立牌
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={p.right}
                  onChange={(e) => spec({ right: e.target.checked })}
                />
                右立牌
              </label>
            </div>
            <label>
              其他要求
              <input
                value={p.notes}
                maxLength={150}
                onChange={(e) => spec({ notes: e.target.value })}
              />
            </label>
            {ref && <img style={{ width: '100%' }} src={ref} alt="设计参考" />}
            <Upload label="上传验收参考图" handle={(ref) => spec({ ref })} fail={notify} />
          </div>
        )}
      </fieldset>
    </>
  );
}
