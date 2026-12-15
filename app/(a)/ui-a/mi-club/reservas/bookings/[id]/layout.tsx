import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de una reserva en el diseño nuevo: «Reserva · AMT Pádel» (R2a E3). */
export const metadata: Metadata = { title: pageTitle("Reserva") };

export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
