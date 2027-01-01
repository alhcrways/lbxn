import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { build } from 'esbuild';
async function load(file) {
  const r=await build({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false,external:['electron']});
  const mod={exports:{}}; new Function('module','exports','require',r.outputFiles[0].text)(mod,mod.exports,(await import('node:module')).createRequire(import.meta.url)); return mod.exports;
}
const menu=await load('src/main/menuView.ts');
const html=menu.controlMenuHtml();
for(const label of ['春日部控制台','知识仓库','截图问答','便利贴','聊天设置','护眼走动提醒','鼠标穿透']) assert.ok(html.includes(label),label);
new vm.Script(menu.controlMenuScript());
const quick=await load('src/main/quickChatView.ts');
const bar=quick.quickChatHtml();
for(const label of ['聊天','聊天记录','截图问答','开始计时']) assert.ok(bar.includes(label),label);
const start=bar.indexOf('<script>'), end=bar.lastIndexOf('</script>'); assert.ok(start>=0 && end>start); new vm.Script(bar.slice(start+8,end));
const layout=await load('src/main/quickChatLayout.ts');
const pet={x:700,y:400,width:170,height:204},area={x:0,y:0,width:1200,height:800};
const dot=layout.quickChatLayout(pet,area,false,0,{x:0,y:0});
const expanded=layout.quickChatLayout(pet,area,false,0,{x:0,y:0},true);
assert.ok(dot.toolbarDot); assert.ok(expanded.toolbar.width>dot.toolbar.width);
if(process.argv.includes('--packaged')) {
  const {version}=JSON.parse(fs.readFileSync('package.json','utf8'));
  for(const name of ['Setup','Portable']) assert.ok(fs.statSync('release/Shinchan-Pet-'+version+'-'+name+'.exe').size>1000000);
}
console.log('Release UI and artifacts verified.');
