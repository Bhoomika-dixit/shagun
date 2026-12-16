import test from "node:test";
import assert from "node:assert/strict";
import { formatAmount, parseAmount, publicDemo, thankYous, isGuestToken, toPublicWedding, readGiftAttempt, readGiftDraft, readGuestNameMatch, thankYouLines } from "./guest-model.ts";
import { guestShareUrl } from "../guest-share-url.ts";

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
  assert.deepEqual(Object.keys(thankYous), ["en", "hi", "kn", "gu"]);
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

test("the same invitation points at the public origin even from a preview", () => {
  const publicOrigin = "https://shagun.example";
  const token = "de305d54-75b4-431b-adb2-eb6b9e546014";
  const expected = `${publicOrigin}/guest?w=${token}`;
  assert.equal(guestShareUrl(publicOrigin, "https://staging.example", token), expected);
  assert.equal(guestShareUrl(publicOrigin, publicOrigin, token), expected);
  assert.equal(guestShareUrl(undefined, "https://staging.example", token), "");
  assert.equal(guestShareUrl(undefined, "http://localhost:3000", token), `http://localhost:3000/guest?w=${token}`);
  assert.equal(guestShareUrl("https://shagun.example/path", "https://staging.example", token), "");
});

test("restores the same pending or confirmed gift after a refresh", () => {
  const attempt = { key: "de305d54-75b4-431b-adb2-eb6b9e546014", gift: {
    paise: 50100, name: "", language: "kn", wish: { id: "trip", name: "Japan trip", targetPaise: 7500000 },
  }, phase: "pending" };
  assert.deepEqual(readGiftAttempt(JSON.stringify(attempt)), attempt);
  const done = { ...attempt, phase: "confirmed" };
  assert.deepEqual(readGiftAttempt(JSON.stringify(done)), done);
  assert.equal(readGiftAttempt("{broken"), null);
  assert.equal(readGiftAttempt(JSON.stringify({ ...attempt, key: "bad" })), null);
  assert.equal(readGiftAttempt(JSON.stringify({ ...attempt, gift: { ...attempt.gift, language: "bad" } })), null);
});

test("restores an unfinished draft without requiring a valid amount or guest name", () => {
  const draft = { wishId: "japan", amount: "501.", name: "" };
  assert.deepEqual(readGiftDraft(JSON.stringify({ ...draft, language: "kn", extra: true })), draft);
  for (const invalid of [null, "{broken", JSON.stringify({ ...draft, amount: 501 }), JSON.stringify({ ...draft, name: "a".repeat(101) })]) {
    assert.equal(readGiftDraft(invalid), null);
  }
});

test("shows a non-English host language followed by English, or English once", () => {
  assert.deepEqual(thankYouLines("en"), ["en"]);
  for (const lang of ["hi", "kn", "gu"]) assert.deepEqual(thankYouLines(lang), [lang, "en"]);
});

test("validates the server match and accepts only supported languages", () => {
  assert.deepEqual(readGuestNameMatch({ name: "Maya Auntie", language: "kn", id: "ignored" }), { name: "Maya Auntie", language: "kn" });
  for (const invalid of [null, [], { name: "", language: "en" }, { name: "Maya Auntie", language: "xx" }]) assert.equal(readGuestNameMatch(invalid), null);
});

test("direct UPI links use the selected amount and encode the payee safely", async () => {
  const { buildUpiLink, readUpiReference } = await import("./guest-model.ts");
  const url = new URL(buildUpiLink("fictional@bank", "Ria & Sai", 50101));
  assert.equal(url.protocol, "upi:");
  assert.equal(url.host, "pay");
  assert.equal(url.searchParams.get("pa"), "fictional@bank");
  assert.equal(url.searchParams.get("pn"), "Ria & Sai");
  assert.equal(url.searchParams.get("am"), "501.01");
  assert.equal(url.searchParams.get("cu"), "INR");
  assert.equal(buildUpiLink("bad@bank&am=1", "Ria & Sai", 100), null);
  assert.equal(buildUpiLink("fictional@bank", "Ria & Sai", 0), null);
  assert.equal(readUpiReference(" ab123456 "), "AB123456");
  assert.equal(readUpiReference("ab 123"), null);
});

test("public projection keeps only an explicitly published and valid UPI ID", async () => {
  const { toPublicWedding } = await import("./guest-model.ts");
  const data = { couple: "Ria & Sai", wishes: [{id:"japan",name:"Japan",targetPaise:501}], upi:"private@bank" };
  assert.equal(toPublicWedding(data).directUpi, undefined);
  assert.equal(toPublicWedding({...data,directUpi:"invalid"}).directUpi, undefined);
  assert.equal(toPublicWedding({...data,directUpi:"fictional@bank"}).directUpi, "fictional@bank");
});
