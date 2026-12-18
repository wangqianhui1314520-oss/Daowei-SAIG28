// 到位 · 仅本机负责人可更改配置，手机扫码链接为分项目的临时授权。
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { homedir, networkInterfaces } from 'node:os';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { spawn } from 'node:child_process';
import QR from './qr.cjs';
import { demo } from './seed.mjs';
import { analyze, mode, shutdown } from './vision.mjs';

const local = '127.0.0.1';
const port = Number(process.env.DAOWEI_PORT || 8728);
const lan = process.argv.includes('--lan');
const dir = resolve(
  process.env.DAOWEI_HOME ||
    join(process.env.LOCALAPPDATA || homedir(), 'SAIG', 'Daowei28-Contest'),
);
const dist = resolve(import.meta.dirname, '../dist');
mkdirSync(dir, { recursive: true });
if (!existsSync(join(dist, 'index.html'))) throw Error('请先执行 npm run build');
const db = new DatabaseSync(join(dir, 'project.sqlite'));
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA trusted_schema=OFF;
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,project TEXT,role TEXT,mime TEXT,bytes BLOB);
CREATE TABLE IF NOT EXISTS submissions(project TEXT,id TEXT,PRIMARY KEY(project,id));`);
db.exec(
  `CREATE TABLE IF NOT EXISTS studio(project TEXT, version INTEGER, ts INTEGER, published INTEGER, plan TEXT, PRIMARY KEY(project,version));`,
);
const versions = (id) =>
  db
    .prepare('select version,ts,published from studio where project=? order by version desc')
    .all(id);
function studio(project, b) {
  const vs = versions(project.id),
    last = vs[0]?.version || 0;
  check(last === b.version, '设计已由其他窗口修改，请先导出工程再重新打开', 409);
  const publish = !!b.publish;
  const data = JSON.stringify(b.plan);
  check(
    b.plan?.name &&
      Buffer.byteLength(data) <= 32 * 1024 * 1024 &&
      Array.isArray(b.plan.items) &&
      b.plan.items.length <= 1000,
    '设计数据异常或大于 32 MB',
  );
  const { width, depth, items } = b.plan;
  check(
    [width, depth].every((x) => Number.isFinite(x) && x >= 1 && x <= 1000),
    '场地尺寸无效',
  );
  check(!publish || project.rev === b.rev, '现场刚刚更新，请重新核对发布预览', 409);
  const fork = publish && b.fork === true;
  const p = fork
    ? {
        id: randomUUID(),
        name: clean(b.name, 40, true),
        demo: false,
        points: [],
        floor: '',
        rev: 0,
      }
    : structuredClone(project);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (publish) {
      check(!p.points.some((pt) => active.has(pt.history[0]?.id)), '请等待当前核对结束后发布');
      const codes = new Set();
      const next = items
        .filter((o) => o.point && !o.hidden)
        .map((o) => {
          const id = clean(o.point.id, 16, true).toUpperCase();
          check(!codes.has(id), '验收点编号重复：' + id);
          codes.add(id);
          const prev = p.points.find((x) => x.id === id);
          let design = o.point.ref;
          if (
            design &&
            prev?.ref &&
            Buffer.from(read(p, prev.ref).bytes).equals(capture(design).data)
          )
            design = undefined;
          return buildPoint(
            p,
            {
              ...o.point,
              id,
              name: o.name,
              design,
              x: (100 * o.x) / width,
              y: (100 * o.y) / depth,
            },
            prev,
          );
        });
      // Do not retire previously checked points or erase their photographic history.
      p.points = next.concat(
        p.points.filter((x) => !codes.has(x.id) && (x.history.length || !b.retireEmpty)),
      );
      check(p.points.length > 0, '发布后需至少保留一个验收点');
      check(p.points.length <= 150, '最多 150 个验收点，请减少点位或新建项目');
      p.floor = store(p, b.photo, 'floor');
      save(p);
    }
    const n = fork ? 1 : last + 1;
    db.prepare('insert into studio values(?,?,?,?,?)').run(
      p.id,
      n,
      Date.now(),
      publish ? 1 : 0,
      data,
    );
    const keep = new Set(
      [...vs.slice(0, 10), ...vs.filter((x) => x.published).slice(0, 3)].map((x) => x.version),
    );
    for (const v of vs)
      if (!fork && !keep.has(v.version))
        db.prepare('delete from studio where project=? and version=?').run(p.id, v.version);
    db.exec('COMMIT');
    return { version: n, versions: versions(p.id), ...(fork ? { created: p.id } : {}) };
  } catch (e) {
    db.exec('ROLLBACK');
    if (fork) projects.delete(p.id);
    projects.set(project.id, project);
    throw e;
  }
}
const projects = new Map(
  db
    .prepare('select id,data from projects')
    .all()
    .map((x) => [x.id, JSON.parse(x.data)]),
);
const tokens = new Map();
const active = new Set();
const save = (p) => {
  p.rev++;
  db.prepare(
    'insert into projects values(?,?) on conflict(id) do update set data=excluded.data',
  ).run(p.id, JSON.stringify(p));
  projects.set(p.id, p);
};
if (!projects.size) save(demo(randomUUID()));
const fail = (msg, status = 400) => {
  throw Object.assign(Error(msg), { status });
};
const check = (test, msg, status = 400) => {
  if (!test) fail(msg, status);
};
const clean = (v, n = 90, req = false) => {
  check(v == null || typeof v === 'string', '文本格式错误');
  const s = (v || '').trim();
  check((!req || s) && s.length <= n && !/[\u0000-\u001f]/.test(s), '请检查必填项、文字长度和换行');
  return s;
};
const bases = () =>
  [
    local,
    ...(lan
      ? Object.values(networkInterfaces())
          .flat()
          .filter(
            (v) =>
              v.family === 'IPv4' &&
              !v.internal &&
              /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v.address),
          )
          .map((v) => v.address)
      : []),
  ].map((host) => 'http://' + host + ':' + port);
function token(p, role) {
  for (const [t, c] of tokens)
    if (c.role === role && c.id === p.id && c.exp > Date.now() + 60000) return t;
  const t = randomBytes(24).toString('hex');
  tokens.set(t, { id: p.id, role, exp: Date.now() + 12 * 3600000 });
  return t;
}
function revoke(p) {
  for (const [key, val] of tokens) if (val.id === p.id) tokens.delete(key);
}
function capture(s) {
  const m =
    typeof s === 'string' && s.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/);
  check(m, '请上传 JPG、PNG 或 WebP 图片');
  const data = Buffer.from(m[2], 'base64');
  check(data.length > 80 && data.length < 5 * 1024 * 1024, '图片为空或超过 5 MB');
  check(
    m[1] === 'jpeg'
      ? data[0] === 255 && data[1] === 216 && data[2] === 255
      : m[1] === 'png'
        ? data.readUInt32BE(0) === 0x89504e47
        : data.toString('ascii', 8, 12) === 'WEBP',
    '文件不是有效图片',
  );
  return { mime: 'image/' + m[1], data };
}
function store(p, s, role = 'ref') {
  const { mime, data } = capture(s),
    id = randomUUID();
  db.prepare('insert into media values(?,?,?,?,?)').run(id, p.id, role, mime, data);
  return '/api/media/' + id;
}
function read(p, url) {
  const row = db
    .prepare('select * from media where project=? and id=?')
    .get(p.id, url.split('/').at(-1));
  check(row, '照片已失效', 404);
  return row;
}
async function body(req, limit = 7400000) {
  check(
    req.headers['content-type']?.startsWith('application/json') && req.headers['x-dw'] === '1',
    '仅允许应用内操作',
    403,
  );
  let n = 0;
  const list = [];
  for await (const b of req) {
    n += b.length;
    check(n < limit, '上传内容过大', 413);
    list.push(b);
  }
  try {
    const v = JSON.parse(Buffer.concat(list).toString());
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch {}
  fail('请求格式错误');
}
function projectView(p, role) {
  return {
    ...p,
    floor: role === 'worker' ? '' : p.floor,
    points: p.points.map((pt) => {
      const last = pt.history[0];
      const history =
        role === 'admin' ? pt.history.map((r) => ({ ...r, busy: active.has(r.id) })) : [];
      return {
        ...pt,
        status: last?.status || 'missing',
        reason: last?.reason || '',
        history,
        ...(role === 'reader' ? { lastCheckinAt: last?.at || '' } : {}),
        ref: role === 'reader' ? '' : pt.ref,
      };
    }),
  };
}
function ensureFresh(pt, b) {
  check(pt.rev === b.rev, '此点位刚刚更新，请刷新后重试', 409);
}
function inspect(p, pt, r) {
  if (active.has(r.id)) return;
  const row = read(p, r.photo),
    rev = pt.rev;
  active.add(r.id);
  void analyze(
    { ...pt },
    Buffer.from(row.bytes),
    row.mime,
    pt.ref ? Buffer.from(read(p, pt.ref).bytes) : null,
  )
    .then((result) => {
      if (projects.get(p.id) !== p || pt.rev !== rev || pt.history[0] !== r) return;
      Object.assign(r, result);
      pt.rev++;
      save(p);
    })
    .catch(() => {
      if (pt.rev === rev && pt.history[0] === r) {
        r.reason = '模型未能完成核对，请人工复核';
        save(p);
      }
    })
    .finally(() => active.delete(r.id));
}
function buildPoint(p, b, previous) {
  const id = clean(b.id, 16, true).toUpperCase();
  check(/^[A-Z0-9_-]{1,16}$/.test(id), '编号仅限字母、数字、短横线或下划线');
  const keep = previous || { history: [], rev: 0 };
  const pt = {
    ...keep,
    id,
    name: clean(b.name, 32, true),
    zone: clean(b.zone, 20, true),
    owner: clean(b.owner, 24) || '现场组',
    x: Number(b.x),
    y: Number(b.y),
    title: clean(b.title, 60),
    color: clean(b.color, 14),
    left: b.left === true,
    right: b.right === true,
    notes: clean(b.notes, 150),
    ref: keep.ref || '',
    rev: keep.rev + 1,
  };
  check(
    [pt.x, pt.y].every((x) => x >= 0 && x <= 100),
    '点位坐标无效',
  );
  if (b.design) pt.ref = store(p, b.design);
  if (
    previous &&
    pt.history.length &&
    ['ref', 'title', 'color', 'notes', 'left', 'right'].some((k) => pt[k] !== previous[k])
  ) {
    const item = pt.history[0];
    item.previousChecks = [...(item.previousChecks || []), item.engine + '：' + item.reason];
    item.status = 'review';
    item.reason = '验收标准已变更，请重新核对';
    item.engine = '待重新验收';
  }
  return pt;
}
const mt = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const server = http.createServer(async (req, res) => {
  const send = (data, type = 'application/json; charset=utf-8', status = 200) => {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(Buffer.isBuffer(data) || data instanceof Uint8Array ? data : JSON.stringify(data));
  };
  try {
    const host = 'http://' + req.headers.host;
    const isLocal =
      req.socket.remoteAddress === local &&
      (host === bases()[0] || host === 'http://localhost:' + port);
    check(isLocal || bases().includes(host), '请从工作台选择当前局域网地址', 403);
    if (req.headers.origin) check(req.headers.origin === host, '来源不匹配', 403);
    const u = new URL(req.url, host),
      path = u.pathname;
    check(['GET', 'POST'].includes(req.method), '请求不支持', 405);
    if (!path.startsWith('/api/')) {
      const page = ['/', '/m', '/r'].includes(path);
      if (!page && !/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)) fail('页面不存在', 404);
      const f = page ? 'index.html' : path.slice(1);
      check(mt[extname(f)] && existsSync(join(dist, f)), '资源不存在', 404);
      return send(readFileSync(join(dist, f)), mt[extname(f)]);
    }
    const post = req.method === 'POST';
    const b = post
      ? await body(req, isLocal && path === '/api/design' ? 42 * 1024 * 1024 : 7400000)
      : Object.fromEntries(u.searchParams);
    if (path.startsWith('/api/camera/')) fail('参赛版未开放取景传输', 403);
    if (path === '/api/join' && post) {
      const c = tokens.get(b.token);
      check(c && c.exp > Date.now(), '邀请码已过期，请重新扫码', 401);
      res.setHeader(
        'Set-Cookie',
        'dw28=' + b.token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200',
      );
      return send({ ok: true, projectId: c.id });
    }
    // localhost 通过 /m /r 也可预览不同角色。局域网访客绝不获得管理权限。
    const session = tokens.get(req.headers.cookie?.match(/(?:^|;\s*)dw28=([a-f0-9]{48})/)?.[1]);
    const admin = isLocal;
    check(admin || (session && session.exp > Date.now()), '请扫描负责人提供的项目码', 401);
    const role = admin ? (['worker', 'reader'].includes(b.as) ? b.as : 'admin') : session.role;
    const projectId = admin ? b.projectId || [...projects.keys()].at(-1) : session.id;
    const p = projects.get(projectId);
    check(p && (!b.projectId || b.projectId === p.id), '未找到项目，或项目已切换', 403);
    if (path === '/api/design' || path === '/api/design-ai') {
      check(admin && role === 'admin', '仅本机负责人可设计', 403);
      if (path === '/api/design-ai') {
        check(post, '请使用设计助手');
        if (b.mode === 'config') return send({ flash: false, precision: false });
        fail('参赛版只在项目内处理图片，云端功能已关闭', 403);
      }
      if (post) return send(studio(p, b));
      const list = versions(p.id);
      const row = db
        .prepare('select plan from studio where project=? and version=?')
        .get(p.id, Number(b.version || list[0]?.version || 0));
      return send({
        plan: row ? JSON.parse(row.plan) : null,
        version: list[0]?.version || 0,
        versions: list,
      });
    }
    if (path === '/api/state' && !post)
      return send({
        project: projectView(p, role),
        projects:
          role === 'admin' ? [...projects.values()].map((v) => ({ id: v.id, name: v.name })) : [],
        role,
        mode: mode(),
        connected: true,
      });
    if (path.startsWith('/api/media/') && !post) {
      const m = db.prepare('select * from media where id=?').get(path.split('/').at(-1));
      check(
        m &&
          (admin ||
            (m.project === session.id &&
              ((role === 'worker' && m.role === 'ref') ||
                (role === 'reader' && m.role === 'floor')))),
        '当前角色不可查看该图片',
        403,
      );
      return send(m.bytes, m.mime);
    }
    if (path === '/api/share' && admin && !post) {
      const which = b.role === 'reader' ? 'reader' : 'worker',
        base = bases().includes(b.base) ? b.base : bases().at(-1);
      const target =
        base +
        (which === 'reader' ? '/r' : '/m') +
        (b.point ? '?point=' + encodeURIComponent(b.point) : '') +
        '#' +
        token(p, which);
      const png = await QR.toBuffer(target, { width: 420, margin: 3, errorCorrectionLevel: 'M' });
      return send({
        bases: bases(),
        target,
        base,
        qr: 'data:image/png;base64,' + png.toString('base64'),
      });
    }
    check(post, '未找到操作', 404);
    if (path === '/api/point') b.id = clean(b.id, 16, true).toUpperCase();
    const pt = p.points.find((x) => x.id === b.id);
    if (path === '/api/submit') {
      check(role !== 'reader', '仅限项目施工成员打卡', 403);
      check(
        pt && typeof b.requestId === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(b.requestId),
        '点位或打卡编号错误',
      );
      if (db.prepare('select id from submissions where project=? and id=?').get(p.id, b.requestId))
        return send({ ok: true, duplicate: true });
      const worker = clean(b.worker, 32) || '现场组',
        now = Date.now(),
        date = Date.parse(b.capturedAt);
      const item = {
        id: randomUUID(),
        worker,
        at: new Date(now).toISOString(),
        capturedAt: Number.isFinite(date) && date <= now + 30000 ? date : now,
        status: 'review',
        reason: '收到现场照片，等待核对',
        engine: '待核对',
        observed: '',
      };
      let latest = pt.history[0];
      const old = latest?.capturedAt && item.capturedAt < latest.capturedAt;
      db.exec('BEGIN IMMEDIATE');
      try {
        item.photo = store(p, b.photo, 'photo');
        if (old) {
          item.reason = '离线补传，仅保留历史记录';
          pt.history.push(item);
        } else {
          pt.history.unshift(item);
          pt.rev++;
        }
        db.prepare('insert into submissions values(?,?)').run(p.id, b.requestId);
        save(p);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        if (pt.history.includes(item)) {
          pt.history = pt.history.filter((x) => x !== item);
          if (!old) pt.rev--;
        }
        throw err;
      }
      if (!old && mode() === 'local') inspect(p, pt, item);
      return send({ ok: true, archived: !!old });
    }
    check(admin, '仅本机负责人可操作', 403);
    if (path === '/api/create') {
      const created =
        b.demo === true
          ? demo(randomUUID())
          : {
              id: randomUUID(),
              name: clean(b.name, 40, true),
              demo: false,
              points: [],
              floor: '',
              rev: 0,
            };
      save(created);
      return send({ ok: true, id: created.id });
    }
    if (path === '/api/revoke') {
      revoke(p);
      return send({ ok: true });
    }
    if (path === '/api/floor') {
      p.floor = b.photo ? store(p, b.photo, 'floor') : '';
    } else if (path === '/api/point') {
      check(!b.add || !pt, '点位编号已存在');
      if (!b.add) {
        check(pt, '点位已变更');
        ensureFresh(pt, b);
      }
      if (pt) Object.assign(pt, buildPoint(p, b, pt));
      else {
        check(p.points.length < 150, '单项目不超过 150 个点位');
        p.points.push(buildPoint(p, b));
      }
    } else if (path === '/api/retire') {
      check(pt && !pt.history.length, '已打卡的点位需保留验收历史');
      p.points = p.points.filter((v) => v !== pt);
    } else if (path === '/api/review' || path === '/api/analyze') {
      check(pt && pt.history.length, '请先拍照打卡');
      ensureFresh(pt, b);
      const r = pt.history[0];
      if (path === '/api/analyze') {
        check(mode() !== 'off', '当前未启用模型');
        check(!r.photo.startsWith('sample:'), '示意图需先通过打卡上传');
        check(!active.has(r.id), '正在分析', 409);
        r.status = 'review';
        r.reason = '重新核对中';
        pt.rev++;
        inspect(p, pt, r);
      } else {
        check(['issue', 'done', 'review'].includes(b.status), '状态无效');
        const reason =
          clean(b.reason, 240, b.status === 'issue') ||
          (b.status === 'done' ? '负责人已确认验收通过' : '请补拍清晰全景');
        r.decisions = [...(r.decisions || []), r.engine + '：' + r.reason];
        Object.assign(r, { status: b.status, reason, engine: '负责人复核' });
        pt.rev++;
      }
    } else fail('操作未找到', 404);
    save(p);
    return send({ ok: true });
  } catch (error) {
    if (!error.status) console.error('操作未完成:', error.code || error.name);
    send(
      { error: error.status ? error.message : '服务异常，请重试' },
      'application/json; charset=utf-8',
      error.status || 500,
    );
  }
});
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? '端口已占用，请先关闭原来的到位工作台。' : err.message);
  process.exitCode = 1;
});
server.listen(port, lan ? '0.0.0.0' : local, () => {
  console.log(
    '到位 · 现场验收  ' +
      bases()[0] +
      '   AI: ' +
      (mode() === 'off' ? '已关闭' : '本机色差 / 标题辅助核对'),
  );
  console.log('数据保存在 ' + dir + '，按 Ctrl+C 结束本次服务。');
  if (process.argv.includes('--open') && process.platform === 'win32')
    spawn('rundll32.exe', ['url.dll,FileProtocolHandler', bases()[0]], {
      env: Object.fromEntries(
        Object.entries(process.env).filter(([name]) =>
          /^(SystemRoot|WINDIR|LOCALAPPDATA|APPDATA|USERPROFILE|ProgramFiles|ProgramData|TEMP|TMP|PATH|COMSPEC)$/i.test(
            name,
          ),
        ),
      ),
      windowsHide: true,
      stdio: 'ignore',
    }).unref();
});
for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, () => {
    shutdown();
    server.close();
    db.close();
    process.exit(0);
  });
