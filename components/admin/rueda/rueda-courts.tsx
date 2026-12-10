"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Loader2, Save, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { useRuedaSync } from "@/components/admin/rueda/use-rueda-sync";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { moveCourt } from "@/lib/utils/rueda-form";
import type { RuedaView } from "@/types";

interface Props {
  tournamentId: string;
  view:         RuedaView;
  /** Puede cambiar el orden: tiene permiso y la rueda no ha empezado. */
  editable:     boolean;
}

/**
 * Las pistas de la rueda en su orden (la primera, la de arriba del pozo). Se
 * cambia con las flechas y se guarda de una vez, solo antes de empezar. Una
 * pista que el club dio de baja no se puede dejar en el orden (el back pide
 * pistas activas): se quita aquí para poder guardar. Si el back responde con un
 * 409, la rueda ya no es la que se ve y se vuelve a pedir.
 */
export function RuedaCourts({ tournamentId, view, editable }: Props) {
  const qc = useQueryClient();
  const sync = useRuedaSync(tournamentId);
  const saved = view.courts.map((c) => c.courtId);
  const [draft, setDraft] = useState<string[] | null>(null);
  const order = draft ?? saved;
  const dirty = draft !== null && draft.join("|") !== saved.join("|");
  const byId = new Map(view.courts.map((c) => [c.courtId, c]));
  const inactiveLeft = order.some((id) => byId.get(id)?.active === false);

  const saveMut = useMutation({
    mutationFn: () => adminService.rueda.setCourts(tournamentId, order),
    onSuccess: (next) => {
      qc.setQueryData(ruedaViewQK(tournamentId), next);
      // El detalle del torneo también trae las pistas en su orden
      qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
      setDraft(null);
      toast.success("Orden de las pistas guardado");
    },
    onError: (err: Error) => {
      sync.failed(err);
      toast.error(err.message || "No se pudo guardar el orden de las pistas");
    },
  });

  return (
    <section className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border">
        <h3 className="font-heading text-base text-foreground">Orden de las pistas</h3>
        <p className="text-xs text-muted-foreground mt-0.5 max-w-xl">
          {view.config.format === "POZO"
            ? "La primera es la pista de arriba: quien gana sube hacia ella y quien pierde baja. "
            : "Los partidos de cada ronda se reparten en este orden. "}
          Si no hacen falta todas, se usan las primeras.
        </p>
      </div>

      {order.length === 0 ? (
        <p className="px-5 py-8 text-sm text-center text-muted-foreground">La rueda no tiene pistas.</p>
      ) : (
        <ol className="divide-y divide-border">
          {order.map((courtId, i) => {
            const court = byId.get(courtId);
            const name = court?.name ?? courtId;
            const inactive = court?.active === false;
            return (
              <li key={courtId} className="flex items-center gap-3 px-5 py-3">
                <span className="w-7 h-7 rounded-full bg-[rgba(212,175,55,0.12)] border border-[rgba(212,175,55,0.3)] flex items-center justify-center text-xs font-bold text-[#D4AF37] shrink-0">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{name}</p>
                  {i === 0 && view.config.format === "POZO" && <p className="text-[11px] text-muted-foreground">La de arriba</p>}
                  {inactive && <p className="text-[11px] text-yellow-400">El club la dio de baja: no se usa al empezar</p>}
                </div>
                {editable && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => setDraft(moveCourt(order, courtId, -1))}
                      disabled={i === 0 || saveMut.isPending}
                      aria-label={`Subir ${name}`}
                      className="p-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-30"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      onClick={() => setDraft(moveCourt(order, courtId, 1))}
                      disabled={i === order.length - 1 || saveMut.isPending}
                      aria-label={`Bajar ${name}`}
                      className="p-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-30"
                    >
                      <ArrowDown size={14} />
                    </button>
                    {inactive && (
                      <button
                        onClick={() => setDraft(order.filter((id) => id !== courtId))}
                        disabled={saveMut.isPending}
                        aria-label={`Quitar ${name}`}
                        title="Quitarla de la rueda"
                        className="p-2 rounded-md border border-border text-muted-foreground hover:text-destructive hover:bg-destructive/5 transition-colors disabled:opacity-30"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {!editable && (
        <p className="px-5 py-3 border-t border-border text-xs text-muted-foreground">
          {view.phase === "REGISTRATION" ? "No tienes permiso para cambiar el orden." : "La rueda ya ha empezado: el orden de las pistas ya no se cambia."}
        </p>
      )}

      {editable && (dirty || inactiveLeft) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-border">
          {inactiveLeft
            ? <p className="text-xs text-yellow-400">Quita las pistas dadas de baja para poder guardar el orden.</p>
            : <span />}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setDraft(null)}
              disabled={!dirty || saveMut.isPending}
              className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
            >
              Descartar
            </button>
            <button
              onClick={() => saveMut.mutate()}
              disabled={!dirty || inactiveLeft || order.length === 0 || saveMut.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold transition-colors"
            >
              {saveMut.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Guardar orden
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
