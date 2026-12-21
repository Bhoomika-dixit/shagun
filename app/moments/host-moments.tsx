"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { momentFields, subjects, type ReviewMoment } from "./shared";
import styles from "./moments.module.css";

export default function HostMoments({ client, hostId }: { client: SupabaseClient; hostId: string }) {
  const [rows, setRows] = useState<ReviewMoment[] | null>(null);
  const [settings, setSettings] = useState<{ published: boolean; accepting: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    const [wedding, setting, moments] = await Promise.all([
      client.from("weddings").select("published").eq("host_id", hostId).maybeSingle(),
      client.from("wedding_moment_settings").select("accepting").eq("host_id", hostId).maybeSingle(),
      client.from("wedding_moments").select(momentFields + ",consent,display,created_at").eq("host_id", hostId).order("created_at", { ascending: false }).order("id").limit(500),
    ]);
    if (version !== request.current) return false;
    if (wedding.error || setting.error || moments.error) {
      setError("Couldn’t load wedding memories. Try refreshing.");
      return false;
    }
    setSettings({ published: !!wedding.data?.published, accepting: !!setting.data?.accepting });
    setRows((moments.data ?? []) as unknown as ReviewMoment[]);
    return true;
  }, [client, hostId]);
  useEffect(() => {
    void refresh();
    return () => { request.current++; };
  }, [refresh]);

  async function change(accepting: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await client.from("wedding_moment_settings").upsert({ host_id: hostId, accepting }).select("accepting").single();
      if (error) throw error;
      if (await refresh()) setNotice(accepting ? "Guests can now share memories on your invite." : "New memories are paused.");
    } catch { setError("Couldn’t update memory collection. Refresh before retrying."); }
    finally { setBusy(false); }
  }
  async function moderate(row: ReviewMoment) {
    const display = !row.display;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error } = await client.from("wedding_moments").update({ display }).eq("host_id", hostId).eq("id", row.id).eq("display", row.display).select("id").maybeSingle();
      if (error || !data) throw error ?? new Error();
      setRows(items => items?.map(item => item.id === row.id ? { ...item, display } : item) ?? null);
      setNotice(display ? "Approved for the wedding screen." : "Hidden from the wedding screen.");
    } catch { setError("Couldn’t update that memory. Refresh before retrying."); }
    finally { setBusy(false); }
  }
  return <>
    <p className="eyebrow">Wedding screen</p>
    <h1 id="studio-title" tabIndex={-1}>Wedding memories</h1>
    <p className="sub">Guests can leave a story and a note from your invitation. Only notes with guest permission and your approval appear on the projector.</p>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="saved">{notice}</p>}
    <section className="sheet">
      {!settings ? <p>{error ? "Memory settings unavailable." : "Loading memory settings…"}</p> :
        <><p><strong>{settings.published && settings.accepting ? "Accepting memories" : "Memory submissions paused"}</strong></p>
        {!settings.published && <p className="hint">Publish your guest link first. Pausing your invite also pauses new memories.</p>}
        <button className="secondary" disabled={busy || (!settings.published && !settings.accepting)} onClick={() => void change(!settings.accepting)}>{settings.accepting ? "Pause memories" : "Allow guests to share"}</button></>}
      <div className={styles.controls}>
        <Link className="quiet" href="/moments/projector" target="_blank" rel="noopener noreferrer">Open projector in a new tab</Link>
        <button type="button" className="quiet" disabled={busy} onClick={() => { setError(""); setNotice(""); setBusy(true); void refresh().finally(() => setBusy(false)); }}>Refresh list</button>
      </div>
    </section>
    {rows?.length === 0 && <p className="hint">No guest memories yet.</p>}
    {rows?.map(row => <article className="sheet" key={row.id}>
      <p className="eyebrow">{subjects[row.about]}</p>
      <h2 dir="auto">{row.guest_name || "Anonymous guest"}</h2>
      <p className={styles.text} dir="auto">{row.memory}</p>
      <p className={styles.text} dir="auto">{row.note}</p>
      <p className="hint">{row.display ? "On the projector" : row.consent ? "Ready to review" : "Private · for the couple only"}</p>
      {row.consent && <button type="button" className="secondary" disabled={busy} onClick={() => void moderate(row)}>{row.display ? "Hide from projector" : "Approve for projector"}</button>}
    </article>)}
  </>;
}
