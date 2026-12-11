import { test } from "node:test";
import assert from "node:assert/strict";
import { demoDraft, emptyDraft, readHostSetup, toDraft, validateDraft } from "./app/host-model.ts";

test("names are required; payment and language may be left blank", () => {
  assert.equal(validateDraft(emptyDraft).field, "couple");
  const result = validateDraft({ ...emptyDraft, couple: "  Aditi & Rohan  ", guests: [{id:"a",name:" Chachi ",language:""}] });
  assert.equal(result.data.couple, "Aditi & Rohan");
  assert.equal(result.data.guests[0].name, "Chachi");
  assert.equal(result.data.upi, "");
});

test("wish amounts round-trip in paise without floating point drift", () => {
  const draft = { ...demoDraft, wishes: [{ id: "w", name: "Trip", target: "1234.56" }] };
  const result = validateDraft(draft);
  assert.equal(result.data.wishes[0].targetPaise, 123456);
  assert.deepEqual(toDraft(result.data), draft);
});

test("unusable wishlist amounts and UPI IDs are rejected", () => {
  for (const target of ["0", "-2", "1e5", "0.001", "10000000"]) {
    assert.equal(validateDraft({ ...demoDraft, wishes: [{ id: "w", name: "Trip", target }] }).field, "target-w");
  }
  assert.equal(validateDraft({ ...demoDraft, upi: "just-a-name" }).field, "upi");
});

test("recovers usable fields from an older malformed setup", () => {
  const saved = validateDraft(demoDraft).data;
  assert.deepEqual(readHostSetup(saved), { draft: demoDraft, needsRepair: false });
  const recovered = readHostSetup({
    ...saved,
    guests: [null, { id: "other", name: "  Another guest  ", language: "unknown" }, ...saved.guests],
    wishes: [null, ...saved.wishes, { ...saved.wishes[0], name: "Duplicate" }],
  });
  assert.equal(recovered.needsRepair, true);
  assert.deepEqual(recovered.draft.wishes, demoDraft.wishes);
  assert.deepEqual(recovered.draft.guests, [
    { id: "other", name: "Another guest", language: "" },
    ...demoDraft.guests,
  ]);
});
