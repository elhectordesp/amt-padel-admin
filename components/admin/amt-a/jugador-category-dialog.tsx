"use client";

import { useId } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { CATEGORY_LABEL, LEVELS, levelLabel, playerGenderLabel } from "@/lib/constants";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { Player } from "@/types";

const changeCatSchema = z.object({
  level:  z.string().min(1, "Selecciona una categoría"),
  reason: z.string().min(5, "Añade una razón (mínimo 5 caracteres)"),
});
type ChangeCatForm = z.infer<typeof changeCatSchema>;

/** «Cambiar categoría»: la nueva y el motivo, que queda en el historial de categoría del jugador. */
export function JugadorCategoryDialog({ player, onClose }: { player: Player; onClose: () => void }) {
  const qc = useQueryClient();
  const baseId = useId();
  const form = useForm<ChangeCatForm>({
    resolver: zodResolver(changeCatSchema),
    defaultValues: { level: "", reason: "" },
  });
  const { errors, isDirty } = form.formState;

  const changeCat = useMutation({
    mutationFn: (data: ChangeCatForm) => adminService.players.changeLevel(player.id, data.level, data.reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["player", player.id] });
      qc.invalidateQueries({ queryKey: ["players"] });
      qc.invalidateQueries({ queryKey: ["player-cat-history", player.id] });
      toast.success("Categoría actualizada");
      onClose();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Cambiar categoría"
      description={player.name}
      busy={changeCat.isPending}
      dirty={isDirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={changeCat.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={`${baseId}-form`} size="md" loading={changeCat.isPending} loadingLabel="Guardando…">
              Confirmar cambio
            </Button>
          }
        />
      }
    >
      <form
        id={`${baseId}-form`}
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit((data) => changeCat.mutate(data))}
      >
        <div className="flex items-center gap-3 rounded-lg bg-surface-muted p-3">
          <span className="text-sm text-muted-foreground">Categoría actual</span>
          <span className="ml-auto text-sm font-semibold">
            {playerGenderLabel(player)} {levelLabel(player.level)}
          </span>
        </div>

        <Field label="Nueva categoría" error={errors.level?.message}>
          <Select {...form.register("level")}>
            <option value="">Seleccionar categoría...</option>
            {LEVELS.filter((l) => l !== player.level).map((l) => (
              <option key={l} value={l}>{CATEGORY_LABEL[l]}</option>
            ))}
          </Select>
        </Field>

        <Field label="Motivo del cambio" error={errors.reason?.message}>
          <Textarea
            {...form.register("reason")}
            rows={3}
            placeholder="Ej: Solicitud del jugador, resultados consistentes en categoría superior..."
          />
        </Field>
      </form>
    </Modal>
  );
}
