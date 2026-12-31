import type { ModelTokenUsage, VideoSummaryBilling, VideoSummaryRates } from '../shared/modelUsage';
import type { LlmConfig } from '../shared/types';
import { findModelProvider } from './modelPresets';

export function readProviderUsage(value: unknown): ModelTokenUsage | undefined {
  if (!value || typeof value !== 'object') return;
  const { prompt_tokens: inputTokens, completion_tokens: outputTokens, prompt_cache_hit_tokens, prompt_tokens_details } = value as {
    prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; prompt_tokens_details?: { cached_tokens?: number };
  };
  if (typeof inputTokens !== 'number' || !Number.isSafeInteger(inputTokens) || inputTokens < 0 ||
      typeof outputTokens !== 'number' || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return;
  const cached = prompt_cache_hit_tokens ?? prompt_tokens_details?.cached_tokens;
  return { inputTokens, outputTokens, cachedInputTokens: typeof cached === 'number' && Number.isSafeInteger(cached) && cached >= 0 && cached <= inputTokens ? cached : undefined };
}

export function parseVideoSummaryRates(value: unknown): VideoSummaryRates | undefined {
  if (!value || typeof value !== 'object') return;
  const { currency, inputPerMillion, outputPerMillion, cachedInputPerMillion } = value as Partial<VideoSummaryRates>;
  const validPrice = (price: unknown): price is number => typeof price === 'number' && Number.isFinite(price) && price >= 0 && price <= 1_000_000;
  if ((currency !== 'CNY' && currency !== 'USD') || !validPrice(inputPerMillion) || !validPrice(outputPerMillion)) return;
  if (cachedInputPerMillion !== undefined && !validPrice(cachedInputPerMillion)) return;
  return { currency, inputPerMillion, outputPerMillion, ...(cachedInputPerMillion !== undefined ? { cachedInputPerMillion } : {}) };
}

export function videoSummaryModelConfig(config: LlmConfig): LlmConfig {
  const provider = findModelProvider(config);
  if (provider?.id === 'deepseek' && config.model === 'deepseek-chat' && !parseVideoSummaryRates(config.videoSummaryRates)) {
    // Use the current official model for new summaries when a saved legacy name has no rate.
    return { ...config, baseUrl: provider.baseUrl, model: 'deepseek-flash' };
  }
  return config;
}

function deepSeekPeakRates(model: string | undefined): VideoSummaryRates | undefined {
  const name = model?.trim().toLowerCase();
  // RMB peak rates from https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ (2026-12-10).
  if (name === 'deepseek-flash' || name === 'deepseek-v4-flash' || name === 'deepseek-v4-flash-vision-exp' || name === 'deepseek-v4.1-flash-1017') {
    return { currency: 'CNY', inputPerMillion: 2, cachedInputPerMillion: 0.04, outputPerMillion: 8 };
  }
  if (name === 'deepseek-v4-pro' || name === 'deepseek-v4-pro-0813') return { currency: 'CNY', inputPerMillion: 9, cachedInputPerMillion: 0.3, outputPerMillion: 27 };
}

export function modelTokenBilling(config: LlmConfig, usage: ModelTokenUsage, responseModel?: string): VideoSummaryBilling {
  const customRates = parseVideoSummaryRates(config.videoSummaryRates);
  const rates = customRates ?? (findModelProvider(config)?.id === 'deepseek' ? deepSeekPeakRates(responseModel) ?? deepSeekPeakRates(config.model) : undefined);
  if (!rates) return usage;
  const cached = usage.cachedInputTokens ?? 0;
  const amount = (
    (usage.inputTokens - cached) * rates.inputPerMillion + cached * (rates.cachedInputPerMillion ?? rates.inputPerMillion)
    + usage.outputTokens * rates.outputPerMillion
  ) / 1_000_000;
  return { ...usage, estimate: { amount, currency: rates.currency, peakRate: !customRates } };
}
