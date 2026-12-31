import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { streamText, type ModelMessage } from 'ai';
import type { LlmConfig } from '../shared/types';
import { findModelPreset, findModelProvider } from './modelPresets';
import { readProviderUsage } from './modelBilling';
import type { ModelTokenUsage } from '../shared/modelUsage';
export async function runSdkText(config: LlmConfig, messages: ModelMessage[], onText: (text: string) => void,
  options: { label: string; maxOutputTokens: number; signal?: AbortSignal; redirect?: RequestRedirect; wantUsage: boolean }) {
  const preset = findModelPreset(config);
  const provider = createOpenAICompatible({ name: findModelProvider(config)?.id ?? 'shinchan',
    baseURL: config.baseUrl.replace(/\/+$/, ''), apiKey: config.apiKey,
    includeUsage: options.wantUsage, transformRequestBody: body => ({ ...body, ...preset?.body }),
    fetch: (input, init) => fetch(input, { ...init, ...(options.redirect && { redirect: options.redirect }) }) });
  const stream = streamText({ model: provider.chatModel(config.model),
    system: messages.filter(m => m.role === 'system'), messages: messages.filter(m => m.role !== 'system'),
    maxRetries: 0, abortSignal: options.signal, maxOutputTokens: options.maxOutputTokens,
    temperature: preset ? 0.8 : undefined, onError: () => undefined });
  let text = '';
  for await (const part of stream.fullStream) {
    if (part.type === 'text-delta') { text += part.text; onText(part.text); }
    if (part.type === 'error') throw part.error;
    if (part.type === 'abort') throw options.signal?.reason ?? new Error('请求已取消');
  }
  const usage: ModelTokenUsage | undefined = options.wantUsage ? readProviderUsage(await stream.usage) : undefined;
  return { text, usage };
}
