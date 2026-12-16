"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatAmount } from "./guest/guest-model";

type Report = { id: string; wish_name: string; amount_paise: number; display_name: string | null; reference: string; confirmed: boolean };
const columns = "id,wish_name,amount_paise,display_name,reference,confirmed,created_at";

export default function UpiLedgerPanel({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<Report[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirming = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await client.from("upi_gifts").select(columns)
          .order("confirmed").order("created_at", { ascending: false }).limit(100).abortSignal(controller.signal);
        if (error) throw error;
        if (!controller.signal.aborted) setRows(data ?? []);
      } catch {
        if (!controller.signal.aborted) setError("Couldn’t load UPI gifts. Refresh to try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [client, revision]);

  async function confirm(report: Report) {
    if (confirming.current || review !== report.id || report.confirmed) return;
    confirming.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const { data, error } = await client.from("upi_gifts").update({ confirmed: true })
        .eq("id", report.id).eq("confirmed", false).select(columns).maybeSingle();
      if (error || !data?.confirmed) throw error ?? new Error("Not confirmed");
      setRows(current => current.map(row => row.id === report.id ? data : row));
      setReview(null);
      setNotice("Gift marked as received.");
    } catch {
      setError("Couldn’t confirm this gift. Refresh to check its current status.");
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  }

  return <section className="sheet" aria-labelledby="upi-ledger-heading">
    <p className="eyebrow">Private to you</p>
    <h2 id="upi-ledger-heading">UPI gifts</h2>
    <p className="hint">Check the amount and reference in your own UPI or bank app before marking a gift as received.</p>
    <button className="secondary" type="button" disabled={busy || loading} onClick={() => {
      setLoading(true); setError(""); setReview(null); setNotice(""); setRevision(n => n + 1);
    }}>Refresh UPI gifts</button>
    {error && <p className="error" role="alert">{error}</p>}
    <p className="hint" role="status">{loading ? "Checking for UPI gifts…" : notice || (!error && !rows.length ? "No UPI gifts reported yet." : "")}</p>
    {rows.length > 0 && <ul className="mt-4 divide-y">{rows.map(row => <li key={row.id} className="py-3">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{row.wish_name}</strong><strong>{formatAmount(row.amount_paise)}</strong>
      </div>
      <p className="hint break-all">{row.display_name || "Anonymous"} · Ref: {row.reference}</p>
      <p className="hint">{row.confirmed ? "Received · confirmed by you" : "Pending · reported by guest"}</p>
      {!row.confirmed && (review === row.id ? <div className="mt-2">
        <p className="hint">Only confirm if you see this exact reference and amount in your own account.</p>
        <button type="button" className="secondary" disabled={busy} onClick={() => void confirm(row)}>{busy ? "Saving…" : "Yes, I received it"}</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => setReview(null)}>Cancel</button>
      </div> : <button type="button" className="quiet" disabled={busy} onClick={() => setReview(row.id)}>Mark as received</button>)}
    </li>)}</ul>}
  </section>;
}
