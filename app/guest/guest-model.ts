export type PublicWish = { id: string; name: string; targetPaise: number; note?: string };
export type PublicWedding = { couple: string; wishes: readonly PublicWish[] };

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
  return { couple: data.couple, wishes };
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
  kn: "ನಮ್ಮ ಜೊತೆ ಸಂಭ್ರಮಿಸಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು!",
  gu: "અમારી સાથે ઉજવણી કરવા બદલ આભાર!",
} as const;

export type ThankYouLanguage = keyof typeof thankYous;

export type GiftDraft = { wishId: string; amount: string; name: string; language: ThankYouLanguage };

export function readGiftDraft(raw: string | null): GiftDraft | null {
  if (!raw) return null;
  try {
    const draft: Partial<GiftDraft> | null = JSON.parse(raw);
    if (!draft || typeof draft.wishId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(draft.wishId)
      || typeof draft.amount !== "string" || draft.amount.length > 10
      || typeof draft.name !== "string" || draft.name.length > 100
      || typeof draft.language !== "string" || !Object.prototype.hasOwnProperty.call(thankYous, draft.language)) return null;
    return { wishId: draft.wishId, amount: draft.amount, name: draft.name, language: draft.language };
  } catch {
    return null;
  }
}

export type Gift = { wish: PublicWish; paise: number; name: string; language: ThankYouLanguage };
export type GiftAttempt = { key: string; gift: Gift; phase: "pending" | "confirmed" };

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
