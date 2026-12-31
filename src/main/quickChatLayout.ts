import type { Rectangle } from 'electron';

export type ChatOffset = { x: number; y: number };

export function quickChatLayout(pet: Rectangle, area: Rectangle, expanded: boolean, replyHeight: number,
  offset: ChatOffset, toolbarRevealed = false, voiceHint = false, menuHeight = 0) {
  const width = Math.min(260, area.width);
  // Prefer the marker on the pet's left, switching sides near the screen edge.
  const right = pet.x - 20 - width >= area.x;
  const anchor = right
    ? Math.max(area.x + width, Math.min(pet.x + 20, area.x + area.width))
    : Math.max(area.x, Math.min(pet.x + pet.width - 20, area.x + area.width - width));
  const clamp = (rect: Rectangle): Rectangle => ({
    ...rect,
    x: Math.round(Math.max(area.x, Math.min(rect.x, area.x + area.width - rect.width))),
    y: Math.round(Math.max(area.y, Math.min(rect.y, area.y + area.height - rect.height))),
  });
  const toolbarWidth = toolbarRevealed ? Math.min(310, area.width) : 40;
  const toolbar = clamp({ x: right ? anchor - toolbarWidth : anchor,
    y: pet.y + pet.height - 66, width: toolbarWidth, height: 44 });
  // 圆点周围保留易于点击的透明区域。
  const toolbarDot = toolbarWidth === 40
    ? { x: toolbar.x + 5, y: toolbar.y + 7, width: 30, height: 30 }
    : null;
  // The header, reply and composer share one surface and one hit region.
  const hasConversation = expanded || replyHeight > 0;
  const headerHeight = hasConversation ? Math.min(24, Math.max(0, area.height - 2)) : 0;
  const inputHeight = expanded ? Math.min(voiceHint ? 57 : 40, Math.max(0, area.height - headerHeight - 2)) : 0;
  const visibleMenuHeight = expanded ? Math.min(menuHeight, Math.max(0, area.height - headerHeight - inputHeight - 2)) : 0;
  const visibleReplyHeight = Math.min(replyHeight, Math.max(0, area.height - headerHeight - inputHeight - visibleMenuHeight - 2));
  const stackHeight = hasConversation ? headerHeight + inputHeight + visibleReplyHeight + visibleMenuHeight + Math.min(2, area.height) : 0;
  let stackTop = toolbar.y - stackHeight - 8;
  if (stackTop < area.y) stackTop = toolbar.y + toolbar.height + 8;
  stackTop = Math.max(area.y, Math.min(stackTop, area.y + area.height - stackHeight));
  const stack = clamp({ x: (right ? anchor - width : anchor) + offset.x,
    y: stackTop + offset.y, width, height: stackHeight });
  const panel = hasConversation ? stack : null;
  const input = expanded ? { x: stack.x, y: stack.y + 1 + headerHeight + visibleReplyHeight + visibleMenuHeight,
    width, height: inputHeight } : null;
  const reply = visibleReplyHeight ? { x: stack.x, y: stack.y + 1 + headerHeight, width, height: visibleReplyHeight } : null;
  const visible = [toolbar, panel].filter((rect): rect is Rectangle => !!rect);
  const left = Math.min(...visible.map(rect => rect.x));
  const top = Math.min(...visible.map(rect => rect.y));
  const bounds = { x: left, y: top, width: Math.max(...visible.map(rect => rect.x + rect.width)) - left,
    height: Math.max(...visible.map(rect => rect.y + rect.height)) - top };
  const local = (rect: Rectangle | null) => rect && ({ ...rect, x: rect.x - left, y: rect.y - top });
  return { bounds, toolbar: local(toolbar)!, toolbarDot: local(toolbarDot), panel: local(panel), input: local(input), reply: local(reply), right, toolbarRevealed };
}
