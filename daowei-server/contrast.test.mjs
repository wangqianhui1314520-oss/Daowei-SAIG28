import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import { contrast } from './contrast.mjs';
import { demo } from './seed.mjs';

const windows = { skip: process.platform !== 'win32' && '仅 Windows 启用本机色差核对' };
const red = [210, 49, 62];
const blue = [19, 71, 205];
const gray = [172, 172, 172];

// 纯内存生成 192 × 128 RGB PNG，基础测试不需要安装依赖。
function png(draw) {
  function chunk(kind, data) {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length);
    out.write(kind, 4);
    out.set(data, 8);
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4);
    return out;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(192);
  header.writeUInt32BE(128, 4);
  header.set([8, 2], 8);
  const pixels = Buffer.alloc(128 * 577);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 192; x++) pixels.set(draw(x, y), 577 * y + 1 + x * 3);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const redPanel = png((x, y) => (x > 40 && x < 152 && y > 22 && y < 84 ? red : blue));
const bluePanel = png(() => blue);

test('无色标、混合要求、未知格式、过大及截断图像均交人工复核', async () => {
  assert.equal(await contrast(redPanel, null, ''), null);
  assert.equal(await contrast(redPanel, bluePanel, '红蓝双色'), null);
  assert.equal(await contrast(redPanel, null, '蓝色;exit 1'), null);
  assert.equal(await contrast(Buffer.alloc(120), null, '蓝色'), null);
  assert.equal(await contrast(redPanel, Buffer.from('bad'), '蓝色'), null);
  assert.equal(await contrast(redPanel.subarray(0, -12), null, '蓝色'), null);
  assert.equal(await contrast(Buffer.alloc(5 * 1024 * 1024), null, '蓝色'), null);
  const huge = Buffer.from(redPanel);
  huge.writeUInt32BE(65535, 16);
  assert.equal(await contrast(huge, null, '蓝色'), null);
});

test('PNG：中央红色、两侧蓝色；以参考图或点位任一来源判定显著色差', windows, async () => {
  for (const [ref, color] of [
    [bluePanel, ''],
    [null, '深蓝色'],
  ]) {
    const verdict = await contrast(redPanel, ref, color);
    assert.equal(verdict?.engine, '本机色差核对');
    assert.equal(verdict.status, 'issue');
    assert.match(verdict.observed, /红色/);
    assert.match(verdict.reason, /蓝色.*红色/);
  }
});

test('同色、邻近色、低饱和、均分双色、小面积色块和冲突要求均不判退或通过', windows, async () => {
  assert.equal(await contrast(bluePanel, bluePanel, '蓝色'), null);
  assert.equal(await contrast(redPanel, null, '橙色'), null);
  assert.equal(
    await contrast(
      png(() => gray),
      bluePanel,
      '蓝色',
    ),
    null,
  );
  assert.equal(
    await contrast(
      png((x) => (x < 96 ? red : blue)),
      null,
      '绿色',
    ),
    null,
  );
  assert.equal(
    await contrast(
      png((x) => (x < 62 ? red : gray)),
      null,
      '蓝色',
    ),
    null,
  );
  assert.equal(await contrast(redPanel, bluePanel, '绿色'), null);
});

test('A01：离线渲染设计图与现场 JPEG；红底报问题，蓝底仍待复核', windows, async (t) => {
  // 开发环境复用项目 PDF 组件随附的可选依赖；发布版不要求安装它。
  const canvas = await import('@napi-rs/canvas').catch(() => null);
  if (!canvas) return t.skip('未安装可选的本地 SVG 渲染器');
  const { sceneSvg } = await import('../src/dw/scene.ts');
  const point = demo('test').points.find((p) => p.id === 'A01');
  async function render(variant) {
    const image = await canvas.loadImage(Buffer.from(sceneSvg(point, variant)));
    const scene = canvas.createCanvas(image.width, image.height);
    scene.getContext('2d').drawImage(image, 0, 0);
    return scene.toBuffer('image/jpeg', 90);
  }
  const design = await render('design');
  const wrong = await render('wrong');
  const verdict = await contrast(wrong, design, point.color);
  assert.equal(verdict?.status, 'issue');
  assert.match(verdict.reason, /参考图.*蓝色.*红色/);
  assert.doesNotMatch(verdict.reason, /签退处|签到处/);
  assert.equal(await contrast(await render('match'), design, point.color), null);
});
