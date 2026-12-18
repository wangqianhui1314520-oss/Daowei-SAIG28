import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, combine, mode } from './vision.mjs';
test('环境中存在云端设置仍不得建联', async (t) => {
  process.env.DAOWEI_AI = 'online';
  process.env.DAOWEI_ALLOW_EXTERNAL = 'YES';
  process.env.DAOWEI_AI_URL = 'https://example.invalid/chat/completions';
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected network');
  });
  assert.equal(mode(), 'local');
  const out = await analyze({ color: '蓝色', title: '签到处' }, Buffer.from('bad'), 'image/jpeg');
  assert.equal(out.status, 'review');
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});
test('无规则、未知格式和禁用自动检查都留待复核', async () => {
  assert.equal((await analyze({}, Buffer.from('abc'), 'image/png')).status, 'review');
  assert.equal(
    (await analyze({ color: '蓝色' }, Buffer.from('abc'), 'image/webp')).status,
    'review',
  );
  process.env.DAOWEI_AI = 'off';
  assert.equal(mode(), 'off');
  assert.equal(
    (await analyze({ title: '签到处' }, Buffer.from('a'), 'image/jpeg')).status,
    'review',
  );
});
test('颜色与文字分开取证，不因单项相似自动通过', () => {
  const tint = {
    reason: '背景应为蓝色，读到红色。',
    observed: '红色',
    engine: '颜色',
    status: 'issue',
  };
  const text = {
    reason: '标题应为签到处，读到签退处。',
    observed: '签退处',
    engine: '标题',
    status: 'issue',
  };
  const ok = { ...text, status: 'review', reason: '标题符合，仍请核对物料' };
  for (const pair of [
    [tint, text],
    [tint, ok],
    [null, text],
    [tint, null],
  ])
    assert.equal(combine(...pair).status, 'issue');
  assert.match(combine(tint, text).reason, /签退处.*红色/);
  assert.equal(combine(null, ok).status, 'review');
  assert.equal(combine(null, null).status, 'review');
});
