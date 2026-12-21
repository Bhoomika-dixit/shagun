"use client";

import { useRef, useState, type FormEvent } from "react";
import { subjects, type About } from "./shared";
import styles from "./moments.module.css";

export default function GuestMoment({ linkToken }: { linkToken: string }) {
  const [guest, setGuest] = useState("");
  const [about, setAbout] = useState<About>("both");
  const [memory, setMemory] = useState("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ text: string; id: string } | null>(null);
  const sending = useRef(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (!memory.trim() || !note.trim()) {
      setError("Add a memory and a note before sending.");
      return;
    }
    const params = { link_token: linkToken, from_name: guest.trim(), about_whom: about, favorite_memory: memory.trim(), heartfelt_note: note.trim(), projector_consent: consent };
    const text = JSON.stringify(params);
    if (attempt.current?.text !== text) attempt.current = { text, id: crypto.randomUUID() };
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(new URL("/rest/v1/rpc/submit_wedding_moment", process.env.NEXT_PUBLIC_SUPABASE_URL), {
        method: "POST",
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, request_id: attempt.current.id }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result === "saved") {
        setSent(true);
        setMemory(""); setNote(""); setGuest(""); setAbout("both"); setConsent(false);
      } else if (result === "closed") setError("The couple isn’t accepting memories right now.");
      else if (result === "full") setError("The memory book is full. You can still share your note with the couple directly.");
      else if (result === "invalid") setError("Check the memory and note, then try again.");
      else throw new Error();
    } catch {
      setError("Couldn’t confirm your memory was saved. Try again; the same submission won’t be counted twice.");
    } finally {
      setBusy(false);
      sending.current = false;
    }
  }

  return <details className={styles.guest}>
    <summary className="studio-row">
      <span className="studio-icon" aria-hidden="true">♡</span>
      <span><strong>Share a wedding memory</strong><small>Leave a story and a note. No gift needed.</small></span>
      <span className="row-chevron" aria-hidden="true">›</span>
    </summary>
    {sent ? <div className={styles.form}><p role="status" className="saved">Your memory was sent to the couple.</p></div> :
      <form className={styles.form} onSubmit={send}>
        <fieldset disabled={busy}>
          <label htmlFor="memory-name">Your name (optional)</label>
          <input id="memory-name" value={guest} onChange={e => setGuest(e.target.value)} maxLength={60} autoComplete="name" />
          <label htmlFor="memory-about">Who’s the memory about?</label>
          <select id="memory-about" value={about} onChange={e => setAbout(e.target.value as About)}>
            {Object.entries(subjects).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
          </select>
          <label htmlFor="memory-story">A favorite moment</label>
          <textarea id="memory-story" rows={3} required maxLength={320} value={memory} onChange={e => setMemory(e.target.value)} placeholder="Remember when we…" />
          <label htmlFor="memory-message">A note for the couple</label>
          <textarea id="memory-message" rows={3} required maxLength={240} value={note} onChange={e => setNote(e.target.value)} placeholder="What would you love to tell them?" />
          <label className={styles.check}><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> <span>The couple can show my story, note and name on the wedding screen.</span></label>
          <p className="hint">Leave this unchecked to share only with the couple.</p>
          <button type="submit" className="primary w-full">{busy ? "Sending…" : "Send to the couple"}</button>
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
      </form>}
  </details>;
}
