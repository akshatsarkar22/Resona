import type { ParsedIntent } from "../schemas/api.js";
import { detectIntent, normalizeText, type CommandIntent } from "./intentDetector.js";
import { extractEntities, isKnownToken } from "./entityExtractor.js";
import type { ConversationContext } from "./conversationContext.js";

type ParsedCommand = ParsedIntent & {
  missingFields: string[];
  normalizedText: string;
  walletAddress: string | null;
  settingName: string | null;
  settingValue: string | number | boolean | null;
  followUpQuestion: string | null;
};

const TRADE_INTENTS = new Set<CommandIntent>(["buy", "sell", "swap"]);

function requiredFields(intent: CommandIntent): string[] {
  switch (intent) {
    case "buy":
      return ["amountUsd", "tokenOut"];
    case "sell":
      return ["swapAmountToken", "tokenIn"];
    case "swap":
      return ["swapAmountToken", "tokenIn", "tokenOut"];
    case "create_dca":
      return ["amountUsd", "tokenOut", "frequency"];
    case "update_settings":
      return ["settingName", "settingValue"];
    default:
      return [];
  }
}

function missingFields(intent: CommandIntent, parsed: ParsedCommand): string[] {
  return requiredFields(intent).filter((field) => {
    const value = parsed[field as keyof ParsedCommand];
    return value == null || value === "";
  });
}

function followUpFor(intent: CommandIntent, missing: string[], parsed: ParsedCommand): string | null {
  if (!missing.length) return null;
  if (missing.includes("amountUsd") && intent === "buy") {
    return `How many dollars of ${parsed.tokenOut ?? "that token"} would you like to buy?`;
  }
  if (missing.includes("swapAmountToken") && intent === "sell") {
    return `How much ${parsed.tokenIn ?? "of that token"} would you like to sell?`;
  }
  if (missing.includes("swapAmountToken") && intent === "swap") {
    return `How much ${parsed.tokenIn ?? "of the source token"} would you like to swap?`;
  }
  if (missing.includes("tokenOut")) return "Which token should I use as the target?";
  if (missing.includes("tokenIn")) return "Which token should I use as the source?";
  if (missing.includes("frequency")) return "How often should this recurring buy run?";
  if (missing.includes("settingValue")) return "What value should I use for that setting?";
  return "I need one more detail before I can continue.";
}

function summaryFor(intent: CommandIntent, parsed: ParsedCommand): string {
  switch (intent) {
    case "buy":
      return parsed.amountUsd && parsed.tokenOut
        ? `Buy $${parsed.amountUsd} of ${parsed.tokenOut}`
        : `Buy ${parsed.tokenOut ?? "token"}`;
    case "sell":
      return parsed.swapAmountToken && parsed.tokenIn
        ? `Sell ${parsed.swapAmountToken} ${parsed.tokenIn} for ${parsed.tokenOut ?? "USDC"}`
        : `Sell ${parsed.tokenIn ?? "token"}`;
    case "swap":
      return parsed.swapAmountToken && parsed.tokenIn && parsed.tokenOut
        ? `Swap ${parsed.swapAmountToken} ${parsed.tokenIn} to ${parsed.tokenOut}`
        : `Swap ${parsed.tokenIn ?? "source token"} to ${parsed.tokenOut ?? "target token"}`;
    case "portfolio":
      return "Show portfolio";
    case "create_dca":
      return parsed.amountUsd && parsed.tokenOut && parsed.frequency
        ? `Invest $${parsed.amountUsd} ${parsed.frequency} into ${parsed.tokenOut}`
        : "Create recurring buy";
    case "update_settings":
      return parsed.settingName === "maxTradeUsd" && parsed.settingValue != null
        ? `Set max trade limit to $${parsed.settingValue}`
        : "Update settings";
    case "cancel":
      return "Cancel current command";
    case "help":
      return "Show supported commands";
    default:
      return "Command not recognized";
  }
}

function baseConfidence(intentConfidence: number, missing: string[], entitiesFound: number): number {
  let confidence = intentConfidence + Math.min(entitiesFound * 0.025, 0.08);
  confidence -= missing.length * 0.16;
  return Math.max(0, Math.min(0.99, Number(confidence.toFixed(2))));
}

function hasActionVerb(text: string): boolean {
  return /\b(buy|purchase|get|sell|swap|exchange|convert|trade|put|invest|show|set|limit|cap|help|cancel|stop)\b/i.test(
    text
  );
}

function mergeWithContext(
  parsed: ParsedCommand,
  previousContext: ConversationContext | null | undefined
): ParsedCommand {
  if (!previousContext) return parsed;
  const incomingIntent = parsed.intent;
  const pending = previousContext.pendingIntent;

  if (
    incomingIntent !== "unknown" &&
    incomingIntent !== pending.intent &&
    hasActionVerb(parsed.normalizedText)
  ) {
    return parsed;
  }

  const merged = {
    ...pending,
    normalizedText: parsed.normalizedText,
    confidence: Math.max(parsed.confidence, pending.confidence ?? 0.75),
    missingFields: [],
    followUpQuestion: null,
  } as ParsedCommand;
  const canonicalIntent = pending.intent as CommandIntent;
  const replyEntities = extractEntities(
    parsed.normalizedText,
    canonicalIntent,
    parsed.walletAddress ?? pending.walletAddress ?? undefined
  );

  merged.amountUsd = replyEntities.amountUsd ?? parsed.amountUsd ?? pending.amountUsd ?? null;
  merged.tokenIn = replyEntities.tokenIn ?? parsed.tokenIn ?? pending.tokenIn ?? null;
  merged.tokenOut = replyEntities.tokenOut ?? parsed.tokenOut ?? pending.tokenOut ?? null;
  merged.frequency = replyEntities.frequency ?? parsed.frequency ?? pending.frequency ?? null;
  merged.walletAddress = replyEntities.walletAddress ?? parsed.walletAddress ?? pending.walletAddress ?? null;
  merged.settingName = replyEntities.settingName ?? parsed.settingName ?? pending.settingName ?? null;
  merged.settingValue = replyEntities.settingValue ?? parsed.settingValue ?? pending.settingValue ?? null;
  if (
    merged.settingName === "maxTradeUsd" &&
    merged.settingValue == null &&
    replyEntities.amountUsd != null
  ) {
    merged.settingValue = replyEntities.amountUsd;
  }
  merged.swapAmountToken =
    replyEntities.swapAmountToken ?? parsed.swapAmountToken ?? pending.swapAmountToken ?? null;
  merged.swapFromSymbol = replyEntities.swapFromSymbol ?? parsed.swapFromSymbol ?? pending.swapFromSymbol ?? null;

  merged.missingFields = missingFields(canonicalIntent, merged);
  merged.followUpQuestion = followUpFor(canonicalIntent, merged.missingFields, merged);
  merged.summary = merged.followUpQuestion ?? summaryFor(canonicalIntent, merged);
  if (canonicalIntent === "sell") {
    merged.tokenOut = merged.tokenOut ?? "USDC";
    merged.summary = merged.followUpQuestion ?? summaryFor("sell", merged);
  }
  merged.confidence =
    merged.missingFields.length === 0
      ? Math.max(0.86, merged.confidence)
      : Math.max(0.6, merged.confidence - merged.missingFields.length * 0.08);
  return merged;
}

export function parseCommand(
  text: string,
  walletAddress?: string,
  previousContext?: ConversationContext | null
): ParsedCommand {
  const normalizedText = normalizeText(text);
  const detection = detectIntent(normalizedText);
  const entities = extractEntities(normalizedText, detection.intent, walletAddress);

  const intent = detection.intent;
  const parsed: ParsedCommand = {
    intent,
    tokenIn: entities.tokenIn,
    tokenOut: entities.tokenOut,
    amountUsd: entities.amountUsd,
    frequency: entities.frequency,
    confidence: detection.confidence,
    missingFields: [],
    requiresConfirmation: TRADE_INTENTS.has(intent) || intent === "create_dca" || intent === "update_settings",
    summary: "",
    normalizedText,
    walletAddress: entities.walletAddress,
    settingName: entities.settingName,
    settingValue: entities.settingValue,
    followUpQuestion: null,
    swapAmountToken: entities.swapAmountToken,
    swapFromSymbol: entities.swapFromSymbol,
    target: intent === "portfolio" ? "portfolio" : null,
    route: intent === "portfolio" ? "/portfolio" : null,
    uiAction: null,
    prefill: null,
  };

  parsed.missingFields = missingFields(intent, parsed);

  const entityCount = [
    parsed.amountUsd,
    parsed.tokenIn,
    parsed.tokenOut,
    parsed.frequency,
    parsed.settingName,
    parsed.settingValue,
    parsed.swapAmountToken,
  ].filter((value) => value != null).length;

  parsed.confidence = baseConfidence(detection.confidence, parsed.missingFields, entityCount);
  parsed.followUpQuestion = followUpFor(intent, parsed.missingFields, parsed);
  parsed.summary = parsed.followUpQuestion ?? summaryFor(intent, parsed);

  if (intent === "sell") {
    parsed.tokenOut = parsed.tokenOut ?? "USDC";
    parsed.summary = parsed.followUpQuestion ?? summaryFor("sell", parsed);
  }

  if (intent === "unknown") {
    parsed.requiresConfirmation = false;
    parsed.summary =
      "I did not understand that yet. Try: buy $5 of SOL, swap 10 USDC to JUP, or show my portfolio.";
  }

  return mergeWithContext(parsed, previousContext);
}

export { isKnownToken };
