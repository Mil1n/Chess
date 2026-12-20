import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

await mkdir('dist', { recursive: true });
const files = {
  'index.html': 'index.html',
  'knight.svg': 'assets/knight.svg',
  'vector.svg': 'assets/vector.svg',
  'daily.svg': 'assets/daily.svg',
  'stockfish-license.txt': 'node_modules/stockfish/Copying.txt',
  'manrope-license.txt': 'node_modules/@fontsource-variable/manrope/LICENSE',
  'chess-license.txt': 'node_modules/chess.js/LICENSE',
  'lucide-license.txt': 'node_modules/lucide/LICENSE',
};
for (const ext of ['js', 'wasm']) {
  const name = 'stockfish-19-lite-single.' + ext;
  files[name] = 'node_modules/stockfish/bin/' + name;
}
for (const [to, from] of Object.entries(files)) await copyFile(from, 'dist/' + to);
const bundle = await build({
  entryPoints: ['src/main.js'],
  outdir: 'dist',
  bundle: true,
  metafile: true,
  minify: true,
  loader: { '.woff2': 'file' },
  legalComments: 'inline',
  target: 'es2022',
});
const urls = [
  '/',
  ...Object.keys(files).map((n) => '/' + n),
  ...Object.keys(bundle.metafile.outputs).map((n) => n.slice(4)),
];
const sw = await readFile('src/sw.js', 'utf8');
const hash = createHash('sha256').update(sw);
for (const url of urls.slice(1)) hash.update(await readFile('dist' + url));
await writeFile(
  'dist/sw.js',
  'const cacheName="prime-' +
    hash.digest('hex').slice(0, 16) +
    '", assets=' +
    JSON.stringify(urls) +
    ';\n' +
    sw,
);
