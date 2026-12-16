"use client";

import UpiLedgerPanel from "./upi-ledger-panel";
import DemoLedgerPanel from "./demo-ledger-panel";
import GuestLinkPanel from "./guest-link-panel";

import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { demoDraft, emptyDraft, languages, readHostSetup, validateDraft, type Guest, type HostDraft, type Language, type Wish } from "./host-model";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const canDemo = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_ENABLE_HOST_DEMO === "true";
type HostView = "home" | "details" | "wishes" | "guests" | "upi" | "share" | "ledger";
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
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
  const [view, setView] = useState<HostView>("home");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [guestQuery, setGuestQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [revision, setRevision] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [needsRepair, setNeedsRepair] = useState(false);
  const [setupSaved, setSetupSaved] = useState(false);
  const pendingFocus = useRef<string | null>(null);
  const returnHomeAfterSave = useRef(false);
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
      setDirty(false);
      setSetupSaved(false);
      setRevision(null);
      setConflict(false);
      setNeedsRepair(false);
      setView("home");
      returnHomeAfterSave.current = false;
      try {
        const { data, error } = await supabase.from("host_setups").select("setup,revision").eq("host_id", hostId).maybeSingle();
        if (error) throw error;
        if (current && data) {
          const loaded = readHostSetup(data.setup);
          setDraft(loaded.draft);
          setRevision(data.revision);
          setDirty(loaded.needsRepair);
          setNeedsRepair(loaded.needsRepair);
          setSetupSaved(true);
        }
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
  }, [draft, expanded, view]);

  function navigate(next: HostView) {
    returnHomeAfterSave.current = false;
    setExpanded(null);
    setGuestQuery("");
    setSaved("");
    setError("");
    pendingFocus.current = "studio-title";
    setView(next);
  }

  function edit(update: (previous: HostDraft) => HostDraft) {
    setSaved("");
    setError("");
    setDirty(true);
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
      setDraft(cached ? readHostSetup(JSON.parse(cached)).draft : demoDraft);
    } catch { setDraft(demoDraft); }
    setDirty(false);
    setView("home");
    returnHomeAfterSave.current = false;
    setNeedsRepair(false);
    setDemo(true);
  }

  async function signOut() {
    setError("");
    setSaved("");
    if (demo) {
      setView("home");
      setDirty(false);
      setDemo(false);
      setDraft(emptyDraft);
      return;
    }
    setBusy(true);
    try {
      const { error } = (await supabase?.auth.signOut({ scope: "local" })) ?? { error: null };
      if (error) throw error;
      setView("home");
      setDirty(false);
      setDraft(emptyDraft);
    } catch { setError("Couldn’t sign out. Try again."); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict || (!demo && (checking || loadFailed || loadedHost !== hostId))) return;
    if (view === "wishes") returnHomeAfterSave.current = true;
    setSaved("");
    setError("");
    const result = validateDraft(draft);
    if ("error" in result) {
      setError(result.error);
      const field = result.field;
      const entity = draft.guests.find(g => field === `guest-${g.id}` || field === `language-${g.id}`)
        ?? draft.wishes.find(w => field === `wish-${w.id}` || field === `target-${w.id}`);
      const targetView = field.startsWith("guest-") || field.startsWith("language-") ? "guests"
        : field.startsWith("wish-") || field.startsWith("target-") ? "wishes" : field === "upi" ? "upi" : "details";
      setGuestQuery("");
      pendingFocus.current = field;
      setExpanded(entity?.id ?? null);
      setView(targetView);
      if (targetView === view && expanded === (entity?.id ?? null)) document.getElementById(field)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (demo) localStorage.setItem(demoStorage, JSON.stringify(result.data));
      else if (supabase && hostId) {
        const { data, error } = await supabase.rpc("save_host_setup", {
          new_setup: result.data,
          expected_revision: revision,
        });
        if (error) throw error;
        if (data === null) {
          setConflict(true);
          return;
        }
        setRevision(data);
      } else throw new Error("Not signed in");
      setDirty(false);
      setNeedsRepair(false);
      setSetupSaved(true);
      if (returnHomeAfterSave.current) {
        navigate("home");
        setSaved("Wishlist saved.");
      } else {
        setSaved(demo ? "Sample setup saved in this browser." : "Wedding setup saved.");
      }
    } catch { setError("Couldn’t save your setup. Your edits are still here. Try again."); }
    finally { setBusy(false); }
  }

  function addGuest() {
    const id = crypto.randomUUID();
    setGuestQuery("");
    setExpanded(id);
    pendingFocus.current = "guest-" + id;
    edit(d => ({ ...d, guests: [...d.guests, { id, name: "", language: "" }] }));
  }
  function addWish() {
    const id = crypto.randomUUID();
    setExpanded(id);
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
  const available = demo || (!!hostId && loadedHost === hostId && !checking && !loadFailed);
  const showEditor = ["details", "wishes", "guests", "upi"].includes(view);
  const sections: { view: HostView; title: string; description: string; icon: string }[] = [
    {view:"wishes", title:"Wishlist", description:draft.wishes.length ? `${draft.wishes.length} ${draft.wishes.length === 1 ? "wish" : "wishes"}` : "Add a wish guests can contribute toward", icon:"♡"},
    {view:"guests", title:"Guest list", description:`${draft.guests.length} ${draft.guests.length === 1 ? "guest" : "guests"} · Optional languages`, icon:"☷"},
    {view:"upi", title:"UPI details", description:draft.directUpi ? "Direct gifts · publish changes to apply" : draft.upi ? "UPI ID saved privately" : "Optional · direct gifts", icon:"✦"},
  ];
  const actions = [
    ...sections,
    {view:"details" as const, title:"Wedding details", description:"Edit the couple’s names", icon:"◇"},
    ...(!demo ? [{view:"ledger" as const, title:"Gift ledger", description:"Private UPI and demo gift history", icon:"▤"}] : []),
  ];
  const title = actions.find(action => action.view === view)?.title;

  return (
    <>
      <header className="top"><div className="shell top-inner">
        {signedIn && view !== "home"
          ? <button className="back-link" type="button" disabled={busy} onClick={() => navigate("home")}><span aria-hidden="true">‹</span> Your wedding</button>
          : <span className="brand"><span aria-hidden="true">✦</span> shagun.</span>}
        <span className="badge">Host</span>
      </div></header>
      <main className={`shell studio ${!signedIn ? "studio-login" : ""}`}>
        {!authReady ? <p role="status">Checking your sign-in…</p> : !signedIn ? <>
          <div className="wedding-banner">
            <span className="banner-star" aria-hidden="true">✦</span>
            <p className="eyebrow">Host studio</p>
            <h1>Set up your wedding</h1>
            <p className="sub">Your wishlist, invite link and gifts.</p>
          </div>
          <section aria-labelledby="signin-heading">
            <h2 id="signin-heading">Sign in</h2>
            <p className="sub">Use your existing host account.</p>
            <form onSubmit={signIn}>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" placeholder="you@example.com" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
              <label htmlFor="password">Password</label>
              <input id="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
              <button type="submit" className="primary w-full studio-save" disabled={busy || !supabase}>{busy ? "Signing in…" : "Sign in"}</button>
            </form>
            {!supabase && <p className="hint">Host sign-in needs a Supabase project. See the setup steps in the README.</p>}
            {canDemo && !supabase && <button type="button" className="quiet w-full" onClick={startDemo}>Try with sample data</button>}
            {error && <p role="alert" className="error">{error}</p>}
            <p className="studio-caption">Guests don’t need an account.</p>
          </section>
        </> : !available ? (
          loadFailed ? <div className="sheet"><p role="alert" className="error">{error}</p><button className="secondary" onClick={() => setRetry(n => n + 1)}>Try again</button></div> : <p role="status">Loading your wedding setup…</p>
        ) : <>
          {needsRepair && <p role="alert" className="error">Some saved setup fields could not be loaded. Review all setup sections before saving the recovered setup.</p>}
          {conflict && <div role="alert" className="sheet">
            <p>Your setup changed in another tab. Your edits are still here. Copy any edits you want to keep before loading the latest setup.</p>
            <button type="button" className="secondary" onClick={() => setRetry(n => n + 1)}>Discard edits and load latest</button>
          </div>}
          {view === "home" && <div className="studio-heading">
            <p className="eyebrow">{demo ? "Sample mode" : "Your wedding"}</p>
            <h1 id="studio-title" tabIndex={-1}>{draft.couple.trim() || "Set up your wedding"}</h1>
            {dirty && <p className="hint">You have unsaved edits. Open a setup section to save them.</p>}
            <p role="status" className={saved ? "saved" : "sr-only"}>{saved}</p>
          </div>}
          {!demo && supabase && hostId && (view === "home" || view === "share") && (
            <GuestLinkPanel key={hostId} client={supabase} hostId={hostId} compact={view === "home"} onOpen={() => navigate("share")}
              couple={draft.couple.trim()} wishes={draft.wishes} dirty={dirty || conflict} setupSaved={setupSaved} />
          )}
          {view === "home" && <>
            <section aria-labelledby="setup-heading">
              <h2 id="setup-heading" className="setup-heading">Wedding setup</h2>
              <div className="studio-rows">
                {actions.map(action => <button key={action.view} type="button" className="studio-row" onClick={() => navigate(action.view)}>
                  <span className="studio-icon" aria-hidden="true">{action.icon}</span>
                  <span><strong>{action.title}</strong><small>{action.description}</small></span>
                  <span className="row-chevron" aria-hidden="true">›</span>
                </button>)}
              </div>
            </section>
            {error && <p role="alert" className="error">{error}</p>}
            <button type="button" className="quiet studio-save" disabled={busy} onClick={signOut}>{demo ? "Exit sample" : "Sign out"}</button>
          </>}
          {showEditor && <>
            <div className="studio-heading">
              <p className="eyebrow">Wedding setup</p>
              <div className="studio-title-row">
                <h1 id="studio-title" tabIndex={-1}>{title}</h1>
                {view === "wishes" && <button type="button" className="secondary studio-add-wish"
                  aria-label="Add a wish" onClick={addWish} disabled={busy || draft.wishes.length >= 50}>
                  <span aria-hidden="true">+</span>
                </button>}
              </div>
            </div>
            <form onSubmit={save} noValidate>
              <fieldset disabled={busy}>
                {view === "details" && <section className="sheet">
                  <label htmlFor="couple">Couple’s names</label>
                  <input id="couple" placeholder="Aditi & Rohan" maxLength={100} value={draft.couple} onChange={e => edit(d => ({...d, couple:e.target.value}))} />
                </section>}
                {view === "guests" && <>
                  <p className="hint">Guests who select their name get a thank-you in this language and English. Publish the wishlist to apply saved guest-list changes. No language set? They’ll see English.</p>
                  <label htmlFor="guest-search">Find a guest</label>
                  <input id="guest-search" type="search" placeholder="Search the guest list" value={guestQuery} onChange={e => setGuestQuery(e.target.value)} />
                  <button type="button" className="secondary w-full" onClick={addGuest} disabled={draft.guests.length >= 250}>Add a guest</button>
                  {!draft.guests.length && <p className="hint">No guests yet. A guest list is optional.</p>}
                  {draft.guests.map((guest, index) => !guestQuery || expanded === guest.id || !guest.name || guest.name.toLowerCase().includes(guestQuery.trim().toLowerCase()) ? <details open={expanded === guest.id} key={guest.id} className="studio-details">
                    <summary className="studio-row" onClick={e => {e.preventDefault(); setExpanded(expanded === guest.id ? null : guest.id);}}>
                      <span className="studio-icon" aria-hidden="true">☷</span>
                      <span><strong>{guest.name || "New guest"}</strong><small>{guest.language ? languages[guest.language] : "No language set"}</small></span>
                      <span className="row-chevron" aria-hidden="true">›</span>
                    </summary>
                    <div className="studio-fields">
                      <label htmlFor={`guest-${guest.id}`}>Name</label>
                      <input id={`guest-${guest.id}`} value={guest.name} maxLength={100} placeholder="Maya Auntie" onChange={e => changeGuest(guest.id,{name:e.target.value})} />
                      <label htmlFor={`language-${guest.id}`}>Thank-you language</label>
                      <select id={`language-${guest.id}`} value={guest.language} onChange={e => changeGuest(guest.id,{language:e.target.value as Language | ""})}><option value="">Not set (English)</option>{Object.entries(languages).map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select>
                      <button aria-label={`Remove guest ${index+1}`} type="button" className="quiet" onClick={() => edit(d => ({...d,guests:d.guests.filter(g=>g.id!==guest.id)}))}>Remove guest</button>
                    </div>
                  </details> : null)}
                </>}
                {view === "wishes" && <>
                  <p className="hint">Guests can contribute any amount. The goal isn’t a minimum.</p>
                  {!draft.wishes.length && <p className="hint">Tap + to add your first wish.</p>}
                  {draft.wishes.map((wish, index) => <details open={expanded === wish.id} key={wish.id} className="studio-details">
                    <summary className="studio-row" onClick={e => {e.preventDefault(); setExpanded(expanded === wish.id ? null : wish.id);}}>
                      <span className="studio-icon" aria-hidden="true">♡</span>
                      <span><strong>{wish.name || "New wish"}</strong><small>{wish.target && Number(wish.target) > 0 ? `${rupees.format(Number(wish.target))} goal` : "No amount set"}</small></span>
                      <span className="row-chevron" aria-hidden="true">›</span>
                    </summary>
                    <div className="studio-fields">
                      <label htmlFor={`wish-${wish.id}`}>Gift name</label>
                      <input id={`wish-${wish.id}`} value={wish.name} maxLength={100} placeholder="Japan trip" onChange={e => changeWish(wish.id,{name:e.target.value})} />
                      <label htmlFor={`target-${wish.id}`}>Target amount (₹)</label>
                      <input id={`target-${wish.id}`} inputMode="decimal" value={wish.target} maxLength={10} placeholder="75000" onChange={e => changeWish(wish.id,{target:e.target.value})} />
                      <button aria-label={`Remove wish ${index+1}`} type="button" className="quiet" onClick={() => edit(d => ({...d,wishes:d.wishes.filter(w=>w.id!==wish.id)}))}>Remove wish</button>
                    </div>
                  </details>)}
                </>}
                {view === "upi" && <>
                  <p className="hint">Guests can pay the couple directly after you enable and publish UPI gifts.</p>
                  <section className="sheet">
                    <label htmlFor="upi">Your UPI ID</label>
                    <input id="upi" autoCapitalize="none" spellCheck={false} placeholder="name@bank" value={draft.upi} maxLength={100} onChange={e => edit(d => ({...d,upi:e.target.value}))} />
                    <label className="flex items-start gap-2"><input className="!w-auto" type="checkbox" checked={draft.directUpi === true} disabled={demo} onChange={e => edit(d => ({...d, directUpi:e.target.checked}))} /> Share this UPI ID with anyone who has your wedding invite</label>
                    <p className="hint">Save UPI details, then publish the wishlist to apply. Guests pay you directly; Shagun does not verify the transfer.</p>
                  </section>
                </>}
              </fieldset>
              {error && <p role="alert" className="error">{error}</p>}
              <p role="status" className={saved ? "saved" : "sr-only"}>{saved}</p>
              <button type="submit" className="primary w-full studio-save" disabled={busy || conflict}>{busy ? "Saving…" : `Save ${view === "wishes" ? "wishlist" : view === "guests" ? "guest list" : view === "upi" ? "UPI details" : "wedding details"}`}</button>
            </form>
          </>}
          {view === "ledger" && !demo && supabase && <><h1 id="studio-title" tabIndex={-1}>Gift ledger</h1><UpiLedgerPanel key={hostId} client={supabase} /><DemoLedgerPanel key={hostId} client={supabase} /></>}
        </>}
      </main>
    </>
  );
}
