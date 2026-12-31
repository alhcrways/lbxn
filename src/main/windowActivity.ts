import type { ForegroundWindow } from './foregroundWindow';
import type { WindowActivity } from '../shared/windowActivity';

// Match applications first. A code file called “YouTube.ts” in an IDE should
// stay a coding activity; a folder called “腾讯文档” should stay the desktop.
const CODE_APPS = /^(?:code(?: - insiders|-insiders)?|cursor|windsurf|trae|codex|devenv|idea(?:64)?|pycharm(?:64)?|webstorm(?:64)?|clion(?:64)?|rider(?:64)?|goland(?:64)?|datagrip(?:64)?|studio(?:64)?|sublime_text|notepad\+\+|zed|windowsterminal|powershell|pwsh|cmd)$/i;
const DOCUMENT_APPS = /^(?:winword|excel|powerpnt|onenote|wps|wpp|et|wpsoffice|acrord32|acrobat|foxitpdfreader|foxitreader|sumatrapdf|typora|obsidian|notion|notepad|soffice(?:\.bin)?|swriter|scalc|simpress)$/i;
const VIDEO_APPS = /^(?:vlc|mpv|potplayer(?:64)?|mpc-hc(?:64)?|mpc-be(?:64)?|wmplayer|video\.?ui|microsoft\.media\.player|qqlive|iqiyi|youku|bilibili)$/i;
const BROWSERS = /^(?:chrome|msedge|firefox|brave|opera|vivaldi|arc|360chrome|360se|qqbrowser)$/i;
const VIDEO_TITLES = /(?:哔哩哔哩|bilibili|youtube|优酷|爱奇艺|腾讯视频|芒果TV|netflix|twitch|西瓜视频|抖音|douyin|秀看影视|showkan(?:\.com)?|\.(?:mp4|mkv|webm|mov|avi|flv|m4v)(?:\s|$|[-—|]))/i;
const CODE_TITLES = /(?:github|gitlab|stack\s*overflow|codepen|codesandbox|replit|vscode\.dev|github\.dev|visual studio code)/i;
const DOCUMENT_TITLES = /(?:腾讯文档|金山文档|飞书(?:云)?文档|石墨文档|语雀|google\s+(?:docs|sheets|slides)|docs\.google|(?:^|\s|[-—|])(?:word|excel|powerpoint)\s+(?:online|for the web)|\.(?:pdf|docx?|xlsx?|pptx?|odt|ods|odp)(?:\s|$|[-—|]))/i;

/** Browser categories use only visible title hints; they do not inspect pages. */
export function classifyWindow(window: ForegroundWindow | null): WindowActivity {
  if (!window) return 'default';
  const name = window.processName.replace(/\.exe$/i, '').trim();
  if (CODE_APPS.test(name)) return 'coding';
  if (DOCUMENT_APPS.test(name)) return 'document';
  if (VIDEO_APPS.test(name)) return 'video';
  if (BROWSERS.test(name)) {
    if (VIDEO_TITLES.test(window.title)) return 'video';
    if (CODE_TITLES.test(window.title)) return 'coding';
    if (DOCUMENT_TITLES.test(window.title)) return 'document';
    // 普通网页没有可靠的“阅读”标记。视频和代码站点已优先排除后，
    // 浏览器中的其他页面按阅读处理，避免文章/教程页面退回日常待机。
    return 'document';
  }
  return 'default';
}

/** Two consecutive samples avoid flicker during Alt+Tab and window transitions. */
export class WindowActivityTracker {
  activity: WindowActivity = 'default';
  private candidate: WindowActivity = 'default';
  private count = 0;

  constructor(private readonly ownProcessId: number) {}

  observe(window: ForegroundWindow | null): WindowActivity {
    // All pet windows share the main-process PID. Opening chat/menu/notes keeps
    // the external app's last activity without counting an interrupted sample.
    if (window?.processId === this.ownProcessId) {
      this.count = 0;
      return this.activity;
    }
    const next = classifyWindow(window);
    if (next !== this.candidate) { this.candidate = next; this.count = 0; }
    if (++this.count >= 2) this.activity = next;
    return this.activity;
  }

  reset() { this.activity = 'default'; this.candidate = 'default'; this.count = 0; }
}
