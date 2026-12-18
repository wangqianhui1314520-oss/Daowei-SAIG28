import { execFile } from 'node:child_process';
import { join } from 'node:path';

// Windows 内置解码器。命令恒定，图片仅经标准输入传递；不接收路径、URL、脚本或颜色文字。
// 每张图只读回中央偏上（避开两侧立牌和地面）的 32 × 32 个 BGRA 采样点。
const decode = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$reader = [IO.BinaryReader]::new([Console]::OpenStandardInput())
$writer = [Console]::OpenStandardOutput()
$count = $reader.ReadByte()
$format = [Drawing.Imaging.PixelFormat]::Format32bppArgb
$rect = [Drawing.Rectangle]::new(0, 0, 32, 32)
$tile = [Drawing.Bitmap]::new(32, 32, $format)
$pixels = [byte[]]::new(4096)
for ($i = 0; $i -lt $count; $i++) {
  $size = $reader.ReadInt32()
  $stream = [IO.MemoryStream]::new($reader.ReadBytes($size))
  $img = [Drawing.Image]::FromStream($stream, $false, $true)
  $g = [Drawing.Graphics]::FromImage($tile)
  $g.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
  $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
  $w = $img.Width
  $h = $img.Height
  $area = [Drawing.Rectangle]::new([int]($w*.24), [int]($h*.23), [int]($w*.52), [int]($h*.38))
  $g.DrawImage($img, $rect, $area, [Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $img.Dispose()
  $stream.Dispose()
  $data = $tile.LockBits($rect, [Drawing.Imaging.ImageLockMode]::ReadOnly, $format)
  [Runtime.InteropServices.Marshal]::Copy($data.Scan0, $pixels, 0, 4096)
  $tile.UnlockBits($data)
  $writer.Write($pixels, 0, 4096)
}
$tile.Dispose()`;

function supported(b) {
  if (b.length < 45) return false;
  const fits = (w, h) => w >= 96 && h >= 96 && w <= 8192 && h <= 8192 && w * h <= 16_000_000;
  if (b.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452')
    return (
      b.readUInt32BE(b.length - 8) === 0x49454e44 && fits(b.readUInt32BE(16), b.readUInt32BE(20))
    );
  // 在解码前读取 JPEG SOF，跳过 EXIF 等段落；只处理常规和渐进式 JPEG。
  if (b.readUInt16BE(0) !== 0xffd8 || b.readUInt16BE(b.length - 2) !== 0xffd9) return false;
  let pos = 2;
  for (let i = 0; i < 256 && pos + 9 < b.length; i++) {
    if (b[pos] !== 0xff) return false;
    const marker = b[pos + 1];
    const len = b.readUInt16BE(pos + 2);
    if (len < 2 || pos + 2 + len > b.length) return false;
    if (marker === 0xc0 || marker === 0xc2)
      return len >= 11 && fits(b.readUInt16BE(pos + 7), b.readUInt16BE(pos + 5));
    if (marker !== 0xdb && marker !== 0xc4 && marker !== 0xfe && (marker < 0xe0 || marker > 0xef))
      return false;
    pos += len + 2;
  }
  return false;
}

function sample(images) {
  const exe = join(
    process.env.SystemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', decode];
  const options = { windowsHide: true, timeout: 8000, maxBuffer: 16384, encoding: 'buffer' };
  return new Promise((resolve, reject) => {
    const child = execFile(exe, args, options, (err, out) => (err ? reject(err) : resolve(out)));
    child.stdin.on('error', reject);
    child.stdin.write(Buffer.of(images.length));
    for (const image of images) {
      const size = Buffer.alloc(4);
      size.writeUInt32LE(image.length);
      child.stdin.write(size);
      child.stdin.write(image);
    }
    child.stdin.end();
  });
}

// 色相角范围和文字要求对应的典型角度。粉、棕及边界不清的色相不强行归类。
const hues = [
  { name: '红', min: -24, max: 14, center: 0 },
  { name: '橙', min: 14, max: 38, center: 27 },
  { name: '黄', min: 38, max: 72, center: 52 },
  { name: '绿', min: 84, max: 172, center: 135 },
  { name: '青', min: 172, max: 196, center: 184 },
  { name: '蓝', min: 196, max: 248, center: 220 },
  { name: '紫', min: 248, max: 298, center: 275 },
];
const difference = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

function dominant(pixels) {
  const groups = new Map();
  let colored = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const b = pixels[i],
      g = pixels[i + 1],
      r = pixels[i + 2];
    const max = Math.max(r, g, b);
    const span = max - Math.min(r, g, b);
    // 忽略透明、深暗和低饱和像素，但仍计入画面总面积。
    if (pixels[i + 3] < 230 || max < 75 || span < 55 || span < max * 0.45) continue;
    colored++;
    const offset = max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span;
    const hue = ((offset * 60 + 384) % 360) - 24;
    const name = hues.find((h) => hue >= h.min && hue < h.max)?.name;
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, { name, count: 0, sum: 0, quadrants: [0, 0, 0, 0] });
    const group = groups.get(name);
    group.count++;
    group.sum += hue;
    group.quadrants[(i >= 2048 ? 2 : 0) + (i % 128 >= 64 ? 1 : 0)]++;
  }
  // 单色至少覆盖取样区 55%，占有色样本 80%，且四角均有分布，避免把小物件当成背景。
  for (const g of groups.values()) {
    if (
      g.count >= 1024 * 0.55 &&
      g.count >= colored * 0.8 &&
      g.quadrants.every((n) => n >= 256 * 0.3)
    )
      return { name: g.name, angle: g.sum / g.count };
  }
  return null;
}

let running = 0;

// 只标注显著色差，不识别文字、数量或布局，也不判定验收通过。证据不足则交回人工复核。
export async function contrast(photoBuffer, referenceBufferOrNull, expectedColorString) {
  if (process.platform !== 'win32' || !process.env.SystemRoot || running >= 2) return null;
  running++;
  try {
    const label = (expectedColorString || '').trim().replace('橘', '橙');
    const color = /^(?:深|浅|亮|暗|淡|纯|天|宝|藏|酒|墨)?([红橙黄绿青蓝紫])色?$/.exec(label)?.[1];
    const expected = hues.find((h) => h.name === color);
    if (!expected && (label || !referenceBufferOrNull)) return null;
    const images = [photoBuffer];
    if (referenceBufferOrNull != null) images.push(referenceBufferOrNull);
    if (!images.every((b) => b instanceof Uint8Array && b.byteLength < 5 * 1024 * 1024))
      return null;
    const buffers = images.map((b) => Buffer.from(b.buffer, b.byteOffset, b.byteLength));
    if (!buffers.every(supported)) return null;
    const pixels = await sample(buffers);
    if (pixels.length !== buffers.length * 4096) return null;
    const seen = dominant(pixels.subarray(0, 4096));
    if (
      !seen ||
      seen.name === expected?.name ||
      (expected && difference(seen.angle, expected.center) < 75)
    )
      return null;
    if (buffers.length === 2) {
      const ref = dominant(pixels.subarray(4096));
      if (
        !ref ||
        seen.name === ref.name ||
        (expected && expected.name !== ref.name) ||
        difference(seen.angle, ref.angle) < 75
      )
        return null;
      return issue(seen.name, '参考图中央主色为' + ref.name + '色');
    }
    return issue(seen.name, '点位要求背景为' + expected.name + '色');
  } catch {
    return null;
  } finally {
    running--;
  }
}

function issue(actual, target) {
  const observed = '现场照片中央主色为' + actual + '色';
  return {
    engine: '本机色差核对',
    status: 'issue',
    reason: target + '，' + observed + '，色差明显。请核对背景，文字和物料仍需人工复核。',
    observed,
  };
}
