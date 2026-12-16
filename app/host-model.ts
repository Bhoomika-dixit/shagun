export const languages = { en: "English", hi: "Hindi", kn: "Kannada", gu: "Gujarati" } as const;
export type Language = keyof typeof languages;
export type Guest = { id: string; name: string; language: Language | "" };
export type Wish = { id: string; name: string; target: string };
export type HostDraft = { couple: string; upi: string; directUpi?: boolean; guests: Guest[]; wishes: Wish[] };
export type HostSetup = {
  couple: string; upi: string; directUpi?: boolean; guests: Guest[];
  wishes: { id: string; name: string; targetPaise: number }[];
};

export const emptyDraft: HostDraft = { couple: "", upi: "", guests: [], wishes: [] };
export const demoDraft: HostDraft = {
  couple: "Aditi & Rohan", upi: "demo@upi",
  guests: [{ id: "guest-1", name: "Meera Aunty", language: "kn" }],
  wishes: [{ id: "wish-1", name: "Japan trip", target: "75000" }],
};

export function toDraft(setup: HostSetup): HostDraft {
  return { ...setup, wishes: setup.wishes.map(({ id, name, targetPaise }) => ({ id, name, target: String(targetPaise / 100) })) };
}

export function readHostSetup(value: unknown): { draft: HostDraft; needsRepair: boolean } {
  const setup = value && typeof value === "object" ? value as Partial<HostSetup> : {};
  const couple = typeof setup.couple === "string" ? setup.couple.trim().slice(0, 100) : "";
  const upi = typeof setup.upi === "string" ? setup.upi.trim().slice(0, 100) : "";
  const guests: Guest[] = [];
  const wishes: HostSetup["wishes"] = [];
  const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id);
  let normalized = couple !== setup.couple || upi !== setup.upi ||
    !couple || (!!upi && !/^[a-z0-9._-]+@[a-z0-9][a-z0-9.-]*$/i.test(upi));
  const guestIds = new Set<string>();
  const wishIds = new Set<string>();

  for (const guest of Array.isArray(setup.guests) ? setup.guests : []) {
    if (!guest || !validId(guest.id) || guestIds.has(guest.id) || guests.length === 250 ||
        typeof guest.name !== "string" || !guest.name.trim() || guest.name.trim().length > 100) continue;
    const language = Object.hasOwn(languages, guest.language ?? "") ? guest.language : "";
    normalized ||= guest.name.trim() !== guest.name || language !== guest.language;
    guestIds.add(guest.id);
    guests.push({ id: guest.id, name: guest.name.trim(), language });
  }
  for (const wish of Array.isArray(setup.wishes) ? setup.wishes : []) {
    if (!wish || !validId(wish.id) || wishIds.has(wish.id) || wishes.length === 50 ||
        typeof wish.name !== "string" || !wish.name.trim() || wish.name.trim().length > 100 ||
        !Number.isInteger(wish.targetPaise) || wish.targetPaise < 1 || wish.targetPaise > 999999999) continue;
    normalized ||= wish.name.trim() !== wish.name;
    wishIds.add(wish.id);
    wishes.push({ id: wish.id, name: wish.name.trim(), targetPaise: wish.targetPaise });
  }

  return {
    draft: toDraft({ couple, upi, guests, wishes, ...(setup.directUpi === true && upi ? { directUpi: true } : {}) }),
    needsRepair: normalized || guests.length !== setup.guests?.length ||
      wishes.length !== setup.wishes?.length || !Array.isArray(setup.guests) || !Array.isArray(setup.wishes),
  };
}

export function validateDraft(draft: HostDraft): { data: HostSetup } | { error: string; field: string } {
  const couple = draft.couple.trim();
  const upi = draft.upi.trim();
  if (!couple || couple.length > 100) return { error: "Enter the couple’s names (up to 100 characters).", field: "couple" };
  if (draft.guests.length > 250 || draft.wishes.length > 50) return { error: "Keep the list to 250 guests and 50 wishes.", field: "couple" };
  const guests = draft.guests.map(guest => ({ ...guest, name: guest.name.trim() }));
  for (const guest of guests) {
    if (!guest.name || guest.name.length > 100) return { error: "Enter a name for each guest, or remove the empty row.", field: "guest-" + guest.id };
    if (guest.language && !Object.prototype.hasOwnProperty.call(languages, guest.language)) return { error: "Choose a listed language.", field: "language-" + guest.id };
  }
  const wishes: HostSetup["wishes"] = [];
  for (const wish of draft.wishes) {
    const name = wish.name.trim();
    const amount = wish.target.trim();
    if (!name || name.length > 100) return { error: "Enter a name for each wish, or remove the empty row.", field: "wish-" + wish.id };
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      return { error: "Enter a positive rupee amount with up to two decimal places.", field: "target-" + wish.id };
    }
    const [rupees, fraction = ""] = amount.split(".");
    wishes.push({ id: wish.id, name, targetPaise: Number(rupees) * 100 + Number(fraction.padEnd(2, "0")) });
  }
  if (draft.directUpi && !upi) return { error: "Enter a UPI ID before enabling direct gifts.", field: "upi" };
  if (upi && (upi.length > 100 || !/^[a-z0-9._-]+@[a-z0-9][a-z0-9.-]*$/i.test(upi))) {
    return { error: "Enter a UPI ID like name@provider, or leave it blank for now.", field: "upi" };
  }
  return { data: { couple, upi, guests, wishes, ...(draft.directUpi === true ? { directUpi: true } : {}) } };
}
