export type State = 'missing' | 'done' | 'issue' | 'review';
export interface RecordItem {
  id: string;
  at: string;
  worker: string;
  photo: string;
  reason: string;
  observed: string;
  engine: string;
  status: State;
  busy?: boolean;
  decisions?: string[];
  previousChecks?: string[];
}
export interface Point {
  id: string;
  name: string;
  x: number;
  y: number;
  zone: string;
  title: string;
  color: string;
  left: boolean;
  right: boolean;
  notes: string;
  ref: string;
  status: State;
  reason: string;
  owner: string;
  history: RecordItem[];
  lastCheckinAt?: string;
  rev: number;
}
export interface Project {
  id: string;
  name: string;
  points: Point[];
  floor: string;
  demo: boolean;
  rev: number;
}
export interface Snapshot {
  project: Project;
  projects: { id: string; name: string }[];
  role: 'admin' | 'worker' | 'reader';
  mode: 'local' | 'off';
  connected: boolean;
}
export const label: Record<State, string> = {
  missing: '缺项',
  done: '已完成',
  issue: '不符',
  review: '待复核',
};
export function requirements(p: Point) {
  return (
    [
      p.title && '标题「' + p.title + '」',
      p.color && p.color + '背景',
      p.left && p.right ? '左右各一块立牌' : p.left ? '左侧立牌' : p.right ? '右侧立牌' : '',
      p.notes,
    ]
      .filter(Boolean)
      .join(' · ') || '按效果图人工验收'
  );
}
export async function api(path: string, data?: object) {
  const res = await fetch('/api/' + path, {
    cache: 'no-store',
    ...(data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-DW': '1' },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || '服务暂不可用');
  return json;
}
