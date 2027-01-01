import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { buildFingerprint, writeBuildStamp } from './scripts/build-cache.mjs';

const mainFingerprint = buildFingerprint('main');
const require = createRequire(import.meta.url);
const electronDist = join(dirname(require.resolve('electron/package.json')), 'dist');

const shiroScrollbarCss = readFileSync('assets/shiro-scrollbars.css', 'utf8');
const withShiroScrollbars = html => html.replace('<style>', () => `<style>\n${shiroScrollbarCss}\n`);

// Portable builds run from a temporary directory. Some Windows cleanup tools can
// remove Chromium's root .pak files while Electron is still alive. Keep compact
// copies inside app.asar so the main process can restore them before opening a
// new renderer window.
const runtimeBackupDir = resolve('assets/runtime-backup');
mkdirSync(runtimeBackupDir, { recursive: true });
for (const file of ['resources.pak', 'chrome_100_percent.pak', 'chrome_200_percent.pak']) {
  const source = join(electronDist, file);
  const destination = resolve(runtimeBackupDir, file + '.bin');
  if (!existsSync(destination) || statSync(source).size !== statSync(destination).size ||
      !readFileSync(source).equals(readFileSync(destination))) copyFileSync(source, destination);
}

// Generate one local shell; note contents/images arrive through IPC, not a data URL.
const noteView = await build({
  entryPoints: ['src/main/noteView.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
});
const noteModule = { exports: {} };
new Function('module', 'exports', noteView.outputFiles[0].text)(noteModule, noteModule.exports);
writeFileSync('assets/note-window.html', withShiroScrollbars(noteModule.exports.noteHtml({
  id: '', content: '', color: 'yellow', pinned: false, createdAt: 0, updatedAt: 0,
})), 'utf8');

// Keep saved articles and embedded images out of navigation URLs. Both shells
// obtain the full page from knowledge:initial after the local document loads.
const knowledgeView = await build({
  entryPoints: ['src/main/knowledgeView.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
});
const knowledgeModule = { exports: {} };
new Function('module', 'exports', knowledgeView.outputFiles[0].text)(knowledgeModule, knowledgeModule.exports);
const emptyKnowledge = { id: '', title: '', content: '', color: 'yellow', pinned: false, createdAt: 0, updatedAt: 0 };
writeFileSync('assets/knowledge-window.html', withShiroScrollbars(knowledgeModule.exports.knowledgeHtml(emptyKnowledge)), 'utf8');
writeFileSync('assets/knowledge-topic-window.html', withShiroScrollbars(knowledgeModule.exports.knowledgeHtml({
  ...emptyKnowledge, topicSourceIds: [],
})), 'utf8');

const quickChatView = await build({
  entryPoints: ['src/main/quickChatView.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
});
const quickChatModule = { exports: {} };
new Function('module', 'exports', quickChatView.outputFiles[0].text)(quickChatModule, quickChatModule.exports);
const chatScrollbarCss = shiroScrollbarCss.replace(/url\("\.\/(note-decor\/shiro-[a-z-]+\.png)"\)/g,
  (_source, file) => 'url("data:image/png;base64,' + readFileSync(resolve('assets', file), 'base64') + '")');
writeFileSync('assets/quick-chat-window.html', quickChatModule.exports
  .quickChatHtml(readFileSync('assets/icon.png', 'base64'))
  .replace('<style>', () => '<style>\n' + chatScrollbarCss + '\n'), 'utf8');

const socialView = await build({ entryPoints: ['src/main/socialView.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
const socialModule = { exports: {} };
new Function('module', 'exports', socialView.outputFiles[0].text)(socialModule, socialModule.exports);
writeFileSync('assets/social-window.html', withShiroScrollbars(socialModule.exports.socialWindowHtml()), 'utf8');
await build({ entryPoints: ['src/social-ui/main.ts'], bundle: true, platform: 'browser', target: 'chrome130', outfile: 'assets/social-ui.js' });


const shared = {bundle:true, platform:'node', target:'node18', format:'cjs', external:['electron'], sourcemap:false};
for (const [entry, out] of [
  ['main','main'],['preload','preload'],['screenHelpPreload','screen-help-preload'],
  ['screenRegionPreload','screen-region-preload'],['quickChatPreload','quick-chat-preload']
]) await build({...shared,entryPoints:['src/main/'+entry+'.ts'],outfile:'dist-electron/'+out+'.cjs'});
await build({ ...shared, entryPoints: ['src/main/socialPreload.ts'], outfile: 'dist-electron/social-preload.cjs' });
await build({ ...shared, entryPoints: ['src/main/activityLogPreload.ts'], outfile: 'dist-electron/activity-log-preload.cjs' });
writeBuildStamp('main', mainFingerprint);
