import { validTestKey, isCapturedPayment } from "./payment-model";

export class PaymentError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function config() {
  const key = process.env.RAZORPAY_TEST_KEY_ID;
  const secret = process.env.RAZORPAY_TEST_KEY_SECRET;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseSecret = process.env.SHAGUN_PAYMENT_SUPABASE_SECRET;
  if (!validTestKey(key) || !secret || !supabaseUrl || !supabaseSecret) {
    throw new PaymentError(503, "Razorpay test checkout is not configured.");
  }
  return { key, secret, supabaseUrl, supabaseSecret };
}
type Config = ReturnType<typeof config>;
export type Attempt = { id: string; order_id: string | null; amount_paise: number; payment_id: string | null };
const attemptFields = "id,order_id,amount_paise,payment_id";

export async function body(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new PaymentError(415, "Expected JSON.");
  const raw = await req.text();
  if (raw.length > 4096) throw new PaymentError(413, "Request too large.");
  try {
    const json = JSON.parse(raw);
    if (json && typeof json === "object" && !Array.isArray(json)) return json;
  } catch { /* Invalid payload. */ }
  throw new PaymentError(400, "Invalid request.");
}

export function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
export function problem(error: unknown) {
  if (error instanceof PaymentError) return reply({ error: error.message }, error.status);
  return reply({ error: "Couldn’t reach test checkout. Please try again." }, 503);
}

export async function db<T>(cfg: Config, path: string, method = "GET", data?: unknown): Promise<T> {
  const headers: Record<string,string> = { apikey: cfg.supabaseSecret, "Content-Type": "application/json", Prefer: "return=representation" };
  if (!cfg.supabaseSecret.startsWith("sb_secret_")) headers.Authorization = `Bearer ${cfg.supabaseSecret}`;
  const res = await fetch(new URL(`/rest/v1/${path}`, cfg.supabaseUrl), {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data),
    cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error("Test payment storage unavailable");
  return res.json() as Promise<T>;
}

export async function razorpay<T>(cfg: Config, path: string, data?: unknown): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${cfg.key}:${cfg.secret}`).toString("base64")}`, "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: "no-store", signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    // A 4xx other than timeout/rate limit is a definitive provider rejection; no Checkout opened.
    if (data !== undefined && res.status >= 400 && res.status < 500 && ![408,429].includes(res.status)) {
      throw new PaymentError(422, "Razorpay couldn’t start this test payment.");
    }
    throw new Error("Test gateway unavailable");
  }
  return res.json() as Promise<T>;
}

export async function findAttempt(cfg: Config, field: "id" | "order_id", value: string) {
  const params = new URLSearchParams({ select: attemptFields, [field]: `eq.${value}`, limit: "1" });
  const rows = await db<Attempt[]>(cfg, `razorpay_test_gifts?${params}`);
  return rows[0];
}

export async function recordCapture(cfg: Config, attempt: Attempt, payment: unknown) {
  if (!attempt.order_id || !isCapturedPayment(payment, attempt.order_id, attempt.amount_paise)) return false;
  if (attempt.payment_id) return attempt.payment_id === payment.id;
  const params = new URLSearchParams({ id: `eq.${attempt.id}`, order_id: `eq.${attempt.order_id}`, payment_id: "is.null", select: attemptFields });
  const rows = await db<Attempt[]>(cfg, `razorpay_test_gifts?${params}`, "PATCH", {
    payment_id: payment.id, captured_at: new Date().toISOString(),
  });
  return rows[0]?.payment_id === payment.id || (await findAttempt(cfg, "id", attempt.id))?.payment_id === payment.id;
}
