import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { buildFingerprint, buildIsCurrent, invalidateBuildStamp, projectRoot, writeBuildStamp } from './build-cache.mjs';

const main = buildFingerprint('main');
const renderer = buildFingerprint('renderer');
const mainReady = buildIsCurrent('main', main);
const rendererReady = buildIsCurrent('renderer', renderer);

if (process.argv.includes('--check')) {
  console.log(mainReady && rendererReady ? '现有构建可直接启动。' :
    '需要构建：' + [!mainReady && '主进程', !rendererReady && '界面'].filter(Boolean).join('、'));
  process.exit(mainReady && rendererReady ? 0 : 1);
}

function run(script, args = []) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: projectRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const rebuild = process.argv.includes('--rebuild');
const require = createRequire(import.meta.url);
if (!mainReady || rebuild) {
  console.log('正在构建小新主进程…');
  invalidateBuildStamp('main');
  run('esbuild.config.mjs');
}
if (!rendererReady || rebuild) {
  console.log('正在构建小新界面…');
  invalidateBuildStamp('renderer');
  run(join(dirname(require.resolve('vite/package.json')), 'bin/vite.js'), ['build']);
  writeBuildStamp('renderer', renderer);
}
if (mainReady && rendererReady && !rebuild) console.log('源码未变，直接启动小新。');
if (!process.argv.includes('--build-only')) run('scripts/launch.mjs');
