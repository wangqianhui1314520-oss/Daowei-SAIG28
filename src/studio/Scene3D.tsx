import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Footprints,
  Minus,
  Plus,
  RotateCcw,
  Sun,
  Tags,
} from 'lucide-react';
import type { Design } from './model';
import { createViewer } from './scene3viewer';
import './scene3.css';

// eslint-disable-next-line react-refresh/only-export-components
export { exportGlb } from './scene3geometry';
// eslint-disable-next-line react-refresh/only-export-components
export { readModel } from './scene3assets';

type Props = { plan: Design; selected: string; onSelect: (id: string) => void };

export default function Scene3D({ plan, selected, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null);
  const onPick = useRef(onSelect);
  const [walking, setWalking] = useState(false);
  const [labels, setLabels] = useState(true);
  const [shadows, setShadows] = useState(true);
  const [vector, setVector] = useState(false);
  const [message, setMessage] = useState('正在生成模型…');
  useEffect(() => {
    onPick.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    const view = createViewer(host.current!, {
      pick: (id) => onPick.current(id),
      walk: setWalking,
      message: setMessage,
    });
    viewer.current = view;
    setVector(view.vector);
    return () => {
      view.dispose();
      viewer.current = null;
    };
  }, []);
  useEffect(() => {
    void viewer.current?.setPlan(plan);
  }, [plan]);
  useEffect(() => {
    viewer.current?.select(selected);
  }, [selected]);
  useEffect(() => {
    viewer.current?.names(labels);
  }, [labels]);
  useEffect(() => {
    viewer.current?.shadows(shadows);
  }, [shadows]);

  return (
    <div className="s3-view" onKeyDown={(e) => e.stopPropagation()}>
      <div className="s3-stage" ref={host} tabIndex={0} aria-label="三维场地视图" />
      <div className="s3-controls" role="group" aria-label="三维视图控制">
        {!walking && (
          <>
            <button
              type="button"
              title="放大"
              aria-label="放大"
              onClick={() => viewer.current?.zoom(0.8)}
            >
              <Plus />
            </button>
            <button
              type="button"
              title="缩小"
              aria-label="缩小"
              onClick={() => viewer.current?.zoom(1.25)}
            >
              <Minus />
            </button>
          </>
        )}
        <button type="button" title="复位视角" onClick={() => viewer.current?.reset()}>
          <RotateCcw />
          复位
        </button>
        <button
          type="button"
          title="构件标签"
          aria-pressed={labels}
          onClick={() => setLabels(!labels)}
        >
          <Tags />
          标签
        </button>
        {!vector && (
          <button
            type="button"
            title="投射阴影"
            aria-pressed={shadows}
            onClick={() => setShadows(!shadows)}
          >
            <Sun />
            阴影
          </button>
        )}
        <button
          type="button"
          aria-pressed={walking}
          onClick={() => viewer.current?.toggleWalk(!walking)}
        >
          <Footprints />
          {walking ? '退出漫游' : '漫游'}
        </button>
      </div>
      {walking && (
        <div className="s3-pad">
          <button
            type="button"
            title="前进"
            aria-label="前进"
            onClick={() => viewer.current?.step(0.7, 0)}
          >
            <ArrowUp />
          </button>
          <button
            type="button"
            title="左移"
            aria-label="左移"
            onClick={() => viewer.current?.step(0, -0.7)}
          >
            <ArrowLeft />
          </button>
          <button
            type="button"
            title="后退"
            aria-label="后退"
            onClick={() => viewer.current?.step(-0.7, 0)}
          >
            <ArrowDown />
          </button>
          <button
            type="button"
            title="右移"
            aria-label="右移"
            onClick={() => viewer.current?.step(0, 0.7)}
          >
            <ArrowRight />
          </button>
        </div>
      )}
      <div className="s3-tip" role="status">
        {message || (
          <>
            {vector && <strong title="WebGL 不可用，已切换为简化的矢量预览">简化预览 · </strong>}
            {walking
              ? '拖动环视 · WASD 移动 · Esc 退出'
              : '拖动旋转 · 右键平移 · 滚轮缩放 · 单击选择'}
          </>
        )}
      </div>
    </div>
  );
}
