import test from "node:test";
import assert from "node:assert/strict";
import { formatAmount, parseAmount, publicDemo, thankYous, isGuestToken, toPublicWedding } from "./guest-model.ts";

test("accepts small and partial gifts and preserves paise", () => {
  assert.equal(parseAmount("0.01"), 1);
  assert.equal(parseAmount(" 501 "), 50100);
  assert.equal(parseAmount("1234.56"), 123456);
  assert.equal(formatAmount(123456), "₹1,234.56");
});

test("rejects zero, negatives, exponents, and over-precise amounts", () => {
  for (const input of ["", "0", "0.00", "-20", "1e6", "9.999", "10000000", "₹501"]) {
    assert.equal(parseAmount(input), null);
  }
});

test("the sample payload includes no host, payment, or guest-list data", () => {
  assert.deepEqual(Object.keys(publicDemo).sort(), ["couple", "wishes"]);
  for (const item of publicDemo.wishes) assert.ok(item.targetPaise > 0);
  assert.deepEqual(Object.keys(thankYous), ["en", "kn", "gu"]);
});

test("only a single valid share token can request a wedding", () => {
  const token = "de305d54-75b4-431b-adb2-eb6b9e546014";
  assert.equal(isGuestToken(token), true);
  for (const value of [undefined, "", "japan", [token], "de305d54-75b4-131b-adb2-eb6b9e546014"]) assert.equal(isGuestToken(value), false);
});

test("public data is projected without private or unrecognized fields", () => {
  const data = { couple: "Ria & Sai", host_id: "private", upi: "private", guests: ["private"], wishes: [{ id: "trip", name: "Trip", targetPaise: 50100, guestName: "private" }] };
  assert.deepEqual(toPublicWedding(data), { couple: "Ria & Sai", wishes: [{ id: "trip", name: "Trip", targetPaise: 50100 }] });
  assert.equal(toPublicWedding({ ...data, wishes: [{ id: "x", name: "x", targetPaise: 0 }] }), null);
  assert.equal(toPublicWedding(null), null);
});
