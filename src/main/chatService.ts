import { getData, appendChatMessage } from './store';
import { openNoteEditor, openKnowledgeRepository } from './knowledgeRepository';
import { readLlmConfig } from './credentialStore';
import { streamChat, buildChatMessages } from './llm';
import { SHINCHAN_PERSONA } from '../shared/persona';
import { sendChatWindowEvent } from './chatWindow';
import { sseBroadcast } from './mobileServer';
import { handleSpeakingChat, handleReminderTurn, parseReminderTurn, completeReminderFromChat } from './reminderDomain';
import { parseSimpleWeatherRequest, getWeather, formatWeather } from './weather';
import type { ChatMessage } from '../shared/types';
let busy=false;
export async function runChatTurn(message:string):Promise<{ok:boolean;response?:string;error?:string}> {
  if(busy) return {ok:false,error:'BUSY'};
  if(!message?.trim()) return {ok:false,error:'EMPTY'};
  busy=true; sendChatWindowEvent('chat-status',true);
  const done=(response:string)=>{appendChatMessage({role:'assistant',content:response});sendChatWindowEvent('chat-done',response);sseBroadcast('done',{text:response});return {ok:true,response};};
  try {
    const history=getData('chat') as ChatMessage[];
    appendChatMessage({role:'user',content:message});
    if (message.trim()==='/便利贴') { openNoteEditor(); return done('已打开便利贴。'); }
    if (message.trim()==='/知识仓库') { openKnowledgeRepository(); return done('已打开知识仓库。'); }
    const speaking=await handleSpeakingChat(message); if(speaking!==null) return done(speaking);
    const completion=completeReminderFromChat(message); if(completion && 'response' in completion) return done(completion.response);
    const reminder=handleReminderTurn(message,parseReminderTurn(message)); if(reminder && 'response' in reminder) return done(reminder.response);
    const weather=parseSimpleWeatherRequest(message); if(weather) {try {return done(formatWeather(await getWeather(weather.location,weather.dayOffset)));} catch {return done('暂时无法查询天气，请稍后重试。');}}
    const config=readLlmConfig(); if(!config.apiKey) return {ok:false,error:'NO_API_KEY'};
    let response='',error='';
    await streamChat(config,buildChatMessages(SHINCHAN_PERSONA,history,message),delta=>{sendChatWindowEvent('chat-chunk',delta);sseBroadcast('chunk',{delta});},text=>{response=text;},failure=>{error=failure.message;});
    return response?done(response):{ok:false,error:error||'模型未返回内容'};
  } catch(error) {return {ok:false,error:error instanceof Error?error.message:String(error)};}
  finally {busy=false;sendChatWindowEvent('chat-status',false);}
}
