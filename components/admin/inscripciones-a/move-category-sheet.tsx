"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { categoryLabel } from "@/lib/category-gender";
import { adminService, invalidateRegistrations } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { pairNames } from "@/lib/utils/registration-cancel";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import type { TournamentCategory } from "@/types";

type MoveTarget = Pick<TournamentCategory, "id" | "gender" | "level" | "totalSpots" | "occupiedCount" | "waitlistCount">;

/**
 * «Cambiar categoría» en A (R3 E2, contrato §E2): mueve la inscripción (y a su
 * pareja) a otra categoría del torneo. Dice de dónde sale y a dónde va, con las
 * plazas de cada categoría a la vista, y avisa de lo que se pierde: los horarios
 * de disponibilidad se borran y deberán volver a indicarse en la nueva. Un error
 * del back (categoría de otro género, llena…) se dice en la misma hoja.
 *
 * Se monta al abrirse, con la pareja de ese momento.
 */
export function MoveCategorySheet({
  pair,
  categories,
  tournamentId,
  onClose,
}: {
  pair: Pick<PairRegistration, "ids" | "primary">;
  categories: readonly MoveTarget[];
  tournamentId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [target, setTarget] = useState("");
  const [targetError, setTargetError] = useState<string | null>(null);
  const reg = pair.primary;
  const options = categories.filter((c) => c.id !== reg.categoryId);

  const move = useMutation({
    mutationFn: (newCategoryId: string) => adminService.registrations.moveCategory(reg.id, newCategoryId),
    onSuccess: () => {
      invalidateRegistrations(qc, tournamentId);
      toast.success("Inscripción movida a la nueva categoría");
      onClose();
    },
  });
  const busy = move.isPending;

  const submit = () => {
    if (busy) return;
    if (!target) {
      setTargetError("Elige la categoría de destino");
      return document.getElementById("cambiar-categoria-destino")?.focus();
    }
    move.mutate(target);
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Cambiar categoría"
      description={pairNames(reg)}
      busy={busy}
      dirty={!!target}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={busy} loadingLabel="Moviendo…" onClick={submit}>
              Mover
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        aria-busy={busy || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-4"
      >
        <p className="flex items-center gap-2 text-sm">
          <span className="font-medium">{categoryLabel(reg.category, "full")}</span>
          <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="text-muted-foreground">{target ? categoryLabel(options.find((c) => c.id === target) ?? reg.category, "full") : "Elige el destino"}</span>
        </p>
        <Field label="Categoría de destino" id="cambiar-categoria-destino" error={targetError}>
          <Select
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setTargetError(null);
            }}
            placeholder="Elige una categoría"
            options={options.map((c) => ({
              value: c.id,
              label: `${categoryLabel(c, "full")} (${c.occupiedCount}/${c.totalSpots} plazas${c.waitlistCount > 0 ? `, ${c.waitlistCount} en espera` : ""})`,
            }))}
          />
        </Field>
        {reg.partner && <Banner tone="warning">La pareja ({reg.partner.name}) también se mueve a la categoría de destino.</Banner>}
        <p className="text-sm text-muted-foreground">
          Los horarios de disponibilidad se borran: tendrán que volver a indicarlos en la nueva categoría.
        </p>
        {move.error && <Banner tone="danger">{move.error.message || "No se ha podido mover la inscripción."}</Banner>}
      </form>
    </Modal>
  );
}
