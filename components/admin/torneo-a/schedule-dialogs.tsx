"use client";

import { conflictStyle } from "@/components/admin/torneo-a/schedule-conflicts";
import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { StatusChip } from "@/components/ui/status-chip";
import { categoryLabel } from "@/lib/category-gender";
import type { ScheduleConflict } from "@/lib/services/admin";
import type { TournamentCategory } from "@/types";

/**
 * Los conflictos que impiden publicar el horario de una categoría (R3 E3b). Los
 * partidos sin horario bloquean: hay que asignarlo antes. El resto son avisos y
 * se puede publicar igualmente.
 */
export function ScheduleConflictsDialog({
  conflicts,
  publishing,
  onClose,
  onPublishAnyway,
}: {
  conflicts: readonly ScheduleConflict[];
  publishing: boolean;
  onClose: () => void;
  onPublishAnyway: () => void;
}) {
  const blocking = conflicts.some((c) => c.type === "MISSING_ASSIGNMENT");
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Conflictos de horario"
      description={
        blocking
          ? "Hay partidos sin horario: asígnalos antes de publicar."
          : "El horario tiene avisos. Puedes publicarlo igualmente o corregirlos antes."
      }
      busy={publishing}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={publishing}>
              Cancelar
            </Button>
          }
          primary={
            blocking ? undefined : (
              <Button size="md" loading={publishing} loadingLabel="Publicando…" onClick={onPublishAnyway}>
                Publicar igualmente
              </Button>
            )
          }
        />
      }
    >
      <ul className="space-y-2">
        {conflicts.map((c, i) => {
          const style = conflictStyle(c.type);
          return (
            <li key={i} className="flex flex-wrap items-start gap-x-2 gap-y-1 text-sm">
              <StatusChip tone={style.tone}>{style.label}</StatusChip>
              <span className="min-w-0 flex-1 text-muted-foreground">{c.description}</span>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** Crear un partido desde un hueco de la rejilla, con varias categorías: ¿para cuál? */
export function ScheduleCategoryPicker({
  categories,
  onPick,
  onClose,
}: {
  categories: readonly TournamentCategory[];
  onPick: (categoryId: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="¿Para qué categoría?"
      description="El partido nuevo se crea en la categoría que elijas, en el hueco que has pulsado."
      size="sm"
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose}>
              Cancelar
            </Button>
          }
        />
      }
    >
      <div className="grid gap-2">
        {categories.map((c) => (
          <Button key={c.id} variant="secondary" size="md" className="justify-start" onClick={() => onPick(c.id)}>
            {categoryLabel(c)}
          </Button>
        ))}
      </div>
    </Modal>
  );
}
