"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { ErrorState } from "@/components/admin/error-state";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatCount } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useRole, isClub } from "@/lib/use-role";
import type { Court } from "@/types";
import type { CourtAvailableDuration } from "@/types/bookings";

const TITLE = "Pistas";
const COMMON_DURATIONS = [60, 75, 90, 120];
/** Lo que se sugiere a una pista que aún no tiene duraciones guardadas: no vale hasta guardarlo. */
const SUGGESTED: DurationRow[] = [
  { minutes: 60, isDefault: false },
  { minutes: 90, isDefault: true },
];

type DurationRow = { minutes: number; isDefault: boolean };
type Attrs = {
  type: "SINGLES" | "DOUBLES";
  wallType: "GLASS" | "WALL" | null;
  allowOpenMatches: boolean;
  isIndoor: boolean;
};

const attrsOf = (court: Court): Attrs => ({
  type: court.type ?? "DOUBLES",
  wallType: court.wallType ?? null,
  allowOpenMatches: court.allowOpenMatches ?? true,
  isIndoor: court.isIndoor ?? false,
});

const sameAttrs = (a: Attrs, b: Attrs) =>
  a.type === b.type && a.wallType === b.wallType && a.allowOpenMatches === b.allowOpenMatches && a.isIndoor === b.isIndoor;

const rowsOf = (durations: readonly CourtAvailableDuration[]): DurationRow[] =>
  [...durations].sort((a, b) => a.minutes - b.minutes).map((d) => ({ minutes: d.minutes, isDefault: d.isDefault }));

const sameRows = (a: readonly DurationRow[], b: readonly DurationRow[]) =>
  a.length === b.length && a.every((row, i) => row.minutes === b[i].minutes && row.isDefault === b[i].isDefault);

function errorMessage(err: unknown): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error"
  );
}

/** La lista de duraciones de una pista: las comunes como interruptores, la tabla y «otra». */
function DurationsEditor({
  court,
  saved,
  rows,
  canWrite,
  onChange,
  onSaveNow,
  savingNow,
}: {
  court: Court;
  /** Lo guardado; undefined mientras no llega. */
  saved: CourtAvailableDuration[] | undefined;
  rows: DurationRow[];
  canWrite: boolean;
  onChange: (rows: DurationRow[]) => void;
  onSaveNow: () => void;
  savingNow: boolean;
}) {
  const [custom, setCustom] = useState("");
  const noneSaved = !!saved && saved.length === 0;
  // Quien solo lee ve las duraciones guardadas, no la lista de edición (que sugiere 60 y 90 sin guardar)
  const listed = canWrite ? rows : saved ? rowsOf(saved) : [];

  const toggle = (minutes: number) => {
    if (rows.some((r) => r.minutes === minutes)) onChange(rows.filter((r) => r.minutes !== minutes));
    else onChange([...rows, { minutes, isDefault: false }].sort((a, b) => a.minutes - b.minutes));
  };

  const addCustom = () => {
    const n = parseInt(custom, 10);
    if (!n || n < 30 || n > 240) {
      toast.error("Duración debe estar entre 30 y 240 minutos");
      return;
    }
    if (rows.some((r) => r.minutes === n)) {
      toast.info("Ya está en la lista");
      return;
    }
    onChange([...rows, { minutes: n, isDefault: false }].sort((a, b) => a.minutes - b.minutes));
    setCustom("");
  };

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold">Duraciones permitidas</h4>

      {/* Lo que se ve en la lista sin guardar no cuenta: sin duraciones
          guardadas el back no ofrece ningún hueco de esta pista */}
      {noneSaved && (
        <Banner
          tone="warning"
          title="Esta pista no tiene duraciones guardadas"
          action={
            canWrite ? (
              <Button variant="secondary" size="sm" onClick={onSaveNow} disabled={rows.length === 0} loading={savingNow}>
                Guardar ahora
              </Button>
            ) : undefined
          }
        >
          Mientras tanto no ofrece huecos a los jugadores.
          {canWrite && " Los 60 y 90 min de abajo son solo una sugerencia: no valen hasta que los guardes."}
        </Banner>
      )}

      {canWrite && (
        <div className="flex flex-wrap gap-2">
          {COMMON_DURATIONS.map((minutes) => (
            <Button
              key={minutes}
              variant="secondary"
              size="sm"
              aria-pressed={rows.some((r) => r.minutes === minutes)}
              className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => toggle(minutes)}
            >
              {minutes} min
            </Button>
          ))}
        </div>
      )}

      {listed.length > 0 && (
        <Table label={`Duraciones de ${court.name}`}>
          <Table.Head>
            <Table.Col primary>Duración</Table.Col>
            <Table.Col>Por defecto</Table.Col>
            {canWrite && <Table.Col actions>Quitar</Table.Col>}
          </Table.Head>
          {listed.map((r) => (
            <Table.Row key={r.minutes}>
              <Table.Cell>{r.minutes} min</Table.Cell>
              <Table.Cell>
                {canWrite ? (
                  <label className="inline-flex min-h-(--target-min) items-center">
                    <input
                      type="radio"
                      name={`default-${court.id}`}
                      aria-label={`${r.minutes} min por defecto`}
                      checked={r.isDefault}
                      onChange={() => onChange(rows.map((x) => ({ ...x, isDefault: x.minutes === r.minutes })))}
                      className="size-5 accent-primary"
                    />
                  </label>
                ) : r.isDefault ? (
                  "Sí"
                ) : (
                  "—"
                )}
              </Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton
                    label={`Quitar ${r.minutes} min`}
                    icon={Trash2}
                    size="sm"
                    onClick={() => onChange(rows.filter((x) => x.minutes !== r.minutes))}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}

      {canWrite && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Otra duración (entre 30 y 240 min)" className="w-56">
            <Input type="number" min={30} max={240} placeholder="75" value={custom} onChange={(e) => setCustom(e.target.value)} />
          </Field>
          <Button variant="secondary" onClick={addCustom}>
            Añadir
          </Button>
        </div>
      )}
    </div>
  );
}

function CourtCard({
  court,
  saved,
  attrs,
  rows,
  canWrite,
  changed,
  onAttrs,
  onRows,
  onSaveNow,
  savingNow,
}: {
  court: Court;
  saved: CourtAvailableDuration[] | undefined;
  attrs: Attrs;
  rows: DurationRow[];
  canWrite: boolean;
  /** Hay cambios sin guardar en esta pista. */
  changed: boolean;
  onAttrs: (attrs: Attrs) => void;
  onRows: (rows: DurationRow[]) => void;
  onSaveNow: () => void;
  savingNow: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const noneSaved = !!saved && saved.length === 0;
  const set = (patch: Partial<Attrs>) => onAttrs({ ...attrs, ...patch });

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between gap-2 p-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{court.name}</span>
          {court.isCentral && <StatusChip tone="primary">Central</StatusChip>}
          <span className="text-sm text-muted-foreground">{court.isIndoor ? "Cubierta" : "Descubierta"}</span>
          {noneSaved && <StatusChip tone="warning">Sin duraciones guardadas</StatusChip>}
          {changed && <StatusChip tone="info">Con cambios</StatusChip>}
        </div>
        <IconButton
          label={`${expanded ? "Colapsar" : "Expandir"} ${court.name}`}
          icon={expanded ? ChevronUp : ChevronDown}
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((s) => !s)}
        />
      </div>

      {expanded && (
        <div className="space-y-6 border-t border-border p-3">
          <section className="space-y-3">
            <h4 className="text-sm font-semibold">Atributos de reserva</h4>
            <fieldset disabled={!canWrite} className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label="Ubicación">
                <Select
                  value={attrs.isIndoor ? "indoor" : "outdoor"}
                  onChange={(e) => set({ isIndoor: e.target.value === "indoor" })}
                  options={[
                    { value: "outdoor", label: "Descubierta (al aire libre)" },
                    { value: "indoor", label: "Cubierta" },
                  ]}
                />
              </Field>
              <Field label="Tipo">
                <Select
                  value={attrs.type}
                  onChange={(e) => set({ type: e.target.value as Attrs["type"] })}
                  options={[
                    { value: "DOUBLES", label: "Dobles (4 jugadores)" },
                    { value: "SINGLES", label: "Singles (2 jugadores)" },
                  ]}
                />
              </Field>
              <Field label="Pared">
                <Select
                  value={attrs.wallType ?? ""}
                  onChange={(e) => set({ wallType: (e.target.value || null) as Attrs["wallType"] })}
                  options={[
                    { value: "", label: "Sin especificar" },
                    { value: "GLASS", label: "Cristal" },
                    { value: "WALL", label: "Pared sólida" },
                  ]}
                />
              </Field>
              <Checkbox
                label="Permitir partidos abiertos"
                checked={attrs.allowOpenMatches}
                disabled={!canWrite}
                onCheckedChange={(allowOpenMatches) => set({ allowOpenMatches })}
                className="self-end"
              />
            </fieldset>
          </section>

          <section>
            <DurationsEditor
              court={court}
              saved={saved}
              rows={rows}
              canWrite={canWrite}
              onChange={onRows}
              onSaveNow={onSaveNow}
              savingNow={savingNow}
            />
          </section>
        </div>
      )}
    </div>
  );
}

/**
 * /mi-club/reservas/pistas en el diseño nuevo (R5 E1, T4): lo de cada pista que afecta a
 * las reservas (ubicación, tipo, pared, partidos abiertos) y sus duraciones permitidas.
 * No duplica el alta y la baja de pistas, que son de «Datos del club». Un solo «Guardar»
 * en el pie fijo para todas las pistas con cambios (atributos y duraciones), y aviso al salir
 * con ellos. Las mismas peticiones que antes: `courts.update` por pista con cambios de
 * atributos y el reemplazo de duraciones (`courtDurations.replace`) por pista con cambios.
 * Una pista sin duraciones guardadas no ofrece huecos: lo avisa en su cabecera aunque esté
 * plegada, y «Guardar ahora» guarda las sugeridas (60 y 90) sin esperar al pie.
 */
export function CourtBookingSettings() {
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  const canWrite = useClubAccess().can("settings", "write");
  const enabled = !!clubId && isClub(role);

  const courtsQuery = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId!),
    enabled,
  });
  const courts = courtsQuery.data ?? [];

  // La misma consulta que antes hacía cada tarjeta, ahora aquí para saber qué ha cambiado
  const durationQueries = useQueries({
    queries: courts.map((court) => ({
      queryKey: bookingsQK.courtDurations(clubId ?? "", court.id),
      queryFn: () => bookingsService.courtDurations.list(clubId!, court.id),
      enabled,
    })),
  });
  const savedOf = (index: number): CourtAvailableDuration[] | undefined => durationQueries[index]?.data;

  // Lo escrito encima de lo guardado, por pista (sin entrada: nada tocado)
  const [attrDrafts, setAttrDrafts] = useState<Record<string, Attrs>>({});
  const [rowDrafts, setRowDrafts] = useState<Record<string, DurationRow[]>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const attrsFor = (court: Court) => attrDrafts[court.id] ?? attrsOf(court);
  const rowsFor = (court: Court, saved: CourtAvailableDuration[] | undefined): DurationRow[] => {
    const draft = rowDrafts[court.id];
    if (draft) return draft;
    if (!saved) return [];
    return saved.length === 0 ? SUGGESTED : rowsOf(saved);
  };
  const attrsChanged = (court: Court) => !!attrDrafts[court.id] && !sameAttrs(attrDrafts[court.id], attrsOf(court));
  const rowsChanged = (court: Court, saved: CourtAvailableDuration[] | undefined) =>
    !!rowDrafts[court.id] && !!saved && !sameRows(rowDrafts[court.id], rowsOf(saved));

  const changes = courts.reduce(
    (n, court, i) => n + (attrsChanged(court) ? 1 : 0) + (rowsChanged(court, savedOf(i)) ? 1 : 0),
    0,
  );
  const dirty = canWrite && changes > 0;
  const leaveGuard = useLeaveGuard(dirty);

  const invalidate = (courtId: string) => qc.invalidateQueries({ queryKey: bookingsQK.courtDurations(clubId!, courtId) });
  const dropDraft = <T,>(courtId: string, set: React.Dispatch<React.SetStateAction<Record<string, T>>>) =>
    set((prev) => {
      const { [courtId]: _gone, ...rest } = prev;
      void _gone;
      return rest;
    });

  const save = useMutation({
    mutationFn: async () => {
      const jobs: { court: Court; kind: "attrs" | "rows"; run: () => Promise<unknown> }[] = [];
      courts.forEach((court, i) => {
        if (attrsChanged(court)) {
          const a = attrDrafts[court.id];
          jobs.push({
            court,
            kind: "attrs",
            run: () =>
              adminService.courts.update(clubId!, court.id, {
                type: a.type,
                wallType: a.wallType,
                allowOpenMatches: a.allowOpenMatches,
                isIndoor: a.isIndoor,
              }),
          });
        }
        if (rowsChanged(court, savedOf(i))) {
          const durations = rowDrafts[court.id];
          jobs.push({
            court,
            kind: "rows",
            run: () => bookingsService.courtDurations.replace(clubId!, court.id, { durations }),
          });
        }
      });
      const results = await Promise.allSettled(jobs.map((job) => job.run()));
      return jobs.map((job, i) => ({ job, result: results[i] }));
    },
    onSuccess: async (outcomes) => {
      const done = outcomes.filter((o) => o.result.status === "fulfilled").map((o) => o.job);
      const failed = outcomes.filter(
        (o): o is typeof o & { result: PromiseRejectedResult } => o.result.status === "rejected",
      );
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-courts", clubId] }),
        ...done.filter((j) => j.kind === "rows").map((j) => invalidate(j.court.id)),
      ]);
      for (const job of done) {
        if (job.kind === "attrs") dropDraft(job.court.id, setAttrDrafts);
        else dropDraft(job.court.id, setRowDrafts);
      }
      if (failed.length === 0) {
        setServerError(null);
        toast.success("Cambios guardados");
      } else {
        setServerError(failed.map((f) => `${f.job.court.name}: ${errorMessage(f.result.reason)}`).join(" · "));
      }
    },
    onError: (err) => setServerError(errorMessage(err)),
  });

  const [savingNowId, setSavingNowId] = useState<string | null>(null);
  const saveNow = useMutation({
    mutationFn: ({ court, durations }: { court: Court; durations: DurationRow[] }) =>
      bookingsService.courtDurations.replace(clubId!, court.id, { durations }),
    onMutate: ({ court }) => setSavingNowId(court.id),
    onSuccess: async (_data, { court }) => {
      toast.success("Duraciones guardadas");
      await invalidate(court.id);
      dropDraft(court.id, setRowDrafts);
    },
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: () => setSavingNowId(null),
  });

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  const discard = () => {
    setAttrDrafts({});
    setRowDrafts({});
    setServerError(null);
  };

  return (
    <SettingsPage
      title={TITLE}
      subtitle={
        <>
          Lo de cada pista que afecta a las reservas: tipo, pared, partidos abiertos y duraciones. El alta y la baja de pistas se
          hacen en{" "}
          <Link href="/mi-club" className="underline underline-offset-2">
            Datos del club
          </Link>
          .
        </>
      }
    >
      <div className="space-y-4">
        {!canWrite && (
          <Banner tone="info">Puedes ver las pistas y sus duraciones, pero tu rol no permite cambiarlas.</Banner>
        )}

        {courtsQuery.isLoading ? (
          <Skeleton variant="table" rows={3} />
        ) : courtsQuery.isError ? (
          <ErrorState message="No se pudieron cargar las pistas del club." onRetry={() => void courtsQuery.refetch()} />
        ) : courts.length === 0 ? (
          <EmptyState
            kind="first-use"
            title="Este club aún no tiene pistas."
            action={
              canWrite ? (
                <Link href="/mi-club" className="text-sm font-medium underline underline-offset-2">
                  Crea pistas primero
                </Link>
              ) : undefined
            }
          />
        ) : (
          courts.map((court, i) => {
            const saved = savedOf(i);
            return (
              <CourtCard
                key={court.id}
                court={court}
                saved={saved}
                attrs={attrsFor(court)}
                rows={rowsFor(court, saved)}
                canWrite={canWrite}
                changed={attrsChanged(court) || rowsChanged(court, saved)}
                onAttrs={(attrs) => setAttrDrafts((prev) => ({ ...prev, [court.id]: attrs }))}
                onRows={(rows) => setRowDrafts((prev) => ({ ...prev, [court.id]: rows }))}
                onSaveNow={() => saveNow.mutate({ court, durations: rowsFor(court, saved) })}
                savingNow={savingNowId === court.id}
              />
            );
          })
        )}

        {serverError && <Banner tone="danger">{serverError}</Banner>}

        <ActionBar
          visible={dirty}
          status={formatCount(changes, "cambio sin guardar", "cambios sin guardar")}
          secondary={
            <Button variant="secondary" size="md" disabled={save.isPending} onClick={discard}>
              Descartar
            </Button>
          }
          primary={
            <Button size="lg" loading={save.isPending} loadingLabel="Guardando…" onClick={() => save.mutate()}>
              Guardar
            </Button>
          }
        />
      </div>
      {leaveGuard}
    </SettingsPage>
  );
}
