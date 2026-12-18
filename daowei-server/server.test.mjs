// node --test daowei-server/server.test.mjs  (after npm run build)
// Every run gets a new SQLite directory. Both clients and the server stay on loopback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A complete 16x16 JPEG of two coloured squares, made using a browser canvas.
const photo =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABADASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAcI/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABUBAQEAAAAAAAAAAAAAAAAAAAMG/8QAGhEAAgIDAAAAAAAAAAAAAAAAABECBBIUIf/aAAwDAQACEQMRAD8AszOwHjHEm7VrYXEj/9k=';
const image = Buffer.from(photo.split(',')[1], 'base64');
const host = '127.0.0.1';
const serverFile = join(import.meta.dirname, 'server.mjs');

async function launch(home) {
  const probe = createServer().listen(0, host);
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const child = spawn(process.execPath, [serverFile], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      DAOWEI_HOME: home,
      DAOWEI_PORT: String(port),
      DAOWEI_AI: 'off',
      ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
    },
  });
  const closed = once(child, 'close');
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await closed;
  };
  let log = '';
  child.stderr.setEncoding('utf8').on('data', (data) => {
    log += data;
  });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Server startup timeout: ' + log)), 10000);
      const finish = (fn) => {
        clearTimeout(timeout);
        fn();
      };
      child.stdout.setEncoding('utf8').on('data', (data) => {
        log += data;
        if (log.includes('http://' + host + ':' + port)) finish(resolve);
      });
      child.once('error', (err) => finish(() => reject(err)));
      child.once('exit', () => finish(() => reject(Error('Server exited: ' + log))));
    });
  } catch (err) {
    await stop();
    throw err;
  }

  // The second loopback address exercises project invitations without exposing a LAN port.
  const client = (remote = false) => {
    let cookie = '';
    const call = (path, payload, expected = 200) =>
      new Promise((resolve, reject) => {
        const req = request(
          {
            host,
            port,
            path,
            localAddress: remote ? '127.0.0.2' : host,
            agent: false,
            method: payload ? 'POST' : 'GET',
            headers: { 'Content-Type': 'application/json', 'X-DW': '1', Cookie: cookie },
          },
          (response) => {
            const parts = [];
            response.on('data', (data) => parts.push(data)).on('error', reject);
            response.on('end', () => {
              try {
                const bytes = Buffer.concat(parts);
                const mime = response.headers['content-type'];
                const data = mime?.startsWith('application/json')
                  ? JSON.parse(bytes.toString())
                  : bytes;
                assert.equal(
                  response.statusCode,
                  expected,
                  path + ' → ' + response.statusCode + ': ' + (data.error || ''),
                );
                if (expected >= 400) assert.ok(data.error);
                if (response.headers['set-cookie'])
                  cookie = response.headers['set-cookie'][0].split(';')[0];
                resolve(data);
              } catch (err) {
                reject(err);
              }
            });
          },
        );
        req.on('error', reject).setTimeout(5000, () => req.destroy(Error('Request timeout')));
        req.end(payload && JSON.stringify(payload));
      });
    return {
      get: (path, code) => call(path, undefined, code),
      post: (path, data, code) => call(path, data, code),
      state: (id) => call('/api/state' + (id ? '?projectId=' + id : '')),
    };
  };
  return { stop, admin: client(), guest: () => client(true) };
}

test('到位 · 现场验收服务（独立数据库，AI 关闭）', { timeout: 45000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'daowei28-test-'));
  let service;
  t.after(async () => {
    await service?.stop();
    for (const suffix of ['-wal', '-shm', '-journal', '']) {
      await rm(join(home, 'project.sqlite' + suffix), { force: true });
    }
    await rmdir(home);
  });
  service = await launch(home);
  const { admin, guest } = service;
  const initial = await admin.state();
  assert.equal(initial.mode, 'off');
  assert.equal(initial.project.demo, true);
  const { id: projectId } = await admin.post('/api/create', { name: '临时验收项目' });
  const point = {
    projectId,
    id: 'A01',
    name: '签到台',
    title: '签到处',
    zone: '入口',
    x: 20,
    y: 32,
    color: '蓝色',
  };
  const key = { projectId, id: point.id };
  const state = async () => (await service.admin.state(projectId)).project;
  const latest = async () => (await state()).points[0];
  const member = guest(),
    reader = guest();
  const now = Date.now();
  const capture = (serial, offset) => ({
    ...key,
    requestId: 'image_test_' + serial,
    photo,
    worker: '现场一组',
    capturedAt: new Date(now + offset).toISOString(),
  });
  const first = capture(1, -3000),
    second = capture(2, -1000);
  const share = async (role) => {
    const s = await admin.get('/api/share?projectId=' + projectId + '&role=' + role);
    assert.deepEqual(s.bases, [s.base]);
    assert.equal(new URL(s.base).hostname, host);
    assert.match(s.qr, /^data:image\/png;base64,/);
    return { token: new URL(s.target).hash.slice(1) };
  };

  await t.test('新建、添加与移动；拒绝重号、越界坐标及过期版本', async () => {
    assert.deepEqual((await state()).points, []);
    await admin.post('/api/point', { ...point, add: true, design: photo });
    await admin.post('/api/floor', { projectId, photo });
    const before = await latest();
    assert.equal(before.status, 'missing');
    await admin.post('/api/point', { ...point, add: true }, 400);
    await admin.post('/api/point', { ...point, add: true, id: ' a01 ' }, 400);
    await admin.post('/api/point', { ...point, rev: before.rev, y: 130 }, 400);
    await admin.post('/api/point', { ...point, rev: before.rev, x: 61, y: 48 });
    await admin.post('/api/point', { ...point, rev: before.rev }, 409);
    const moved = await latest();
    assert.deepEqual([moved.x, moved.y], [61, 48]);
    assert.equal(moved.ref, before.ref);
    assert.deepEqual(await admin.get(moved.ref), image);
    assert.equal((await state()).points.length, 1);
  });

  await t.test('两种二维码授权；项目、底图、参考图与读写权限隔离', async () => {
    await member.get('/api/state', 401);
    await member.post('/api/join', await share('worker'));
    await reader.post('/api/join', await share('reader'));
    const [w, r] = await Promise.all([member.state(), reader.state()]);
    assert.equal(w.role, 'worker');
    assert.equal(r.role, 'reader');
    assert.equal(w.project.id, projectId);
    assert.deepEqual(w.projects, []);
    assert.equal(w.project.floor, '');
    assert.equal(r.project.points[0].ref, '');
    assert.deepEqual(await member.get(w.project.points[0].ref), image);
    assert.deepEqual(await reader.get(r.project.floor), image);
    await reader.get(w.project.points[0].ref, 403);
    await member.get(r.project.floor, 403);
    await member.get('/api/state?projectId=' + initial.project.id, 403);
    await member.post('/api/submit', { ...first, projectId: initial.project.id }, 403);
    await reader.post('/api/submit', first, 403);
    await member.post('/api/point', { ...point, add: true }, 403);
  });

  await t.test('真实 JPEG 打卡、并发重试去重、照片读取与历史权限', async () => {
    await member.post('/api/submit', { ...first, photo: 'not a photo' }, 400);
    const replies = await Promise.all([
      member.post('/api/submit', first),
      member.post('/api/submit', first),
    ]);
    assert.equal(replies.filter((v) => v.duplicate).length, 1);
    const record = await latest();
    assert.equal(record.history.length, 1);
    assert.equal(record.status, 'review');
    const url = record.history[0].photo;
    assert.deepEqual(await admin.get(url), image);
    for (const viewer of [member, reader]) {
      await viewer.get(url, 403);
      assert.deepEqual((await viewer.state()).project.points[0].history, []);
    }
    await admin.post('/api/retire', key, 400);
    await admin.post('/api/analyze', { ...key, rev: record.rev }, 400);
  });

  await t.test('人工判退、重拍留痕、过期复核拒绝、整改后通过', async () => {
    const rev = (await latest()).rev;
    const review = { ...key, rev, status: 'issue', reason: '请换回蓝色背景' };
    await member.post('/api/review', review, 403);
    await admin.post('/api/review', { ...review, reason: '' }, 400);
    await admin.post('/api/review', review);
    const issue = await latest();
    assert.equal(issue.status, 'issue');
    assert.equal((await member.state()).project.points[0].reason, review.reason);
    assert.equal((await member.post('/api/submit', second)).archived, false);
    await admin.post('/api/review', { ...review, rev: issue.rev }, 409);
    const retake = await latest();
    assert.deepEqual(
      retake.history.map((r) => r.status),
      ['review', 'issue'],
    );
    await admin.post('/api/review', { ...key, rev: retake.rev, status: 'done' });
    const accepted = await latest();
    assert.equal(accepted.status, 'done');
    assert.equal(accepted.history[1].reason, review.reason);
    assert.equal((await state()).points.length, 1);
  });

  await t.test('离线迟到的旧照片仅计历史；其他项目同名点位保持原状', async () => {
    const accepted = await latest();
    assert.equal((await member.post('/api/submit', capture(3, -2000))).archived, true);
    const current = await latest();
    assert.equal(current.status, 'done');
    assert.equal(current.history[0].id, accepted.history[0].id);
    assert.equal(current.history.length, 3);
    assert.equal(current.rev, accepted.rev);
    assert.deepEqual((await admin.state(initial.project.id)).project, initial.project);
  });

  await t.test('撤销邀请；重启后项目、图片、历史、去重记录持久化，旧邀请失效', async () => {
    const old = await share('worker');
    await admin.post('/api/revoke', { projectId });
    await member.get('/api/state', 401);
    await reader.get('/api/state', 401);
    await member.post('/api/join', old, 401);
    const before = await state();
    const fresh = await share('reader');
    await service.stop();
    service = await launch(home);
    await service.guest().post('/api/join', fresh, 401);
    assert.equal((await service.admin.post('/api/submit', second)).duplicate, true);
    assert.deepEqual(await state(), before);
    assert.deepEqual(await service.admin.get((await latest()).history[0].photo), image);
  });

  await t.test('已验收点位移动不丢状态，修改验收标准后重新复核', async () => {
    const current = await latest();
    await service.admin.post('/api/point', { ...point, x: 73, rev: current.rev });
    const moved = await latest();
    assert.equal(moved.status, 'done');
    await service.admin.post('/api/point', { ...point, x: 73, rev: moved.rev, color: '绿色' });
    const changed = await latest();
    assert.equal(changed.status, 'review');
    assert.equal(changed.history.length, current.history.length);
    assert.equal(changed.history[0].photo, current.history[0].photo);
  });
});
