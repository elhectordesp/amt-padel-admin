"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRuedaSync } from "@/lib/use-rueda-sync";
import { moveCourt } from "@/lib/utils/rueda-form";
import type { RuedaView } from "@/types";

interface Props {
  tournamentId: string;
  view: RuedaView;
  /** Puede cambiar el orden: tiene permiso y la rueda no ha empezado. */
  editable: boolean;
}

/**
 * Las pistas de la rueda en su orden (la primera, la de arriba del pozo), en A
 * (R3 E5). Se cambia con las flechas y se guarda de una vez, solo antes de
 * empezar. Una pista que el club dio de baja no se puede dejar en el orden (el
 * back pide pistas activas): se quita aquí para poder guardar. Si el back
 * responde con un 409, la rueda ya no es la que se ve y se vuelve a pedir.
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
  const pozo = view.config.format === "POZO";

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
    <Card
      title="Orden de las pistas"
      footer={
        !editable ? (
          <p className="text-sm text-muted-foreground">
            {view.phase === "REGISTRATION"
              ? "No tienes permiso para cambiar el orden."
              : "La rueda ya ha empezado: el orden de las pistas ya no se cambia."}
          </p>
        ) : dirty || inactiveLeft ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {inactiveLeft ? (
              <p className="text-sm text-warning">Quita las pistas dadas de baja para poder guardar el orden.</p>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="md" disabled={!dirty || saveMut.isPending} onClick={() => setDraft(null)}>
                Descartar
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={saveMut.isPending}
                disabled={!dirty || inactiveLeft || order.length === 0}
                onClick={() => saveMut.mutate()}
              >
                Guardar orden
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      <p className="mb-3 max-w-xl text-sm text-muted-foreground">
        {pozo
          ? "La primera es la pista de arriba: quien gana sube hacia ella y quien pierde baja. "
          : "Los partidos de cada ronda se reparten en este orden. "}
        Si no hacen falta todas, se usan las primeras.
      </p>

      {order.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">La rueda no tiene pistas.</p>
      ) : (
        <ol className="divide-y divide-border rounded-lg border border-border">
          {order.map((courtId, i) => {
            const court = byId.get(courtId);
            const name = court?.name ?? courtId;
            const inactive = court?.active === false;
            return (
              <li key={courtId} className="flex items-center gap-3 px-3 py-2">
                <span
                  aria-hidden
                  className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold text-muted-foreground tabular-nums"
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{name}</p>
                  {i === 0 && pozo && <p className="text-xs text-muted-foreground">La de arriba</p>}
                  {inactive && <p className="text-xs text-warning">El club la dio de baja: no se usa al empezar</p>}
                </div>
                {editable && (
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      label={`Subir ${name}`}
                      icon={ArrowUp}
                      disabled={i === 0 || saveMut.isPending}
                      onClick={() => setDraft(moveCourt(order, courtId, -1))}
                    />
                    <IconButton
                      label={`Bajar ${name}`}
                      icon={ArrowDown}
                      disabled={i === order.length - 1 || saveMut.isPending}
                      onClick={() => setDraft(moveCourt(order, courtId, 1))}
                    />
                    {inactive && (
                      <IconButton
                        label={`Quitar ${name}`}
                        icon={X}
                        disabled={saveMut.isPending}
                        onClick={() => setDraft(order.filter((id) => id !== courtId))}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
