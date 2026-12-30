import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const read = (p) => readFile(p, 'utf8');
const opts = {
  bundle: true,
  minify: true,
  legalComments: 'none',
  charset: 'utf8',
  write: false,
  target: ['chrome108', 'firefox110', 'safari16'],
  logLevel: 'warning',
};
const worker = await build({ ...opts, entryPoints: ['src/worker.js'] });
const [bundle, style, template, license] = await Promise.all([
  build({
    ...opts,
    entryPoints: ['src/app.js'],
    loader: { '.glsl': 'text' },
    plugins: [
      {
        name: 'inline-worker',
        setup(api) {
          api.onResolve({ filter: /^virtual:worker$/ }, () => ({ path: 'inline', namespace: 'blob' }));
          api.onLoad({ filter: /.*/, namespace: 'blob' }, () => ({
            contents: worker.outputFiles[0].text,
            loader: 'text',
          }));
        },
      },
    ],
  }),
  build({
    ...opts,
    stdin: {
      contents: '@import "./src/style.css";@import "./src/layout.css";@import "./src/analysis.css";',
      loader: 'css',
      resolveDir: process.cwd(),
    },
  }),
  read('src/template.html'),
  read('node_modules/three/LICENSE'),
]);
const source = bundle.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script');
const html = template
  .replace('/*APP_CSS*/', () => style.outputFiles[0].text)
  .replace('/*APP_JS*/', () => source)
  .replace('</body>', () => '<!-- Three.js\n' + license + ' -->\n</body>');
await writeFile('星壤.html', html);
await writeFile('THIRD_PARTY.txt', 'Three.js 0.187.0\n' + license);
console.log(
  '星壤.html  ' +
    (Buffer.byteLength(html) / 1024).toFixed(1) +
    ' KiB • inline shaders, worker, graphics and styles'
);
