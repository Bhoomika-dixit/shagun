"use client";

import DemoLedgerPanel from "./demo-ledger-panel";
import GuestLinkPanel from "./guest-link-panel";

import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { demoDraft, emptyDraft, languages, toDraft, validateDraft, type Guest, type HostDraft, type HostSetup, type Language, type Wish } from "./host-model";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const canDemo = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_ENABLE_HOST_DEMO === "true";
const demoStorage = "shagun.host.sample.v1";
const supabase = (() => {
  if (!url || !key || !key.startsWith("sb_publishable_")) return null;
  try { return createClient(url, key); } catch { return null; }
})();

export default function HostPage() {
  const [authReady, setAuthReady] = useState(!supabase);
  const [session, setSession] = useState<Session | null>(null);
  const [demo, setDemo] = useState(false);
  const [draft, setDraft] = useState<HostDraft>(emptyDraft);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [loadedHost, setLoadedHost] = useState<string | undefined>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const pendingFocus = useRef<string | null>(null);
  const hostId = session?.user.id;

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAuthReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !hostId) return;
    let current = true;
    async function load() {
      if (!supabase) return;
      setChecking(true);
      setLoadFailed(false);
      setError("");
      setSaved("");
      setDraft(emptyDraft);
      try {
        const { data, error } = await supabase.from("host_setups").select("setup").eq("host_id", hostId).maybeSingle();
        if (error) throw error;
        if (current && data) setDraft(toDraft(data.setup as HostSetup));
      } catch {
        if (current) {
          setLoadFailed(true);
          setError("Couldn’t load your setup. Check your connection or Supabase setup, then try again.");
        }
      } finally {
        if (current) { setLoadedHost(hostId); setChecking(false); }
      }
    }
    void load();
    return () => { current = false; };
  }, [hostId, retry]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  }, [draft]);

  function edit(update: (previous: HostDraft) => HostDraft) {
    setSaved("");
    setError("");
    setDraft(update);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      setPassword("");
    } catch {
      setError("Couldn’t sign in. Check the email and password and try again.");
    } finally { setBusy(false); }
  }

  function startDemo() {
    setError("");
    setSaved("");
    try {
      const cached = localStorage.getItem(demoStorage);
      setDraft(cached ? toDraft(JSON.parse(cached) as HostSetup) : demoDraft);
    } catch { setDraft(demoDraft); }
    setDemo(true);
  }

  async function signOut() {
    setError("");
    setSaved("");
    if (demo) {
      setDemo(false);
      setDraft(emptyDraft);
      return;
    }
    setBusy(true);
    try {
      const { error } = (await supabase?.auth.signOut({ scope: "local" })) ?? { error: null };
      if (error) throw error;
      setDraft(emptyDraft);
    } catch { setError("Couldn’t sign out. Try again."); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!demo && (checking || loadFailed || loadedHost !== hostId))) return;
    setSaved("");
    setError("");
    const result = validateDraft(draft);
    if ("error" in result) {
      setError(result.error);
      document.getElementById(result.field)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (demo) localStorage.setItem(demoStorage, JSON.stringify(result.data));
      else if (supabase && hostId) {
        const { error } = await supabase.from("host_setups").upsert({ host_id: hostId, setup: result.data });
        if (error) throw error;
      } else throw new Error("Not signed in");
      setSaved(demo ? "Sample setup saved in this browser." : "Wedding setup saved.");
    } catch { setError("Couldn’t save your setup. Your edits are still here. Try again."); }
    finally { setBusy(false); }
  }

  function addGuest() {
    const id = crypto.randomUUID();
    pendingFocus.current = "guest-" + id;
    edit(d => ({ ...d, guests: [...d.guests, { id, name: "", language: "" }] }));
  }
  function addWish() {
    const id = crypto.randomUUID();
    pendingFocus.current = "wish-" + id;
    edit(d => ({ ...d, wishes: [...d.wishes, { id, name: "", target: "" }] }));
  }
  function changeGuest(id: string, patch: Partial<Guest>) {
    edit(d => ({ ...d, guests: d.guests.map(g => g.id === id ? { ...g, ...patch } : g) }));
  }
  function changeWish(id: string, patch: Partial<Wish>) {
    edit(d => ({ ...d, wishes: d.wishes.map(w => w.id === id ? { ...w, ...patch } : w) }));
  }

  const signedIn = !!session || demo;
  return (
    <>
      <header className="top"><div className="shell top-inner">
        <span className="brand"><span aria-hidden="true">✦</span> shagun.</span>
        {signedIn ? <button type="button" className="quiet" disabled={busy} onClick={signOut}>{demo ? "Exit sample" : "Sign out"}</button> : <span className="badge">Host studio</span>}
      </div></header>
      <main className="shell">
        {!authReady ? <p role="status">Checking your sign-in…</p> : !signedIn ? (
          <section className="login sheet">
            <p className="eyebrow">For the couple</p>
            <h1>A little shagun.<br />A lot of love.</h1>
            <p className="sub">Set up a wedding wishlist that feels more personal than a cash envelope.</p>
            <form onSubmit={signIn}>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
              <label htmlFor="password">Password</label>
              <input id="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
              <button type="submit" className="primary w-full" disabled={busy || !supabase}>{busy ? "Signing in…" : "Sign in to your wedding"}</button>
            </form>
            {!supabase && <p className="hint">Host sign-in needs a Supabase project. See the setup steps in the README.</p>}
            {canDemo && !supabase && <button type="button" className="quiet w-full" onClick={startDemo}>Try with sample data</button>}
            {error && <p role="alert" className="error">{error}</p>}
          </section>
        ) : (
          <>
            <div className="intro">
              <p className="eyebrow">{demo ? "Sample mode · this browser only" : "Your host studio"}</p>
              <h1>Make it yours.</h1>
              <p className="sub">Add your people, the gifts you’re saving for, and where the shagun should go.</p>
            </div>
            {!demo && (checking || loadedHost !== hostId) ? <p role="status">Loading your wedding setup…</p> : loadFailed ? (
              <div className="sheet"><p role="alert" className="error">{error}</p><button className="secondary" onClick={() => setRetry(n => n + 1)}>Try again</button></div>
            ) : (
              <form onSubmit={save} noValidate>
                <fieldset disabled={busy}>
                  <section className="sheet">
                    <p className="eyebrow">01 · The couple</p>
                    <h2>Wedding details</h2>
                    <label htmlFor="couple">Couple’s names</label>
                    <input id="couple" placeholder="Aditi & Rohan" maxLength={100} value={draft.couple} onChange={e => edit(d => ({ ...d, couple: e.target.value }))} />
                  </section>
                  <section className="sheet">
                    <p className="eyebrow">02 · Your people</p>
                    <h2>Guest list <span className="count">{draft.guests.length}</span></h2>
                    <p className="hint">Guests who pick their name get a thank-you in this language and English. If no language is set, they get English.</p>
                    {draft.guests.map((guest, index) => <div className="entry" key={guest.id}>
                      <div className="entry-top"><span>Guest {index + 1}</span><button aria-label={`Remove guest ${index + 1}`} type="button" className="quiet" onClick={() => edit(d => ({ ...d, guests: d.guests.filter(g => g.id !== guest.id) }))}>Remove</button></div>
                      <div className="fields">
                        <div><label htmlFor={`guest-${guest.id}`}>Name</label><input id={`guest-${guest.id}`} placeholder="Meera Aunty" value={guest.name} maxLength={100} onChange={e => changeGuest(guest.id, { name: e.target.value })} /></div>
                        <div><label htmlFor={`language-${guest.id}`}>Thank-you language</label><select id={`language-${guest.id}`} value={guest.language} onChange={e => changeGuest(guest.id, { language: e.target.value as Language | "" })}><option value="">Not set</option>{Object.entries(languages).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></div>
                      </div>
                    </div>)}
                    <button type="button" className="secondary" onClick={addGuest} disabled={draft.guests.length >= 250}>+ Add guest</button>
                  </section>
                  <section className="sheet">
                    <p className="eyebrow">03 · Your wishes</p>
                    <h2>Wishlist <span className="count">{draft.wishes.length}</span></h2>
                    <p className="hint">Set a target for each gift. Guests will be able to contribute part of it.</p>
                    {draft.wishes.map((wish, index) => <div className="entry" key={wish.id}>
                      <div className="entry-top"><span>Wish {index + 1}</span><button aria-label={`Remove wish ${index + 1}`} type="button" className="quiet" onClick={() => edit(d => ({ ...d, wishes: d.wishes.filter(w => w.id !== wish.id) }))}>Remove</button></div>
                      <div className="fields">
                        <div><label htmlFor={`wish-${wish.id}`}>Gift name</label><input id={`wish-${wish.id}`} placeholder="Japan trip" value={wish.name} maxLength={100} onChange={e => changeWish(wish.id, { name: e.target.value })} /></div>
                        <div><label htmlFor={`target-${wish.id}`}>Target amount (₹)</label><input id={`target-${wish.id}`} inputMode="decimal" placeholder="75000" value={wish.target} maxLength={10} onChange={e => changeWish(wish.id, { target: e.target.value })} /></div>
                      </div>
                    </div>)}
                    <button type="button" className="secondary" onClick={addWish} disabled={draft.wishes.length >= 50}>+ Add wishlist item</button>
                  </section>
                  <section className="sheet">
                    <p className="eyebrow">04 · Receiving shagun</p>
                    <h2>UPI details</h2>
                    <label htmlFor="upi">UPI ID (optional for now)</label>
                    <input id="upi" autoCapitalize="none" spellCheck={false} placeholder="name@provider" value={draft.upi} maxLength={100} onChange={e => edit(d => ({ ...d, upi: e.target.value }))} />
                    <p className="hint">This saves a payment address only. It doesn’t verify the ID or move money.</p>
                  </section>
                </fieldset>
                <div className="save-row">
                  {error && <p role="alert" className="error">{error}</p>}
                  <p role="status" className={saved ? "saved" : "sr-only"}>{saved}</p>
                  <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : "Save wedding setup"}</button>
                </div>
              </form>
            )}
            {!demo && supabase && hostId && !checking && !loadFailed && loadedHost === hostId && (
              <div className="mt-4 space-y-4" key={hostId}>
                <GuestLinkPanel client={supabase} hostId={hostId} />
                <DemoLedgerPanel client={supabase} />
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
