import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { networkInterfaces } from 'node:os';
import { createServer } from 'node:net';
import { spawnSync } from 'node:child_process';
const dir = resolve(import.meta.dirname, '..');
const port = Number(process.env.DAOWEI_PORT || 8728);
const pass = (test, name) => {
  console.log((test ? '[通过] ' : '[检查] ') + name);
  if (!test) process.exitCode = 1;
};
pass(Number(process.versions.node.split('.')[0]) >= 26, '运行库 ' + process.version + '（建议使用随包 Node 26）');
const files = ['dist/index.html','daowei-server/server.mjs','daowei-server/qr.cjs','daowei-server/vision.mjs'];
if (existsSync(resolve(dir,files[0]))) {
  for (const m of readFileSync(resolve(dir,files[0]),'utf8').matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) files.push('dist/'+m[1]);
}
pass(files.length > 4 && files.every(f => existsSync(resolve(dir,f))), '服务及网页入口文件完整');
if (Number.isInteger(port) && port > 0 && port < 65536) {
  const free = await new Promise(done => {
    const server = createServer(socket => socket.destroy());
    server.once('error', () => done(false));
    server.listen(port, '0.0.0.0', () => server.close(() => done(true)));
  });
  pass(free, '端口 '+port+' 可用（请先关闭已启动的到位）');
} else pass(false, '请设置有效的 DAOWEI_PORT');
const ips = Object.values(networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal &&
 /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address));
pass(ips.length > 0, '内网地址：'+(ips.map(a => a.address).join(' / ') || '请先接入可信 Wi-Fi'));
const ocr = spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`
  $ErrorActionPreference='Stop'
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
  [void][Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
  $lang=[Windows.Globalization.Language]::new('zh-Hans-CN')
  if (![Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)) {exit 1}
`],{windowsHide:true,stdio:'ignore',timeout:10000});
pass(ocr.status === 0, 'Windows 简体中文 OCR 就绪（缺失时请人工核对标题）');
console.log('本检查不访问云端或项目数据。请另用实体手机扫码、拍照并核对送达。');
