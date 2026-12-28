// lib/telegram.js 만들기: node build.mjs <출력 파일>
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path';
const req = createRequire('/opt/npm-tools/'), esbuild = req('esbuild'), G = path.resolve('..'), S = path.resolve('stub');
const map = { 'big-integer': G + '/BigInteger.js/BigInteger.js', 'buffer': G + '/buffer/index.js', 'buffer/': G + '/buffer/index.js', 'base64-js': G + '/base64-js/index.js', 'ieee754': G + '/ieee754/index.js', 'async-mutex': G + '/async-mutex/src/index.ts', '@cryptography/aes': G + '/cryptography/packages/aes/src/index.ts', '@cryptography/utils': G + '/cryptography/packages/utils/src/index.ts', 'real-cancellable-promise': G + '/real-cancellable-promise/src/index.ts', 'ts-custom-error': G + '/ts-custom-error/src/custom-error.ts', 'pako': req.resolve('pako'), 'websocket': S + '/ws.js' };
for (const m of ['htmlparser2', 'htmlparser2/lib/Parser', 'node-localstorage', 'socks', 'store2', 'mime', 'net', 'os', 'path', 'fs', 'util', 'crypto']) map[m] = S + '/empty.js';
const plug = { name: 'b', setup(b) {
  // 스키마를 localStorage에 넣어 두는 기능은 끈다 (판이 바뀌면 옛것이 남는다)
  b.onLoad({ filter: /[\\/]tl[\\/]api\.js$/ }, a => { const t = fs.readFileSync(a.path, 'utf8'), n = t.replace('typeof self !== "undefined" && self.localStorage !== undefined', 'false'); if (n === t) throw new Error('api.js가 바뀌었어요'); return { contents: n, loader: 'js' }; });
  b.onResolve({ filter: /.*/ }, a => { if (a.kind === 'entry-point') return; if (map[a.path]) return { path: map[a.path] }; if (a.path.startsWith('.')) { const p = path.resolve(a.resolveDir, a.path) + '-BROWSER.ts'; if (fs.existsSync(p)) return { path: p }; } });
} };
fs.writeFileSync('shim.js', `import { Buffer } from 'buffer'; export { Buffer };`);
const r = await esbuild.build({ entryPoints: ['entry.js'], bundle: true, format: 'iife', platform: 'browser', target: 'chrome100', minify: true, legalComments: 'none', plugins: [plug], inject: ['shim.js'], define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, outfile: process.argv[2], logLevel: 'info', tsconfigRaw: '{"compilerOptions":{"experimentalDecorators":true,"useDefineForClassFields":false}}', metafile: true });
