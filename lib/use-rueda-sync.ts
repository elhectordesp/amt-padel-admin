"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { ruedaViewQK } from "@/lib/services/admin";
import type { RuedaView } from "@/types";

/**
 * Lo que hacen al acabar todas las rutas de la rueda que escriben (empezar,
 * rondas, resultados, terminar y reabrir). Todas devuelven la vista de la
 * rueda: con ella se repinta la ficha sin pedirla otra vez. Si cambia la fase,
 * el torneo también cambió de estado (empezar lo pasa a «Programado», terminar
 * a «Finalizado»…) y se vuelve a pedir. Un 409 es que la rueda ya no es la que
 * se ve (otro trabajador la cambió): se vuelve a pedir la vista.
 */
export function useRuedaSync(tournamentId: string) {
  const qc = useQueryClient();
  return {
    /** Guarda la vista que devolvió el back y da la de antes (si la había) para ver qué cambió. */
    apply(next: RuedaView): RuedaView | undefined {
      const prev = qc.getQueryData<RuedaView>(ruedaViewQK(tournamentId));
      qc.setQueryData(ruedaViewQK(tournamentId), next);
      if (prev && prev.phase !== next.phase) {
        qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
        qc.invalidateQueries({ queryKey: ["tournaments"] });
      }
      return prev;
    },
    /** Tras un error del back: con un 409, la vista que se ve ya no vale. */
    failed(err: unknown): void {
      if (err instanceof ApiError && err.status === 409) {
        qc.invalidateQueries({ queryKey: ruedaViewQK(tournamentId), exact: true });
      }
    },
  };
}
