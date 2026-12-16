export type PublicWish = { id: string; name: string; targetPaise: number; note?: string };
export type PublicWedding = { couple: string; wishes: readonly PublicWish[]; directUpi?: string };

export function isGuestToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
}

export function toPublicWedding(data: unknown): PublicWedding | null {
  if (typeof data !== "object" || data === null || !("couple" in data) || !("wishes" in data)) return null;
  if (typeof data.couple !== "string" || !data.couple.trim() || !Array.isArray(data.wishes)) return null;
  const wishes: PublicWish[] = [];
  if (data.wishes.length < 1 || data.wishes.length > 50) return null;
  for (const item of data.wishes) {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" ||
        !Number.isSafeInteger(item.targetPaise) || item.targetPaise < 1 || item.targetPaise > 999999999) return null;
    wishes.push({ id: item.id, name: item.name, targetPaise: item.targetPaise });
  }
  const directUpi = "directUpi" in data && isUpiId(data.directUpi) ? data.directUpi : undefined;
  return { couple: data.couple, wishes, ...(directUpi ? { directUpi } : {}) };
}

export const publicDemo = {
  couple: "Aditi & Rohan",
  wishes: [
    { id: "japan", name: "Japan trip", note: "A honeymoon full of ramen, train rides and tiny cafés.", targetPaise: 7_500_000 },
    { id: "gold", name: "A little gold", note: "Something small we can keep for a very long time.", targetPaise: 4_000_000 },
    { id: "home", name: "Our first home", note: "A few good things for the place we’ll call ours.", targetPaise: 2_500_000 },
  ],
} as const;

export const thankYous = {
  en: "Thank you for celebrating with us!",
  hi: "हमारे साथ जश्न मनाने के लिए धन्यवाद!",
  kn: "ನಮ್ಮ ಜೊತೆ ಸಂಭ್ರಮಿಸಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು!",
  gu: "અમારી સાથે ઉજવણી કરવા બદલ આભાર!",
} as const;

export type ThankYouLanguage = keyof typeof thankYous;

export const defaultThankYouLanguage: ThankYouLanguage = "en";
export type GuestNameMatch = { name: string; language: ThankYouLanguage };

export function readGuestNameMatch(data: unknown): GuestNameMatch | null {
  if (!data || typeof data !== "object" || !("name" in data) || !("language" in data)
    || typeof data.name !== "string" || !data.name.trim() || data.name.length > 100
    || typeof data.language !== "string" || !Object.hasOwn(thankYous, data.language)) return null;
  return { name: data.name, language: data.language as ThankYouLanguage };
}

export function thankYouLines(language: ThankYouLanguage): readonly ThankYouLanguage[] {
  return language === defaultThankYouLanguage ? ["en"] : [language, "en"];
}

export type GiftDraft = { wishId: string; amount: string; name: string; open?: boolean };

export function readGiftDraft(raw: string | null): GiftDraft | null {
  if (!raw) return null;
  try {
    const draft: Partial<GiftDraft> | null = JSON.parse(raw);
    if (!draft || typeof draft.wishId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(draft.wishId)
      || typeof draft.amount !== "string" || draft.amount.length > 10
      || typeof draft.name !== "string" || draft.name.length > 100) return null;
    return { wishId: draft.wishId, amount: draft.amount, name: draft.name, ...(typeof draft.open === "boolean" ? { open: draft.open } : {}) };
  } catch {
    return null;
  }
}

export type Gift = { wish: PublicWish; paise: number; name: string; language: ThankYouLanguage };
export type GiftAttempt = { key: string; gift: Gift; phase: "pending" | "confirmed"; method?: "upi"; reference?: string };

export function readGiftAttempt(raw: string | null): GiftAttempt | null {
  if (!raw) return null;
  try {
    const attempt: Partial<GiftAttempt> | null = JSON.parse(raw);
    if (!attempt || !isGuestToken(attempt.key) || !["pending", "confirmed"].includes(attempt.phase ?? "")) return null;
    const gift = attempt.gift;
    if (!gift || !gift.wish || typeof gift.wish.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(gift.wish.id)
      || typeof gift.wish.name !== "string" || !gift.wish.name || gift.wish.name.length > 200
      || !Number.isInteger(gift.wish.targetPaise) || gift.wish.targetPaise < 1 || gift.wish.targetPaise > 999999999
      || !Number.isInteger(gift.paise) || gift.paise < 1 || gift.paise > 999999999
      || typeof gift.name !== "string" || gift.name.length > 100
      || !Object.prototype.hasOwnProperty.call(thankYous, gift.language)) return null;
    if (attempt.method !== undefined && (attempt.method !== "upi" ||
        (attempt.reference !== undefined && readUpiReference(attempt.reference) !== attempt.reference))) return null;
    if (attempt.method === "upi" && attempt.phase === "confirmed" && !attempt.reference) return null;
    return attempt as GiftAttempt;
  } catch {
    return null;
  }
}

export function parseAmount(input: string): number | null {
  const value = input.trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return paise > 0 ? paise : null;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const formatAmount = (paise: number) => inr.format(paise / 100);

export function isUpiId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 100 && /^[a-z0-9._-]+@[a-z0-9][a-z0-9.-]*$/i.test(value);
}

export function buildUpiLink(id: string, couple: string, paise: number): string | null {
  if (!isUpiId(id) || !couple.trim() || couple.length > 100 ||
      !Number.isInteger(paise) || paise < 1 || paise > 999999999) return null;
  const amount = `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
  const params: Record<string, string> = { pa: id, pn: couple, am: amount, cu: "INR", tn: "Wedding shagun" };
  return "upi://pay?" + Object.entries(params).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
}

export function readUpiReference(value: unknown): string | null {
  const ref = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z0-9]{6,35}$/.test(ref) ? ref : null;
}
