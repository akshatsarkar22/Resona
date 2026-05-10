import { Router } from "express";
import { quotePreviewBodySchema } from "../schemas/api.js";
import { sendZod } from "../middleware/errors.js";
import { getQuotePreview } from "../services/quotePreview.js";

export const quoteRouter = Router();

quoteRouter.post("/quote-preview", async (req, res, next) => {
  try {
    const parsed = quotePreviewBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZod(res, parsed.error);
    const quote = await getQuotePreview(parsed.data.parsedIntent);
    if (!quote) return res.status(422).json({ error: "No quoteable route for this intent." });
    res.json(quote);
  } catch (e) {
    next(e);
  }
});
