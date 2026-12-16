"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import UpiPayment from "./upi-payment";
import { buildUpiLink, readUpiReference, defaultThankYouLanguage, formatAmount, parseAmount, readGiftAttempt, readGiftDraft, readGuestNameMatch, thankYous, type Gift, type GiftAttempt, type GiftDraft, type GuestNameMatch, type PublicWedding } from "./guest-model";
import styles from "./guest.module.css";

type Stage = "wishlist" | "envelope" | "retry" | "thanks" | "upi";
type NameCheck =
  | { status: "found" | "selected"; guest: GuestNameMatch }
  | { status: "not-found" | "unavailable" | "typed" };

const emptyWishes: PublicWedding["wishes"] = [];

export default function GuestEnvelope({ wedding, linkToken, inactive }: {
  wedding: PublicWedding | null; linkToken?: string; inactive?: ReactNode;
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
  const [upiReference, setUpiReference] = useState("");
  const [giftMethod, setGiftMethod] = useState<"upi" | "demo">("demo");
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
  const storageKey = linkToken ? `shagun.gift-attempt.v1:${linkToken.toLowerCase()}` : null;
  const draftKey = `shagun.gift-draft.v1:${linkToken?.toLowerCase() ?? "sample"}`;

  useEffect(() => {
    try {
      const saved = storageKey ? readGiftAttempt(sessionStorage.getItem(storageKey)) : null;
      if (saved) {
        submissionKey.current = saved.key;
        setGift(saved.gift);
        if (saved.method === "upi" && saved.phase === "pending") setDraft({ wishId: saved.gift.wish.id, name:saved.gift.name, amount:String(saved.gift.paise / 100), open:true });
        nextFocus.current = "title";
        setGiftMethod(saved.method ?? "demo");
        setUpiReference(saved.reference ?? "");
        setStage(saved.phase === "confirmed" ? "thanks" : saved.method === "upi" ? "upi" : "retry");
        if (saved.phase === "pending" && saved.method !== "upi") setSaveError("Confirm this earlier gift before starting a new one. Retrying won’t count it twice.");
        else if (saved.phase === "confirmed") sessionStorage.removeItem(draftKey);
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
  }, [draftKey, storageKey, wishes]);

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
    try { if (storageKey) sessionStorage.removeItem(storageKey); } catch { /* Storage may be blocked. */ }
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
    const selectedGift: Gift = {
      wish, paise,
      name: matched?.name ?? name.trim().slice(0, 100),
      language: matched?.language ?? defaultThankYouLanguage,
    };
    if (linkToken && wedding?.directUpi) {
      submissionKey.current = crypto.randomUUID();
      setGift(selectedGift);
      setGiftMethod("upi");
      setUpiReference("");
      setSaveError("");
      remember({ key: submissionKey.current, gift: selectedGift, phase: "pending", method: "upi" });
      nextFocus.current = "title";
      setStage("upi");
    } else await simulate(selectedGift);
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

  async function reportUpi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!gift || !linkToken || submitted.current || !submissionKey.current) return;
    const reference = readUpiReference(upiReference);
    if (!reference) { setSaveError("Enter the transaction reference from your UPI app (letters or numbers)."); return; }
    const attempt: GiftAttempt = { key: submissionKey.current, gift, phase: "pending", method: "upi", reference };
    setSaveError("");
    submitted.current = true;
    setSaving(true);
    remember(attempt);
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key?.startsWith("sb_publishable_")) throw new Error("Unavailable");
      const response = await fetch(new URL("/rest/v1/rpc/record_upi_report", url), {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ link_token: linkToken, wish_key: gift.wish.id, gift_paise: gift.paise,
          guest_name: gift.name || null, payment_ref: reference, dedup_key: attempt.key }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error("Unavailable");
      if (await response.json() !== true) {
        setSaveError("This gift couldn’t be recorded. If you’ve paid, don’t pay again. Share your reference with the couple.");
        return;
      }
      remember({ ...attempt, phase: "confirmed" });
      clearDraft();
      nextFocus.current = "title";
      setStage("thanks");
    } catch {
      setSaveError("Couldn’t check whether the report was saved. Retry the same reference here, but don’t pay again.");
    } finally {
      submitted.current = false;
      setSaving(false);
    }
  }

  function startOver() {
    clearAttempt();
    setSaveError("");
    setGift(null);
    setGiftMethod("demo");
    setUpiReference("");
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
        <span className="badge">{sample ? "Sample wedding" : "Guest"}</span>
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
            {error ? <p id="amount-error" className="error" role="alert">{error}</p> : <p id="amount-hint" className="hint">Any positive amount is welcome.</p>}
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
              <button type="submit" disabled={checkingName || saving || restoredFor !== draftKey || nameCheck?.status === "unavailable"} className="primary w-full">{wedding?.directUpi ? "Continue to UPI" : saving ? "Sending demo gift…" : value === null ? "Send demo gift" : `Send ${formatAmount(value)} demo gift`}</button>
              <p className="hint">{wedding?.directUpi ? "You’ll review the details before opening your UPI app." : "Simulation only. No money will move."}</p>
            </footer>
          </form>
        ) : stage === "upi" && gift ? (
          <section aria-labelledby="guest-step" className={styles.receipt}>
            <p className="eyebrow">Direct UPI gift</p>
            <h1 ref={heading} id="guest-step" tabIndex={-1}>Pay {formatAmount(gift.paise)} with UPI</h1>
            <p className="hint">{gift.wish.name}{wedding ? ` · For ${wedding.couple}` : ""}</p>
            <UpiPayment uri={!upiReference.trim() && wedding?.directUpi ? buildUpiLink(wedding.directUpi, wedding.couple, gift.paise) : null} hidePayment={!!upiReference.trim()} />
            <form onSubmit={reportUpi} className="sheet text-left">
              <label htmlFor="upi-reference">UPI transaction reference</label>
              <input id="upi-reference" value={upiReference} disabled={saving} maxLength={35} spellCheck={false}
                autoCapitalize="characters" autoComplete="off" placeholder="Find it in your payment details"
                onChange={e => { const reference = e.target.value; setUpiReference(reference); setSaveError("");
                  if (submissionKey.current) {
                    const valid = readUpiReference(reference);
                    remember({key: submissionKey.current, gift, method:"upi", phase:"pending", ...(valid ? {reference:valid} : {})});
                  }
                }} />
              <p className="hint">Already paid? Don’t pay again. Enter the reference to let the couple confirm your gift.</p>
              {saveError && <p className="error" role="alert">{saveError}</p>}
              <button className="primary w-full" type="submit" disabled={saving}>{saving ? "Sending reference…" : "Send payment reference"}</button>
            </form>
            <button type="button" className="quiet w-full" disabled={saving || !!upiReference.trim()} onClick={() => {
              clearAttempt(); setGift(null); setGiftMethod("demo"); setSaveError(""); nextFocus.current = "title";
              setStage(wish ? "envelope" : "wishlist");
            }}>{wish ? "Back to envelope" : "Close"}</button>
          </section>
        ) : gift && (
          <section className={styles.receipt} aria-labelledby="guest-step">
            {stage === "thanks" && <span className={styles.seal} aria-hidden="true">✓</span>}
            <p className="eyebrow">{stage === "retry" ? "Your envelope" : giftMethod === "upi" ? "Awaiting host confirmation" : "Shagun sent"}</p>
            {stage === "thanks" ? <>
              <h1 ref={heading} id="guest-step" tabIndex={-1} lang={gift.language}>{thankYous[gift.language]}</h1>
              {gift.language !== "en" && <p className={styles.translation} lang="en">{thankYous.en}</p>}
              <p className="hint">{giftMethod === "upi" ? "Your payment reference was sent to the couple." : sample ? "Your sample gift is complete." : "Your demo gift is recorded."}</p>
            </> : <h1 ref={heading} id="guest-step" tabIndex={-1}>Confirm your gift</h1>}
            <div className={`sheet ${styles.receiptCard}`}>
              <p className="eyebrow">{giftMethod === "upi" ? "UPI gift summary" : "Demo gift summary"}</p>
              <div><strong>{gift.wish.name}</strong><b>{formatAmount(gift.paise)}</b></div>
              <p>From {gift.name || "Anonymous"}</p>
            </div>
            {stage === "retry" ? <>
              {saveError && <p className="error" role="alert">{saveError}</p>}
              {!rejected && <button type="button" className="primary w-full" onClick={() => { void simulate(gift); }} disabled={saving}>{saving ? "Checking demo gift…" : "Retry demo gift"}</button>}
              {rejected && (wish
                ? <button type="button" className="quiet w-full" onClick={() => { setSaveError(""); nextFocus.current = "title"; setStage("envelope"); }}>Edit details</button>
                : <button type="button" className="quiet w-full" onClick={startOver}>Close</button>)}
            </> : <>
              <p className="hint">{giftMethod === "upi" ? "This isn’t a payment receipt. Check your UPI app for the transfer status." : "No money was transferred."}</p>
              <button type="button" className="secondary w-full" onClick={startOver}>{wish ? "Back to wishlist" : "Close"}</button>
            </>}
          </section>
        )}
      </main>
    </>
  );
}
