import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const common = [
  'src/shared', 'package.json', 'package-lock.json', 'tsconfig.json',
  'scripts/build-cache.mjs', 'assets/shiro-scrollbars.css', 'assets/note-decor',
];
const require = createRequire(import.meta.url);
const electronDist = join(dirname(require.resolve('electron/package.json')), 'dist');
const inputs = {
  main: [...common, 'src/main', 'src/social', 'src/social-ui', 'esbuild.config.mjs', 'assets/icon.png',
    ...['resources.pak', 'chrome_100_percent.pak', 'chrome_200_percent.pak'].map(file => join(electronDist, file))],
  renderer: [...common, 'src/renderer', 'vite.config.mts'],
};
const stamps = { main: 'dist-electron/.start-build.json', renderer: 'dist/.start-build.json' };
const outputs = {
  main: ['dist-electron/main.cjs', 'dist-electron/preload.cjs', 'dist-electron/quick-chat-preload.cjs',
    'dist-electron/social-preload.cjs', 'assets/note-window.html', 'assets/social-window.html',
    'assets/knowledge-window.html', 'assets/knowledge-topic-window.html', 'assets/quick-chat-window.html',
    'assets/social-ui.js', 'assets/runtime-backup/resources.pak.bin'],
  renderer: ['dist/index.html', 'dist/character/default/idle.png'],
};

// Share metadata for common inputs when checking both builds in one launch.
const metadata = new Map();
function inputMetadata(path) {
  if (metadata.has(path)) return metadata.get(path);
  const records = [];
  function visit(absolute, info) {
    if (info.isDirectory()) {
      const entries = readdirSync(absolute, { withFileTypes: true });
      entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      for (const entry of entries) {
        const child = join(absolute, entry.name);
        if (entry.isDirectory()) visit(child, entry);
        else visit(child, statSync(child));
      }
    } else if (info.isFile()) {
      records.push(relative(projectRoot, absolute) + '\0' + info.size + '\0' + info.mtimeMs + '\n');
    }
  }
  const absolute = resolve(projectRoot, path);
  const info = statSync(absolute, { throwIfNoEntry: false });
  if (info) visit(absolute, info);
  else records.push('missing:' + path + '\n');
  const result = records.join('');
  metadata.set(path, result);
  return result;
}

export function buildFingerprint(target) {
  const hash = createHash('sha256');
  for (const path of inputs[target]) hash.update(inputMetadata(path));
  return hash.digest('hex');
}

export function buildIsCurrent(target, fingerprint = buildFingerprint(target)) {
  if (!outputs[target].every(path => existsSync(resolve(projectRoot, path)))) return false;
  try {
    const stamp = JSON.parse(readFileSync(resolve(projectRoot, stamps[target]), 'utf8'));
    return stamp.fingerprint === fingerprint;
  } catch { return false; }
}

export function writeBuildStamp(target, fingerprint) {
  writeFileSync(resolve(projectRoot, stamps[target]), JSON.stringify({ fingerprint }));
}

export function invalidateBuildStamp(target) {
  rmSync(resolve(projectRoot, stamps[target]), { force: true });
}
