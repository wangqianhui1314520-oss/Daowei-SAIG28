import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { headline } from './headline.mjs';
import { demo } from './seed.mjs';

test('标题：空白、非中文验收项、尺寸超限和未知输入均交人工', async () => {
  assert.equal(await headline(null, '签到处'), null);
  assert.equal(await headline(Buffer.alloc(128), ''), null);
  assert.equal(await headline(Buffer.alloc(128), 'A01 立牌'), null);
  assert.equal(await headline(Buffer.alloc(128), '签到处'), null);
  assert.equal(await headline(Buffer.alloc(5 * 1024 * 1024), '签到处'), null);
});

function hasChineseOCR() {
  if (process.platform !== 'win32' || !process.env.SystemRoot) return false;
  try {
    const exe = join(
      process.env.SystemRoot,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    );
    const probe =
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime; [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag }';
    const tags = execFileSync(exe, ['-NoProfile', '-NonInteractive', '-Command', probe], {
      timeout: 5000,
      windowsHide: true,
      encoding: 'utf8',
    });
    return tags.includes('zh-Hans-CN');
  } catch {
    return false;
  }
}

test('A01 本机中文 OCR：排除小标志，签退处提示错字，签到处待复核', async (t) => {
  if (!hasChineseOCR()) return t.skip('本机未启用简体中文 OCR');
  const canvas = await import('@napi-rs/canvas').catch(() => null);
  if (!canvas || !canvas.GlobalFonts.has('Microsoft YaHei'))
    return t.skip('缺本地 SVG 渲染器或中文字体');
  const { sceneSvg } = await import('../src/dw/scene.ts');
  const point = demo('test').points.find((p) => p.id === 'A01');
  async function render(variant, type) {
    // 测试用渲染器不自动回退到中文字体，指定已有的微软雅黑。
    const svg = sceneSvg(point, variant).replace(
      'Arial, Microsoft YaHei, PingFang SC, sans-serif',
      'Microsoft YaHei',
    );
    const image = await canvas.loadImage(Buffer.from(svg));
    const scene = canvas.createCanvas(image.width, image.height);
    scene.getContext('2d').drawImage(image, 0, 0);
    return scene.toBuffer(type, 90);
  }
  const wrong = await render('wrong', 'image/jpeg');
  const issue = await headline(wrong, point.title);
  assert.equal(issue?.status, 'issue');
  assert.match(issue.observed, /签退处/);
  assert.match(issue.reason, /签到处.*签退处/);
  const match = await headline(await render('match', 'image/png'), point.title);
  assert.equal(match?.status, 'review');
  assert.match(match.observed, /签到处/);
  assert.equal(await headline(wrong, '签退处入口'), null);
});
