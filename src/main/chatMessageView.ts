import { HERO_PALETTE } from './heroPalette';

export const CHAT_MESSAGE_CSS = `
  .message{max-width:88%;padding:6px 8px;border:1px solid #94725380;border-radius:9px;background:#fffaf0;white-space:pre-wrap;overflow-wrap:anywhere}
  .message.user{align-self:flex-end;background:${HERO_PALETTE.green}66}
  .message.assistant{align-self:flex-start}
  .message.assistant:has(.message-avatar){position:relative;min-width:42px;padding-bottom:12px;margin-bottom:8px}
  .message-avatar{position:absolute;right:8px;bottom:-0.5px;z-index:1;width:24px;height:24px;transform:translateY(50%);object-fit:contain;pointer-events:none;user-select:none}
  .message-text{font-size:12px;line-height:1.5}
  .message a{color:#345f72;text-underline-offset:2px;-webkit-app-region:no-drag}
  .message.error-text{color:#a85e50}
`;

export function assistantAvatarHtml(base64: string) {
  return base64 ? `<template id="assistant-avatar"><img class="message-avatar" src="data:image/png;base64,${base64}" width="24" height="24" alt="" draggable="false"></template>` : '';
}

/** Both chat surfaces use the same message body, avatar and safe link rendering. */
export function chatMessageScript(openLink: string) {
  return String.raw`
  const assistantAvatar = document.getElementById('assistant-avatar')?.content.firstElementChild;
  const openMessageLink = ${openLink};
  function appendRich(node, value) {
    const lines = String(value || '').split('\n');
    function appendLine(line) {
      const pattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]+)/g;
      let start = 0;
      for (const match of line.matchAll(pattern)) {
        node.append(document.createTextNode(line.slice(start, match.index)));
        appendLink(match[1] || match[3], match[2] || match[3]);
        start = match.index + match[0].length;
      }
      node.append(document.createTextNode(line.slice(start)));
    }
    function appendLink(label, url) {
      const link = document.createElement('a');
      link.href = url;
      link.textContent = label;
      link.onclick = event => { event.preventDefault(); void openMessageLink(url); };
      node.append(link);
    }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i], url = lines[i + 1] || '';
      if (line.startsWith('「') && line.endsWith('」') &&
          (/^https?:\/\//i.test(url))) {
        appendLink(line.slice(1, -1), url);
        i++;
      } else appendLine(line);
      if (i < lines.length - 1) node.append(document.createTextNode('\n'));
    }
  }
  function makeMessage(item, index) {
    const isUser = item.role === 'user';
    const box = document.createElement('article');
    box.className = isUser ? 'message user' : 'message assistant';
    box.dataset.index = String(index);
    const body = document.createElement('div');
    body.className = 'message-text';
    appendRich(body, item.content);
    box.append(body);
    if (!isUser && assistantAvatar) box.append(assistantAvatar.cloneNode(true));
    return box;
  }
  `;
}
