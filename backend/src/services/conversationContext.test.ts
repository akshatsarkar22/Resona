import assert from "node:assert/strict";
import { parseCommand } from "./commandParser.js";
import {
  contextKey,
  getConversationContext,
  setConversationContext,
  clearConversationContext,
} from "./conversationContext.js";

const key = contextKey({ sessionId: "test-session-0001" });
clearConversationContext(key);

const buyPending = parseCommand("Buy SOL", undefined, null);
assert.equal(buyPending.intent, "buy");
assert.deepEqual(buyPending.missingFields, ["amountUsd"]);
setConversationContext(key, buyPending);

const buyComplete = parseCommand("5 dollars", undefined, getConversationContext(key));
assert.equal(buyComplete.intent, "buy");
assert.equal(buyComplete.amountUsd, 5);
assert.equal(buyComplete.tokenIn, "USDC");
assert.equal(buyComplete.tokenOut, "SOL");
assert.deepEqual(buyComplete.missingFields, []);

clearConversationContext(key);

const swapPending = parseCommand("Swap USDC to JUP", undefined, null);
assert.equal(swapPending.intent, "swap");
assert.deepEqual(swapPending.missingFields, ["swapAmountToken"]);
setConversationContext(key, swapPending);

const swapComplete = parseCommand("10", undefined, getConversationContext(key));
assert.equal(swapComplete.intent, "swap");
assert.equal(swapComplete.swapAmountToken, 10);
assert.equal(swapComplete.tokenIn, "USDC");
assert.equal(swapComplete.tokenOut, "JUP");
assert.deepEqual(swapComplete.missingFields, []);

clearConversationContext(key);
console.log("conversation context parser tests passed");
