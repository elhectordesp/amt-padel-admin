"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, LayoutGrid, MoreHorizontal, Plus, Star, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { ApiError } from "@/lib/api";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { OCCUPATION_KINDS, occupationKindInfo } from "@/lib/utils/court-occupation";
import { localDayKey } from "@/lib/utils/date-keys";
import { formatInTimeZone, zonedTime } from "@/lib/utils/time-zone";
import type { Court, CourtBlock, CourtBlockConflicts, CourtBlockKind } from "@/types";

const EMPTY_COURT = { name: "", isIndoor: false, isCentral: false };
type CourtForm = typeof EMPTY_COURT;

const EMPTY_BLOCK: {
  kind: CourtBlockKind;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  reason: string;
} = {
  kind: "MAINTENANCE",
  startDate: "",
  endDate: "",
  startTime: "",
  endTime: "",
  reason: "",
};
type BlockForm = typeof EMPTY_BLOCK;

/** El mismo día de hace un año. */
function yearAgo(today: Date): Date {
  const d = new Date(today);
  d.setFullYear(d.getFullYear() - 1);
  return d;
}

/** El 409 COURT_BLOCK_HAS_CONFLICTS lleva en `details` lo que el bloqueo taparía. */
function conflictsOf(error: unknown): CourtBlockConflicts | null {
  if (!(error instanceof ApiError) || error.code !== "COURT_BLOCK_HAS_CONFLICTS") return null;
  const d = error.details as Partial<CourtBlockConflicts> | undefined;
  if (!d || !Array.isArray(d.bookings) || !Array.isArray(d.matches)) return null;
  return { bookings: d.bookings, matches: d.matches };
}

/** Las reservas y los partidos que chocan con el bloqueo, con su día y hora en la zona del club. */
function BlockConflictsList({ clubId, conflicts }: { clubId: string; conflicts: CourtBlockConflicts }) {
  const { timeZone } = useClubTimeZone(clubId);
  const when = (startsAt: string, endsAt: string) =>
    timeZone
      ? `${formatInTimeZone(startsAt, timeZone, { weekday: "short", day: "numeric", month: "short" })} · ${zonedTime(startsAt, timeZone)}–${zonedTime(endsAt, timeZone)}`
      : "";
  return (
    <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-sm" aria-label="Lo que choca con el bloqueo">
      {conflicts.bookings.map((b) => (
        <li key={b.id} className="rounded bg-muted px-2 py-1">
          <span className="font-medium">Reserva {b.shortCode}</span> {when(b.startsAt, b.endsAt)}
        </li>
      ))}
      {conflicts.matches.map((m) => (
        <li key={m.id} className="rounded bg-muted px-2 py-1">
          <span className="font-medium">{m.label}</span> {when(m.startsAt, m.endsAt)}
        </li>
      ))}
    </ul>
  );
}

function conflictsSummary(c: CourtBlockConflicts): string {
  const parts = [
    c.bookings.length > 0 ? `${c.bookings.length} ${c.bookings.length === 1 ? "reserva" : "reservas"}` : null,
    c.matches.length > 0 ? `${c.matches.length} ${c.matches.length === 1 ? "partido" : "partidos"}` : null,
  ].filter((p): p is string => p !== null);
  return parts.join(" y ");
}

/** Nombre y los dos «es cubierta» / «es la central» de una pista, en alta y en edición. */
function CourtFields({
  form,
  onChange,
  nameLabel,
}: {
  form: CourtForm;
  onChange: (patch: Partial<CourtForm>) => void;
  nameLabel: string;
}) {
  return (
    <div className="space-y-2">
      <Field label={nameLabel}>
        <Input value={form.name} onChange={(e) => onChange({ name: e.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-x-5">
        <Checkbox label="Cubierta" checked={form.isIndoor} onCheckedChange={(isIndoor) => onChange({ isIndoor })} />
        <Checkbox label="Pista Central" checked={form.isCentral} onCheckedChange={(isCentral) => onChange({ isCentral })} />
      </div>
    </div>
  );
}

function CourtRow({
  court,
  clubId,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
}: {
  court: Court;
  clubId: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const qc = useQueryClient();
  const { can } = useClubAccess();
  // Las pistas son configuración del club; sus bloqueos puntuales, de las reservas
  const canEditCourt = can("settings", "write");
  const canEditBlocks = can("bookings", "write");
  const [edit, setEdit] = useState(false);
  const [showBlocks, setShowBlocks] = useState(false);
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [blockForm, setBlockForm] = useState<BlockForm>({ ...EMPTY_BLOCK });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteBlock, setConfirmDeleteBlock] =
    useState<CourtBlock | null>(null);
  // Lo que el bloqueo que se intenta crear taparía (el back lo dice con un 409)
  const [blockConflicts, setBlockConflicts] = useState<CourtBlockConflicts | null>(null);
  const [form, setForm] = useState<CourtForm>({
    name: court.name,
    isIndoor: court.isIndoor,
    isCentral: court.isCentral,
  });

  // Por defecto, solo los bloqueos que quedan por delante (la escuela crea uno
  // por clase de toda la temporada); «Ver también los pasados» los pide desde
  // hace un año
  const [pastFrom, setPastFrom] = useState<string | null>(null);
  const { data: blocks = [], isLoading: blocksLoading } = useQuery({
    queryKey: ["court-blocks", clubId, court.id, pastFrom],
    queryFn: () => adminService.courts.blocks.list(clubId, court.id, pastFrom ?? undefined),
    enabled: showBlocks,
  });

  const save = useMutation({
    mutationFn: () =>
      adminService.courts.update(clubId, court.id, {
        name: form.name.trim() || undefined,
        isIndoor: form.isIndoor,
        isCentral: form.isCentral,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-courts", clubId] });
      setEdit(false);
      toast.success("Pista actualizada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: () => adminService.courts.remove(clubId, court.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-courts", clubId] });
      toast.success("Pista eliminada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addBlock = useMutation({
    // `force`: bloquear aunque haya reservas o partidos (no se cancelan)
    mutationFn: (force: boolean) =>
      adminService.courts.blocks.create(clubId, court.id, {
        kind: blockForm.kind,
        startDate: blockForm.startDate,
        endDate: blockForm.endDate || blockForm.startDate,
        startTime: blockForm.startTime || undefined,
        endTime: blockForm.endTime || undefined,
        reason: blockForm.reason.trim() || undefined,
        ...(force ? { force: true } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["court-blocks", clubId, court.id] });
      setBlockForm({ ...EMPTY_BLOCK });
      setBlockConflicts(null);
      setShowAddBlock(false);
      toast.success("Bloqueo añadido");
    },
    onError: (e: Error) => {
      const conflicts = conflictsOf(e);
      if (conflicts) setBlockConflicts(conflicts);
      else toast.error(e.message);
    },
  });

  const removeBlock = useMutation({
    mutationFn: (blockId: string) =>
      adminService.courts.blocks.remove(clubId, court.id, blockId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["court-blocks", clubId, court.id] });
      toast.success("Bloqueo eliminado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (edit) {
    return (
      <div className="space-y-3 rounded-lg border border-primary bg-card p-3">
        <CourtFields
          form={form}
          nameLabel="Nombre de la pista"
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setEdit(false)}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            Guardar
          </Button>
        </div>
      </div>
    );
  }

  // Lo que se hace con la pista, en «⋯»: se ve siempre (con el dedo y con el ratón)
  const courtMenu: MenuItem[] = [
    { label: "Subir", onSelect: onMoveUp, disabled: !canMoveUp },
    { label: "Bajar", onSelect: onMoveDown, disabled: !canMoveDown },
    { label: "Editar", onSelect: () => setEdit(true) },
    { label: "Eliminar", onSelect: () => setConfirmDelete(true), danger: true, disabled: remove.isPending },
  ];

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-semibold">{court.name}</span>
          {court.isCentral && (
            <StatusChip tone="primary" icon={Star}>
              Central
            </StatusChip>
          )}
          {court.isIndoor && (
            <StatusChip tone="neutral" icon={null}>
              Cubierta
            </StatusChip>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton
            label={`${canEditBlocks ? "Gestionar bloqueos de" : "Ver bloqueos de"} ${court.name}`}
            icon={CalendarOff}
            size="sm"
            aria-expanded={showBlocks}
            onClick={() => {
              setShowBlocks((v) => !v);
              setShowAddBlock(false);
            }}
          />
          {canEditCourt && (
            <Menu
              items={courtMenu}
              trigger={<IconButton label={`Más acciones de ${court.name}`} icon={MoreHorizontal} size="sm" />}
            />
          )}
        </div>
      </div>

      {showBlocks && (
        <div className="space-y-3 border-t border-border px-3 py-3">
          <h4 className="text-sm font-semibold">Bloqueos</h4>

          {blocksLoading ? (
            <Skeleton variant="row" />
          ) : blocks.length === 0 && !showAddBlock ? (
            <p className="text-sm text-muted-foreground">Sin bloqueos</p>
          ) : (
            <ul className="space-y-1">
              {blocks.map((b: CourtBlock) => (
                <li key={b.id} className="flex items-center gap-2 rounded bg-muted px-2 py-1 text-sm">
                  <CalendarOff aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">
                      {b.schoolPrivateClassId ? "Clase privada" : occupationKindInfo(b.kind).label}
                    </span>
                    {" · "}
                    {b.startDate === b.endDate
                      ? b.startDate
                      : `${b.startDate} – ${b.endDate}`}
                    {b.startTime && b.endTime && ` · ${b.startTime}–${b.endTime}`}
                    {b.reason && !b.schoolPrivateClassId && ` · ${b.reason}`}
                  </span>
                  {b.schoolSessionId || b.schoolPrivateClassId ? (
                    // La pista de una clase de la escuela (de un grupo o privada) se cambia o libera desde Escuela
                    <span
                      className="shrink-0 text-muted-foreground"
                      title="Es una clase de la escuela: se cambia o se cancela desde Escuela"
                    >
                      Escuela
                    </span>
                  ) : canEditBlocks ? (
                    <IconButton
                      label="Eliminar bloqueo"
                      icon={X}
                      size="sm"
                      onClick={() => setConfirmDeleteBlock(b)}
                      disabled={removeBlock.isPending}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {!blocksLoading &&
            (pastFrom === null ? (
              <Button variant="link" size="sm" onClick={() => setPastFrom(localDayKey(yearAgo(new Date())))}>
                Ver también los pasados
              </Button>
            ) : (
              <Button variant="link" size="sm" onClick={() => setPastFrom(null)}>
                Ocultar los pasados
              </Button>
            ))}

          {showAddBlock ? (
            <div className="space-y-3 border-t border-border pt-3">
              <Field label="Motivo del bloqueo">
                <Select
                  value={blockForm.kind}
                  onChange={(e) => setBlockForm((f) => ({ ...f, kind: e.target.value as CourtBlockKind }))}
                  options={OCCUPATION_KINDS}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <DateField
                  label="Desde"
                  value={blockForm.startDate}
                  onChange={(startDate) => setBlockForm((f) => ({ ...f, startDate }))}
                />
                <DateField
                  label="Hasta (opcional)"
                  value={blockForm.endDate}
                  onChange={(endDate) => setBlockForm((f) => ({ ...f, endDate }))}
                />
                <Field label="Hora de inicio (opcional)">
                  <Input
                    type="time"
                    value={blockForm.startTime}
                    onChange={(e) => setBlockForm((f) => ({ ...f, startTime: e.target.value }))}
                  />
                </Field>
                <Field label="Hora de fin (opcional)">
                  <Input
                    type="time"
                    value={blockForm.endTime}
                    onChange={(e) => setBlockForm((f) => ({ ...f, endTime: e.target.value }))}
                  />
                </Field>
              </div>
              <Field label="Nota" optional>
                <Input
                  value={blockForm.reason}
                  onChange={(e) => setBlockForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="p. ej. «Clase de iniciación»"
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowAddBlock(false);
                    setBlockForm({ ...EMPTY_BLOCK });
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  loading={addBlock.isPending}
                  onClick={() => {
                    if (!blockForm.startDate) {
                      toast.error("La fecha de inicio es obligatoria");
                      return;
                    }
                    addBlock.mutate(false);
                  }}
                >
                  Añadir
                </Button>
              </div>
            </div>
          ) : (
            canEditBlocks && (
              <Button variant="secondary" iconStart={Plus} onClick={() => setShowAddBlock(true)}>
                Añadir bloqueo
              </Button>
            )
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmDelete}
        title={`Eliminar pista "${court.name}"`}
        description="La pista se desactivará. Si tiene partidos programados en torneos activos no se podrá eliminar."
        confirmLabel="Sí, eliminar"
        danger
        loading={remove.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          remove.mutate();
          setConfirmDelete(false);
        }}
      />

      <ConfirmModal
        open={!!blockConflicts}
        title="La pista tiene reservas o partidos en ese tramo"
        description={
          blockConflicts
            ? `En ese tramo hay ${conflictsSummary(blockConflicts)}. Bloquear la pista no los cancela: siguen ahí y hay que avisar a quien juega.`
            : ""
        }
        confirmLabel="Bloquear igualmente"
        cancelLabel="No bloquear"
        danger
        loading={addBlock.isPending}
        onClose={() => setBlockConflicts(null)}
        onConfirm={() => addBlock.mutate(true)}
      >
        {blockConflicts && <BlockConflictsList clubId={clubId} conflicts={blockConflicts} />}
      </ConfirmModal>

      <ConfirmModal
        open={!!confirmDeleteBlock}
        title="Eliminar bloqueo"
        description={
          confirmDeleteBlock
            ? `Se eliminará el bloqueo del ${
                confirmDeleteBlock.startDate === confirmDeleteBlock.endDate
                  ? confirmDeleteBlock.startDate
                  : `${confirmDeleteBlock.startDate} a ${confirmDeleteBlock.endDate}`
              }${confirmDeleteBlock.reason ? ` (${confirmDeleteBlock.reason})` : ""}.`
            : ""
        }
        confirmLabel="Sí, eliminar"
        danger
        loading={removeBlock.isPending}
        onClose={() => setConfirmDeleteBlock(null)}
        onConfirm={() => {
          if (confirmDeleteBlock) removeBlock.mutate(confirmDeleteBlock.id);
          setConfirmDeleteBlock(null);
        }}
      />
    </div>
  );
}

interface CourtsManagerProps {
  clubId: string;
}

/**
 * UI inline de gestión de pistas + bloqueos de un club, en el tema A. Sirve tanto a
 * AMT (embebido en el modal de /clubes) como al club (en Mi club). El backend ya
 * enforce que solo el dueño del club pueda tocar sus pistas (assertClubAccess);
 * aquí solo se ocultan los botones que el rol del equipo no puede usar (pistas:
 * «settings»; bloqueos: «bookings»). Lo que se hace con una pista va en su «⋯»,
 * siempre a la vista y de 44 px con el dedo (antes, iconos de 20×20 que se
 * escondían con el ratón).
 */
export function CourtsManager({ clubId }: CourtsManagerProps) {
  const qc = useQueryClient();
  const canEditCourts = useClubAccess().can("settings", "write");
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState<CourtForm>({ ...EMPTY_COURT });

  const { data: courts = [], isLoading } = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId),
  });

  const create = useMutation({
    mutationFn: () =>
      adminService.courts.create(clubId, {
        name: newForm.name.trim(),
        isIndoor: newForm.isIndoor,
        isCentral: newForm.isCentral,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-courts", clubId] });
      setNewForm({ ...EMPTY_COURT });
      setShowAdd(false);
      toast.success("Pista creada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const move = useMutation({
    mutationFn: async ({
      courtId,
      direction,
    }: {
      courtId: string;
      direction: "up" | "down";
    }) => {
      const idx = courts.findIndex((c) => c.id === courtId);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= courts.length) return;
      const reordered = [...courts];
      [reordered[idx], reordered[swapIdx]] = [
        reordered[swapIdx],
        reordered[idx],
      ];
      await Promise.all(
        reordered.map((c, i) =>
          adminService.courts.update(clubId, c.id, { order: i }),
        ),
      );
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["admin-courts", clubId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const handleCreate = () => {
    if (!newForm.name.trim()) {
      toast.error("El nombre es obligatorio");
      return;
    }
    create.mutate();
  };

  return (
    <div className="space-y-2">
      {isLoading ? (
        <Skeleton variant="block" />
      ) : courts.length === 0 && !showAdd ? (
        <EmptyState kind="first-use" icon={LayoutGrid} title="No hay pistas registradas." />
      ) : (
        courts.map((c, idx) => (
          <CourtRow
            key={c.id}
            court={c}
            clubId={clubId}
            canMoveUp={idx > 0}
            canMoveDown={idx < courts.length - 1}
            onMoveUp={() => move.mutate({ courtId: c.id, direction: "up" })}
            onMoveDown={() => move.mutate({ courtId: c.id, direction: "down" })}
          />
        ))
      )}

      {showAdd && (
        <div className="space-y-3 rounded-lg border border-primary bg-card p-3">
          <h4 className="text-sm font-semibold">Nueva pista</h4>
          <CourtFields
            form={newForm}
            nameLabel="Nombre de la pista"
            onChange={(patch) => setNewForm((f) => ({ ...f, ...patch }))}
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowAdd(false);
                setNewForm({ ...EMPTY_COURT });
              }}
            >
              Cancelar
            </Button>
            <Button onClick={handleCreate} loading={create.isPending}>
              Crear
            </Button>
          </div>
        </div>
      )}

      {canEditCourts && !showAdd && (
        <Button variant="secondary" iconStart={Plus} className="w-full" onClick={() => setShowAdd(true)}>
          Añadir pista
        </Button>
      )}
    </div>
  );
}
