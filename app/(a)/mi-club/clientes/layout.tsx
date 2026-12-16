import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Clientes en el diseño nuevo: «Clientes · AMT Pádel» (R2b E5). */
export const metadata: Metadata = { title: pageTitle("Clientes") };

export default function ClientesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
