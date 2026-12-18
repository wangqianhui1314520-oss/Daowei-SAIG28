import { contrast } from './contrast.mjs';
import { headline } from './headline.mjs';

// The competition entry has no cloud transport or URL configuration. Limit concurrent
// decoding by serializing submissions; at most 2 bounded Windows decoders per picture.
let active = 0,
  tail = Promise.resolve(),
  closed = false;
const manual = (reason) => ({ status: 'review', reason, engine: '待人工复核', observed: '' });
export function mode() {
  return process.env.DAOWEI_AI?.toLowerCase() === 'off' ? 'off' : 'local';
}
export function shutdown() {
  closed = true;
}

export function combine(tone, heading) {
  const evidence = [heading, tone].filter(Boolean);
  if (!evidence.length)
    return manual('未发现明确差异或图片信息不足，请对照效果图确认标题、背景和物料。');
  const issues = evidence.filter((e) => e.status === 'issue');
  return {
    status: issues.length ? 'issue' : 'review',
    engine: evidence.map((e) => e.engine).join(' + '),
    observed: evidence.map((e) => e.observed).join(' · '),
    reason: issues.length
      ? issues.map((e) => e.reason.split('。')[0]).join('；') + '。请对照原图复核。'
      : heading.reason,
  };
}
export async function analyze(point, buffer, mime, reference = null) {
  if (closed || mode() === 'off') return manual('自动辅助检查已关闭');
  if (!Buffer.isBuffer(buffer) || !buffer.length || !['image/jpeg', 'image/png'].includes(mime))
    return manual('本机辅助检查支持 JPEG、PNG，当前图片请人工复核。');
  if (!point.title && !point.color && !reference)
    return manual('未设置大标题、主色或参考图，请人工验收。');
  if (active >= 48) return manual('核对队列已满，请稍后重试或人工复核。');
  active++;
  const task = tail
    .then(async () => {
      if (closed) return manual('请重新核对。');
      const [tone, heading] = await Promise.all([
        point.color || reference ? contrast(buffer, reference, point.color) : null,
        point.title ? headline(buffer, point.title) : null,
      ]);
      return combine(tone, heading);
    })
    .catch(() => manual('本机检查未完成，请人工复核。'))
    .finally(() => {
      active--;
    });
  tail = task;
  return task;
}
