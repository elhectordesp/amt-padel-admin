"use client";

import { useSyncExternalStore } from "react";

// Nada cambia después: no hay a qué suscribirse
const noSubscription = () => () => {};

/**
 * false en el servidor y mientras React hidrata el HTML que pintó el servidor;
 * true en cuanto ese trozo está hidratado y en todo lo que se pinta ya en el
 * navegador. Una página puede hidratarse tarde (va en su propio Suspense, el
 * de `loading.tsx`): React usa entonces el valor del servidor y, al acabar,
 * vuelve a pintar con true.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noSubscription, () => true, () => false);
}
