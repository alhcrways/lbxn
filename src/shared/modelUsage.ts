export type BillingCurrency = 'CNY' | 'USD';
export interface VideoSummaryRates {
  currency: BillingCurrency;
  inputPerMillion: number;
  outputPerMillion: number;
  cachedInputPerMillion?: number;
}
export interface ModelTokenUsage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
}
export interface VideoSummaryBilling extends ModelTokenUsage {
  estimate?: { amount: number; currency: BillingCurrency; peakRate?: boolean };
}
