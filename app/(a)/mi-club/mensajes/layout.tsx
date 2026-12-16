import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Mensajes en el diseño nuevo: «Mensajes · AMT Pádel» (R2b E4). */
export const metadata: Metadata = { title: pageTitle("Mensajes") };

export default function MensajesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
