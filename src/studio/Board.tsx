import { useState, useRef, useEffect } from 'react';
import type { PointerEvent as PE } from 'react';
import { type Design, type Part, makePart, clamp, round } from './model';
import { renderToStaticMarkup } from 'react-dom/server.browser';

type XY = [number, number];
const rad = (a: number) => (a * Math.PI) / 180;
const deg = (x: number, y: number) => (Math.atan2(y, x) * 180) / Math.PI;
const mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function Glyph({ o, fs, labels, print }: { o: Part; fs: number; labels: boolean; print: boolean }) {
  const { w, d, kind: k, color: c } = o;
  const stroke = Math.min(0.044, fs * 0.13, w * 0.1, d * 0.1);
  const line = { stroke: c, strokeWidth: stroke, fill: 'none' };
  const outline = { ...line, fill: c, fillOpacity: 0.21 };
  const box = { width: w, height: d, rx: Math.min(0.1, d * 0.18) };
  const isLine = ['measure', 'arrow'].includes(k);
  const title =
    k === 'measure' ? o.w.toFixed(2) + ' m' : (o.point ? o.point.id + ' ' : '') + o.name;
  const size = Math.min(
    fs,
    w /
      Math.max(
        2,
        [...title].reduce((v, s) => v + (s.charCodeAt(0) > 255 ? 1 : 0.6), 1),
      ),
    Math.max(0.24, d * 0.48),
  );
  const tag =
    k === 'text' ||
    k === 'measure' ||
    (labels &&
      ![
        'arrow',
        'stairs',
        'seat',
        'plant',
        'column',
        'wall',
        'door',
        'rail',
        'window',
        'light',
        'fire',
        'speaker',
      ].includes(k) &&
      size > fs * 0.45);
  return (
    <g
      transform={
        'translate(' +
        o.x +
        ' ' +
        o.y +
        ') rotate(' +
        o.angle +
        ') translate(' +
        -w / 2 +
        ' ' +
        -d / 2 +
        ')'
      }
      opacity={o.opacity}
    >
      <rect {...box} fill="transparent" />
      {k === 'plant' ? (
        <g transform={'translate(' + w / 2 + ' ' + d / 2 + ') scale(' + w + ' ' + d + ')'}>
          {Array.from({ length: 8 }, (_, i) => (
            <ellipse
              key={i}
              transform={'rotate(' + 45 * i + ')'}
              rx={0.13}
              ry={0.24}
              cy={-0.25}
              fill={c}
              fillOpacity={0.65}
              stroke="#fff"
              strokeWidth={0.02}
            />
          ))}
          <circle r={0.18} fill={c} />
        </g>
      ) : k === 'polygon' && o.vertices ? (
        <polygon
          points={o.vertices.map(([x, y]) => [x * w, y * d].join(',')).join(' ')}
          {...outline}
        />
      ) : isLine ? (
        <g {...line}>
          <path d={'M0 ' + d / 2 + 'H' + w} />
          {k === 'arrow' ? (
            <path
              strokeWidth={stroke * 2}
              d={
                'M0 ' +
                d / 2 +
                'H' +
                w +
                'm-' +
                Math.min(d, w / 2) +
                ' ' +
                -d / 2 +
                'L' +
                w +
                ' ' +
                d / 2 +
                'l-' +
                Math.min(d, w / 2) +
                ' ' +
                d / 2
              }
            />
          ) : (
            <path d={'M0 0v' + d + 'M' + w + ' 0v' + d} />
          )}
        </g>
      ) : k === 'text' ? null : (
        <>
          <rect
            {...box}
            {...outline}
            fillOpacity={
              ['rail', 'screen', 'wall', 'column', 'fire'].includes(k)
                ? 0.84
                : k === 'seat'
                  ? 0.35
                  : 0.2
            }
          />
          {o.texture && (
            <image href={o.texture} width={w} height={d} preserveAspectRatio="xMidYMid slice" />
          )}
          {(k === 'stage' || k === 'booth' || k === 'seat') && (
            <rect width={w} height={Math.min(0.16, d * 0.17)} fill={c} />
          )}
          {k === 'stage' && (
            <>
              <rect x={w * 0.33} y={d} width={w * 0.34} height={0.3} {...outline} />
              <path {...line} d={'M' + w * 0.33 + ' ' + (d + 0.15) + 'h' + w * 0.34} />
              {[0.04, 0.91].map((x) => (
                <rect key={x} x={w * x} y={d * 0.8} width={w * 0.05} height={d * 0.13} fill={c} />
              ))}
            </>
          )}
          {k === 'booth' && (
            <>
              <rect
                x={w * 0.1}
                y={d * 0.79}
                width={w * 0.8}
                height={d * 0.13}
                fill={c}
                opacity={0.48}
              />
              {[0, w].map((x) =>
                [0, d].map((y) => (
                  <circle key={x + '-' + y} cx={x} cy={y} r={stroke * 2} fill={c} />
                )),
              )}
            </>
          )}
          {k === 'door' && (
            <path d={'M0 0v' + -w + 'a' + w + ' ' + w + ' 0 0 1 ' + w + ' ' + w} {...line} />
          )}
          {['stairs', 'truss', 'window'].includes(k) &&
            Array.from({ length: 7 }, (_, i) => (
              <path
                key={i}
                d={
                  k === 'stairs'
                    ? 'M0 ' + (d * i) / 7 + 'h' + w
                    : 'M' + (w * i) / 7 + ' 0l' + (k === 'truss' ? w / 7 : 0) + ' ' + d
                }
                {...line}
              />
            ))}
          {['light', 'fire', 'speaker'].includes(k) && (
            <circle cx={w * 0.5} cy={d * 0.5} r={Math.min(w, d) * 0.33} {...line} />
          )}
        </>
      )}
      {tag && (
        <text
          x={w / 2}
          y={k === 'measure' ? -0.1 : d / 2}
          dominantBaseline={k === 'measure' ? 'auto' : 'central'}
          textAnchor="middle"
          fontWeight={600}
          fontSize={k === 'measure' ? fs : size}
          fill={k === 'text' ? c : '#183e42'}
          paintOrder="stroke"
          stroke="#ffffff"
          strokeWidth={fs * 0.12}
          strokeLinejoin="round"
        >
          {title}
        </text>
      )}
      {o.point && !print && (
        <circle cx={w} cy={0} r={fs * 0.32} fill="#007967" stroke="#fff" strokeWidth={fs * 0.09} />
      )}
    </g>
  );
}
function Surface({
  plan,
  grid,
  labels,
  print = false,
}: {
  plan: Design;
  grid: number;
  labels: boolean;
  print?: boolean;
}) {
  const { width: w, depth: h } = plan;
  const fs = Math.max(w, h) * 0.018;
  const step = Math.max(grid, Math.max(w, h) / 200);
  return (
    <>
      <rect width={w} height={h} fill="#fff" />
      {plan.floor && <image width={w} height={h} href={plan.floor} preserveAspectRatio="none" />}
      {grid > 0 && (
        <>
          <defs>
            <pattern id="dwgrid" width={step} height={step} patternUnits="userSpaceOnUse">
              <path
                d={'M' + step + ' 0H0V' + step}
                fill="none"
                stroke="#698f95"
                strokeOpacity=".29"
                strokeWidth={fs * 0.05}
              />
            </pattern>
          </defs>
          <rect width={w} height={h} fill="url(#dwgrid)" />
        </>
      )}
      {plan.items
        .filter((o) => !o.hidden)
        .map((o) => (
          <g
            key={o.id}
            data-node={print ? undefined : o.id}
            style={print ? undefined : { cursor: o.locked ? 'not-allowed' : 'move' }}
          >
            <Glyph o={o} fs={fs} labels={labels} print={print} />
          </g>
        ))}
      <rect
        width={w}
        height={h}
        stroke="#506969"
        strokeWidth={fs * 0.28}
        fill="none"
        pointerEvents="none"
      />
    </>
  );
}
// eslint-disable-next-line react-refresh/only-export-components
export function vector(plan: Design, labels = true) {
  const scale = 2400 / Math.max(plan.width, plan.depth);
  return renderToStaticMarkup(
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={Math.max(1, Math.round(plan.width * scale))}
      height={Math.max(1, Math.round(plan.depth * scale))}
      viewBox={'0 0 ' + plan.width + ' ' + plan.depth}
      fontFamily="Microsoft YaHei, sans-serif"
    >
      <Surface plan={plan} grid={0} labels={labels} print />
    </svg>,
  );
}
// eslint-disable-next-line react-refresh/only-export-components
export async function raster(plan: Design) {
  const image = new Image(),
    url = URL.createObjectURL(new Blob([vector(plan, false)], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await image.decode();
    const cv = document.createElement('canvas');
    cv.width = image.width;
    cv.height = image.height;
    cv.getContext('2d')!.drawImage(image, 0, 0);
    return cv.toDataURL('image/jpeg', 0.92);
  } finally {
    URL.revokeObjectURL(url);
  }
}
type Props = {
  plan: Design;
  selection: string[];
  select: (ids: string[]) => void;
  change: (p: Design) => void;
  tool: string;
  setTool: (k: string) => void;
  grid: number;
  snap: boolean;
  labels: boolean;
  zoom: number;
  setZoom: (n: number) => void;
  drop: (k: string, x: number, y: number) => void;
};
type Gesture = { start: XY; origin: XY; action: string; ids: string[]; base: Design };
export default function Board({
  plan,
  selection,
  select,
  change,
  tool,
  setTool,
  grid,
  snap,
  labels,
  zoom,
  setZoom,
  drop,
}: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [a, setBox] = useState<{ start: XY }>();
  const [sketch, paint] = useState<Design>(),
    [poly, path] = useState<XY[]>([]),
    [cursor, move] = useState<XY>(),
    [pan, shift] = useState<XY>([0, 0]);
  const drawing = sketch || plan;
  const w = plan.width,
    h = plan.depth,
    fs = (Math.max(w, h) * 0.018) / zoom;
  const active = drawing.items.filter((o) => selection.includes(o.id) && !o.hidden);
  const step = snap && grid ? Math.min(grid / 4, 0.5) : 0.01;
  const align = (v: number) => round(Math.round(v / step) * step);
  function at(x: number, y: number): XY {
    const p = new DOMPoint(x, y).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [clamp(align(p.x), 0, w), clamp(align(p.y), 0, h)];
  }
  useEffect(() => {
    if (zoom === 1) shift([0, 0]);
  }, [zoom]);
  useEffect(() => {
    path([]);
    paint(undefined);
    gesture.current = null;
    setBox(undefined);
  }, [tool]);
  function add(o: Part) {
    change({ ...plan, items: [...plan.items, o] });
    select([o.id]);
    setTool('select');
    path([]);
  }
  function finish(points: XY[]) {
    if (points.length < 3) return;
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]),
      x = Math.min(...xs),
      y = Math.min(...ys),
      a = Math.max(...xs) - x,
      b = Math.max(...ys) - y;
    if (a && b)
      add(
        makePart('polygon', x + a / 2, y + b / 2, {
          w: round(a),
          d: round(b),
          vertices: points.map(([u, v]) => [(u - x) / a, (v - y) / b]),
        }),
      );
  }
  function start(e: PE<SVGSVGElement>) {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target as SVGElement;
    const id = target.closest('[data-node]')?.getAttribute('data-node');
    const xy = at(e.clientX, e.clientY);
    let ids = selection,
      action = tool;
    if (e.button === 1 || tool === 'pan') action = 'pan';
    else if (tool === 'polygon') {
      if (poly.length >= 3 && dist(poly[0], xy) < Math.max(step * 0.8, fs * 0.65)) finish(poly);
      else if (!poly.length || dist(poly.at(-1)!, xy) > 0) path([...poly, xy]);
      return;
    } else if (tool === 'select') {
      const handle = target.getAttribute('data-action');
      if (handle) action = handle;
      else if (id) {
        const item = plan.items.find((o) => o.id === id)!;
        const linked = item.group
          ? plan.items.filter((o) => o.group === item.group && !o.hidden).map((o) => o.id)
          : [id];
        if (e.shiftKey || e.ctrlKey)
          ids = ids.includes(id)
            ? ids.filter((i) => !linked.includes(i))
            : [...new Set([...ids, ...linked])];
        else if (!ids.includes(id)) ids = linked;
        select(ids);
        if (item.locked || !ids.includes(id)) return;
        action = 'move';
      } else {
        select([]);
        action = zoom > 1 ? 'pan' : 'marquee';
      }
    }
    svg.current!.setPointerCapture(e.pointerId);
    if (action === 'marquee') setBox({ start: xy });
    gesture.current = { action, base: plan, start: xy, origin: [e.clientX, e.clientY], ids };
  }
  function drawn(a: XY, b: XY, kind: string) {
    const [x, y] = mid(a, b),
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    return kind === 'area'
      ? makePart(kind, x, y, {
          w: Math.max(0.01, round(Math.abs(dx))),
          d: Math.max(0.01, round(Math.abs(dy))),
        })
      : makePart(kind, x, y, { w: Math.max(0.01, round(dist(a, b))), angle: round(deg(dx, dy)) });
  }
  function track(e: PE<SVGSVGElement>) {
    const g = gesture.current;
    if (g?.action === 'pan') {
      const scale = svg.current!.getScreenCTM()!.a;
      shift(([x, y]) => [
        clamp(x + (e.clientX - g.origin[0]) / scale, -w * 0.55, w * 0.55),
        clamp(y + (e.clientY - g.origin[1]) / scale, -h * 0.55, h * 0.55),
      ]);
      g.origin = [e.clientX, e.clientY];
      return;
    }
    const xy = at(e.clientX, e.clientY);
    move(xy);
    if (!g || g.action === 'marquee') return;
    const { action, base, ids, start } = g;
    if (['wall', 'measure', 'arrow', 'area'].includes(action)) {
      paint({ ...base, items: [...base.items, drawn(start, xy, action)] });
      return;
    }
    paint({
      ...base,
      items: base.items.map((o) => {
        if (!ids.includes(o.id) || o.locked || o.hidden) return o;
        const dx = xy[0] - o.x,
          dy = xy[1] - o.y;
        if (action === 'rotate')
          return {
            ...o,
            angle: Math.round((deg(dx, dy) + 90) / (snap ? 15 : 1)) * (snap ? 15 : 1),
          };
        if (action === 'resize') {
          const c = Math.cos(rad(o.angle)),
            s = Math.sin(rad(o.angle));
          return {
            ...o,
            w: clamp(align(Math.abs(dx * c + dy * s) * 2), 0.05, 1500),
            d: clamp(align(Math.abs(-dx * s + dy * c) * 2), 0.05, 1500),
          };
        }
        return {
          ...o,
          x: clamp(round(o.x + xy[0] - start[0]), 0, w),
          y: clamp(round(o.y + xy[1] - start[1]), 0, h),
        };
      }),
    });
  }
  function end(e: PE<SVGSVGElement>) {
    const g = gesture.current;
    gesture.current = null;
    setBox(undefined);
    if (!g) return;
    const xy = at(e.clientX, e.clientY);
    if (g.action === 'marquee') {
      const [x, y] = g.start;
      select(
        plan.items
          .filter(
            (o) => !o.hidden && (o.x - x) * (o.x - xy[0]) <= 0 && (o.y - y) * (o.y - xy[1]) <= 0,
          )
          .map((o) => o.id),
      );
    } else if (sketch && g.base === plan) {
      if (['wall', 'area', 'measure', 'arrow'].includes(g.action)) {
        if (dist(g.start, xy) > 0.01) add(drawn(g.start, xy, g.action));
      } else if (dist(g.start, xy) > 0.001) change(sketch);
    }
    paint(undefined);
  }

  const hint: Record<string, string> = {
    wall: '拖动绘制墙体',
    area: '拖出矩形区域',
    measure: '拖动测量两点距离',
    arrow: '拖动绘制动线',
    polygon: '依次点击顶点，点回起点闭合',
    pan: '拖动画布平移',
  };
  const line = '#007d6a';
  return (
    <div
      className="st-board"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const k = e.dataTransfer.getData('application/dw');
        if (k) drop(k, ...at(e.clientX, e.clientY));
      }}
    >
      <svg
        ref={svg}
        aria-label="平面设计画布"
        viewBox={[
          (w - (w * 1.12) / zoom) / 2 - pan[0],
          (h - (h * 1.17) / zoom) / 2 - pan[1],
          (w * 1.12) / zoom,
          (h * 1.17) / zoom,
        ].join(' ')}
        style={{
          width: '100%',
          height: '100%',
          touchAction: 'none',
          cursor: tool === 'select' ? 'default' : tool === 'pan' ? 'grab' : 'crosshair',
        }}
        onPointerDown={start}
        onPointerMove={track}
        onPointerUp={end}
        onPointerCancel={() => {
          paint(undefined);
          gesture.current = null;
          setBox(undefined);
        }}
        onWheel={(e) => {
          if (!e.ctrlKey) setZoom(clamp(zoom * (e.deltaY < 0 ? 1.1 : 0.91), 0.5, 6));
        }}
      >
        <Surface plan={drawing} grid={grid} labels={labels} />
        <g fontSize={fs} fill="#586f71" textAnchor="middle" pointerEvents="none">
          <text x={w / 2} y={-0.58 * fs}>
            {w} m
          </text>
          <text transform={'translate(' + -fs * 0.65 + ' ' + h / 2 + ') rotate(-90)'}>{h} m</text>
        </g>
        {active.map((o) => (
          <g key={o.id} transform={'translate(' + o.x + ' ' + o.y + ') rotate(' + o.angle + ')'}>
            <rect
              x={-o.w / 2}
              y={-o.d / 2}
              width={o.w}
              height={o.d}
              pointerEvents="none"
              stroke={o.locked ? '#dd9443' : line}
              strokeWidth={fs * 0.15}
              strokeDasharray={fs * 0.4 + ' ' + fs * 0.2}
              fill="none"
            />
            {active.length === 1 && tool === 'select' && !o.locked && (
              <g fill="#fff" stroke={line} strokeWidth={fs * 0.11}>
                <line x1={0} x2={0} y1={-o.d / 2} y2={-o.d / 2 - fs * 1.4} />
                <circle
                  data-action="rotate"
                  cy={-o.d / 2 - fs * 1.4}
                  r={fs * 0.42}
                  style={{ cursor: 'grab' }}
                />
                <circle
                  data-action="resize"
                  cx={o.w / 2}
                  cy={o.d / 2}
                  r={fs * 0.42}
                  style={{ cursor: 'nwse-resize' }}
                />
              </g>
            )}
          </g>
        ))}
        {poly.length > 0 && (
          <g pointerEvents="none">
            <polyline
              points={[...poly, ...(cursor ? [cursor] : [])].map((p) => p.join(',')).join(' ')}
              fill="#00807017"
              stroke={line}
              strokeWidth={fs * 0.15}
            />
            {poly.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={fs * 0.32} fill={line} />
            ))}
          </g>
        )}
        {a && cursor && (
          <rect
            x={Math.min(a.start[0], cursor[0])}
            y={Math.min(a.start[1], cursor[1])}
            width={Math.abs(a.start[0] - cursor[0])}
            height={Math.abs(a.start[1] - cursor[1])}
            stroke={line}
            strokeWidth={fs * 0.05}
            fill="#00947314"
          />
        )}
      </svg>
      {hint[tool] && (
        <div className="st-hint">
          {hint[tool]}{' '}
          {tool === 'polygon' && (
            <button disabled={poly.length < 3} onClick={() => finish(poly)}>
              闭合
            </button>
          )}
          <button onClick={() => setTool('select')}>取消</button>
        </div>
      )}
      <span className="st-coords">
        {cursor ? cursor[0] + ' , ' + cursor[1] + ' m' : '拖放构件 · Shift 多选'}
      </span>
    </div>
  );
}
