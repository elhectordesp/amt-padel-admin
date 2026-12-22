"use client";

import { EstadisticasView } from "@/components/admin/amt-a/estadisticas-view";

/** /estadisticas en A (T6): solo AMT; con un rol de club la ruta la bloquea el middleware. */
export default function EstadisticasPage() {
  return <EstadisticasView />;
}
