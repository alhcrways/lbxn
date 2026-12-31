import type { ModelMessage } from 'ai';
import type { ModelTokenUsage } from '../shared/modelUsage';
import type { LlmConfig, ChatMessage } from '../shared/types';
import { findModelPreset } from './modelPresets';
import { runSdkText } from './modelText';

type ChatInputPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export async function streamChat(
  config: LlmConfig,
  messages: { role: string; content: string | ChatInputPart[] }[],
  onChunk: (delta: string) => void,
  done: (fullText: string) => void,
  failed: (err: Error) => void,
  signal?: AbortSignal,
  options?: { onUsage?: (usage: ModelTokenUsage) => void; maxTokens?: number; redirect?: RequestRedirect; traceLabel?: string },
): Promise<void> {
  const sdkMessages = messages.flatMap<ModelMessage>(({ role, content }) => {
    if (typeof content === 'string') return role === 'system' || role === 'user' || role === 'assistant' ? [{ role, content }] : [];
    if (role !== 'user') return [];
    return [{ role, content: content.map(part => part.type === 'text' ? part : { type: 'image' as const, image: part.image_url.url }) }];
  });
  try {
    const result = await runSdkText(config, sdkMessages, onChunk, {
      label: options?.traceLabel ?? '生成模型回复',
      maxOutputTokens: options?.maxTokens ?? (findModelPreset(config) ? 200 : 4096),
      signal, redirect: options?.redirect, wantUsage: !!options?.onUsage,
    });
    if (result.usage) options?.onUsage?.(result.usage);
    if (!result.text.trim()) { failed(new Error('模型未返回文字，请检查模型是否可用后重试')); return; }
    done(result.text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined;
    const prefix = typeof code === 'number' ? code + ' ' : '';
    const detail = /fetch failed|ENOTFOUND|ECONNREFUSED/.test(message) ? '网络连接失败，请检查网络后重试' : message;
    failed(new Error(prefix + detail));
  }
}

/** 构建发送给 LLM 的消息列表：system prompt + 最近 N 轮历史 */
export function buildChatMessages(
  systemPrompt: string,
  history: ChatMessage[],
  userMessage: string,
  maxRounds = 10,
): { role: string; content: string }[] {
  // 取最近 maxRounds 条历史（user + assistant 各算一条）
  const recent = history.slice(-maxRounds * 2);
  return [
    { role: 'system', content: systemPrompt },
    ...recent.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessage },
  ];
}
