"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { defaultThankYouLanguage, formatAmount, parseAmount, readGiftAttempt, readGiftDraft, readGuestNameMatch, thankYouLines, thankYous, type Gift, type GiftAttempt, type GiftDraft, type GuestNameMatch, type PublicWedding } from "./guest-model";
import styles from "./guest.module.css";

type Stage = "wishlist" | "review" | "thanks";
type NameCheck =
  | { status: "found" | "selected"; guest: GuestNameMatch }
  | { status: "not-found" | "unavailable" | "typed" };

export default function GuestEnvelope({ wedding, linkToken }: { wedding: PublicWedding; linkToken?: string }) {
  const sample = !linkToken;
  const [stage, setStage] = useState<Stage>("wishlist");
  const [draft, setDraft] = useState<GiftDraft>(() => ({
    wishId: wedding.wishes[0]?.id ?? "", amount: "", name: "",
  }));
  const wish = wedding.wishes.find(item => item.id === draft.wishId) ?? wedding.wishes[0];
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
        nextFocus.current = "title";
        setStage(saved.phase === "confirmed" ? "thanks" : "review");
        if (saved.phase === "pending") setSaveError("Confirm this earlier gift before starting a new one. Retrying won’t count it twice.");
        else sessionStorage.removeItem(draftKey);
      } else {
        const previous = readGiftDraft(sessionStorage.getItem(draftKey));
        if (previous) {
          const available = wedding.wishes.some(item => item.id === previous.wishId);
          // Never silently carry an amount over to a different wish.
          setDraft(available ? previous : { ...previous, wishId: wedding.wishes[0]?.id ?? "", amount: "" });
          if (!available) setError("That wish is no longer available. Choose another and enter a new amount.");
        }
      }
    } catch { /* The form and in-memory retry still work if storage is blocked. */ }
    setRestoredFor(draftKey);
  }, [draftKey, storageKey, wedding.wishes]);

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

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!wish || restoredFor !== draftKey || checkingName || nameRequest.current) return;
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
    setGift({
      wish, paise,
      name: matched?.name ?? name.trim().slice(0, 100),
      language: matched?.language ?? defaultThankYouLanguage,
    });
    nextFocus.current = "title";
    setStage("review");
  }

  async function simulate() {
    if (stage !== "review" || !gift || submitted.current) return;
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
          return;
        }
        if (!result.ok) throw new Error("Demo storage failed");
        if (await result.json() !== true) {
          clearAttempt();
          setSaveError("This wish or wedding link is no longer available. Reopen the link to check the latest wishlist.");
          return;
        }
        remember({ key: submissionKey.current, gift, phase: "confirmed" });
      }
      clearDraft();
      nextFocus.current = "title";
      setStage("thanks");
    } catch {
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
    setDraft({ wishId: wedding.wishes[0]?.id ?? "", amount: "", name: "" });
    setError("");
    nextFocus.current = "title";
    setStage("wishlist");
  }

  if (!wish) return <main className="shell"><h1>No wishes yet</h1><p>Check back with the couple later.</p></main>;

  return (
    <>
      <header className="top"><div className="shell top-inner"><span className="brand"><span aria-hidden="true">✦</span> shagun.</span><span className="badge">{sample ? "Sample wedding" : "Wedding wishlist"}</span></div></header>
      <main className={`shell ${styles.main}`}>
        {stage === "wishlist" ? (
          <>
            <div className={styles.invite}>
              <p className="eyebrow">With love from</p>
              <h1 ref={heading} tabIndex={-1}>{wedding.couple}</h1>
              <p className="sub">The best gift is having you with us. If you’d like to send a little shagun, here are a few things we’re dreaming about.</p>
            </div>
            <form onSubmit={review} noValidate>
              <fieldset className={styles.wishes} disabled={checkingName}>
                <legend><h2>Our wishlist</h2></legend>
                {wedding.wishes.map(item => (
                  <label key={item.id} className={styles.wish}>
                    <input type="radio" name="wish" checked={wish?.id === item.id} onChange={() => updateDraft({ wishId: item.id })} />
                    <span className={styles.wishText}><strong>{item.name}</strong>{item.note && <span>{item.note}</span>}<span className={styles.target}>Gift goal: {formatAmount(item.targetPaise)}</span></span>
                  </label>
                ))}
              </fieldset>
              <section className="sheet" aria-labelledby="gift-details">
                <p className="eyebrow">Your envelope</p>
                <h2 id="gift-details">Send a little shagun</h2>
                <p className="hint">Contributions here are simulated. No money moves.</p>
                <label htmlFor="guest-amount">Your amount (₹)</label>
                <input ref={amountInput} id="guest-amount" disabled={checkingName} inputMode="decimal" placeholder="501" value={amount} maxLength={10} aria-invalid={!!error} aria-describedby={error ? "amount-error" : "amount-hint"} onChange={e => { updateDraft({ amount: e.target.value }); setError(""); }} />
                {error ? <p id="amount-error" className="error" role="alert">{error}</p> : <p id="amount-hint" className="hint">Any positive amount is welcome. The gift goal isn’t a minimum.</p>}
                <label htmlFor="guest-name">Your name (optional)</label>
                <input id="guest-name" placeholder="Leave blank to stay anonymous" value={name} maxLength={100} autoComplete="name" aria-describedby="guest-name-hint" onChange={e => editName(e.target.value)} />
                <p id="guest-name-hint" className="hint">If your name isn’t on the guest list, you can still use the name you typed.</p>
                <div aria-live="polite">
                  {checkingName && <p className="hint">Checking the guest list…</p>}
                  {nameCheck?.status === "found" && (
                    <button ref={matchButton} type="button" className="secondary w-full" onClick={() => setNameCheck({ ...nameCheck, status: "selected" })}>Select {nameCheck.guest.name}</button>
                  )}
                  {nameCheck?.status === "selected" && <p className="saved">Name selected: {nameCheck.guest.name}</p>}
                  {nameCheck?.status === "not-found" && <p className="hint">No exact match. We’ll use the name you typed.</p>}
                  {nameCheck?.status === "unavailable" && <>
                    <p className="hint">Couldn’t check the guest list. Try again or use your typed name.</p>
                    <button type="button" className="secondary w-full" onClick={() => setNameCheck({ status: "typed" })}>Use the name I typed</button>
                  </>}
                </div>
                {name.trim() && (!nameCheck || nameCheck.status === "unavailable") && (
                  <button type="button" className="quiet" disabled={checkingName || restoredFor !== draftKey} onClick={checkName}>{nameCheck ? "Try again" : "Check guest list"}</button>
                )}
                <button type="submit" disabled={checkingName || restoredFor !== draftKey || nameCheck?.status === "unavailable"} className={`primary w-full ${styles.action}`}>Review contribution</button>
              </section>
            </form>
          </>
        ) : gift && (
          <section className={`sheet ${styles.summary}`} aria-labelledby="guest-step">
            <p className="eyebrow">Sample contribution</p>
            <h1 ref={heading} id="guest-step" tabIndex={-1}>{stage === "review" ? "Review your gift" : "Shagun sent!"}</h1>
            {stage === "thanks" && thankYouLines(gift.language).map(lang => <p key={lang} className="sub" lang={lang}>{thankYous[lang]}</p>)}
            <dl>
              <div><dt>For</dt><dd>{gift.wish.name}</dd></div>
              <div><dt>Amount</dt><dd>{formatAmount(gift.paise)}</dd></div>
              <div><dt>From</dt><dd>{gift.name || "Anonymous"}</dd></div>
            </dl>
            {stage === "review" ? <>
              <p className="hint">This is a simulation. It won’t open a UPI app or transfer money.</p>
              {saveError && <p className="error" role="alert">{saveError}</p>}
              <button type="button" className="primary w-full" onClick={simulate} disabled={saving}>{saving ? "Saving demo gift…" : "Simulate UPI payment"}</button>
              <button type="button" className={`quiet w-full ${styles.action}`} disabled={saving || !!submissionKey.current} onClick={() => { setSaveError(""); nextFocus.current = "amount"; setStage("wishlist"); }}>Edit details</button>
            </> : <>
              <p className="hint">{sample ? "Demo complete. No money moved and nothing was saved to a server." : "Saved to the couple’s private demo ledger. No money moved."}</p>
              <button type="button" className="primary w-full" onClick={startOver}>Back to wishlist</button>
            </>}
          </section>
        )}
      </main>
    </>
  );
}
