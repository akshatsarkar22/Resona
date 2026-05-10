import type { ParsedIntent } from "../schemas/api.js";
import { runSafetyCheck, type SafetyResult } from "./safetyService.js";

export function requiresSafetyCheck(parsedIntent: ParsedIntent): boolean {
  return ["buy", "swap", "create_dca", "update_settings"].includes(parsedIntent.intent);
}

export function canProceedAfterParse(parsedIntent: ParsedIntent): boolean {
  return (
    (parsedIntent.missingFields?.length ?? 0) === 0 &&
    parsedIntent.confidence >= 0.75
  );
}

export async function safetyCheck(
  walletAddress: string,
  parsedIntent: ParsedIntent
): Promise<SafetyResult> {
  return runSafetyCheck(walletAddress, parsedIntent);
}
