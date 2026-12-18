// node --test daowei-server/studio.test.mjs (after building dist).
// Child serves only loopback; no shared data, inherited cloud settings or online requests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import QR from './qr.cjs';

const host = '127.0.0.1';
const png = async (s) =>
  'data:image/png;base64,' + (await QR.toBuffer(s, { width: 128 })).toString('base64');

async function launch(t) {
  const probe = createServer().listen(0, host);
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const home = await mkdtemp(join(tmpdir(), 'daowei28-studio-'));
  const file = join(home, 'project.sqlite');
  const child = spawn(process.execPath, [join(import.meta.dirname, 'server.mjs')], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      DAOWEI_PORT: String(port),
      DAOWEI_HOME: home,
      DAOWEI_AI: 'off',
      ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
    },
  });
  const closed = once(child, 'close');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await closed;
    for (const suffix of ['-wal', '-shm', '-journal', '']) await rm(file + suffix, { force: true });
    await rmdir(home);
  });
  let log = '';
  child.stderr.setEncoding('utf8').on('data', (s) => {
    log += s;
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('启动超时：' + log)), 10000);
    const done = (error) => {
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve();
    };
    child.once('error', done);
    child.once('exit', () => done(Error('测试服务退出：' + log)));
    child.stdout.setEncoding('utf8').on('data', (s) => {
      log += s;
      if (log.includes('http://' + host + ':' + port)) done();
    });
  });
  // A second loopback address behaves as a phone, including its own invitation cookie.
  function client(phone = false) {
    let cookie = '';
    return (path, body, expected = 200) =>
      new Promise((resolve, reject) => {
        const req = request(
          {
            host,
            port,
            path: '/api/' + path,
            localAddress: phone ? '127.0.0.2' : host,
            agent: false,
            method: body ? 'POST' : 'GET',
            headers: { 'X-DW': '1', 'Content-Type': 'application/json', Cookie: cookie },
          },
          (res) => {
            let text = '';
            res
              .setEncoding('utf8')
              .on('data', (s) => {
                text += s;
              })
              .on('error', reject);
            res.on('end', () => {
              try {
                const data = JSON.parse(text);
                assert.equal(
                  res.statusCode,
                  expected,
                  path + ' → ' + res.statusCode + ': ' + (data.error ?? ''),
                );
                if (expected >= 400) assert.ok(data.error);
                if (res.headers['set-cookie']) cookie = res.headers['set-cookie'][0].split(';')[0];
                resolve(data);
              } catch (err) {
                reject(err);
              }
            });
          },
        );
        req.on('error', reject).setTimeout(5000, () => req.destroy(Error('超时：' + path)));
        req.end(body && JSON.stringify(body));
      });
  }
  function persisted(id) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      return {
        project: db.prepare('select data from projects where id=?').get(id).data,
        revisions: db.prepare('select * from studio where project=? order by version').all(id),
        media: db.prepare('select id,role,mime from media where project=? order by id').all(id),
      };
    } finally {
      db.close();
    }
  }
  return { admin: client(), phone: () => client(true), persisted };
}

test('到位 · 设计工作台与内网边界（临时数据库，AI 关闭）', { timeout: 45000 }, async (t) => {
  const { admin, phone, persisted } = await launch(t);
  const demo = await admin('state');
  assert.equal(demo.mode, 'off');
  const { id: projectId } = await admin('create', { name: '工作台测试' });
  const state = async () => (await admin('state?projectId=' + projectId)).project;
  const design = 'design?projectId=' + projectId;
  const ref = await png('reference');
  const photo = await png('floor');
  const item = {
    id: 'part-a',
    name: '签到台',
    kind: 'desk',
    x: 4,
    y: 3,
    w: 2,
    d: 1,
    h: 0.9,
    angle: 0,
    color: '#008464',
    opacity: 1,
    point: {
      id: 'A01',
      zone: '入口',
      owner: '会务组',
      title: '来宾签到',
      color: '蓝色',
      left: false,
      right: false,
      notes: '',
      ref,
    },
  };
  const other = {
    ...item,
    id: 'part-b',
    name: '接待台',
    point: { ...item.point, id: 'B01', ref: '' },
  };
  const hidden = { ...item, id: 'part-c', point: { ...item.point, id: 'C01' }, hidden: true };
  const plan = { name: '展会', width: 20, depth: 10, items: [item, other, hidden] };
  const moved = { ...plan, items: [{ ...item, x: 12, y: 7 }, other] };
  const key = { projectId, id: 'A01' };
  const initial = await state();
  const worker = phone();
  const publish = (version, rev, layout, expected = 200, extra = {}) =>
    admin(
      'design',
      {
        projectId,
        version,
        rev,
        publish: true,
        plan: layout,
        photo,
        ...extra,
      },
      expected,
    );
  const approve = async () => {
    const { rev } = (await state()).points[0];
    await admin('review', { ...key, rev, status: 'done' });
    return state();
  };

  await t.test('设计草稿、历史版本和 AI 设置仅限本机负责人；草稿不触碰现场', async () => {
    assert.deepEqual(await admin(design), { plan: null, version: 0, versions: [] });
    const first = await admin('design', { projectId, version: 0, plan });
    assert.equal(first.version, 1);
    assert.equal(first.versions[0].published, 0);
    assert.deepEqual((await admin(design)).plan, plan);
    assert.deepEqual(await state(), initial);
    assert.equal((await admin('design?projectId=' + demo.project.id)).version, 0);
    assert.deepEqual(await admin('design-ai', { mode: 'config' }), {
      flash: false,
      precision: false,
    });
    for (const [role, client] of [
      ['worker', worker],
      ['reader', phone()],
    ]) {
      const { target } = await admin('share?projectId=' + projectId + '&role=' + role);
      await client(design, undefined, 401);
      await client('join', { token: new URL(target).hash.slice(1) });
      assert.equal((await client('state')).role, role);
      await client(design + '&version=1', undefined, 403);
      await client('design', { projectId, version: 1, plan: moved }, 403);
      await client('design-ai', { mode: 'config' }, 403);
      await admin(design + '&as=' + role, undefined, 403);
      await admin('design', { projectId, version: 1, plan: moved, as: role }, 403);
    }
    await admin('design', { projectId, version: 0, plan: moved }, 409);
    assert.equal((await admin(design)).version, 1);
  });

  await t.test('原子发布：更新底图和可见点位，米制中心换算为百分比', async () => {
    const result = await publish(1, initial.rev, plan);
    assert.equal(result.version, 2);
    assert.deepEqual(
      result.versions.map((v) => [v.version, v.published]),
      [
        [2, 1],
        [1, 0],
      ],
    );
    const current = await state();
    assert.equal(current.rev, initial.rev + 1);
    assert.match(current.floor, /^\/api\/media\//);
    assert.deepEqual(
      current.points.map((p) => p.id),
      ['A01', 'B01'],
    );
    const p = current.points[0];
    assert.deepEqual([p.x, p.y, p.status], [20, 30, 'missing']);
    assert.match(p.ref, /^\/api\/media\//);
    assert.equal((await worker('state')).project.points[0].ref, p.ref);
    assert.deepEqual((await admin('state?projectId=' + demo.project.id)).project, demo.project);
  });

  await t.test(
    '过期设计版本与过期现场修订都拒绝发布；移动及相同参考图保留验收状态和全部历史',
    async () => {
      const before = await state();
      await worker('submit', { ...key, requestId: 'studio-first', photo: ref });
      const first = (await state()).points[0];
      await admin('review', { ...key, rev: first.rev, status: 'issue', reason: '请补拍' });
      await worker('submit', { ...key, requestId: 'studio-second', photo });
      const accepted = await approve();
      const old = accepted.points[0];
      assert.deepEqual(
        old.history.map((r) => r.status),
        ['done', 'issue'],
      );
      const disk = persisted(projectId);
      await publish(1, accepted.rev, moved, 409);
      await publish(2, before.rev, moved, 409);
      assert.deepEqual(persisted(projectId), disk);
      assert.deepEqual(await state(), accepted);
      await publish(2, accepted.rev, moved);
      const current = (await state()).points[0];
      assert.deepEqual([current.x, current.y, current.status], [60, 70, 'done']);
      assert.equal(current.ref, old.ref);
      assert.deepEqual(current.history, old.history);
      assert.equal(persisted(projectId).media.filter((m) => m.role === 'ref').length, 1);
      assert.deepEqual((await admin(design + '&version=1')).plan, plan);
      assert.deepEqual((await admin(design)).plan, moved);
    },
  );

  await t.test('重复编号与无效底图均回滚：项目、草稿版本和媒体表保持原状', async () => {
    const before = await state();
    const disk = persisted(projectId);
    const changed = { ...item, point: { ...item.point, ref: await png('replacement') } };
    const duplicate = { ...other, point: { ...other.point, id: ' a01 ' } };
    // The first item writes a new reference before the second one fails.
    await publish(3, before.rev, { ...plan, items: [changed, duplicate] }, 400);
    await publish(3, before.rev, { ...plan, items: [changed] }, 400, { photo: 'invalid' });
    assert.deepEqual(await state(), before);
    assert.deepEqual(persisted(projectId), disk);
    assert.deepEqual((await admin(design)).plan, moved);
  });

  await t.test(
    '变更标题或替换参考图均要求重新复核，不覆盖原打卡照片、旧判退和人工记录',
    async () => {
      let before = await state();
      const standard = { ...item.point, title: '嘉宾签到' };
      for (const [version, point] of [
        [3, standard],
        [4, { ...standard, ref: await png('new-reference') }],
      ]) {
        const old = before.points[0];
        assert.equal(old.status, 'done');
        await publish(version, before.rev, { ...plan, items: [{ ...item, point }, other] });
        const next = (await state()).points[0];
        assert.equal(next.status, 'review');
        assert.equal(next.title, standard.title);
        assert.equal(next.ref === old.ref, version === 3);
        assert.deepEqual(
          next.history.map((r) => [r.id, r.photo, r.decisions]),
          old.history.map((r) => [r.id, r.photo, r.decisions]),
        );
        assert.deepEqual(next.history[1], old.history[1]);
        before = await approve();
      }
    },
  );

  await t.test('移除未打卡点位时保留已有验收历史的点位', async () => {
    const saved = await state();
    const empty = { ...plan, items: [] };
    await publish(5, saved.rev, empty, 200, { retireEmpty: true });
    assert.deepEqual((await state()).points, [saved.points[0]]);
    assert.deepEqual((await admin(design)).plan, empty);
  });

  await t.test('云端设计和取景中继已在服务端禁用', async () => {
    await admin('camera/open', {}, 403);
    await admin('design-ai', { mode: 'paper', consent: true, photos: [photo] }, 403);
    await admin('design-ai', { mode: 'precision', consent: true }, 403);
    assert.equal((await admin('state')).mode, 'off');
  });
});
