"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatAmount, parseAmount, publicDemo, thankYous, type ThankYouLanguage } from "./guest-model";
import styles from "./guest.module.css";

type Wish = (typeof publicDemo.wishes)[number];
type Gift = { wish: Wish; paise: number; name: string; language: ThankYouLanguage };
type Stage = "wishlist" | "review" | "thanks";

export default function GuestEnvelope() {
  const [stage, setStage] = useState<Stage>("wishlist");
  const [wish, setWish] = useState<Wish>(publicDemo.wishes[0]);
  const [amount, setAmount] = useState("");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<ThankYouLanguage>("en");
  const [error, setError] = useState("");
  const [gift, setGift] = useState<Gift | null>(null);
  const nextFocus = useRef<"title" | "amount" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const submitted = useRef(false);

  useEffect(() => {
    if (nextFocus.current === "title") heading.current?.focus();
    if (nextFocus.current === "amount") amountInput.current?.focus();
    nextFocus.current = null;
  }, [stage]);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const paise = parseAmount(amount);
    if (paise === null) {
      setError("Enter a positive amount in rupees with up to two decimal places.");
      amountInput.current?.focus();
      return;
    }
    setError("");
    setGift({ wish, paise, name: name.trim().slice(0, 100), language });
    nextFocus.current = "title";
    setStage("review");
  }

  function simulate() {
    if (stage !== "review" || !gift || submitted.current) return;
    submitted.current = true;
    nextFocus.current = "title";
    setStage("thanks");
  }

  function startOver() {
    submitted.current = false;
    setGift(null);
    setWish(publicDemo.wishes[0]);
    setAmount("");
    setName("");
    setLanguage("en");
    setError("");
    nextFocus.current = "title";
    setStage("wishlist");
  }

  return (
    <>
      <header className="top"><div className="shell top-inner"><span className="brand"><span aria-hidden="true">✦</span> shagun.</span><span className="badge">Demo · No real payment</span></div></header>
      <main className={`shell ${styles.main}`}>
        {stage === "wishlist" ? (
          <>
            <div className={styles.invite}>
              <p className="eyebrow">With love from</p>
              <h1 ref={heading} tabIndex={-1}>{publicDemo.couple}</h1>
              <p className="sub">The best gift is having you with us. If you’d like to send a little shagun, here are a few things we’re dreaming about.</p>
            </div>
            <form onSubmit={review} noValidate>
              <fieldset className={styles.wishes}>
                <legend><h2>Our wishlist</h2></legend>
                {publicDemo.wishes.map(item => (
                  <label key={item.id} className={styles.wish}>
                    <input type="radio" name="wish" checked={wish.id === item.id} onChange={() => setWish(item)} />
                    <span className={styles.wishText}><strong>{item.name}</strong><span>{item.note}</span><span className={styles.target}>Gift goal: {formatAmount(item.targetPaise)}</span></span>
                  </label>
                ))}
              </fieldset>
              <section className="sheet" aria-labelledby="gift-details">
                <p className="eyebrow">Your envelope</p>
                <h2 id="gift-details">Send a little shagun</h2>
                <label htmlFor="guest-amount">Your amount (₹)</label>
                <input ref={amountInput} id="guest-amount" inputMode="decimal" placeholder="501" value={amount} maxLength={10} aria-invalid={!!error} aria-describedby={error ? "amount-error" : "amount-hint"} onChange={e => { setAmount(e.target.value); setError(""); }} />
                {error ? <p id="amount-error" className="error" role="alert">{error}</p> : <p id="amount-hint" className="hint">Any positive amount is welcome. The gift goal isn’t a minimum.</p>}
                <label htmlFor="guest-name">Your name (optional)</label>
                <input id="guest-name" placeholder="Leave blank to stay anonymous" value={name} maxLength={100} onChange={e => setName(e.target.value)} />
                <label htmlFor="guest-language">Thank-you language</label>
                <select id="guest-language" value={language} onChange={e => setLanguage(e.target.value as ThankYouLanguage)}>
                  <option value="en">English</option><option value="kn">Kannada</option><option value="gu">Gujarati</option>
                </select>
                <button type="submit" className={`primary w-full ${styles.action}`}>Review contribution</button>
              </section>
            </form>
          </>
        ) : gift && (
          <section className={`sheet ${styles.summary}`} aria-labelledby="guest-step">
            <p className="eyebrow">Sample contribution</p>
            <h1 ref={heading} id="guest-step" tabIndex={-1}>{stage === "review" ? "Review your gift" : "Shagun sent!"}</h1>
            {stage === "thanks" && <p className="sub" lang={gift.language}>{thankYous[gift.language]}</p>}
            <dl>
              <div><dt>For</dt><dd>{gift.wish.name}</dd></div>
              <div><dt>Amount</dt><dd>{formatAmount(gift.paise)}</dd></div>
              <div><dt>From</dt><dd>{gift.name || "Anonymous"}</dd></div>
            </dl>
            {stage === "review" ? <>
              <p className="hint">This is a simulation. It won’t open a UPI app or transfer money.</p>
              <button type="button" className="primary w-full" onClick={simulate}>Simulate UPI payment</button>
              <button type="button" className={`quiet w-full ${styles.action}`} onClick={() => { nextFocus.current = "amount"; setStage("wishlist"); }}>Edit details</button>
            </> : <>
              <p className="hint">Demo complete. No money moved and nothing was saved to a server.</p>
              <button type="button" className="primary w-full" onClick={startOver}>Back to wishlist</button>
            </>}
          </section>
        )}
      </main>
    </>
  );
}
