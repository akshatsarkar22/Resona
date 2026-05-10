import type { ParsedIntent } from "../schemas/api.js";

export type ConversationContext = {
  key: string;
  pendingIntent: ParsedIntent;
  extractedFields: Partial<ParsedIntent>;
  missingFields: string[];
  timestamp: number;
};

const TTL_MS = 5 * 60 * 1000;
const contexts = new Map<string, ConversationContext>();

export function contextKey(input: {
  walletAddress?: string | null;
  sessionId?: string | null;
  fallback?: string | null;
}): string {
  if (input.walletAddress) return `wallet:${input.walletAddress}`;
  if (input.sessionId) return `session:${input.sessionId}`;
  return `anon:${input.fallback ?? "default"}`;
}

export function getConversationContext(key: string): ConversationContext | null {
  const ctx = contexts.get(key);
  if (!ctx) return null;
  if (Date.now() - ctx.timestamp > TTL_MS) {
    contexts.delete(key);
    return null;
  }
  return ctx;
}

export function setConversationContext(
  key: string,
  pendingIntent: ParsedIntent
): ConversationContext {
  const ctx: ConversationContext = {
    key,
    pendingIntent,
    extractedFields: {
      intent: pendingIntent.intent,
      amountUsd: pendingIntent.amountUsd,
      tokenIn: pendingIntent.tokenIn,
      tokenOut: pendingIntent.tokenOut,
      frequency: pendingIntent.frequency,
      walletAddress: pendingIntent.walletAddress,
      settingName: pendingIntent.settingName,
      settingValue: pendingIntent.settingValue,
      swapAmountToken: pendingIntent.swapAmountToken ?? null,
      swapFromSymbol: pendingIntent.swapFromSymbol ?? null,
    },
    missingFields: pendingIntent.missingFields ?? [],
    timestamp: Date.now(),
  };
  contexts.set(key, ctx);
  return ctx;
}

export function clearConversationContext(key: string): void {
  contexts.delete(key);
}

export function shouldStoreContext(parsedIntent: ParsedIntent): boolean {
  return (
    (parsedIntent.missingFields?.length ?? 0) > 0 ||
    (parsedIntent.requiresConfirmation && parsedIntent.confidence >= 0.75)
  );
}

export function contextSummary(ctx: ConversationContext | null) {
  return {
    hasPending: Boolean(ctx),
    pendingIntent: ctx?.pendingIntent.intent ?? null,
    missingFields: ctx?.missingFields ?? [],
    followUpQuestion: ctx?.pendingIntent.followUpQuestion ?? null,
    updatedAt: ctx ? new Date(ctx.timestamp).toISOString() : null,
  };
}

export function isAffirmative(text: string): boolean {
  return /^(yes|yep|yeah|confirm|confirmed|go ahead|do it|proceed|ok|okay)$/i.test(
    text.trim()
  );
}

export function isNegative(text: string): boolean {
  return /^(no|nope|cancel|stop|never mind|nevermind|abort)$/i.test(text.trim());
}
