export type Pixel = { x: number; y: number };

export function canvas(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('当前浏览器不支持画布');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  return ctx;
}

export function imageData(c: HTMLCanvasElement) {
  const png = c.toDataURL();
  if (png.length <= 4_000_000) return png;
  return c.toDataURL('image/jpeg', 0.89);
}

export async function renderImage(blob: Blob, longSide: number, enlarge = false) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth,
      h = img.naturalHeight;
    if (!w || !h || w * h > 80_000_000) throw new Error('图片尺寸无效或大于 8000 万像素');
    const scale = Math.min(enlarge ? Infinity : 1, longSide / Math.max(w, h));
    const ctx = canvas(w * scale, h * scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return ctx.canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// SVG enters the editor only as a bitmap; neither an embedded document nor raw markup is mounted.
export function localSVG(svg: string) {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(svg))
    throw new Error('请移除 SVG 中的文档声明和外部样式表');
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw new Error('SVG 文件格式错误');
  const unsafe = /@import|url\s*\(\s*['"]?(?!#)["']?[^'"\s#]/i;
  for (const el of [root, ...Array.from(root.getElementsByTagName('*'))]) {
    if (
      /^(?:script|foreignObject|iframe|embed|object|animate.*|set|discard|link)$/i.test(
        el.localName,
      ) ||
      (el.localName === 'style' && unsafe.test(el.textContent || ''))
    ) {
      throw new Error('请移除 SVG 中的脚本、动画或外部资源');
    }
    for (const a of Array.from(el.attributes)) {
      if (
        /^on/i.test(a.localName) ||
        a.localName === 'base' ||
        unsafe.test(a.value) ||
        (/^(?:href|src)$/i.test(a.localName) &&
          !/^(?:#|data:image\/(?:png|jpeg|webp);base64,)/i.test(a.value))
      ) {
        throw new Error('SVG 仅支持本地矢量和内嵌图片');
      }
    }
  }
  if (!root.hasAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new Blob([new XMLSerializer().serializeToString(root)], {
    type: 'image/svg+xml;charset=utf-8',
  });
}

export async function readPdf(file: File, pageIndex: number) {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    maxImageSize: 32_000_000,
  });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(pageIndex);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 2600 / Math.max(width, height) });
    const ctx = canvas(viewport.width, viewport.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return { source: ctx.canvas, pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}

export function distance(a: Pixel, b: Pixel) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Inverse perspective transform from a rectangular output to four clockwise source corners.
// Interpolate neighbouring pixels rather than rounding so diagonal CAD strokes remain legible.
export function rectify(source: HTMLCanvasElement, quad: Pixel[]) {
  const [a, b, c, d] = quad;
  if (
    quad.length !== 4 ||
    quad.some((p, i) => {
      const q = quad[(i + 1) % 4],
        r = quad[(i + 2) % 4];
      return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) < 1;
    })
  )
    throw new Error('四角应按左上、右上、右下、左下围成凸四边形');
  const w = Math.round(Math.max(distance(a, b), distance(c, d)));
  const h = Math.round(Math.max(distance(a, d), distance(b, c)));
  if (w < 10 || h < 10) throw new Error('请放大校正区域');
  const dx1 = b.x - c.x,
    dx2 = d.x - c.x,
    dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y,
    dy2 = d.y - c.y,
    dy3 = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det,
    k = (dx1 * dy3 - dx3 * dy1) / det;
  const ux = b.x - a.x + g * b.x,
    uy = b.y - a.y + g * b.y;
  const vx = d.x - a.x + k * d.x,
    vy = d.y - a.y + k * d.y;
  const sw = source.width,
    sh = source.height;
  const pixels = source.getContext('2d')!.getImageData(0, 0, sw, sh).data;
  const ctx = canvas(w, h),
    output = ctx.createImageData(w, h);
  for (let j = 0, p = 0; j < h; j++) {
    const v = (j + 0.5) / h;
    for (let i = 0; i < w; i++, p += 4) {
      const u = (i + 0.5) / w,
        z = 1 + g * u + k * v;
      const x = Math.max(0, Math.min(sw - 1.0001, (ux * u + vx * v + a.x) / z - 0.5));
      const y = Math.max(0, Math.min(sh - 1.0001, (uy * u + vy * v + a.y) / z - 0.5));
      const left = Math.floor(x),
        top = Math.floor(y),
        t = (top * sw + left) * 4;
      const fx = x - left,
        fy = y - top;
      for (let n = 0; n < 3; n++) {
        const m = t + n,
          s = m + 4 * sw;
        output.data[p + n] =
          (pixels[m] * (1 - fx) + pixels[m + 4] * fx) * (1 - fy) +
          (pixels[s] * (1 - fx) + pixels[s + 4] * fx) * fy;
      }
      output.data[p + 3] = 255;
    }
  }
  ctx.putImageData(output, 0, 0);
  return ctx.canvas;
}
