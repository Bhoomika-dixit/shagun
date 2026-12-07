import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shagun | Host Studio",
  description: "Set up your wedding wishlist and digital shagun envelope.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
