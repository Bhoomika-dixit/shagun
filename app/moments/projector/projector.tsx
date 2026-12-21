"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../../browser-supabase";
import { momentFields, subjects, type Moment } from "../shared";
import styles from "../moments.module.css";

export default function Projector() {
  const [host, setHost] = useState<string | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setHost(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  return typeof host === "string" ? <Slideshow key={host} host={host} /> :
    <main className={styles.projector}>
      <div><p className={styles.kicker}>Shagun · Wedding memories</p>
        <h1>{host === undefined ? "Opening the wedding screen…" : "Sign in as the host"}</h1>
        {host === null && <Link href="/" className="quiet">Go to host sign-in</Link>}
      </div>
    </main>;
}

function Slideshow({ host }: { host: string }) {
  const [cards, setCards] = useState<Moment[]>([]);
  const [selected, setSelected] = useState("");
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [fullScreenError, setFullScreenError] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    let busy = false;
    async function poll() {
      if (!client || busy) return;
      busy = true;
      try {
        const { data, error } = await client.from("wedding_moments").select(momentFields)
          .eq("host_id", host).eq("display", true).eq("consent", true)
          .order("created_at").order("id").limit(500).abortSignal(AbortSignal.timeout(7000));
        if (error) throw error;
        if (!active) return;
        const updated = (data ?? []) as unknown as Moment[];
        setCards(current => current.length === updated.length && current.every((card, index) => card.id === updated[index]?.id) ? current : updated);
        setStatus("ready");
      } catch {
        if (!active) return;
        setStatus("offline");
        setCards([]);
      } finally { busy = false; }
    }
    void poll();
    const interval = window.setInterval(poll, 3000);
    return () => { active = false; window.clearInterval(interval); };
  }, [host]);

  const card = cards.find(entry => entry.id === selected) ?? cards[0];
  const index = card ? cards.indexOf(card) : 0;
  useEffect(() => {
    if (paused || cards.length < 2) return;
    const timer = window.setTimeout(() => setSelected(cards[(index + 1) % cards.length].id), 12000);
    return () => window.clearTimeout(timer);
  }, [paused, cards, index]);

  async function fullScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      setFullScreenError(false);
    } catch { setFullScreenError(true); }
  }

  return <main className={styles.projector}>
    <p className={styles.kicker}>✦ &nbsp; Shagun · Wedding memories &nbsp; ✦</p>
    {card ? <article className={styles.slide} key={card.id}>
      <p className={styles.kicker}>{card.about === "both" ? "About the couple" : `About the ${subjects[card.about].toLowerCase()}`}</p>
      <p className={styles.story} dir="auto">“{card.memory}”</p>
      <p className={styles.note} dir="auto">{card.note}</p>
      <p className={styles.signature} dir="auto">From {card.guest_name || "an anonymous guest"}</p>
    </article> :
      <article className={styles.slide}><h1>Wedding memories</h1>
        <p>{status === "offline" ? "Reconnecting to the wedding screen…" : status === "loading" ? "Opening the wedding screen…" : "Approved stories will appear here."}</p>
      </article>}
    <div className={styles.projectorControls}>
      {cards.length > 1 && <>
        <button type="button" onClick={() => setSelected(cards[(index + cards.length - 1) % cards.length].id)}>Previous</button>
        <span>{index + 1} / {cards.length}</span>
        <button type="button" onClick={() => setSelected(cards[(index + 1) % cards.length].id)}>Next</button>
        <button type="button" onClick={() => setPaused(value => !value)}>{paused ? "Resume" : "Pause"}</button>
      </>}
      {typeof document !== "undefined" && document.fullscreenEnabled && <button type="button" onClick={() => void fullScreen()}>Toggle fullscreen</button>}
    </div>
    {fullScreenError && <p role="status">Fullscreen is unavailable. Use your browser’s fullscreen option.</p>}
  </main>;
}
