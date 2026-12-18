import type { Point, Project } from './types';
import { sceneUrl } from './scene';
export const reference = (p: Point, project: Project) => p.ref || (project.demo ? sceneUrl(p) : '');
export const actual = (p: Point, photo: string) =>
  photo.startsWith('sample:')
    ? sceneUrl(p, photo.slice(7) as 'match' | 'wrong' | 'missing')
    : photo;
export async function jpeg(input: File | string, max = 1440) {
  const i = new Image();
  const src = typeof input === 'string' ? input : URL.createObjectURL(input);
  try {
    i.src = src;
    await i.decode();
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)),
      c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k);
    c.height = Math.round(i.naturalHeight * k);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(i, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  } finally {
    if (typeof input !== 'string') URL.revokeObjectURL(src);
  }
}
