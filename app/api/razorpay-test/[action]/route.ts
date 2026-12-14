import { isGuestToken } from "../../../guest/guest-model";
import { validSignature } from "./payment-model";
import { body, config, db, findAttempt, PaymentError, problem, razorpay, recordCapture, reply } from "./server";
export const runtime = "nodejs";

async function order(req: Request) {
  try {
    const input = await body(req);
    const { attemptId, linkToken, wishId, amount } = input;
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!isGuestToken(attemptId) || (linkToken != null && !isGuestToken(linkToken))
      || typeof wishId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(wishId)
      || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 100 || amount > 999999999
      || (input.name != null && typeof input.name !== "string") || name.length > 100) {
      throw new PaymentError(400, "Check your wish and enter an amount of at least ₹1.");
    }
    const cfg = config();
    const reservation = await db<{ status: string; orderId?: string }>(cfg, "rpc/reserve_razorpay_test_gift", "POST", {
      attempt_id: attemptId, link_token: linkToken ?? null, wish_key: wishId,
      gift_paise: amount, guest_name: name || null,
    });
    if (reservation.status === "limited") throw new PaymentError(429, "Too many test attempts. Try again in a few minutes.");
    if (reservation.status === "unavailable") throw new PaymentError(409, "This wish or invite is no longer available.");
    if (reservation.status === "existing" && reservation.orderId) {
      const prior = await findAttempt(cfg, "id", attemptId);
      return reply({ key: cfg.key, orderId: reservation.orderId, amount, captured: !!prior?.payment_id });
    }
    if (reservation.status !== "reserved") throw new PaymentError(425, "This order is still starting. Check again in a moment.");
    const order = await razorpay<{ id: string; amount: number; currency: string }>(cfg, "orders", {
      amount, currency: "INR", receipt: attemptId, partial_payment: false,
    });
    if (!/^order_[A-Za-z0-9]+$/.test(order.id) || order.amount !== amount || order.currency !== "INR") throw new Error("Invalid order");
    const rows = await db<{ order_id: string }[]>(cfg,
      `razorpay_test_gifts?id=eq.${attemptId}&order_id=is.null&select=order_id`, "PATCH", { order_id: order.id });
    if (rows[0]?.order_id !== order.id) throw new Error("Order was not saved");
    return reply({ key: cfg.key, orderId: order.id, amount, captured: false });
  } catch (error) { return problem(error); }
}

async function verify(req: Request) {
  try {
    const { attemptId, paymentId, orderId, signature } = await body(req);
    if (!isGuestToken(attemptId)) throw new PaymentError(400, "Invalid test attempt.");
    const cfg = config();
    const attempt = await findAttempt(cfg, "id", attemptId);
    if (!attempt?.order_id) return reply({ captured: false, orderReady: false });
    const hasCallback = paymentId !== undefined || orderId !== undefined || signature !== undefined;
    if (hasCallback && (orderId !== attempt.order_id || typeof paymentId !== "string"
      || !/^pay_[A-Za-z0-9]+$/.test(paymentId)
      || !validSignature(`${attempt.order_id}|${paymentId}`, signature, cfg.secret))) {
      throw new PaymentError(400, "Razorpay’s test payment signature didn’t match.");
    }
    if (attempt.payment_id) return reply({ captured: !hasCallback || paymentId === attempt.payment_id, orderReady: true });
    if (hasCallback) {
      const payment = await razorpay<unknown>(cfg, `payments/${paymentId}`);
      return reply({ captured: await recordCapture(cfg, attempt, payment), orderReady: true });
    }
    const result = await razorpay<{ items?: unknown[] }>(cfg, `orders/${attempt.order_id}/payments?count=100`);
    for (const p of result.items ?? []) if (await recordCapture(cfg, attempt, p)) return reply({ captured: true, orderReady: true });
    return reply({ captured: false, orderReady: true });
  } catch (error) { return problem(error); }
}

async function webhook(req: Request) {
  try {
    const secret = process.env.RAZORPAY_TEST_WEBHOOK_SECRET;
    if (!secret) throw new PaymentError(503, "Test webhooks are not enabled.");
    const raw = await req.text();
    if (raw.length > 65536) throw new PaymentError(413, "Request too large.");
    if (!validSignature(raw, req.headers.get("x-razorpay-signature"), secret)) throw new PaymentError(400, "Invalid signature.");
    const event = JSON.parse(raw);
    if (event?.event !== "payment.captured") return reply({ accepted: true });
    const { id, order_id: orderId } = event?.payload?.payment?.entity ?? {};
    if (typeof id !== "string" || !/^pay_[A-Za-z0-9]+$/.test(id)
      || typeof orderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(orderId)) throw new PaymentError(400, "Invalid payment event.");
    const cfg = config();
    const attempt = await findAttempt(cfg, "order_id", orderId);
    if (attempt && !attempt.payment_id) {
      const payment = await razorpay<unknown>(cfg, `payments/${id}`);
      if (!await recordCapture(cfg, attempt, payment)) throw new PaymentError(503, "Capture not yet verified.");
    }
    return reply({ accepted: true });
  } catch (error) { return problem(error); }
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  switch ((await params).action) {
    case "order": return order(req);
    case "verify": return verify(req);
    case "webhook": return webhook(req);
    default: return reply({ error: "Unknown Razorpay action." }, 404);
  }
}
