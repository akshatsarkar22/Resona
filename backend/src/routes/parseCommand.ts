import { Router } from "express";
import { parseCommand } from "../services/commandParser.js";
import {
  clearConversationContext,
  contextKey,
  contextSummary,
  getConversationContext,
  isAffirmative,
  isNegative,
  setConversationContext,
  shouldStoreContext,
} from "../services/conversationContext.js";
import {
  parsedIntentSchema,
  parseCommandBodySchema,
  type ParsedIntent,
} from "../schemas/api.js";
import { sendZod } from "../middleware/errors.js";

export const parseCommandRouter = Router();

function toParsedIntent(raw: ParsedIntent): ParsedIntent {
  return {
    intent: raw.intent,
    tokenIn: raw.tokenIn,
    tokenOut: raw.tokenOut,
    amountUsd: raw.amountUsd,
    frequency: raw.frequency,
    confidence: raw.confidence,
    missingFields: raw.missingFields ?? [],
    requiresConfirmation: raw.requiresConfirmation,
    summary: raw.summary,
    normalizedText: raw.normalizedText,
    walletAddress: raw.walletAddress ?? null,
    settingName: raw.settingName ?? null,
    settingValue: raw.settingValue ?? null,
    followUpQuestion: raw.followUpQuestion ?? null,
    swapAmountToken:
      "swapAmountToken" in raw ? raw.swapAmountToken ?? null : null,
    swapFromSymbol:
      "swapFromSymbol" in raw ? raw.swapFromSymbol ?? null : null,
    target: "target" in raw ? raw.target ?? null : null,
    route: "route" in raw ? raw.route ?? null : null,
    uiAction: "uiAction" in raw ? raw.uiAction ?? null : null,
    prefill: "prefill" in raw ? raw.prefill ?? null : null,
  };
}

parseCommandRouter.post("/parse-command", (req, res) => {
  const body = parseCommandBodySchema.safeParse(req.body);
  if (!body.success) return sendZod(res, body.error);

  const key = contextKey({
    walletAddress: body.data.walletAddress,
    sessionId: body.data.sessionId,
    fallback: req.ip,
  });
  const previous = getConversationContext(key);

  if (previous && isNegative(body.data.text)) {
    clearConversationContext(key);
    const intent: ParsedIntent = {
      intent: "cancel",
      tokenIn: null,
      tokenOut: null,
      amountUsd: null,
      frequency: null,
      confidence: 1,
      missingFields: [],
      requiresConfirmation: false,
      summary: "Cancelled pending action",
      conversationContext: contextSummary(null),
    };
    const valid = parsedIntentSchema.safeParse(intent);
    if (!valid.success) return sendZod(res, valid.error);
    return res.json(valid.data);
  }

  let intent = previous && isAffirmative(body.data.text)
    ? toParsedIntent(previous.pendingIntent)
    : toParsedIntent(parseCommand(body.data.text, body.data.walletAddress, previous));

  if (intent.intent === "cancel") clearConversationContext(key);
  else if (shouldStoreContext(intent)) {
    const ctx = setConversationContext(key, intent);
    intent = { ...intent, conversationContext: contextSummary(ctx) };
  } else {
    clearConversationContext(key);
    intent = { ...intent, conversationContext: contextSummary(null) };
  }

  const valid = parsedIntentSchema.safeParse(intent);
  if (!valid.success) return sendZod(res, valid.error);
  res.json(valid.data);
});

parseCommandRouter.delete("/conversation-context", (req, res) => {
  const body = parseCommandBodySchema
    .pick({ walletAddress: true, sessionId: true })
    .partial()
    .safeParse(req.body ?? {});
  if (!body.success) return sendZod(res, body.error);
  const key = contextKey({
    walletAddress: body.data.walletAddress,
    sessionId: body.data.sessionId,
    fallback: req.ip,
  });
  clearConversationContext(key);
  res.json({ ok: true });
});
