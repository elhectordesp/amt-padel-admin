import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de un jugador en el diseño nuevo: «Jugador · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Jugador") };

export default function JugadorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
