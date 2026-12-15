"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { categoryLabel } from "@/lib/category-gender";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { Tournament, TournamentCategory } from "@/types";

interface PrizesForm {
  prizeChampion: string;
  prizeRunnerUp: string;
  prizeConsolation: string;
  hasConsolation: boolean;
}

/** Los premios de cada categoría en Resumen: se ven y, con permiso, se editan en una ventana. */
export function TournamentPrizesCard({ tournament, canEdit }: { tournament: Tournament; canEdit: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<TournamentCategory | null>(null);
  const [form, setForm] = useState<PrizesForm>({ prizeChampion: "", prizeRunnerUp: "", prizeConsolation: "", hasConsolation: false });

  const save = useMutation({
    mutationFn: ({ catId, prizes }: { catId: string; prizes: PrizesForm }) =>
      adminService.categories.updatePrizes(tournament.id, catId, prizes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", tournament.id] });
      toast.success("Premios actualizados");
      setEditing(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const open = (cat: TournamentCategory) => {
    setForm({
      prizeChampion: cat.prizeChampion ?? "",
      prizeRunnerUp: cat.prizeRunnerUp ?? "",
      prizeConsolation: cat.prizeConsolation ?? "",
      hasConsolation: cat.hasConsolation ?? false,
    });
    setEditing(cat);
  };

  return (
    <Card title="Premios por categoría">
      <ul className="divide-y divide-border">
        {tournament.categories.map((cat) => {
          const hasPrizes = cat.prizeChampion || cat.prizeRunnerUp || (cat.hasConsolation && cat.prizeConsolation);
          return (
            <li key={cat.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{categoryLabel(cat)}</p>
                {hasPrizes ? (
                  <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                    {cat.prizeChampion && <span>Campeón: <span className="text-foreground">{cat.prizeChampion}</span></span>}
                    {cat.prizeRunnerUp && <span>Subcampeón: <span className="text-foreground">{cat.prizeRunnerUp}</span></span>}
                    {cat.hasConsolation && cat.prizeConsolation && (
                      <span>Consolación: <span className="text-foreground">{cat.prizeConsolation}</span></span>
                    )}
                  </p>
                ) : (
                  <p className="mt-0.5 text-sm text-muted-foreground">Sin premios configurados.</p>
                )}
              </div>
              {canEdit && (
                <Button variant="secondary" size="sm" onClick={() => open(cat)} aria-label={`Editar premios de ${categoryLabel(cat)}`}>
                  Editar
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      <Modal
        open={!!editing}
        onOpenChange={(next) => !next && setEditing(null)}
        title={editing ? `Premios de ${categoryLabel(editing)}` : "Premios"}
        busy={save.isPending}
        footer={
          <ModalFooter
            secondary={<Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button>}
            primary={
              <Button variant="primary" loading={save.isPending} onClick={() => editing && save.mutate({ catId: editing.id, prizes: form })}>
                Guardar premios
              </Button>
            }
          />
        }
      >
        <div className="space-y-3">
          <Field label="Campeón" optional>
            <Input value={form.prizeChampion} placeholder="Por ejemplo: 200 €, copa y camiseta"
              onChange={(e) => setForm((f) => ({ ...f, prizeChampion: e.target.value }))} />
          </Field>
          <Field label="Subcampeón" optional>
            <Input value={form.prizeRunnerUp} placeholder="Por ejemplo: 100 € y medalla"
              onChange={(e) => setForm((f) => ({ ...f, prizeRunnerUp: e.target.value }))} />
          </Field>
          <Checkbox label="Hay partido de consolación" checked={form.hasConsolation}
            onCheckedChange={(hasConsolation) => setForm((f) => ({ ...f, hasConsolation }))} />
          {form.hasConsolation && (
            <Field label="Premio de la consolación" optional>
              <Input value={form.prizeConsolation} onChange={(e) => setForm((f) => ({ ...f, prizeConsolation: e.target.value }))} />
            </Field>
          )}
        </div>
      </Modal>
    </Card>
  );
}
