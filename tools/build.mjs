import { build } from 'esbuild'
import { cp, mkdir, rm, copyFile } from 'node:fs/promises'
await rm('dist', { recursive: true, force: true })
await mkdir('dist/site', { recursive: true })
await cp('public', 'dist/site', { recursive: true })
await copyFile('node_modules/three/LICENSE', 'dist/site/three-license.txt')
await build({
  entryPoints: ['server/worker.js'],
  bundle: true,
  format: 'esm',
  external: ['cloudflare:workers'],
  outfile: 'dist/worker.js',
  target: 'es2022'
})
await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  legalComments: 'inline',
  outfile: 'dist/site/game.js',
  target: 'es2022'
})
