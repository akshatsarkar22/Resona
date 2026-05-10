import type { CommandIntent } from "./intentDetector.js";
import { normalizeText } from "./intentDetector.js";

export const KNOWN_TOKENS = [
  "SOL",
  "USDC",
  "JUP",
  "BONK",
  "WIF",
  "RAY",
  "ETH",
  "BTC",
  "PYTH",
  "ORCA",
  "MNDE",
] as const;

const TOKEN_ALIASES: Record<string, string> = {
  sol: "SOL",
  solana: "SOL",
  usdc: "USDC",
  "usd coin": "USDC",
  jup: "JUP",
  jupiter: "JUP",
  bonk: "BONK",
  wif: "WIF",
  ray: "RAY",
  raydium: "RAY",
  eth: "ETH",
  ethereum: "ETH",
  btc: "BTC",
  bitcoin: "BTC",
  pyth: "PYTH",
  orca: "ORCA",
  mnde: "MNDE",
};

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

export type ExtractedEntities = {
  amountUsd: number | null;
  tokenIn: string | null;
  tokenOut: string | null;
  frequency: string | null;
  walletAddress: string | null;
  settingName: string | null;
  settingValue: string | number | boolean | null;
  swapAmountToken: number | null;
  swapFromSymbol: string | null;
};

export function isKnownToken(symbol: string): boolean {
  return KNOWN_TOKENS.includes(symbol.toUpperCase() as (typeof KNOWN_TOKENS)[number]);
}

function wordNumberToNumber(text: string): number | null {
  const words = text
    .toLowerCase()
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length || words.some((word) => NUMBER_WORDS[word] == null)) return null;
  let total = 0;
  let current = 0;
  for (const word of words) {
    const value = NUMBER_WORDS[word];
    if (word === "hundred") current = Math.max(1, current) * value;
    else current += value;
  }
  total += current;
  return total || null;
}

function extractDollarAmount(text: string): number | null {
  const numeric =
    /\$\s*(\d+(?:\.\d+)?)/.exec(text) ??
    /(\d+(?:\.\d+)?)\s*(?:usd|dollar|dollars|buck|bucks)\b/.exec(text);
  if (numeric) return Number(numeric[1]);

  const word = /((?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|[-\s])+)\s*(?:usd|dollar|dollars|buck|bucks)\b/.exec(text);
  return word ? wordNumberToNumber(word[1]) : null;
}

function extractBareNumber(text: string): number | null {
  const numeric = /^\s*(\d+(?:\.\d+)?)\s*$/.exec(text);
  if (numeric) return Number(numeric[1]);
  return wordNumberToNumber(text);
}

function extractTokenMentions(text: string): string[] {
  const found: string[] = [];
  for (const [alias, symbol] of Object.entries(TOKEN_ALIASES)) {
    const pattern = new RegExp(`\\b${alias.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (pattern.test(text) && !found.includes(symbol)) found.push(symbol);
  }
  return found;
}

function extractFrequency(text: string): string | null {
  if (/\bevery\s+day\b|\bdaily\b/.test(text)) return "daily";
  if (/\bevery\s+month\b|\bmonthly\b/.test(text)) return "monthly";
  if (/\bweekly\b|\bevery\s+week\b/.test(text)) return "weekly";
  const day = /\bevery\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.exec(text);
  return day ? "weekly" : null;
}

function extractTokenAmount(text: string, token: string | null): number | null {
  if (!token) return null;
  const pattern = new RegExp(`(\\d+(?:\\.\\d+)?)\\s+${token.toLowerCase()}\\b`, "i");
  const numeric = pattern.exec(text);
  return numeric ? Number(numeric[1]) : null;
}

function extractSetting(text: string): Pick<ExtractedEntities, "settingName" | "settingValue" | "amountUsd"> {
  const amount = extractDollarAmount(text) ?? Number(/(?:to|at)\s+(\d+(?:\.\d+)?)/.exec(text)?.[1] ?? NaN);
  if (/\b(limit|cap|max trade|trade limit)\b/.test(text) && Number.isFinite(amount)) {
    return { settingName: "maxTradeUsd", settingValue: amount, amountUsd: amount };
  }
  if (/\bconfirmation\b/.test(text)) {
    return {
      settingName: "requireConfirmation",
      settingValue: !/\b(off|disable|without|no)\b/.test(text),
      amountUsd: null,
    };
  }
  if (/\b(simulation|live mode)\b/.test(text)) {
    return {
      settingName: "simulationMode",
      settingValue: !/\b(live|off|disable)\b/.test(text),
      amountUsd: null,
    };
  }
  return { settingName: null, settingValue: null, amountUsd: Number.isFinite(amount) ? amount : null };
}

export function extractEntities(input: string, intent: CommandIntent, walletAddress?: string): ExtractedEntities {
  const text = normalizeText(input);
  const tokens = extractTokenMentions(text);
  const frequency = extractFrequency(text);
  const dollarAmount = extractDollarAmount(text);
  const bareAmount = extractBareNumber(text);
  const setting = extractSetting(text);

  let tokenIn: string | null = null;
  let tokenOut: string | null = null;
  let amountUsd = dollarAmount;
  let swapAmountToken: number | null = null;

  if (intent === "buy" || intent === "create_dca") {
    tokenIn = "USDC";
    tokenOut = tokens.find((token) => token !== "USDC") ?? tokens[0] ?? null;
    amountUsd = amountUsd ?? bareAmount;
  }

  if (intent === "sell") {
    tokenIn = tokens.find((token) => token !== "USDC") ?? tokens[0] ?? null;
    tokenOut = tokens.includes("USDC") ? "USDC" : "USDC";
    swapAmountToken = extractTokenAmount(text, tokenIn);
    swapAmountToken = swapAmountToken ?? bareAmount;
  }

  if (intent === "swap") {
    const fromTo = /\b(?:from\s+)?([a-z]+)\s+(?:to|into|for)\s+([a-z]+)\b/.exec(text);
    tokenIn = fromTo ? TOKEN_ALIASES[fromTo[1]] ?? tokens[0] ?? null : tokens[0] ?? null;
    tokenOut = fromTo ? TOKEN_ALIASES[fromTo[2]] ?? tokens[1] ?? null : tokens[1] ?? null;
    if (!tokenOut && tokenIn === "USDC") tokenOut = tokens.find((token) => token !== "USDC") ?? null;
    swapAmountToken = extractTokenAmount(text, tokenIn);
    swapAmountToken = swapAmountToken ?? bareAmount;
  }

  if (intent === "update_settings") amountUsd = setting.amountUsd;

  return {
    amountUsd,
    tokenIn,
    tokenOut,
    frequency,
    walletAddress: walletAddress ?? null,
    settingName: setting.settingName,
    settingValue: setting.settingValue,
    swapAmountToken,
    swapFromSymbol: tokenIn,
  };
}
