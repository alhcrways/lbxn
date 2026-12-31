import type { SpeakingRecommendation, SpeakingTimer } from '../shared/speakingPractice';
import { HERO_PANEL_CSS } from './heroTheme';

export function speakingPracticeHtml(recommendation: SpeakingRecommendation, key: string, timer?: SpeakingTimer) {
  const serialize = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>英语口语练习</title><style>${HERO_PANEL_CSS}
  .body{background:#fffdf3;padding:11px 14px;flex:1;min-height:0;overflow:auto;border:1px solid #947253;border-radius:10px}
  h1{font-size:17px;margin:0 0 3px}.meta{font-size:11px;margin:0;color:#6e5c4a}.steps{padding-left:20px;margin:10px 0 0}.steps li+li{margin-top:7px}
  .buttons{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}.buttons button{padding:4px 8px}.status{min-height:16px;margin:6px 0 0;font-size:11px}
  .timer{display:flex;align-items:center;gap:8px;margin:10px 0 5px;padding:7px 9px;background:#ecf5e4;border-radius:7px;border:1px solid #947253}
  .timer output{font:600 18px/1.2 Consolas,monospace}.timer span{flex:1;font-size:12px}.timer button{padding:4px 8px}
  fieldset{border:0;margin:8px 0 0;padding:0;min-width:0}legend{font-weight:700;padding:0;margin-bottom:4px}
  .feedback{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px}.feedback label{display:flex;align-items:center;gap:2px;cursor:pointer}
  #other-title{display:block;width:100%;margin-top:5px;padding:5px 7px;border:1px solid #947253;border-radius:5px;color:inherit}[hidden]{display:none!important}
  </style><body><section class="panel"><header class="heading">英语口语练习<button class="close" id="close" aria-label="关闭">×</button></header>
  <div class="body"><h1 id="material-title">在线口语素材</h1><p class="meta" id="material-meta" role="status"></p>
  <ol class="steps" id="steps" hidden></ol>
  <div class="timer"><output id="clock" aria-label="已计时时长">00:00</output><span>练习计时（可选）</span>
  <button class="secondary" id="timer" type="button">开始计时</button></div>
  <fieldset><legend>这次用了哪份材料？</legend><div class="feedback">
  <label id="recommended" hidden><input type="radio" name="used" value="recommended">这份推荐</label>
  <label><input type="radio" name="used" value="other">其他材料</label>
  <label><input type="radio" name="used" value="" checked>暂不填写</label></div>
  <input id="other-title" maxlength="120" placeholder="材料名称（可选）" aria-label="其他材料名称" hidden></fieldset></div>
  <div class="buttons"><button class="primary" data-action="source" hidden>打开课程</button>
  <button class="secondary" data-action="retry" hidden>重新搜索</button>
  <button class="secondary" data-action="save" hidden>收藏</button><button class="secondary" data-action="hard" hidden>太难了</button>
  <button class="primary" data-action="complete">完成练习</button></div><p id="status" class="status" role="status"></p></section>
  <script>const {ipcRenderer}=require('electron');const key=${serialize(key)};
  const status=document.getElementById('status');
  const clock=document.getElementById('clock'), timerButton=document.getElementById('timer'), otherTitle=document.getElementById('other-title');
  const used=()=>document.querySelector('input[name="used"]:checked').value;
  let timer=${serialize(timer ?? null)}, busy=false;
  const sources=document.querySelector('[data-action="source"]'), retry=document.querySelector('[data-action="retry"]');
  const save=document.querySelector('[data-action="save"]'), hard=document.querySelector('[data-action="hard"]');
  const recommended=document.getElementById('recommended'), steps=document.getElementById('steps');
  const title=document.getElementById('material-title'), meta=document.getElementById('material-meta');
  function showRecommendation({material,sourceLabel,isVideo,searching,saved}){
    title.textContent=material?.title||'在线口语素材';
    meta.textContent=material ? sourceLabel+' · 练习计划 '+material.minutes+' 分钟'+(material.durationSeconds?' · 视频 '+Math.floor(material.durationSeconds/60)+'分'+material.durationSeconds%60+'秒':'')
      : searching?'正在网上搜索合适的材料…':'暂未找到合适的在线素材，可以重新搜索。';
    steps.hidden=!material;
    steps.replaceChildren(...(material?.steps||[]).map(text=>{const item=document.createElement('li');item.textContent=text;return item;}));
    sources.hidden=save.hidden=hard.hidden=recommended.hidden=!material;
    sources.textContent=isVideo?'打开视频':'打开课程';
    retry.hidden=!!material;
    retry.disabled=searching;
    save.disabled=saved;
    save.textContent=saved?'已收藏':'收藏';
    if(!material&&used()==='recommended')document.querySelector('input[name="used"][value=""]').checked=true;
  }
  showRecommendation(${serialize(recommendation)});
  ipcRenderer.on('speaking-practice:recommendation',(_event,next)=>showRecommendation(next));
  function showTimer(){
    const elapsed=(timer?.elapsedMs||0)+(timer?.startedAt===undefined?0:Math.max(0,Date.now()-timer.startedAt));
    const seconds=Math.floor(elapsed/1000);
    clock.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    timerButton.textContent=timer?.startedAt!==undefined?'暂停计时':timer?'继续计时':'开始计时';
  }
  showTimer();setInterval(showTimer,250);
  document.querySelectorAll('input[name="used"]').forEach(option=>option.onchange=()=>{otherTitle.hidden=used()!=='other';});
  document.getElementById('close').onclick=()=>window.close();
  async function act(button,action){
    if(busy)return;busy=true;button.disabled=true;
    let result;try{result=await ipcRenderer.invoke('pet:speaking-practice',key,action,
      action==='complete'?{used:used(),otherTitle:otherTitle.value}:undefined)}catch{}
    status.textContent=result?.response||result?.error||'操作失败，请重试。';
    if(result?.ok&&(action==='start-timer'||action==='pause-timer')){timer=result.timer;showTimer();status.textContent='';}
    if(result?.ok&&action==='save')button.textContent='已收藏';
    else if(result?.ok&&action==='complete')window.close();
    else button.disabled=false;
    busy=false;
  }
  timerButton.onclick=()=>act(timerButton,timer?.startedAt===undefined?'start-timer':'pause-timer');
  document.querySelectorAll('[data-action]').forEach(button=>button.onclick=()=>act(button,button.dataset.action));
  </script></body></html>`;
}
