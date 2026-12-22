"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { DayToggles } from "@/components/admin/mi-club-a/day-toggles";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { MemberDiscountSection } from "@/components/admin/member-discount-section";
import { PriceOffersSection } from "@/components/admin/price-offers-section";
import { PriceSeasonsPanel, errorText } from "@/components/admin/price-seasons-panel";
import { VoucherTypesSection } from "@/components/admin/voucher-types-section";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { adminService } from "@/lib/services/admin";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useRole, isClub } from "@/lib/use-role";
import { eurosToCents } from "@/lib/utils/booking-price";
import {
  ALL_DAYS,
  WEEKDAYS,
  WEEKEND,
  daysLabel,
  durationsMissingIn,
  findGaps,
  newRowId,
  perPlayerText,
  rowsToSlots,
  slotsToRows,
  type GridRow,
} from "@/lib/utils/price-grid";
import type { Court } from "@/types";
import type { PriceSlotInput } from "@/types/bookings";

const TITLE = "Precios";

type PriceTab = "precios" | "bonos";
const TABS: { value: PriceTab; label: string }[] = [
  { value: "precios", label: "Precios" },
  { value: "bonos", label: "Bonos" },
];

const PRESETS = [
  ["L-V", "Laborables", WEEKDAYS],
  ["S-D", "Fin de semana", WEEKEND],
  ["Todos", "Todos", ALL_DAYS],
] as const;

/** Mientras no llegan los precios: siempre la misma lista vacía, para que lo que depende de las filas no se recalcule. */
const NO_ROWS: GridRow[] = [];

/** Lo escrito sin los ids de pantalla: dos cuadrículas iguales dan lo mismo aunque sus filas tengan otros ids. */
const signature = (rows: GridRow[]) =>
  JSON.stringify(rows.map((r) => [r.label, r.startTime, r.endTime, r.days, r.prices]));

/**
 * /mi-club/reservas/precios en el diseño nuevo (R5 E1, T4): temporadas, la cuadrícula de precios
 * de cada pista (franjas × duraciones), ofertas y descuento de socios, y en la otra pestaña el
 * catálogo de bonos. La cuadrícula se edita como borrador con un solo «Guardar» en el pie fijo;
 * cambiar de pista o de temporada con cambios sin guardar pregunta antes. Las mismas peticiones
 * que antes (`courtPricing.replace` / `replaceMany`, temporadas, ofertas, configuración y bonos).
 */
export function PricesSettings() {
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  // Quien solo lee la configuración ve los precios, sin guardar ni cambiar la cuadrícula
  const canWrite = useClubAccess().can("settings", "write");
  const enabled = !!clubId && isClub(role);
  const [tab, setTab] = useState<PriceTab>("precios");

  const courtsQuery = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId!),
    enabled,
  });
  const seasonsQuery = useQuery({
    queryKey: bookingsQK.seasons(clubId ?? ""),
    queryFn: () => bookingsService.seasons.list(clubId!),
    enabled,
  });
  const courts = courtsQuery.data ?? [];
  const seasons = seasonsQuery.data ?? [];

  // La pista que se mira: la elegida si sigue existiendo y, si no, la primera
  const [pickedCourtId, setPickedCourtId] = useState<string | null>(null);
  const courtId = courts.find((c) => c.id === pickedCourtId)?.id ?? courts[0]?.id ?? null;
  const court = courts.find((c) => c.id === courtId);
  // null = precios base; un id = los de esa temporada
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const seasonName = seasons.find((s) => s.id === seasonId)?.name;
  const gridKey = courtId ? `${courtId}:${seasonId ?? "base"}` : null;

  const gridEnabled = enabled && !!courtId;
  const pricing = useQuery({
    queryKey: bookingsQK.courtPricing(clubId ?? "", courtId ?? "", seasonId),
    queryFn: () => bookingsService.courtPricing.list(clubId!, courtId!, seasonId),
    enabled: gridEnabled,
  });
  const durations = useQuery({
    queryKey: bookingsQK.courtDurations(clubId ?? "", courtId ?? ""),
    queryFn: () => bookingsService.courtDurations.list(clubId!, courtId!),
    enabled: gridEnabled,
  });
  const hours = useQuery({
    queryKey: bookingsQK.operatingHours(clubId ?? ""),
    queryFn: () => bookingsService.operatingHours.list(clubId!),
    enabled: gridEnabled,
  });

  // Lo guardado como filas (con ids estables mientras no cambie el dato) y lo escrito encima
  const savedRows = useMemo(() => (pricing.data ? slotsToRows(pricing.data) : null), [pricing.data]);
  const [draft, setDraft] = useState<{ key: string; rows: GridRow[] } | null>(null);
  const rows = (draft && draft.key === gridKey ? draft.rows : savedRows) ?? NO_ROWS;
  const dirty = canWrite && !!draft && draft.key === gridKey && !!savedRows && signature(draft.rows) !== signature(savedRows);
  const leaveGuard = useLeaveGuard(dirty);
  const edit = (fn: (current: GridRow[]) => GridRow[]) => setDraft({ key: gridKey!, rows: fn(rows) });

  const offered = useMemo(() => (durations.data ?? []).map((d) => d.minutes), [durations.data]);
  // Columnas: las duraciones de la pista y, para no perder nada, las que ya tuvieran precio
  // aunque la pista ya no las ofrezca (se marcan como «no ofrecida»)
  const columns = useMemo(() => {
    const fromSlots = (pricing.data ?? []).map((s) => s.durationMinutes);
    const fromRows = rows.flatMap((r) => Object.keys(r.prices).map(Number));
    return [...new Set([...offered, ...fromSlots, ...fromRows])].sort((a, b) => a - b);
  }, [offered, pricing.data, rows]);
  const { slots, errors } = useMemo(() => rowsToSlots(rows), [rows]);
  const notOffered = useMemo(() => durationsMissingIn(slots, offered), [slots, offered]);
  const gaps = useMemo(() => findGaps(slots, offered, hours.data), [slots, offered, hours.data]);

  const save = useMutation({
    mutationFn: (v: { courtId: string; seasonId: string | null; slots: PriceSlotInput[] }) =>
      bookingsService.courtPricing.replace(clubId!, v.courtId, {
        ...(v.seasonId ? { seasonId: v.seasonId } : {}),
        slots: v.slots,
      }),
    onSuccess: async (_data, v) => {
      toast.success("Precios guardados");
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo
      await qc.invalidateQueries({ queryKey: bookingsQK.courtPricing(clubId!, v.courtId, v.seasonId) });
      setDraft(null);
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  // Un diálogo propio: el confirm() del navegador se descarta solo en tablets
  // y navegadores automáticos, y el botón parecía no hacer nada
  const [confirmApplyAll, setConfirmApplyAll] = useState(false);
  const applyAll = useMutation({
    mutationFn: (v: { seasonId: string | null; slots: PriceSlotInput[] }) =>
      bookingsService.courtPricing.replaceMany(clubId!, {
        courtIds: courts.map((c) => c.id),
        ...(v.seasonId ? { seasonId: v.seasonId } : {}),
        slots: v.slots,
      }),
    onSuccess: async () => {
      toast.success(`Precios aplicados a ${courts.length} pistas`);
      await qc.invalidateQueries({ queryKey: ["bookings", "courtPricing", clubId] });
      setDraft(null);
      setConfirmApplyAll(false);
    },
    // El back dice qué pista no ofrece qué duración y no aplica nada
    onError: (err: unknown) => {
      toast.error(`No se ha aplicado a ninguna pista. ${errorText(err)}`, { duration: 10000 });
      setConfirmApplyAll(false);
    },
  });

  const checkRows = () => {
    if (errors.length > 0) {
      toast.error(errors[0]);
      return false;
    }
    return true;
  };
  const onSave = () => {
    if (checkRows() && courtId) save.mutate({ courtId, seasonId, slots });
  };

  const onApplyAll = () => {
    if (checkRows()) setConfirmApplyAll(true);
  };

  // Cambiar de pista o de temporada con cambios sin guardar: se pregunta antes de perderlos
  const [pendingSwitch, setPendingSwitch] = useState<(() => void) | null>(null);
  const guarded = (apply: () => void) => {
    if (dirty) setPendingSwitch(() => apply);
    else apply();
  };

  const updateRow = (id: string, patch: Partial<GridRow>) =>
    edit((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const toggleDay = (row: GridRow, day: number) =>
    updateRow(row.id, {
      days: row.days.includes(day) ? row.days.filter((d) => d !== day) : [...row.days, day].sort((a, b) => a - b),
    });
  const addRow = () =>
    edit((current) => [
      ...current,
      { id: newRowId(), label: "", startTime: "09:00", endTime: "23:00", days: [...ALL_DAYS], prices: {} },
    ]);

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  const gridTitle = `Precios ${seasonId ? `de ${seasonName ?? "la temporada"}` : "base"} de ${court?.name ?? "la pista"} (por pista, toda la reserva)`;
  const gridActions = canWrite ? (
    <>
      <Button variant="secondary" size="sm" iconStart={Plus} onClick={addRow}>
        Añadir franja
      </Button>
      {/* Con una sola pista no hay a qué aplicar: no se ofrece */}
      {courts.length >= 2 && (
        <Button
          variant="secondary"
          size="sm"
          iconStart={Copy}
          loading={applyAll.isPending}
          onClick={onApplyAll}
        >
          Aplicar a todas las pistas
        </Button>
      )}
    </>
  ) : undefined;

  return (
    <SettingsPage
      title={TITLE}
      wide
      subtitle="El precio es POR PISTA (toda la reserva, no por jugador). Si una combinación de día, franja y duración no tiene precio, no se ofrecerá al jugador."
    >
      <div className="space-y-4">
        {!canWrite && (
          <Banner tone="info">
            Puedes ver los precios, las temporadas, las ofertas y los bonos, pero tu rol no permite cambiarlos.
          </Banner>
        )}

        <Tabs label="Precios del club" value={tab} onValueChange={setTab} items={TABS}>
          <Tabs.Panel value="precios" className="space-y-8">
            <PriceSeasonsPanel
              clubId={clubId!}
              seasons={seasons}
              selectedId={seasonId}
              onSelect={(id) => guarded(() => setSeasonId(id))}
            />

            {courtsQuery.isLoading ? (
              <Skeleton variant="table" rows={3} />
            ) : courtsQuery.isError ? (
              <ErrorState message="No se pudieron cargar las pistas del club." onRetry={() => void courtsQuery.refetch()} />
            ) : courts.length === 0 ? (
              // Las pistas se crean en los datos del club: sin escribirlos no hay a dónde ir
              <Card>
                <EmptyState
                  kind="first-use"
                  title="Este club aún no tiene pistas"
                  action={
                    canWrite ? (
                      <Link href="/mi-club" className="text-sm font-medium underline underline-offset-2">
                        Crea pistas en Datos del club
                      </Link>
                    ) : undefined
                  }
                />
              </Card>
            ) : (
              <div className="space-y-4">
                <CourtSelector
                  courts={courts}
                  selectedId={courtId}
                  onChange={(id) => guarded(() => setPickedCourtId(id))}
                />

                {pricing.isLoading || durations.isLoading ? (
                  <Skeleton variant="table" rows={3} />
                ) : !pricing.data || !durations.data ? (
                  <ErrorState
                    message="No se han podido cargar los precios de la pista."
                    onRetry={() => {
                      void pricing.refetch();
                      void durations.refetch();
                    }}
                  />
                ) : (
                  <div className="space-y-3">
                    {rows.length === 0 ? (
                      <Card title={gridTitle} actions={gridActions}>
                        <EmptyState
                          kind="first-use"
                          title={
                            seasonId
                              ? "Esta pista no tiene precios en esta temporada"
                              : "Sin precios definidos"
                          }
                          description={
                            seasonId
                              ? `En sus fechas se cobran los precios base.${canWrite ? " Añade una franja para darle precios propios." : ""}`
                              : canWrite
                                ? "Añade una franja (p. ej. «Valle» y «Punta») con el botón de arriba."
                                : undefined
                          }
                        />
                      </Card>
                    ) : (
                      // En el móvil la tabla no cabe como tabla: pasa a tarjetas, y en la tablet se desplaza de lado
                      <Table label="Precios de la pista" title={gridTitle} actions={gridActions}>
                        <Table.Head>
                          <Table.Col primary>Franja</Table.Col>
                          <Table.Col>Días</Table.Col>
                          {columns.map((m) => (
                            <Table.Col key={m}>{`${m} min${offered.includes(m) ? "" : " (no ofrecida)"}`}</Table.Col>
                          ))}
                          {canWrite && <Table.Col actions>Acciones</Table.Col>}
                        </Table.Head>
                        {rows.map((r, i) => (
                          <Table.Row key={r.id}>
                            <Table.Cell>
                              <div className="flex min-w-44 flex-col gap-2">
                                <Input
                                  type="text"
                                  maxLength={40}
                                  placeholder="Nombre (Valle, Punta…)"
                                  value={r.label}
                                  onChange={(e) => updateRow(r.id, { label: e.target.value })}
                                  aria-label={`Nombre de la franja ${i + 1}`}
                                  disabled={!canWrite}
                                />
                                <div className="flex items-center gap-1.5">
                                  <Input
                                    type="time"
                                    value={r.startTime}
                                    onChange={(e) => updateRow(r.id, { startTime: e.target.value })}
                                    aria-label={`Desde (franja ${i + 1})`}
                                    disabled={!canWrite}
                                  />
                                  <span aria-hidden className="text-muted-foreground">
                                    -
                                  </span>
                                  <Input
                                    type="time"
                                    value={r.endTime}
                                    onChange={(e) => updateRow(r.id, { endTime: e.target.value })}
                                    aria-label={`Hasta (franja ${i + 1})`}
                                    disabled={!canWrite}
                                  />
                                </div>
                              </div>
                            </Table.Cell>
                            <Table.Cell>
                              <div className="flex min-w-56 flex-col gap-1.5">
                                {canWrite && (
                                  <div className="flex flex-wrap gap-1">
                                    {PRESETS.map(([short, name, days]) => (
                                      <Button
                                        key={name}
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        aria-pressed={daysLabel(r.days) === name}
                                        className="aria-pressed:bg-primary-soft aria-pressed:text-primary-strong"
                                        onClick={() => updateRow(r.id, { days: [...days] })}
                                      >
                                        {short}
                                      </Button>
                                    ))}
                                  </div>
                                )}
                                <DayToggles
                                  label={`Días de la franja ${i + 1}`}
                                  days={r.days}
                                  disabled={!canWrite}
                                  onToggle={(d) => toggleDay(r, d)}
                                />
                              </div>
                            </Table.Cell>
                            {columns.map((m) => {
                              const text = r.prices[m] ?? "";
                              const hint = perPlayerText(text, court?.type);
                              return (
                                <Table.Cell key={m}>
                                  <div className="flex items-center gap-1.5">
                                    <Input
                                      type="text"
                                      inputMode="decimal"
                                      className="w-24"
                                      value={text}
                                      placeholder="—"
                                      onChange={(e) =>
                                        updateRow(r.id, { prices: { ...r.prices, [m]: e.target.value } })
                                      }
                                      aria-label={`Precio ${m} min, franja ${i + 1} (€)`}
                                      aria-invalid={text.trim() !== "" && eurosToCents(text) === null}
                                      disabled={!canWrite}
                                    />
                                    <span aria-hidden className="text-muted-foreground">
                                      €
                                    </span>
                                  </div>
                                  {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
                                </Table.Cell>
                              );
                            })}
                            {canWrite && (
                              <Table.Cell>
                                <IconButton
                                  label={`Eliminar franja ${i + 1}`}
                                  icon={Trash2}
                                  size="sm"
                                  onClick={() => edit((current) => current.filter((x) => x.id !== r.id))}
                                />
                              </Table.Cell>
                            )}
                          </Table.Row>
                        ))}
                      </Table>
                    )}

                    {(notOffered.length > 0 || gaps.length > 0) && (
                      <Banner tone="warning" title="Huecos sin precio (no se podrá reservar ahí)">
                        <ul className="list-disc pl-5">
                          {notOffered.length > 0 && (
                            <li>
                              La pista no ofrece {notOffered.map((m) => `${m} min`).join(", ")}: añade esa duración a
                              la pista o quita su precio.
                            </li>
                          )}
                          {gaps.map((g) => (
                            <li key={g}>{g}</li>
                          ))}
                        </ul>
                      </Banner>
                    )}
                  </div>
                )}
              </div>
            )}

            <PriceOffersSection clubId={clubId!} courts={courts} />
            <MemberDiscountSection clubId={clubId!} />
          </Tabs.Panel>

          <Tabs.Panel value="bonos">
            <VoucherTypesSection clubId={clubId!} />
          </Tabs.Panel>
        </Tabs>

        <ActionBar
          visible={dirty && tab === "precios"}
          status="Hay cambios sin guardar en los precios"
          secondary={
            <Button variant="secondary" size="md" disabled={save.isPending} onClick={() => setDraft(null)}>
              Descartar
            </Button>
          }
          primary={
            <Button size="lg" loading={save.isPending} loadingLabel="Guardando…" onClick={onSave}>
              Guardar
            </Button>
          }
        />
      </div>

      <ConfirmModal
        open={confirmApplyAll}
        title="¿Aplicar a todas las pistas?"
        description={`Sustituye los precios ${seasonId ? `de ${seasonName ?? "la temporada"}` : "base"} de ${courts.length} pistas por los de esta cuadrícula.`}
        confirmLabel="Aplicar"
        focusCancel
        loading={applyAll.isPending}
        onClose={() => setConfirmApplyAll(false)}
        onConfirm={() => applyAll.mutate({ seasonId, slots })}
      />
      <ConfirmModal
        open={!!pendingSwitch}
        title="¿Descartar los cambios de los precios?"
        description="Tienes cambios sin guardar en la cuadrícula de precios. Si cambias de pista o de temporada, se pierden."
        confirmLabel="Descartar y cambiar"
        cancelLabel="Seguir editando"
        focusCancel
        onClose={() => setPendingSwitch(null)}
        onConfirm={() => {
          pendingSwitch?.();
          setDraft(null);
          setPendingSwitch(null);
        }}
      />
      {leaveGuard}
    </SettingsPage>
  );
}

/** Las pistas del club, para elegir de cuál se ven los precios. */
function CourtSelector({
  courts,
  selectedId,
  onChange,
}: {
  courts: Court[];
  selectedId: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <Segmented
      label="Pista"
      value={selectedId ?? courts[0].id}
      onValueChange={onChange}
      items={courts.map((c) => ({ value: c.id, label: c.name }))}
    />
  );
}
