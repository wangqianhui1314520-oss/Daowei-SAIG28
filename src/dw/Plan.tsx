/* Floor positioning adapted from OpenAEC Foundation / Open Field Studio,
 * public/app.js handleCanvasClick and pointer movement, CC BY-SA 4.0.
 * Changed to React events, clamped coordinates, custom SVG & point interaction.
 * See THIRD-PARTY-DW.md. This component is distributed under CC BY-SA 4.0.
 */
import { useState, useRef } from 'react';
import type { Point, Project } from './types';
import { Check, AlertTriangle, Clock3, Plus, Minus, Maximize, MapPin, Move } from 'lucide-react';
const range = (n: number) => Math.min(100, Math.max(0, n));
const limit = (x: number, y: number) => ({ x: +range(x).toFixed(2), y: +range(y).toFixed(2) });
function Venue() {
  const rows = Array.from({ length: 4 }, (_, i) => i);
  return (
    <svg
      className="venue"
      preserveAspectRatio="none"
      viewBox="0 0 1040 620"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="会场平面图"
    >
      <defs>
        <pattern id="tiles" width="26" height="26" patternUnits="userSpaceOnUse">
          <rect width="26" height="26" fill="#fbfcfa" />
          <path d="M26 0H0V26" stroke="#e5eae7" strokeWidth="1.1" fill="none" />
        </pattern>
        <pattern id="seats" width="21" height="19" patternUnits="userSpaceOnUse">
          <rect width="16" height="14" y="1" rx="3" fill="#cfdbda" />
          <rect width="16" height="4" y="12" rx="2" fill="#a2b8b6" />
        </pattern>
        <pattern
          id="lines"
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="4" height="10" fill="#dce3df" />
        </pattern>
        <g id="plant">
          <circle r="15" fill="#c7d7cb" />
          <circle r="11" fill="#93b499" />
          <path d="M0 0l-11-10Q2-15 0 0M0 0l12 6Q3 14 0 0M0 0L-9 7Q-11-3 0 0" fill="#649a7c" />
        </g>
        <g id="booth">
          <rect
            x="-94"
            y="-63"
            width="188"
            height="127"
            rx="4"
            fill="#f4f1e7"
            stroke="#d4ccb4"
            strokeWidth="2"
          />
          <path d="M-94 45V-63H94V45" stroke="#a6afac" fill="none" strokeWidth="6" />
          <rect x="-77" y="-53" width="154" height="19" fill="#dcd5c4" />
          <rect
            x="-56"
            y="33"
            width="112"
            height="18"
            rx="3"
            fill="#fff"
            stroke="#bab498"
            strokeWidth="2"
          />
          <use href="#plant" x="-73" y="45" />
        </g>
        <g id="table">
          {rows.map((i) => (
            <rect
              key={i}
              x="-9"
              width="18"
              height="14"
              rx="5"
              y="-34"
              fill="#a8beba"
              transform={'rotate(' + i * 90 + ')'}
            />
          ))}
          <circle r="22" fill="#fff" stroke="#c1ccc6" strokeWidth="2" />
        </g>
        <g id="tower">
          <rect
            x="-37"
            y="-39"
            width="74"
            height="78"
            fill="url(#lines)"
            stroke="#cdd5cf"
            strokeWidth="1.5"
          />
          <path d="M-37-39L37 39M37-39L-37 39" stroke="#aebdb7" strokeWidth="2" />
        </g>
      </defs>
      <rect x="32" y="33" width="976" height="558" rx="6" fill="#b8c7c2" opacity=".5" />
      <rect
        x="30"
        y="26"
        width="980"
        height="558"
        rx="5"
        fill="url(#tiles)"
        stroke="#9aafaa"
        strokeWidth="7"
      />
      <path
        d="M30 191H236V26M804 26V191H1010M760 228V584M30 394H1010M244 394V584"
        fill="none"
        stroke="#c9d4cf"
        strokeWidth="4"
        strokeDasharray="24 5"
      />
      <path d="M297 43H743L704 121H336Z" fill="#588383" />
      <path d="M324 46H716L707 58H333Z" fill="#b2d7cc" />
      <path d="M355 128H685M371 136H669" stroke="#96b7af" strokeWidth="5" />
      <rect x="275" y="157" width="212" height="56" fill="url(#seats)" />
      <rect x="547" y="157" width="212" height="56" fill="url(#seats)" />
      <use href="#tower" x="92" y="110" />
      <use href="#tower" x="947" y="110" />
      {[156, 395, 645].map((x) => (
        <use key={x} href="#booth" x={x} y={293} />
      ))}
      <rect x="783" y="230" width="204" height="137" rx="12" fill="#e9efe8" />
      {[827, 936].map((x) => [257, 338].map((y) => <use key={x + y} href="#table" x={x} y={y} />))}
      <rect x="274" y="426" width="151" height="107" rx="6" fill="#e1ecec" />
      <path d="M284 445H413V465H284ZM284 498H413V517H284Z" fill="#aec7c6" />
      <path d="M45 575V451H203V575" stroke="#b5cbc5" fill="none" strokeWidth="17" />
      <rect x="642" y="426" width="172" height="114" rx="6" fill="#ebede8" />
      <path d="M664 524V441H789" fill="none" stroke="#bcc8bd" strokeWidth="21" />
      {[704, 745, 786].map((x) => (
        <circle key={x} cx={x} cy={511} r="13" fill="#fff" stroke="#ced5c8" strokeWidth="2" />
      ))}
      <path d="M74 584H177 M890 584H984" stroke="#f6faf9" strokeWidth="10" />
      <g fill="none" stroke="#97ada3" strokeWidth="2">
        <path d="M76 584v-46q43 0 49 46q4-46 49-46v46M892 584v-45q42 0 45 45q4-45 45-45v45" />
      </g>
      {[
        [63, 49],
        [201, 50],
        [826, 50],
        [977, 49],
        [60, 347],
        [980, 431],
        [288, 559],
        [590, 545],
        [862, 546],
      ].map(([x, y]) => (
        <use x={x} y={y} href="#plant" key={x + '-' + y} />
      ))}
      <g fill="#687e77" fontSize="15" fontWeight="600" letterSpacing="2">
        <text x="49" y="218">
          B 舞台区
        </text>
        <text x="55" y="386">
          C 展览区
        </text>
        <text x="785" y="386">
          D 服务区
        </text>
        <text x="269" y="415">
          A 入口区
        </text>
        <text x="105" y="609">
          入场
        </text>
        <text x="916" y="609">
          离场
        </text>
      </g>
    </svg>
  );
}
export default function Plan({
  project,
  selected,
  select,
  visible,
  placing,
  place,
}: {
  project: Project;
  selected: string;
  select: (id: string) => void;
  visible: string[];
  placing: string;
  place: (coords: { x: number; y: number }) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const active = project.points.find((p) => p.id === placing);
  function coord(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return limit(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
  }
  function focusOn(p: Point) {
    const box = scroller.current;
    if (box && zoom > 1)
      box.scrollTo({
        left: (p.x / 100) * box.scrollWidth - box.clientWidth / 2,
        top: (p.y / 100) * box.scrollHeight - box.clientHeight / 2,
        behavior: 'smooth',
      });
  }
  return (
    <div className={'mapbase' + (placing ? ' placing' : '')}>
      <div className="scrollmap" ref={scroller}>
        <div
          className={'board' + (!project.floor && zoom === 1 ? ' fit' : '')}
          style={{ width: 100 * zoom + '%', minWidth: 540 * zoom }}
          onPointerDown={(e) => {
            if (placing) {
              e.currentTarget.setPointerCapture(e.pointerId);
              setOffset(coord(e));
            }
          }}
          onPointerMove={(e) => {
            if (placing && offset) setOffset(coord(e));
          }}
          onPointerUp={(e) => {
            if (placing && offset) {
              setOffset(null);
              place(coord(e));
            }
          }}
          onPointerCancel={() => setOffset(null)}
        >
          {project.floor ? (
            <img className="venue" src={project.floor} draggable={false} />
          ) : (
            <Venue />
          )}
          {project.points.map((p) => {
            const at = p.id === placing && offset ? offset : p;
            const on = p.id === selected && visible.includes(p.id);
            const Icon =
              p.status === 'done'
                ? Check
                : p.status === 'issue'
                  ? AlertTriangle
                  : p.status === 'review'
                    ? Clock3
                    : MapPin;
            return (
              <button
                key={p.id}
                type="button"
                title={p.id + ' ' + p.name}
                className={
                  'pin ' +
                  p.status +
                  (on ? ' on' : '') +
                  (visible.includes(p.id) || placing === p.id ? '' : ' muted')
                }
                style={{ left: at.x + '%', top: at.y + '%' }}
                disabled={!!placing || !visible.includes(p.id)}
                onClick={() => {
                  select(p.id);
                  focusOn(p);
                }}
              >
                <i>
                  <Icon size={14} strokeWidth={2.7} />
                </i>
                <b>{p.id}</b>
                <span>{p.name}</span>
              </button>
            );
          })}
          {offset && !active && (
            <div className="target" style={{ left: offset.x + '%', top: offset.y + '%' }}>
              <Move size={24} />
            </div>
          )}
        </div>
      </div>
      <div className="zoom">
        <button title="放大" onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}>
          <Plus />
        </button>
        <button title="缩小" onClick={() => setZoom((z) => Math.max(1, z - 0.25))}>
          <Minus />
        </button>
        <button
          title="复位"
          onClick={() => {
            setZoom(1);
            scroller.current?.scrollTo(0, 0);
          }}
        >
          <Maximize />
        </button>
      </div>
    </div>
  );
}
