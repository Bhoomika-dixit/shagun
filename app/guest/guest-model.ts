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

export function parseAmount(input: string): number | null {
  const value = input.trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return paise > 0 ? paise : null;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const formatAmount = (paise: number) => inr.format(paise / 100);
