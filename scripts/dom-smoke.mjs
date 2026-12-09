// 前端冒烟测试：用 jsdom 真跑打包产物 dist/app.js，确认首页能挂载、无运行时异常。
// 沙箱禁止子进程管道，所以不能开真实浏览器，这里用 jsdom 做结构级验证。
// 运行：node scripts/dom-smoke.mjs
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = path.join(root, 'dist', 'app.js');
if (!fs.existsSync(bundle)) {
  console.error('缺少 dist/app.js，请先执行 npm run build');
  process.exit(1);
}

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (err) => errors.push(String(err.message || err)));
virtualConsole.on('error', (...args) => errors.push(args.join(' ')));

const dom = new JSDOM(
  `<!doctype html><html lang="zh-CN"><head><title>暗夜狼人</title></head><body><div id="root"></div></body></html>`,
  { url: 'http://127.0.0.1:8790/', pretendToBeVisual: true, virtualConsole },
);

const { window } = dom;
const copy = [
  'window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
  'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLAnchorElement', 'Node', 'Element',
  'Event', 'CustomEvent', 'MouseEvent', 'KeyboardEvent', 'FocusEvent', 'MutationObserver',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'DOMRect', 'SVGElement',
];
for (const key of copy) {
  if (window[key] === undefined) continue;
  const value = typeof window[key] === 'function' ? window[key].bind(window) : window[key];
  try {
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  } catch {
    // 某些属性在 Node 里是只读的（如 navigator），跳过即可
  }
}
// React 19 在 jsdom 里需要显式标记为浏览器环境
globalThis.IS_REACT_ACT_ENVIRONMENT = false;
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.matchMedia = window.matchMedia;
window.scrollTo = () => {};
globalThis.scrollTo = window.scrollTo;

await import(pathToFileURL(bundle).href);
await new Promise((resolve) => setTimeout(resolve, 500));

const rootEl = window.document.getElementById('root');
const html = rootEl?.innerHTML ?? '';
const text = rootEl?.textContent ?? '';

const checks = [
  ['首页渲染出内容', html.length > 500],
  ['包含品牌名「暗夜狼人」', text.includes('暗夜狼人')],
  ['包含创建房间入口', text.includes('创建房间')],
  ['包含加入房间入口', text.includes('加入房间')],
  ['渲染出至少 6 个可交互入口', window.document.querySelectorAll('button, a').length >= 6],
];

let failed = 0;
for (const [name, ok] of checks) {
  if (ok) console.log(`  ok  ${name}`);
  else {
    failed += 1;
    console.log(`FAIL  ${name}`);
  }
}
const realErrors = errors.filter((e) => !e.includes('Not implemented'));
if (realErrors.length) {
  failed += 1;
  console.log(`FAIL  运行时错误 ${errors.length} 条`);
  for (const e of realErrors.slice(0, 8)) console.log('   -', e);
}
console.log(`\n摘要：root ${html.length} 字符，${window.document.querySelectorAll('button').length} 个按钮，${errors.length} 条运行时错误`);
process.exit(failed ? 1 : 0);
