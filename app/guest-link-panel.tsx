"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type LinkStatus = { share_token: string; published: boolean };

export default function GuestLinkPanel({ client, hostId }: { client: SupabaseClient; hostId: string }) {
  const [link, setLink] = useState<LinkStatus | null>(null);
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setOrigin(window.location.origin);
    void (async () => {
      try {
        const result = await client.from("weddings").select("share_token,published").eq("host_id", hostId).maybeSingle();
        if (result.error) throw result.error;
        if (active) { setLink(result.data); setLoaded(true); }
      } catch {
        if (active) setError("Couldn’t load link settings. Check your connection and that the guest-link SQL has been installed.");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [client, hostId, retry]);

  async function update(publish: boolean) {
    if (busy || !loaded) return;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const result = await client.rpc(publish ? "publish_guest_wishlist" : "disable_guest_wishlist");
      if (result.error) {
        if (result.error.code === "22023") {
          setError("Save your wedding setup with at least one wishlist item, then publish again.");
          return;
        }
        throw result.error;
      }
      if (publish && typeof result.data === "string") {
        setLink({ share_token: result.data, published: true });
        setStatus("Wishlist published. Anyone with the link can see it.");
      } else if (!publish) {
        setLink(previous => previous ? { ...previous, published: false } : previous);
        setStatus("Guest link turned off.");
      } else throw new Error("Missing guest token");
    } catch {
      setError("Couldn’t update your guest link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const shareUrl = link?.published && origin ? `${origin}/guest?w=${encodeURIComponent(link.share_token)}` : "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatus("Guest link copied.");
    } catch { setStatus("Select and copy the link from the field above."); }
  }

  return (
    <section className="sheet" aria-labelledby="guest-link-heading">
      <p className="eyebrow">05 · Invite your guests</p>
      <h2 id="guest-link-heading">Guest link</h2>
      <p className="hint">Save your setup first, then publish the couple’s names and wishlist. Anyone with the link can view the wishlist without signing in. Guest names and your UPI ID stay private.</p>
      {loaded && <>
        {shareUrl && <>
          <label htmlFor="guest-share-url">Shareable link</label>
          <input id="guest-share-url" readOnly value={shareUrl} onFocus={e => e.target.select()} />
          <button type="button" className="secondary" onClick={copy} disabled={busy}>Copy link</button>
        </>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="secondary" onClick={() => update(true)} disabled={busy}>
            {link?.published ? "Republish saved wishlist" : "Publish saved wishlist"}
          </button>
          {link?.published && <button type="button" className="quiet" onClick={() => update(false)} disabled={busy}>Turn off link</button>}
        </div>
      </>}
      <p role="status" className="hint">{busy ? "Updating guest link…" : status}</p>
      {error && <p role="alert" className="error">{error}</p>}
      {!loaded && !busy && <button type="button" className="secondary" onClick={() => { setError(""); setBusy(true); setRetry(n => n + 1); }}>Try again</button>}
    </section>
  );
}
