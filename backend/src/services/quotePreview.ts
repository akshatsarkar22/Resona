import type { ParsedIntent } from "../schemas/api.js";

const MINTS: Record<string, string> = {
  SOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  BONK: "DezXAZ8z7PnrnRJjz3Y3oGUHjXPr7soUQ3PvQTrzdc6",
  WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzL8HqvFTzY6xFN",
  RAY: "4k3Dyjzvzp8eErcHk3vdW7vK8L5AgybQ1jqQhGJb6FYy",
  PYTH: "HZ1JovNiVvGrGNiiYvEozEVgMxmxdzB4SsqxYjvF5VQh",
  ORCA: "orcaEKTdK7LKz57vaAY5sLRtVJ7MDrL5D78f4Nq6tH8",
  MNDE: "MNDEFzFUtEbnvYFdV7D2M5DRB4gBr72kZiP8W2cwN3u",
};

const DECIMALS: Record<string, number> = {
  SOL: 9,
  USDC: 6,
  JUP: 6,
  BONK: 5,
  WIF: 6,
  RAY: 6,
  PYTH: 6,
  ORCA: 6,
  MNDE: 9,
};

const USD_PRICES: Record<string, number> = {
  SOL: 145,
  USDC: 1,
  JUP: 2,
  BONK: 0.00002,
  WIF: 2.4,
  RAY: 3,
  PYTH: 0.32,
  ORCA: 2.6,
  MNDE: 0.14,
};

export type QuotePreview = {
  provider: "jupiter" | "local";
  routeLabel: string;
  inputAmount: number;
  inputSymbol: string;
  outputSymbol: string;
  estimatedOutput: number;
  estimatedOutputText: string;
  priceImpactPct: number | null;
  slippageBps: number;
  expiresAt: string;
  warning: string | null;
};

function pow10(decimals: number): bigint {
  return BigInt(10) ** BigInt(decimals);
}

function toAtomic(amount: number, symbol: string): string {
  const decimals = DECIMALS[symbol] ?? 6;
  const scaled = BigInt(Math.max(1, Math.round(amount * Number(pow10(decimals)))));
  return scaled.toString();
}

function fromAtomic(amount: string, symbol: string): number {
  const decimals = DECIMALS[symbol] ?? 6;
  return Number(amount) / Number(pow10(decimals));
}

function localQuote(inputAmount: number, inputSymbol: string, outputSymbol: string): QuotePreview {
  const inUsd = inputAmount * (USD_PRICES[inputSymbol] ?? 1);
  const estimatedOutput = (inUsd / (USD_PRICES[outputSymbol] ?? 1)) * 0.995;
  return {
    provider: "local",
    routeLabel: `${inputSymbol} -> ${outputSymbol}`,
    inputAmount,
    inputSymbol,
    outputSymbol,
    estimatedOutput,
    estimatedOutputText: `~ ${estimatedOutput.toFixed(6)} ${outputSymbol}`,
    priceImpactPct: null,
    slippageBps: 50,
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    warning: "Local fallback quote. Jupiter was unavailable or the route was not supported.",
  };
}

export async function getQuotePreview(parsedIntent: ParsedIntent): Promise<QuotePreview | null> {
  let inputSymbol = parsedIntent.tokenIn ?? "USDC";
  let outputSymbol = parsedIntent.tokenOut;
  let inputAmount = parsedIntent.swapAmountToken ?? 0;

  if (parsedIntent.intent === "buy") {
    inputSymbol = "USDC";
    outputSymbol = parsedIntent.tokenOut;
    inputAmount = parsedIntent.amountUsd ?? 0;
  }
  if (parsedIntent.intent === "sell") {
    outputSymbol = parsedIntent.tokenOut ?? "USDC";
    inputAmount = parsedIntent.swapAmountToken ?? 0;
  }

  if (parsedIntent.intent === "swap" && !inputAmount && parsedIntent.amountUsd && inputSymbol === "USDC") {
    inputAmount = parsedIntent.amountUsd;
  }

  if (!outputSymbol || !inputAmount || inputAmount <= 0) return null;
  inputSymbol = inputSymbol.toUpperCase();
  outputSymbol = outputSymbol.toUpperCase();

  const inputMint = MINTS[inputSymbol];
  const outputMint = MINTS[outputSymbol];
  if (!inputMint || !outputMint) return localQuote(inputAmount, inputSymbol, outputSymbol);

  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: toAtomic(inputAmount, inputSymbol),
    slippageBps: "50",
  });

  try {
    const res = await fetch(`https://quote-api.jup.ag/v6/quote?${params.toString()}`);
    if (!res.ok) return localQuote(inputAmount, inputSymbol, outputSymbol);
    const body = (await res.json()) as {
      outAmount?: string;
      priceImpactPct?: string;
    };
    if (!body.outAmount) return localQuote(inputAmount, inputSymbol, outputSymbol);
    const estimatedOutput = fromAtomic(body.outAmount, outputSymbol);
    return {
      provider: "jupiter",
      routeLabel: `${inputSymbol} -> ${outputSymbol}`,
      inputAmount,
      inputSymbol,
      outputSymbol,
      estimatedOutput,
      estimatedOutputText: `~ ${estimatedOutput.toFixed(6)} ${outputSymbol}`,
      priceImpactPct:
        body.priceImpactPct != null ? Number(body.priceImpactPct) * 100 : null,
      slippageBps: 50,
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      warning: null,
    };
  } catch {
    return localQuote(inputAmount, inputSymbol, outputSymbol);
  }
}
