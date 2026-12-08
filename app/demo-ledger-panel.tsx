"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatAmount } from "./guest/guest-model";

type DemoGift = {
  id: string;
  wish_name: string;
  amount_paise: number;
  display_name: string | null;
  created_at: string;
};

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function DemoLedgerPanel({ client }: { client: SupabaseClient }) {
  const [gifts, setGifts] = useState<DemoGift[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    void (async () => {
      try {
        const { data, error } = await client.from("demo_gifts")
          .select("id,wish_name,amount_paise,display_name,created_at")
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .limit(100).abortSignal(request.signal);
        if (error) throw error;
        if (!request.signal.aborted) setGifts(data ?? []);
      } catch {
        if (!request.signal.aborted) { setFailed(true); setGifts([]); }
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    })();
    return () => request.abort();
  }, [client, revision]);

  function refresh() {
    setLoading(true);
    setFailed(false);
    setRevision(v => v + 1);
  }

  return (
    <section className="sheet" aria-labelledby="demo-ledger-heading">
      <p className="eyebrow">06 · Private to you</p>
      <h2 id="demo-ledger-heading">Demo gift ledger</h2>
      <p className="hint">These are simulated gifts. No money moved and they don’t count toward real totals.</p>
      <button type="button" className="secondary" onClick={refresh} disabled={loading}>Refresh ledger</button>
      <p className="hint" role="status">{loading ? "Checking for demo gifts…" : !failed && (gifts.length ? `Showing ${gifts.length === 100 ? "the latest 100" : gifts.length} demo gift${gifts.length === 1 ? "" : "s"}.` : "No demo gifts yet. Share your wishlist link to try it.")}</p>
      {failed && <p role="alert" className="error">Couldn’t load demo gifts. Check your connection and try again.</p>}
      {gifts.length > 0 && <ul className="mt-4 divide-y">
        {gifts.map(gift => <li className="flex flex-wrap justify-between gap-x-4 py-3" key={gift.id}>
          <div><strong>{gift.wish_name}</strong><p className="hint">{gift.display_name || "Anonymous"} · <time dateTime={gift.created_at}>{dateTime.format(new Date(gift.created_at))}</time></p></div>
          <div className="text-right"><strong>{formatAmount(gift.amount_paise)}</strong><p className="hint">Simulated</p></div>
        </li>)}
      </ul>}
    </section>
  );
}
