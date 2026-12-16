import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la cuenta en el diseño nuevo: «Mi perfil · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Mi perfil") };

export default function PerfilLayout({ children }: { children: React.ReactNode }) {
  return children;
}
