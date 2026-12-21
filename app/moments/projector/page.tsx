import type { Metadata } from "next";
import Projector from "./projector";

export const metadata: Metadata = {
  title: "Shagun | Wedding Memories",
  robots: { index: false, follow: false },
};
export default function ProjectorPage() {
  return <Projector />;
}
