import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/**
 * La pestaña de `/dashboard`: «Inicio · AMT Pádel». Es la única URL con dos portadas («Hoy» del club y
 * «Dashboard» de AMT, que decide el rol en el cliente) y un layout de servidor no sabe el rol, así que el
 * título es el mismo para las dos.
 */
export const metadata: Metadata = { title: pageTitle("Inicio") };

export default function TodayLayout({ children }: { children: React.ReactNode }) {
  return children;
}
