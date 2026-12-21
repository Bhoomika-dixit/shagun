import type { Metadata } from "next";
import GuestEnvelope from "./guest-envelope";
import { isGuestToken, publicDemo, toPublicWedding } from "./guest-model";

export const metadata: Metadata = {
  title: "Shagun | Wedding Wishlist",
  description: "View a wedding wishlist on Shagun.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function LinkMessage({ unavailable = false }: { unavailable?: boolean }) {
  return <main className="shell"><section className="sheet">
    <p className="eyebrow">Shagun</p>
    <h1>{unavailable ? "Couldn’t load the wishlist" : "This link isn’t active"}</h1>
    <p className="sub">{unavailable ? "Try again in a moment." : "Ask the couple for their current wedding link."}</p>
  </section></main>;
}

export default async function GuestPage({ searchParams }: { searchParams: Promise<{ w?: string | string[] }> }) {
  const { w } = await searchParams;
  if (w === undefined) return <GuestEnvelope wedding={publicDemo} />;
  if (!isGuestToken(w)) return <LinkMessage />;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key?.startsWith("sb_publishable_")) return <LinkMessage unavailable />;

  try {
    const endpoint = new URL("/rest/v1/rpc/read_guest_wishlist", url);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ link_token: w }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return <LinkMessage unavailable />;
    const data: unknown = await response.json();
    if (data === null) return <GuestEnvelope key={w} wedding={null} linkToken={w} inactive={<LinkMessage />} />;
    const wedding = toPublicWedding(data);
    if (!wedding) return <LinkMessage unavailable />;
    // New feature is optional: an absent or slow migration never breaks gifting.
    let momentsEnabled = false;
    try {
      const result = await fetch(new URL("/rest/v1/rpc/guest_moments_enabled", url), {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ link_token: w }), cache: "no-store", signal: AbortSignal.timeout(1500),
      });
      momentsEnabled = result.ok && await result.json() === true;
    } catch { /* keep the wishlist available */ }
    return <GuestEnvelope key={w} wedding={wedding} linkToken={w} momentsEnabled={momentsEnabled} />;
  } catch {
    return <LinkMessage unavailable />;
  }
}
