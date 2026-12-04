import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const entryFile = path.resolve(root, 'src-tauri', 'sidecar-entry.ts');
const outBackendDir = path.resolve(root, 'src-tauri', 'resources', 'backend');
const outRuntimeDir = path.resolve(root, 'src-tauri', 'resources', 'runtime');
const outFile = path.join(outBackendDir, 'server.cjs');

fs.mkdirSync(outBackendDir, { recursive: true });
fs.mkdirSync(outRuntimeDir, { recursive: true });

await build({
  entryPoints: [entryFile],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: true,
  sourcemap: false,
  external: ['vite'],
  logLevel: 'info',
});

const stats = fs.statSync(outFile);
fs.writeFileSync(
  path.join(outRuntimeDir, 'README-RUNTIME.txt'),
  [
    'Folder ini berisi runtime Node.js portabel (node.exe) untuk Windows x64.',
    'Jalankan scripts/build-windows.ps1 di Windows untuk menyematkan node.exe secara otomatis',
    'sehingga pengguna akhir tidak perlu memasang Node.js secara terpisah.',
  ].join('\r\n'),
  'utf8',
);

const distIndex = path.resolve(root, 'dist', 'index.html');
const distNote = fs.existsSync(distIndex) ? 'dist/index.html READY' : 'dist/ belum dibuat (jalankan vite build)';
console.log(
  `Built standalone desktop sidecar: ${outFile} (${(stats.size / 1024).toFixed(1)} KiB) | Frontend: ${distNote}`,
);
