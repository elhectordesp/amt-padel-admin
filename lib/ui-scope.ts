"use client";

import { useSyncExternalStore } from "react";

/**
 * Qué tema se está viendo, para lo que vive fuera del armazón (el <Toaster> y
 * la barra de navegación de Providers): «a» mientras hay montada una pantalla
 * del diseño nuevo, «current» si no. Lo marca el armazón A al montarse y lo
 * desmarca al desmontarse (enterUiScopeA en un efecto). Así hay un solo
 * Toaster y los avisos no se pierden al navegar.
 */
export type UiScope = "current" | "a";

// Armazones A montados (un contador: al navegar, el nuevo puede montarse
// antes de que se desmonte el anterior)
let mountedA = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit() {
  for (const listener of listeners) listener();
}

const snapshot = (): UiScope => (mountedA > 0 ? "a" : "current");
// El servidor siempre pinta el tema actual: el armazón lo marca después
const serverSnapshot = (): UiScope => "current";

export function useUiScope(): UiScope {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/**
 * Marca que hay una pantalla A montada; devuelve la función que lo desmarca.
 * Para un efecto: `useEffect(() => enterUiScopeA(), [])`.
 */
export function enterUiScopeA(): () => void {
  mountedA += 1;
  emit();
  let left = false;
  return () => {
    if (left) return;
    left = true;
    mountedA -= 1;
    emit();
  };
}
