import type { Metadata } from "next";
import { ClubDataPage } from "@/components/admin/mi-club-a/club-data-page";
import { pageTitle } from "@/lib/page-title";

/**
 * /mi-club en el diseño nuevo (R5 E1): los datos del club. La pestaña la pone esta página
 * y no un layout: un layout de /mi-club lo heredarían también Clientes, Escuela y las demás
 * rutas que cuelgan de él.
 */
export const metadata: Metadata = { title: pageTitle("Datos del club") };

export default function MiClubPage() {
  return <ClubDataPage />;
}
