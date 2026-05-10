import type { ParsedIntent } from "../schemas/api.js";
import { simulateTradeResult } from "./simulateTrade.js";

export type ActionPlan = {
  action:
    | "ask_follow_up"
    | "ask_confirmation"
    | "show_portfolio"
    | "show_help"
    | "cancel"
    | "simulate_trade"
    | "save_dca"
    | "update_settings"
    | "unknown";
  message: string;
  requiresConfirmation: boolean;
};

export function planAction(parsedIntent: ParsedIntent): ActionPlan {
  if ((parsedIntent.missingFields?.length ?? 0) > 0) {
    return {
      action: "ask_follow_up",
      message: parsedIntent.followUpQuestion ?? "I need one more detail.",
      requiresConfirmation: false,
    };
  }

  if (parsedIntent.confidence < 0.75) {
    return {
      action: "ask_confirmation",
      message: `I think you mean: ${parsedIntent.summary}. Is that correct?`,
      requiresConfirmation: true,
    };
  }

  switch (parsedIntent.intent) {
    case "buy":
    case "swap":
    case "sell":
      return {
        action: "simulate_trade",
        message: parsedIntent.summary,
        requiresConfirmation: true,
      };
    case "create_dca":
      return {
        action: "save_dca",
        message: parsedIntent.summary,
        requiresConfirmation: true,
      };
    case "update_settings":
      return {
        action: "update_settings",
        message: parsedIntent.summary,
        requiresConfirmation: true,
      };
    case "portfolio":
      return { action: "show_portfolio", message: parsedIntent.summary, requiresConfirmation: false };
    case "cancel":
      return { action: "cancel", message: parsedIntent.summary, requiresConfirmation: false };
    case "help":
      return { action: "show_help", message: parsedIntent.summary, requiresConfirmation: false };
    default:
      return { action: "unknown", message: parsedIntent.summary, requiresConfirmation: false };
  }
}

export function performSimulatedTrade(parsedIntent: ParsedIntent) {
  if (!["buy", "sell", "swap"].includes(parsedIntent.intent)) {
    throw new Error("Only buy, sell, and swap intents can be simulated as trades.");
  }
  return simulateTradeResult(parsedIntent);
}
