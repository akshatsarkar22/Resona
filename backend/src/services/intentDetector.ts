export type CommandIntent =
  | "buy"
  | "sell"
  | "swap"
  | "portfolio"
  | "create_dca"
  | "update_settings"
  | "cancel"
  | "help"
  | "unknown";

export type IntentDetection = {
  intent: CommandIntent;
  confidence: number;
  reason: string;
};

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\bsolana\b/g, "sol")
    .replace(/\bbitcoin\b/g, "btc")
    .replace(/\bethereum\b/g, "eth")
    .replace(/\bjpeg\b/g, "jup")
    .replace(/\bdollars?\b|\bbucks?\b|\bus dollars?\b/g, "usd")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

export function detectIntent(input: string): IntentDetection {
  const text = normalizeText(input);

  if (/^(cancel|clear|reset|stop)(\s+(this|the|my))?(\s+(command|input|draft|action))?$/.test(text)) {
    return { intent: "cancel", confidence: 0.99, reason: "cancel keyword" };
  }

  if (/^(help|what can you do|show commands|command list|how does this work)/.test(text)) {
    return { intent: "help", confidence: 0.98, reason: "help phrase" };
  }

  if (
    hasAny(text, [
      /\bevery\s+(day|daily|week|weekly|month|monthly|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/,
      /\b(dca|recurring|auto invest|automatic buy|scheduled buy)\b/,
    ])
  ) {
    return { intent: "create_dca", confidence: 0.9, reason: "recurring cadence" };
  }

  if (
    hasAny(text, [
      /\b(limit|cap|max|max trade|trade limit|risk|confirmation|simulation|live mode)\b/,
      /\bsettings?\b/,
    ])
  ) {
    return { intent: "update_settings", confidence: 0.86, reason: "settings phrase" };
  }

  if (
    hasAny(text, [
      /\b(portfolio|wallet|holdings|coins|balances?|positions?)\b/,
      /\bhow\s+(is|are)\s+(my\s+)?(wallet|portfolio|coins|holdings)\b/,
      /\bwhat\s+(coins|tokens)\s+do\s+i\s+have\b/,
    ])
  ) {
    return { intent: "portfolio", confidence: 0.94, reason: "portfolio phrase" };
  }

  if (hasAny(text, [/\bsell\b/, /\bcash out\b/, /\boffload\b/])) {
    return { intent: "sell", confidence: 0.9, reason: "sell keyword" };
  }

  if (hasAny(text, [/\b(swap|exchange|convert|trade)\b/])) {
    return { intent: "swap", confidence: 0.9, reason: "swap keyword" };
  }

  if (hasAny(text, [/\b(buy|purchase|get|grab)\b/, /\binvest\s+in\b/, /\bput\s+.+\s+into\b/])) {
    return { intent: "buy", confidence: 0.88, reason: "buy synonym" };
  }

  return { intent: "unknown", confidence: 0.18, reason: "no deterministic match" };
}
