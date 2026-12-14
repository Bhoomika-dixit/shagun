import { createHmac, timingSafeEqual } from "node:crypto";

export function validTestKey(key: string | undefined): key is string {
  return typeof key === "string" && /^rzp_test_[A-Za-z0-9]+$/.test(key);
}

export function validSignature(message: string, signature: unknown, secret: string) {
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(message).digest(),
    Buffer.from(signature, "hex"),
  );
}

export type CapturedPayment = { id: string; order_id: string; amount: number; currency: string; status: string; captured: boolean };
export function isCapturedPayment(payment: unknown, orderId: string, amount: number): payment is CapturedPayment {
  if (!payment || typeof payment !== "object") return false;
  const p = payment as Partial<CapturedPayment>;
  return typeof p.id === "string" && /^pay_[A-Za-z0-9]+$/.test(p.id)
    && p.order_id === orderId && p.amount === amount && p.currency === "INR"
    && p.status === "captured" && p.captured === true;
}
