"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guestShareUrl } from "./guest-share-url";
import type { Wish } from "./host-model";

type LinkStatus = { share_token: string; published: boolean };

function InviteQr({ url }: { url: string }) {
  const [png, setPng] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    // Generate locally: the unlisted wedding link never goes to a QR service.
    void import("qrcode")
      .then(({ default: QRCode }) => QRCode.toDataURL(url, {
        errorCorrectionLevel: "Q",
        margin: 4,
        width: 1024,
      }))
      .then(image => { if (active) setPng(image); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [url]);

  if (!png) return <p className="hint" role="status">{failed
    ? "Couldn’t make the QR code. You can still copy the link."
    : "Preparing your invite QR code…"}</p>;

  return (
    <>
      <div className="qr-card">
        <img src={png} width={144} height={144} alt="QR code for this wedding’s guest link" />
        <p className="hint">Same link and QR after wishlist edits.</p>
      </div>
      <a className="secondary studio-link w-full" href={png} download="shagun-wedding-invite-qr.png">Download QR (PNG)</a>
    </>
  );
}

export default function GuestLinkPanel({ client, hostId, compact, onOpen, couple, wishes, dirty, setupSaved }: {
  client: SupabaseClient; hostId: string; compact: boolean; onOpen: () => void;
  couple: string; wishes: Wish[]; dirty: boolean; setupSaved: boolean;
}) {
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
    if (busy || !loaded || (publish && (dirty || !setupSaved))) return;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const result = await client.rpc(publish ? "publish_guest_wishlist" : "disable_guest_wishlist");
      if (result.error) {
        if (result.error.code === "22023") {
          setError("Review and save your wedding setup, then publish again.");
          return;
        }
        throw result.error;
      }
      if (publish && typeof result.data === "string") {
        setLink({ share_token: result.data, published: true });
        setStatus("Wishlist published. Anyone with the link can see it.");
      } else if (publish && result.data === null) {
        setLink(previous => previous ? { ...previous, published: false } : previous);
        setStatus("No wishes are saved, so the guest link is off.");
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

  const shareUrl = link?.published
    ? guestShareUrl(process.env.NEXT_PUBLIC_SHAGUN_PUBLIC_ORIGIN, origin, link.share_token)
    : "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatus("Guest link copied.");
    } catch { setStatus("Open Show link to copy the guest address manually."); }
  }

  const label = !loaded ? (busy ? "Checking your invite…" : "Invite status unavailable")
    : link?.published ? "Invite is live" : link ? "Invite is paused" : "Invite not published";
  if (compact) return (
    <section className="publish-card" aria-label="Guest invite status">
      <strong><span className="invite-dot" aria-hidden="true" />{label}</strong>
      <p className="hint">{dirty ? "Save your edits before publishing." : wishes.length ? "Preview what your guests will see." : "Add a wish to get your invitation ready."}</p>
      <button type="button" className="primary w-full" onClick={onOpen}>{link?.published ? "Share invite" : "Preview & share"}</button>
    </section>
  );
  return (
    <section aria-labelledby="studio-title">
      <div className="studio-heading"><p className="eyebrow">Share your invite</p><h1 id="studio-title" tabIndex={-1}>{link?.published ? "Your invite is live" : "Preview & share"}</h1></div>
      <p className="sub">Guests see your wishlist and can check one exact name. The full guest list and ledger stay private. Your UPI ID is only shared if you opt in under UPI details and publish.</p>
      {loaded && <>
        {link?.published && !shareUrl && <p role="alert" className="error">The public Shagun address isn’t configured, so link and QR downloads are unavailable.</p>}
        {shareUrl && <>
          <button type="button" className="primary w-full" onClick={copy} disabled={busy}>Copy guest link</button>
          <InviteQr key={shareUrl} url={shareUrl} />
          <a href={shareUrl} className="quiet studio-link w-full" target="_blank" rel="noreferrer">Preview guest page</a>
          <details className="studio-details"><summary className="studio-row"><strong>Show link</strong></summary>
            <div className="studio-fields"><label htmlFor="guest-share-url">Shareable link</label><input id="guest-share-url" readOnly value={shareUrl} onFocus={e => e.target.select()} /></div>
          </details>
        </>}
        <section className="sheet studio-share-preview" aria-label="Private wishlist preview">
          <p className="eyebrow">Private preview{dirty ? " · Unsaved changes" : ""}</p>
          <h2>{couple || "Couple’s names"}</h2>
          {wishes.some(w=>w.name.trim()) ? <ul>{wishes.filter(w=>w.name.trim()).map(w => <li key={w.id}>{w.name}</li>)}</ul> : <p className="hint">Add a wish and save to publish your invitation.</p>}
        </section>
        {link && !link.published && <p className="hint">Publishing reactivates the same link and QR.</p>}
        {dirty || !setupSaved ? <p className="hint">Save your wedding setup before publishing.</p> : null}
        <div className="studio-rows">
          <button type="button" className={`w-full ${link?.published ? "secondary" : "primary"}`} onClick={() => update(true)}
            disabled={busy || dirty || !setupSaved || (!link && !wishes.length)}>
            {link?.published ? (wishes.length ? "Publish wishlist changes" : "Publish empty wishlist and pause link") : "Publish guest link"}
          </button>
          {link?.published && <button type="button" className="quiet w-full" onClick={() => update(false)} disabled={busy}>Pause guest access</button>}
        </div>
      </>}
      <p role="status" className="hint">{busy ? "Updating guest link…" : status}</p>
      {error && <p role="alert" className="error">{error}</p>}
      {!loaded && !busy && <button type="button" className="secondary" onClick={() => { setError(""); setBusy(true); setRetry(n => n + 1); }}>Try again</button>}
    </section>
  );
}
