/**
 * 打包脚本（Rollup，纯 JavaScript，进程内完成）。
 *
 * 为什么不用 Vite / esbuild：当前沙箱禁止子进程管道通信（spawn EPERM），
 * esbuild 的服务模式必须通过管道和父进程通信，因此这里改用 Rollup +
 * typescript.transpileModule，整条链路都在同一个 Node 进程内跑。
 * 样式不经过打包器：直接复制 src/styles.css → dist/app.css（index.html 已引用）。
 */
import { rollup } from 'rollup';
import nodeResolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import ts from 'typescript';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

function tsPlugin() {
  return {
    name: 'dsh-ts',
    transform(code, id) {
      if (!/\.(ts|tsx)$/.test(id) || id.includes('node_modules')) return null;
      const out = ts.transpileModule(code, {
        fileName: id,
        reportDiagnostics: false,
        compilerOptions: {
          target: ts.ScriptTarget.ES2020,
          module: ts.ModuleKind.ESNext,
          jsx: ts.JsxEmit.ReactJSX,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          isolatedModules: true,
          sourceMap: false,
          inlineSourceMap: false,
        },
      });
      return { code: out.outputText, map: null };
    },
  };
}

const cssIgnorePlugin = {
  name: 'dsh-css-ignore',
  resolveId(id, importer) {
    if (id.endsWith('.css')) {
      return path.resolve(importer ? path.dirname(importer) : root, id);
    }
    return null;
  },
  load(id) {
    if (id.endsWith('.css')) {
      // 样式单独复制到 dist/app.css，这里只需让打包器忽略这条 import
      return 'export default "";';
    }
    return null;
  },
};

export async function buildApp({ minify = true } = {}) {
  const started = Date.now();
  fs.mkdirSync(dist, { recursive: true });

  const bundle = await rollup({
    input: path.join(root, 'src', 'main.tsx'),
    treeshake: true,
    onwarn(warning, warn) {
      if (['CIRCULAR_DEPENDENCY', 'THIS_IS_UNDEFINED', 'MODULE_LEVEL_DIRECTIVE', 'SOURCEMAP_BROKEN'].includes(warning.code)) return;
      warn(warning);
    },
    plugins: [
      tsPlugin(),
      cssIgnorePlugin,
      nodeResolve({
        extensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'],
        browser: true,
        preferBuiltins: false,
        exportConditions: minify ? ['browser', 'production', 'module', 'import', 'default'] : ['browser', 'module', 'import', 'default'],
      }),
      commonjs({ include: /node_modules/, transformMixedEsModules: true }),
      replace({
        preventAssignment: true,
        delimiters: ['\\b', '\\b'],
        values: {
          'process.env.NODE_ENV': JSON.stringify(minify ? 'production' : 'development'),
        },
      }),
    ],
  });

  const { output } = await bundle.generate({
    format: 'esm',
    inlineDynamicImports: true,
    generatedCode: 'es2015',
    compact: minify,
  });
  await bundle.close();

  let js = '';
  for (const chunk of output) {
    if (chunk.type === 'chunk') js += chunk.code;
    else if (chunk.fileName.endsWith('.css')) fs.writeFileSync(path.join(dist, 'app.css'), chunk.source);
  }
  fs.writeFileSync(path.join(dist, 'app.js'), js);

  const css = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
  fs.writeFileSync(path.join(dist, 'app.css'), css);

  // 静态素材（角色插画、hero、favicon）从 public/ 复制到 dist/，
  // 因为生产环境只静态托管 dist 目录。
  const publicDir = path.join(root, 'public');
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, dist, { recursive: true, force: true });
  }

  // A release must carry every approved recording at its public URL.
  const manifestPath = 'assets/audio/manifest.json';
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, manifestPath), 'utf8'));
  for (const group of [manifest.bgm, manifest.voice, manifest.sfx]) {
    for (const entry of Object.values(group)) {
      if (entry.status !== 'approved') continue;
      const source = path.join(publicDir, entry.file);
      const built = path.join(dist, entry.file);
      if (!fs.existsSync(source) || createHash('sha256').update(fs.readFileSync(built)).digest('hex') !== entry.sha256) {
        throw new Error('Missing or mismatched release audio: ' + entry.file);
      }
    }
  }

  const files = [
    { file: 'app.js', kb: Math.round((js.length / 102.4) / 10) },
    { file: 'app.css', kb: Math.round((css.length / 102.4) / 10) },
  ];
  return { files, ms: Date.now() - started };
}

export async function watchApp(onRebuild) {
  let timer = null;
  let building = false;
  const run = async () => {
    if (building) return;
    building = true;
    try {
      onRebuild(null, await buildApp({ minify: false }));
    } catch (err) {
      onRebuild(err);
    } finally {
      building = false;
    }
  };
  const watcher = fs.watch(path.join(root, 'src'), { recursive: true }, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 150);
  });
  return { run, close: () => watcher.close() };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  buildApp({ minify: !process.argv.includes('--no-minify') })
    .then((r) => {
      console.log(`[build] ok in ${r.ms}ms → ${r.files.map((f) => `${f.file} ${f.kb}KB`).join(', ')}`);
    })
    .catch((err) => {
      console.error('[build] failed');
      console.error(err.message);
      process.exit(1);
    });
}
