"use client";

import { useCallback, useRef } from "react";

/**
 * Una sola petición a la vez por operación (doble toque = 1 petición, §11 de
 * R2b). Si se pide lo mismo (la misma `key`) mientras la primera sigue en
 * marcha, no se manda otra: quien lo pide por segunda vez recibe la misma
 * promesa y el mismo resultado. Al acabar, sea bien o mal, la operación vuelve
 * a poder pedirse (un reintento después de un error es una petición nueva).
 *
 * La clave tiene que incluir todo lo que distingue una petición de otra (los
 * ids, el método, el receptor): dos cobros distintos a la vez no son un doble
 * toque. No sustituye a la guarda del back: la guarda protege entre aparatos y
 * esto, dentro de uno.
 */
export function useSingleFlight() {
  const running = useRef(new Map<string, Promise<unknown>>());
  return useCallback(<T,>(key: string, request: () => Promise<T>): Promise<T> => {
    const current = running.current.get(key);
    if (current) return current as Promise<T>;
    // `async` para que un fallo antes de pedir también salga como rechazo
    const promise = (async () => request())().finally(() => {
      running.current.delete(key);
    });
    running.current.set(key, promise);
    return promise;
  }, []);
}
