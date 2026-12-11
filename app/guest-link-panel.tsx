"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guestShareUrl } from "./guest-share-url";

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
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[var(--line)] p-3">
      <img src={png} width={112} height={112} className="shrink-0 rounded border border-[var(--line)] bg-white" alt="QR code for this wedding’s guest link" />
      <div>
        <p className="text-sm font-bold">QR for your wedding invite</p>
        <a className="secondary inline-flex min-h-11 items-center rounded-[.65rem] px-[.9rem] font-bold focus-visible:outline-2 focus-visible:outline-offset-2"
          href={png} download="shagun-wedding-invite-qr.png">Download QR (PNG)</a>
      </div>
    </div>
  );
}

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
    } catch { setStatus("Select and copy the link from the field above."); }
  }

  return (
    <section className="sheet" aria-labelledby="guest-link-heading">
      <p className="eyebrow">05 · Invite your guests</p>
      <h2 id="guest-link-heading">Guest link</h2>
      <p className="hint">Your host account has one guest link. The link and QR stay the same when you republish. Anyone with the link can see the couple’s names and wishlist and check an exact guest name. The full guest list, gift ledger, and your UPI ID aren’t shared.</p>
      <p className="hint">Save your changes, then publish them for guests. Publishing an empty wishlist turns the guest link off.</p>
      {loaded && <>
        {link?.published && !shareUrl && <p role="alert" className="error">The public Shagun address isn’t configured, so links and QR downloads are unavailable.</p>}
        {shareUrl && <>
          <label htmlFor="guest-share-url">Shareable link</label>
          <input id="guest-share-url" readOnly value={shareUrl} onFocus={e => e.target.select()} />
          <button type="button" className="secondary" onClick={copy} disabled={busy}>Copy link</button>
          <InviteQr key={shareUrl} url={shareUrl} />
        </>}
        {link && !link.published && <p className="hint">Your link and any printed QR are off. Publishing again reactivates the same link and QR.</p>}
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
