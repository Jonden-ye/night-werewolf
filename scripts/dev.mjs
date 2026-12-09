/**
 * 开发启动器：先打包一次，再在同一进程里拉起 HTTP 服务，并监听 src 变化自动重新打包。
 * 单进程的原因同上：沙箱不允许子进程管道，所以不用 concurrently。
 */
import { buildApp, watchApp } from './build.mjs';

const first = await buildApp({ minify: false });
console.log(`[dev] 前端已打包（${first.ms}ms）：${first.files.map((f) => f.file).join(', ')}`);

const { close } = await watchApp((err, result) => {
  if (err) {
    console.error('[dev] 重新打包失败：');
    console.error(err.message);
    return;
  }
  console.log(`[dev] 已重新打包（${result.ms}ms），刷新页面即可`);
});

process.on('SIGINT', () => {
  close();
  process.exit(0);
});

const { start } = await import('../server/index.js');
start();
