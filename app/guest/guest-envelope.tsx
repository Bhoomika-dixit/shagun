"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { defaultThankYouLanguage, formatAmount, parseAmount, readGiftAttempt, readGiftDraft, readGuestNameMatch, thankYous, type Gift, type GiftAttempt, type GiftDraft, type GuestNameMatch, type PublicWedding } from "./guest-model";
import { openTestCheckout, testRequest, type TestOrder } from "./razorpay-checkout";
import styles from "./guest.module.css";

type Stage = "wishlist" | "envelope" | "retry" | "thanks";
type NameCheck =
  | { status: "found" | "selected"; guest: GuestNameMatch }
  | { status: "not-found" | "unavailable" | "typed" };

const emptyWishes: PublicWedding["wishes"] = [];

export default function GuestEnvelope({ wedding, linkToken, inactive, testCheckout = false }: {
  wedding: PublicWedding | null; linkToken?: string; inactive?: ReactNode; testCheckout?: boolean;
}) {
  const wishes = wedding?.wishes ?? emptyWishes;
  const sample = !linkToken;
  const [stage, setStage] = useState<Stage>("wishlist");
  const [draft, setDraft] = useState<GiftDraft>(() => ({
    wishId: wishes[0]?.id ?? "", amount: "", name: "",
  }));
  const wish = wishes.find(item => item.id === draft.wishId) ?? wishes[0];
  const { amount, name } = draft;
  const [nameCheck, setNameCheck] = useState<NameCheck | null>(null);
  const [checkingName, setCheckingName] = useState(false);
  const nameRequest = useRef<AbortController | null>(null);
  const matchButton = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const [gift, setGift] = useState<Gift | null>(null);
  const nextFocus = useRef<"title" | "amount" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const submitted = useRef(false);
  const submissionKey = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const [checkoutStarted, setCheckoutStarted] = useState(false);
  const openedKey = testCheckout ? `shagun.test-checkout-opened.v1:${linkToken?.toLowerCase() ?? "sample"}` : null;
  const storageKey = testCheckout ? `shagun.test-gift-attempt.v1:${linkToken?.toLowerCase() ?? "sample"}`
    : linkToken ? `shagun.gift-attempt.v1:${linkToken.toLowerCase()}` : null;
  const draftKey = `shagun.gift-draft.v1:${linkToken?.toLowerCase() ?? "sample"}`;

  useEffect(() => {
    try {
      const saved = storageKey ? readGiftAttempt(sessionStorage.getItem(storageKey)) : null;
      if (saved) {
        submissionKey.current = saved.key;
        setCheckoutStarted(!!openedKey && sessionStorage.getItem(openedKey) === saved.key);
        setGift(saved.gift);
        nextFocus.current = "title";
        setStage(saved.phase === "confirmed" ? "thanks" : "retry");
        if (saved.phase === "pending") setSaveError(testCheckout
          ? "Check this payment or reopen the same Razorpay test order."
          : "Confirm this earlier gift before starting a new one. Retrying won’t count it twice.");
        else sessionStorage.removeItem(draftKey);
      } else if (wishes.length) {
        const previous = readGiftDraft(sessionStorage.getItem(draftKey));
        if (previous) {
          const available = wishes.some(item => item.id === previous.wishId);
          // Never silently carry an amount over to a different wish.
          setDraft(available ? previous : { ...previous, wishId: wishes[0]?.id ?? "", amount: "" });
          if (available && (previous.open ?? !!(previous.amount || previous.name))) setStage("envelope");
          if (!available) setError("That wish is no longer available. Choose another and enter a new amount.");
        }
      }
    } catch { /* The form and in-memory retry still work if storage is blocked. */ }
    setRestoredFor(draftKey);
  }, [draftKey, openedKey, storageKey, testCheckout, wishes]);

  function updateDraft(change: Partial<GiftDraft>) {
    const next = { ...draft, ...change };
    setDraft(next);
    // Save in the input handler so an immediate refresh cannot outrun an effect.
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* Storage may be blocked. */ }
  }

  function clearDraft() {
    try { sessionStorage.removeItem(draftKey); } catch { /* Storage may be blocked. */ }
  }

  function remember(attempt: GiftAttempt): boolean {
    if (!storageKey) return false;
    try { sessionStorage.setItem(storageKey, JSON.stringify(attempt)); return true; }
    catch { return false; }
  }

  function clearAttempt() {
    submissionKey.current = null;
    setCheckoutStarted(false);
    try { if (storageKey) sessionStorage.removeItem(storageKey); if (openedKey) sessionStorage.removeItem(openedKey); } catch { /* Storage may be blocked. */ }
  }

  useEffect(() => {
    if (nextFocus.current === "title") heading.current?.focus();
    if (nextFocus.current === "amount") amountInput.current?.focus();
    nextFocus.current = null;
  }, [stage]);

  useEffect(() => () => nameRequest.current?.abort(), []);

  function editName(value: string) {
    nameRequest.current?.abort();
    nameRequest.current = null;
    setCheckingName(false);
    setNameCheck(null);
    updateDraft({ name: value });
  }

  async function checkName(): Promise<NameCheck | null> {
    if (!name.trim() || nameRequest.current) return null;
    const request = new AbortController();
    nameRequest.current = request;
    setCheckingName(true);
    let outcome: NameCheck;
    try {
      let match: GuestNameMatch | null;
      if (linkToken) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
        if (!url || !key?.startsWith("sb_publishable_")) throw new Error("Name check unavailable");
        const response = await fetch(new URL("/rest/v1/rpc/match_guest_name", url), {
          method: "POST",
          headers: { apikey: key, "Content-Type": "application/json" },
          body: JSON.stringify({ link_token: linkToken, typed_name: name.trim() }),
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Name check unavailable");
        const data: unknown = await response.json();
        match = readGuestNameMatch(data);
        if (data !== null && !match) throw new Error("Invalid name check response");
      } else {
        match = name.trim().replace(/\s+/g, " ").toLowerCase() === "maya auntie"
          ? { name: "Maya Auntie", language: "kn" }
          : null;
      }
      outcome = match ? { status: "found", guest: match } : { status: "not-found" };
    } catch {
      outcome = { status: "unavailable" };
    }
    if (nameRequest.current !== request || request.signal.aborted) return null;
    nameRequest.current = null;
    setCheckingName(false);
    setNameCheck(outcome);
    return outcome;
  }

  useEffect(() => {
    if (nameCheck?.status === "found") matchButton.current?.focus();
  }, [nameCheck]);

  function openWish(id: string) {
    updateDraft({ wishId: id, open: true, ...(id === draft.wishId ? {} : { amount: "" }) });
    setError("");
    nextFocus.current = "title";
    setStage("envelope");
  }

  function backToWishlist() {
    updateDraft({ open: false });
    setError("");
    nextFocus.current = "title";
    setStage("wishlist");
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!wish || restoredFor !== draftKey || checkingName || saving || nameRequest.current) return;
    const paise = parseAmount(amount);
    if (paise === null) {
      setError("Enter a positive amount in rupees with up to two decimal places.");
      amountInput.current?.focus();
      return;
    }
    if (testCheckout && paise < 100) {
      setError("Enter at least ₹1 to use Razorpay test checkout.");
      amountInput.current?.focus();
      return;
    }
    setError("");
    let checked = nameCheck;
    if (name.trim() && !checked) {
      checked = await checkName();
      if (!checked) return;
    }
    if (checked?.status === "found") {
      matchButton.current?.focus();
      return;
    }
    if (checked?.status === "unavailable") return;
    const matched = checked?.status === "selected" ? checked.guest : null;
    const nextGift: Gift = {
      wish, paise,
      name: matched?.name ?? name.trim().slice(0, 100),
      language: matched?.language ?? defaultThankYouLanguage,
    };
    if (testCheckout) await payWithRazorpay(nextGift, true);
    else await simulate(nextGift);
  }

  async function payWithRazorpay(nextGift: Gift, open: boolean) {
    if (submitted.current) return;
    submitted.current = true;
    setGift(nextGift);
    setSaving(true);
    setSaveError("");
    const attemptId = submissionKey.current ??= crypto.randomUUID();
    remember({ key: attemptId, gift: nextGift, phase: "pending" });
    const finish = () => {
      remember({ key: attemptId, gift: nextGift, phase: "confirmed" });
      clearDraft();
      setSaveError("");
      nextFocus.current = "title";
      setStage("thanks");
    };
    const pending = (message: string) => {
      nextFocus.current = "title";
      setStage("retry");
      setSaveError(message);
    };
    try {
      const prior = await testRequest<{ captured: boolean; orderReady: boolean }>("verify", { attemptId });
      if (prior.captured) { finish(); return; }
      if (!open) {
        pending("No completed test payment yet. You can reopen Razorpay or check again.");
        return;
      }
      const order = await testRequest<TestOrder>("order", {
        attemptId, linkToken, wishId: nextGift.wish.id, amount: nextGift.paise, name: nextGift.name,
      });
      if (order.captured) { finish(); return; }
      if (order.amount !== nextGift.paise) throw new Error("The test amount didn’t match.");
      setCheckoutStarted(true);
      try { if (openedKey) sessionStorage.setItem(openedKey, attemptId); } catch { /* In-memory recovery still works. */ }
      const result = await openTestCheckout(order, "Wedding gift · test mode");
      const confirmed = await testRequest<{ captured: boolean }>("verify", result ? {
        attemptId, paymentId: result.razorpay_payment_id,
        orderId: result.razorpay_order_id, signature: result.razorpay_signature,
      } : { attemptId });
      if (confirmed.captured) finish();
      else pending(result
        ? "Razorpay is still confirming the test payment. Check its status before paying again."
        : "Checkout closed. No completed test payment was found.");
    } catch (error) {
      pending(error instanceof Error ? error.message : "Couldn’t check this test payment.");
    } finally {
      submitted.current = false;
      setSaving(false);
    }
  }

  async function simulate(gift: Gift) {
    if (submitted.current) return;
    setGift(gift);
    setRejected(false);
    const retry = () => {
      nextFocus.current = "title";
      setStage("retry");
    };
    submitted.current = true;
    setSaveError("");
    setSaving(true);
    let canResumeAfterRefresh = false;
    try {
      if (linkToken) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
        if (!url || !key?.startsWith("sb_publishable_")) throw new Error("Demo storage unavailable");
        submissionKey.current ??= crypto.randomUUID();
        canResumeAfterRefresh = remember({ key: submissionKey.current, gift, phase: "pending" });
        const result = await fetch(new URL("/rest/v1/rpc/record_demo_gift", url), {
          method: "POST",
          headers: { apikey: key, "Content-Type": "application/json" },
          body: JSON.stringify({
            link_token: linkToken, wish_key: gift.wish.id, gift_paise: gift.paise,
            guest_name: gift.name || null, dedup_key: submissionKey.current,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (result.status === 429) {
          setSaveError("This wishlist is receiving a lot of demo gifts. Wait a bit, then retry this same gift.");
          retry();
          return;
        }
        if (!result.ok) throw new Error("Demo storage failed");
        const recorded: unknown = await result.json();
        if (recorded === false) {
          clearAttempt();
          setRejected(true);
          setSaveError("This wish or wedding link is no longer available. Reopen the link to check the latest wishlist.");
          retry();
          return;
        }
        if (recorded !== true) throw new Error("Invalid gift response");
        remember({ key: submissionKey.current, gift, phase: "confirmed" });
      }
      clearDraft();
      nextFocus.current = "title";
      setStage("thanks");
    } catch {
      retry();
      setSaveError(canResumeAfterRefresh
        ? "Couldn’t confirm that your demo gift was saved. Try again in this tab; it won’t be counted twice."
        : "Couldn’t confirm that your demo gift was saved. Retry here without closing or reloading this page.");
    } finally {
      submitted.current = false;
      setSaving(false);
    }
  }

  function startOver() {
    clearAttempt();
    setSaveError("");
    setGift(null);
    clearDraft();
    setNameCheck(null);
    setDraft({ wishId: wishes[0]?.id ?? "", amount: "", name: "" });
    setError("");
    nextFocus.current = "title";
    setStage("wishlist");
  }

  if (!wish && !gift && inactive) return inactive;
  if (!wish && !gift) return <main className="shell"><h1>No wishes yet</h1><p>Check back with the couple later.</p></main>;
  const value = parseAmount(amount);

  return (
    <>
      <header className="top"><div className="shell top-inner">
        {stage === "envelope" ? <button type="button" className="back-link" disabled={checkingName || saving} onClick={backToWishlist}><span aria-hidden="true">‹</span> Wishlist</button>
          : <span className="brand"><span aria-hidden="true">✦</span> shagun.</span>}
        <span className="badge">{testCheckout ? "Razorpay test mode" : sample ? "Sample wedding" : "Guest"}</span>
      </div></header>
      <main className={`shell ${styles.main}`}>
        {stage === "wishlist" ? <>
          <div className="wedding-banner">
            <span className="banner-star" aria-hidden="true">✦</span>
            <p className="eyebrow">With love from</p>
            <h1 ref={heading} tabIndex={-1}>{wedding?.couple}</h1>
            <p className="sub">Having you there is the best gift.<br />If you’d like, send a little shagun.</p>
          </div>
          <section aria-labelledby="wishes">
            <h2 id="wishes">Our wishlist</h2>
            <p className="hint">Pick a wish. Give whatever feels right.</p>
            {error && <p role="status" className="error">{error}</p>}
            <ul className={styles.wishes}>{wishes.map((item, index) => (
              <li key={item.id}><button type="button" className="studio-row" disabled={restoredFor !== draftKey} onClick={() => openWish(item.id)}>
                <span aria-hidden="true" className="studio-icon">{["✧", "✦", "⌂"][index % 3]}</span>
                <span><strong>{item.name}</strong><small>{item.note || `Gift goal: ${formatAmount(item.targetPaise)}`}</small>
                  {draft.open === false && draft.wishId === item.id && (draft.amount || draft.name) && <small className={styles.draftLabel}>Draft saved in this tab</small>}
                </span>
                <span aria-hidden="true" className="row-chevron">›</span>
              </button></li>
            ))}</ul>
            <p className={styles.footer}>No account needed to send a gift.</p>
          </section>
        </> : stage === "envelope" ? (
          <form onSubmit={send} noValidate>
            <div className={styles.heading}><p className="eyebrow">Your envelope</p><h1 ref={heading} tabIndex={-1}>Send a little shagun</h1></div>
            <div className={styles.recipient}><span className="studio-icon" aria-hidden="true">✧</span><span><strong>{wish?.name}</strong><small>For {wedding?.couple}</small></span></div>
            <label htmlFor="guest-amount">Your amount (₹)</label>
            <input ref={amountInput} id="guest-amount" disabled={checkingName || saving} inputMode="decimal" placeholder="501" value={amount} maxLength={10} aria-invalid={!!error} aria-describedby={error ? "amount-error" : "amount-hint"} onChange={e => { updateDraft({ amount: e.target.value }); setError(""); }} />
            <div className={styles.presets} aria-label="Suggested amounts">
              {["501", "1001"].map(n => <button key={n} type="button" aria-pressed={amount === n} disabled={checkingName || saving} onClick={() => { updateDraft({amount:n}); setError(""); }}>{formatAmount(Number(n) * 100)}</button>)}
              <button type="button" disabled={checkingName || saving} onClick={() => { amountInput.current?.focus(); amountInput.current?.select(); }}>Custom amount</button>
            </div>
            {error ? <p id="amount-error" className="error" role="alert">{error}</p> : <p id="amount-hint" className="hint">{testCheckout ? "Minimum test amount: ₹1." : "Any positive amount is welcome."}</p>}
            <label htmlFor="guest-name">Your name <span className={styles.optional}>(optional)</span></label>
            <input id="guest-name" placeholder="Leave blank to stay anonymous" value={name} maxLength={100} disabled={saving} autoComplete="name" aria-describedby="guest-name-hint" onChange={e => editName(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && name.trim()) { e.preventDefault(); if (!nameCheck || nameCheck.status === "unavailable") void checkName(); } }} />
            <p id="guest-name-hint" className="hint">Select an exact match, use your typed name, or leave it blank.</p>
            <div className={styles.nameStatus} aria-live="polite">
              {checkingName && <p className="hint">Checking the guest list…</p>}
              {nameCheck?.status === "found" && <button ref={matchButton} type="button" aria-label={`Select ${nameCheck.guest.name}`} className="studio-row match-row" onClick={() => setNameCheck({ ...nameCheck, status: "selected" })}><strong>{nameCheck.guest.name}</strong><span>Select</span></button>}
              {nameCheck?.status === "selected" && <p className="saved">Name selected: {nameCheck.guest.name}</p>}
              {nameCheck?.status === "not-found" && <p className="hint">No exact match. We’ll use the name you typed.</p>}
              {nameCheck?.status === "unavailable" && <>
                <p className="hint">Couldn’t check the guest list. Try again or use your typed name.</p>
                <button type="button" className="secondary w-full" onClick={() => setNameCheck({ status: "typed" })}>Use the name I typed</button>
              </>}
            </div>
            {name.trim() && <div className={styles.nameActions}>
              {(!nameCheck || nameCheck.status === "unavailable") && <button type="button" className="quiet" disabled={checkingName || saving} onClick={checkName}>{nameCheck ? "Try again" : "Check guest list"}</button>}
              <button type="button" className="quiet" disabled={saving} onClick={() => editName("")}>Continue anonymously</button>
            </div>}
            <footer className={styles.submit}>
              <button type="submit" disabled={checkingName || saving || restoredFor !== draftKey || nameCheck?.status === "unavailable"} className="primary w-full">{testCheckout
                ? (saving ? "Opening Razorpay…" : value === null ? "Pay with Razorpay (test)" : `Pay ${formatAmount(value)} with Razorpay`)
                : (saving ? "Sending demo gift…" : value === null ? "Send demo gift" : `Send ${formatAmount(value)} demo gift`)}</button>
              <p className="hint">{testCheckout ? "Test mode. Use only Razorpay test details. No real money moves." : "Simulation only. No money will move."}</p>
            </footer>
          </form>
        ) : gift && (
          <section className={styles.receipt} aria-labelledby="guest-step">
            {stage === "thanks" && <span className={styles.seal} aria-hidden="true">✓</span>}
            <p className="eyebrow">{stage === "retry" ? "Your envelope" : testCheckout ? "Test payment complete" : "Shagun sent"}</p>
            {stage === "thanks" ? <>
              <h1 ref={heading} id="guest-step" tabIndex={-1} lang={gift.language}>{thankYous[gift.language]}</h1>
              {gift.language !== "en" && <p className={styles.translation} lang="en">{thankYous.en}</p>}
              <p className="hint">{testCheckout ? "Razorpay verified your test payment." : sample ? "Your sample gift is complete." : "Your demo gift is recorded."}</p>
            </> : <h1 ref={heading} id="guest-step" tabIndex={-1}>{testCheckout ? "Check your test payment" : "Confirm your gift"}</h1>}
            <div className={`sheet ${styles.receiptCard}`}>
              <p className="eyebrow">{testCheckout ? "Test gift summary" : "Demo gift summary"}</p>
              <div><strong>{gift.wish.name}</strong><b>{formatAmount(gift.paise)}</b></div>
              <p>From {gift.name || "Anonymous"}</p>
            </div>
            {stage === "retry" ? <>
              {saveError && <p className="error" role="alert">{saveError}</p>}
              {testCheckout ? <>
                <button type="button" className="primary w-full" onClick={() => { void payWithRazorpay(gift, false); }} disabled={saving}>{saving ? "Checking with Razorpay…" : "Check payment status"}</button>
                <button type="button" className="secondary w-full" onClick={() => { void payWithRazorpay(gift, true); }} disabled={saving || !wish}>Open Razorpay checkout</button>
                {!checkoutStarted && wish && <button type="button" className="quiet w-full" disabled={saving} onClick={() => {
                  clearAttempt(); setSaveError(""); nextFocus.current = "title"; setStage("envelope");
                }}>Edit or restart test payment</button>}
              </> : <>
              {!rejected && <button type="button" className="primary w-full" onClick={() => { void simulate(gift); }} disabled={saving}>{saving ? "Checking demo gift…" : "Retry demo gift"}</button>}
              {rejected && (wish
                ? <button type="button" className="quiet w-full" onClick={() => { setSaveError(""); nextFocus.current = "title"; setStage("envelope"); }}>Edit details</button>
                : <button type="button" className="quiet w-full" onClick={startOver}>Close</button>)}
              </>}
            </> : <>
              <p className="hint">No money was transferred.</p>
              <button type="button" className="secondary w-full" onClick={startOver}>{wish ? "Back to wishlist" : "Close"}</button>
            </>}
          </section>
        )}
      </main>
    </>
  );
}
