import { execFile } from 'node:child_process';
import { join } from 'node:path';

// 静态脚本只从标准输入接收图片字节，不得知预期标题。解码前限制像素数量。
// 每种分辨率只保留字高最大的两行；避免将较小的品牌标志当作主标题。
const script = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$await = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Length -eq 1 -and $_.IsGenericMethod -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' } | Select-Object -First 1
function Await-Task($op, [Type]$rtype) {
  $task = $await.MakeGenericMethod($rtype).Invoke($null, @($op))
  return $task.GetAwaiter().GetResult()
}
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$l = [Windows.Globalization.Language]::new('zh-Hans-CN')
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($l)
if (!$engine) { exit 1 }
$stream = [IO.MemoryStream]::new()
[Console]::OpenStandardInput().CopyTo($stream)
$stream.Position = 0
$ra = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($stream)
$decoder = Await-Task ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ra)) ([Windows.Graphics.Imaging.BitmapDecoder])
$w = $decoder.PixelWidth
$h = $decoder.PixelHeight
if ($w -lt 256 -or $h -lt 160 -or $w -gt 4096 -or $h -gt 4096 -or $w*$h -gt 16000000) { exit 1 }
foreach ($scale in @(1.0, 0.9, 0.75, 0.6)) {
  $t = [Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType=WindowsRuntime]::new()
  $t.ScaledWidth = [uint32]($w * $scale)
  $t.ScaledHeight = [uint32]($h * $scale)
  $op = $decoder.GetSoftwareBitmapAsync('Bgra8','Ignore',$t,'IgnoreExifOrientation','DoNotColorManage')
  $bmp = Await-Task $op ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Await-Task ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
  $lines = foreach($line in $result.Lines) {
    $boxes = @($line.Words | ForEach-Object { $_.BoundingRect })
    if (!$boxes.Count) { continue }
    $height = ($boxes | Measure-Object -Property Height -Average).Average
    $x = ($boxes[0].X + $boxes[-1].X + $boxes[-1].Width) / (2 * $bmp.PixelWidth)
    $y = ($boxes[0].Y + $height / 2) / $bmp.PixelHeight
    [pscustomobject]@{text=($line.Text -replace '\s+'); size=$height/$bmp.PixelHeight; x=$x; y=$y}
  }
  $rank = @($lines | Sort-Object size -Descending | Select-Object -First 2)
  [Console]::WriteLine((ConvertTo-Json -InputObject $rank -Compress))
  $bmp.Dispose()
}
$ra.Dispose()
$stream.Dispose()`;

function readLines(photo) {
  const exe = join(
    process.env.SystemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script];
  const options = { windowsHide: true, timeout: 12000, maxBuffer: 16384, encoding: 'utf8' };
  return new Promise((resolve, reject) => {
    const child = execFile(exe, args, options, (err, out) => (err ? reject(err) : resolve(out)));
    child.stdin.on('error', reject);
    child.stdin.end(photo);
  });
}

// 只识别中央区域明显独立的大字中文行，规避多列、标志及零碎文字。
const chinese = /^[\u4e00-\u9fff]{2,16}$/u;
function mainLine(record) {
  const [first, second] = JSON.parse(record);
  if (
    !first ||
    !chinese.test(first.text) ||
    first.size < 0.085 ||
    Math.abs(first.x - 0.5) > 0.23 ||
    first.y < 0.18 ||
    first.y > 0.7 ||
    (second && second.size > first.size * 0.65)
  )
    return null;
  return first;
}

let running = 0;

export async function headline(photoBuffer, expectedTitle) {
  if (
    process.platform !== 'win32' ||
    !process.env.SystemRoot ||
    running >= 2 ||
    !(photoBuffer instanceof Uint8Array) ||
    photoBuffer.length < 80 ||
    photoBuffer.length >= 5 * 1024 * 1024 ||
    typeof expectedTitle !== 'string'
  )
    return null;
  const expected = expectedTitle.replace(/\s+/g, '');
  if (!chinese.test(expected)) return null;
  const b = Buffer.from(photoBuffer.buffer, photoBuffer.byteOffset, photoBuffer.byteLength);
  const jpeg =
    b[0] === 255 && b[1] === 216 && b[2] === 255 && b.readUInt16BE(b.length - 2) === 0xffd9;
  const png =
    b.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
    b.readUInt32BE(b.length - 8) === 0x49454e44;
  if (!jpeg && !png) return null;
  running++;
  try {
    const records = (await readLines(b)).trim().split(/\r?\n/);
    if (records.length !== 4) return null;
    // A recognition engine may miss the headline entirely at a particular size.
    // Require at least two independent scales to find the same prominent text.
    const candidates = records.map(mainLine).filter(Boolean);
    if (candidates.length < 2) return null;
    const a = candidates[0];
    if (
      candidates.some(
        (b) => a.text !== b.text || Math.abs(a.x - b.x) > 0.04 || Math.abs(a.y - b.y) > 0.04,
      )
    )
      return null;
    const observed = '照片大标题读到「' + a.text + '」';
    const engine = '本机中文识别';
    if (a.text === expected)
      return {
        engine,
        status: 'review',
        reason: observed + '，与要求一致。请继续复核背景和物料。',
        observed,
      };
    // 长度变化可能是缺字或裁切；短词和小字容易误读；两个尺度都需达到高门槛。
    if (
      a.text.length !== expected.length ||
      expected.length < 3 ||
      Math.min(...candidates.map((b) => b.size)) < 0.12
    )
      return null;
    return {
      engine,
      status: 'issue',
      reason: '标题应为「' + expected + '」，' + observed + '。请对照原图确认。',
      observed,
    };
  } catch {
    // 无简体中文识别包、解码失败、超时等情况均交人工，绝不推断通过。
    return null;
  } finally {
    running--;
  }
}
