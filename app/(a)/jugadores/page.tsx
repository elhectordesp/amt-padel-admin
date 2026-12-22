"use client";

import { JugadoresList } from "@/components/admin/amt-a/jugadores-list";

/** /jugadores en A (T2): solo AMT; con un rol de club la ruta la bloquea el middleware. */
export default function JugadoresPage() {
  return <JugadoresList />;
}
