"use client";

import { RankingsView } from "@/components/admin/amt-a/rankings-view";

/** /rankings en A (T2): solo AMT; con un rol de club la ruta la bloquea el middleware. */
export default function RankingsPage() {
  return <RankingsView />;
}
