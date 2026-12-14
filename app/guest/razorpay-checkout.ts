export type TestOrder = { key: string; orderId: string; amount: number; captured: boolean };
export type CheckoutResult = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};
type Options = {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  theme: { color: string };
  handler: (result: CheckoutResult) => void;
  modal: { ondismiss: () => void };
};
type Checkout = { open(): void };
type Browser = Window & { Razorpay?: new (options: Options) => Checkout };

let loading: Promise<NonNullable<Browser["Razorpay"]>> | undefined;
function loadCheckout() {
  const browser = window as Browser;
  if (browser.Razorpay) return Promise.resolve(browser.Razorpay);
  loading ??= new Promise<NonNullable<Browser["Razorpay"]>>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(fail, 10_000);
    function fail() {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("Couldn’t load Razorpay. Try again."));
    }
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.onload = () => {
      window.clearTimeout(timer);
      if (browser.Razorpay) resolve(browser.Razorpay);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => { loading = undefined; throw error; });
  return loading;
}

export async function testRequest<T>(endpoint: "order" | "verify", input: object): Promise<T> {
  const response = await fetch(`/api/razorpay-test/${endpoint}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input), cache: "no-store", signal: AbortSignal.timeout(22000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Couldn’t reach Razorpay test checkout.");
  return data;
}

export async function openTestCheckout(order: TestOrder, description: string) {
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(order.key) || !/^order_[A-Za-z0-9]+$/.test(order.orderId)) {
    throw new Error("Only a Razorpay test order can be opened.");
  }
  const Razorpay = await loadCheckout();
  return new Promise<CheckoutResult | null>((resolve, reject) => {
    // Keep gift names, invite tokens, and host UPI IDs out of the provider payload.
    try {
      new Razorpay({
        key: order.key, order_id: order.orderId, amount: order.amount, currency: "INR",
        name: "Shagun", description,
        theme: { color: "#74213e" },
        handler: resolve,
        modal: { ondismiss: () => resolve(null) },
      }).open();
    } catch { reject(new Error("Couldn’t open Razorpay. Try again.")); }
  });
}
