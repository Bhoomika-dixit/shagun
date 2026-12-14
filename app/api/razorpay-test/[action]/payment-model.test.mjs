import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validTestKey, validSignature, isCapturedPayment } from "./payment-model.ts";

test("only a Razorpay test key can enable the gateway", () => {
  assert.ok(validTestKey("rzp_test_Sample123"));
  for (const value of [undefined, "", "rzp_live_Sample123", "rzp_test_", "rzp_test_x bad"]) assert.equal(validTestKey(value), false);
});
test("checkout and raw webhook signatures bind the exact message and secret", () => {
  const body = "order_A|pay_B";
  const sign = createHmac("sha256", "test").update(body).digest("hex");
  assert.ok(validSignature(body, sign, "test"));
  for (const [message, sig, secret] of [
    ["order_C|pay_B", sign, "test"], [body, sign, "other"], [body, "", "test"], [body, "g".repeat(64), "test"],
  ]) assert.equal(validSignature(message, sig, secret), false);
  const hook = '{"event":"payment.captured"}';
  const header = createHmac("sha256", "hook").update(hook).digest("hex");
  assert.equal(validSignature(hook + "\n", header, "hook"), false);
  assert.ok(validSignature(hook, header, "hook"));
});
test("only a captured INR payment bound to the stored order and paise can be recorded", () => {
  const valid = { id: "pay_B", order_id: "order_A", amount: 50100, currency: "INR", status: "captured", captured: true };
  assert.ok(isCapturedPayment(valid, "order_A", 50100));
  for (const patch of [{ id: "fake" }, { order_id: "order_C" }, { amount: 501 }, { currency: "USD" }, { status: "authorized" }, { captured: false }]) {
    assert.equal(isCapturedPayment({ ...valid, ...patch }, "order_A", 50100), false);
  }
});
