import type { Metadata } from "next";
import GuestEnvelope from "./guest-envelope";

export const metadata: Metadata = {
  title: "Shagun | Wedding Wishlist Demo",
  description: "Try sending a sample shagun to a wedding wishlist.",
  robots: { index: false, follow: false },
};

export default function GuestPage() {
  return <GuestEnvelope />;
}
