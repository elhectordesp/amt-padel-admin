"use client";

import { Suspense, useEffect, useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { CancelBookingDialog } from "@/components/admin/cancel-booking-dialog";
import { CancelManyBookingsDialog } from "@/components/admin/cancel-many-bookings-dialog";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, useKeepPageInRange, usePagination } from "@/components/admin/pagination";
import { FIXED_CHIP, bookingPaymentChip, bookingStatusChip } from "@/components/admin/reservas-a/booking-chips";
import { bookingHref } from "@/components/admin/reservas-a/calendar-model";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented, type SegmentedItem } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents, formatCount, formatDateShort, formatPhone, formatTimeRange } from "@/lib/format";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import { cancelFailureReason, cancelledSummary } from "@/lib/utils/booking-cancel-many";
import { dayRangeIso } from "@/lib/utils/booking-day-grid";
import { CANCELABLE_STATUSES, bookingHolder, MODE_LABELS } from "@/lib/utils/booking-labels";
import { activeParticipants, playersLabel } from "@/lib/utils/booking-participants";
import { refundableOf, refundLockedCount } from "@/lib/utils/booking-refund";
import { isFixedBooking } from "@/lib/utils/booking-series";
import { zonedDayKey } from "@/lib/utils/time-zone";
import type { Booking, BookingFiltersQuery, BookingStatus, CancelManyResult } from "@/types/bookings";

type Tab = "today" | "upcoming" | "history" | "all";

const TABS: readonly SegmentedItem<Tab>[] = [
  { value: "today", label: "Hoy" },
  { value: "upcoming", label: "Próximas" },
  { value: "history", label: "Histórico" },
  { value: "all", label: "Todas" },
];

/** `?vista=` de la URL: la pestaña que abre; sin ella o con otro valor, «Hoy». */
function tabOfVista(vista: string | null): Tab {
  switch (vista) {
    case "proximas":
      return "upcoming";
    case "historial":
      return "history";
    case "todas":
      return "all";
    default:
      return "today";
  }
}

/** Lo que pide la URL: la pestaña (`?vista`), «Solo sin cobrar» (`?sinpagar=1`) y el texto de la búsqueda (`?q`). */
function listFromUrl(params: { get(name: string): string | null }) {
  return {
    tab: tabOfVista(params.get("vista")),
    unpaid: params.get("sinpagar") === "1",
    q: (params.get("q") ?? "").trim(),
  };
}

const UPCOMING_STATUSES: BookingStatus[] = ["PENDING_INVITES", "CONFIRMED", "IN_PROGRESS"];
const isCancelable = (b: Booking) => CANCELABLE_STATUSES.includes(b.status);

const NEW_BOOKING: PageAction = { label: "Nueva reserva", icon: Plus, href: "/mi-club/reservas/calendario?nueva=1" };

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Reservas" sections="auto" />
      <Skeleton variant="table" rows={5} />
    </PageContainer>
  );
}

/**
 * La lista de reservas en el diseño nuevo (R2a E3-6, T2): Hoy · Próximas ·
 * Histórico · Todas (un desplegable en el móvil), el día en «Hoy», «Solo sin
 * cobrar» y la búsqueda; la tabla (tarjetas en el móvil) con la fila que lleva
 * a la ficha y «⋯ Cancelar»; la selección y «Cancelar varias». Las peticiones
 * son las de la lista de hoy.
 *
 * La URL pide el filtro: `?vista=hoy|proximas|historial|todas`, `?sinpagar=1` y
 * `?q=` (rellena la búsqueda). El enlace de Hoy llega con
 * `?sinpagar=1&vista=historial` (lo que se debe de días ya jugados) y el del
 * buscador, «Ver todas las reservas con…», con `?vista=todas&q=…`. Si la URL
 * cambia estando ya en la lista, el filtro la sigue.
 */
export default function BookingsListAPage() {
  // ?sinpagar, ?vista y ?q salen de la URL (useSearchParams): dentro de Suspense
  return (
    <Suspense fallback={<Loading />}>
      <BookingsList />
    </Suspense>
  );
}

function BookingsList() {
  const searchParams = useSearchParams();
  const helpId = useId();
  const { role, clubId } = useRole();
  const club = isClub(role);
  // Cancelar es de quien escribe las reservas; quien solo lee ve la lista
  const { can } = useClubAccess();
  const canWrite = can("bookings", "write");
  // Devolver un cobro de otro día al cancelar es del área «accounts» (propietario y gestor)
  const canAccounts = can("accounts", "write");
  const clubTimeZone = useClubTimeZone(clubId, club);
  const timeZone = clubTimeZone.timeZone;

  const asked = listFromUrl(searchParams);
  const [tab, setTab] = useState<Tab>(asked.tab);
  const [unpaid, setUnpaid] = useState(asked.unpaid);
  // En «Hoy», otro día (AAAA-MM-DD del club); vacío, hoy
  const [day, setDay] = useState("");
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [searchInput, setSearchInput] = useState(asked.q);
  const [search, setSearch] = useState(asked.q);
  // Las marcadas para cancelar de golpe, con sus datos para el resumen
  const [selected, setSelected] = useState<Map<string, Booking>>(new Map());
  const [selectingAll, setSelectingAll] = useState(false);
  const [showCancelMany, setShowCancelMany] = useState(false);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [cancelResult, setCancelResult] = useState<{ result: CancelManyResult; byId: Map<string, Booking> } | null>(null);

  // Sigue a la URL si un enlace de la propia página la cambia (el buscador estando ya en la lista):
  // lo que dice se pone entero, sin esperar los 300 ms de la búsqueda, y se vuelve a la primera página
  const askedKey = `${asked.tab}|${asked.unpaid}|${asked.q}`;
  const [seenKey, setSeenKey] = useState(askedKey);
  if (seenKey !== askedKey) {
    setSeenKey(askedKey);
    setTab(asked.tab);
    setUnpaid(asked.unpaid);
    setSearchInput(asked.q);
    setSearch(asked.q);
    setDay("");
    setPage(1);
    setSelected(new Map());
  }

  // La búsqueda espera 300 ms sin teclear y vuelve a la primera página; solo si cambia el texto
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return;
    const t = setTimeout(() => {
      setSearch(next);
      setPage(1);
      setSelected(new Map());
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search, setPage]);

  /** Cambiar de filtro vuelve a la primera página y olvida la selección. */
  const refilter = () => {
    setPage(1);
    setSelected(new Map());
  };

  const todayKey = timeZone ? zonedDayKey(new Date(), timeZone) : null;

  // null: aún sin la zona del club, no hay «hoy» con el que pedir
  const filters = useMemo<BookingFiltersQuery | null>(() => {
    if (!clubId || !timeZone || !todayKey) return null;
    // «Hoy» es el día del club (su zona, como el back y el calendario), no el del navegador
    const today = dayRangeIso(todayKey, todayKey, timeZone);
    const base: BookingFiltersQuery = {
      clubId,
      limit: pageSize,
      offset: (page - 1) * pageSize,
      q: search || undefined,
      unpaid: unpaid ? ("true" as const) : undefined,
    };
    if (tab === "today") {
      const key = day || todayKey;
      return { ...base, ...dayRangeIso(key, key, timeZone), order: "asc" };
    }
    // Las que siguen en pie, de la más cercana a la más lejana
    if (tab === "upcoming") return { ...base, fromDate: today.toDate, statuses: UPCOMING_STATUSES, order: "asc" };
    if (tab === "history") return { ...base, toDate: today.fromDate };
    return base;
  }, [clubId, timeZone, todayKey, tab, day, page, pageSize, search, unpaid]);

  const query = useQuery({
    queryKey: bookingsQK.bookingsList(filters ?? {}),
    queryFn: () => bookingsService.bookings.list(filters!),
    enabled: !!filters && club,
    // Al pasar de página o buscar se sigue viendo lo anterior hasta que llega; al
    // cambiar de pestaña no: serían las de otra pestaña con esta marcada
    meta: { tab },
    placeholderData: (prev, prevQuery) => (prevQuery?.meta?.tab === tab ? prev : undefined),
  });
  // Si baja el total (al cancelar la única de la última página), a la última que haya
  useKeepPageInRange(page, setPage, pageSize, query.isPlaceholderData ? undefined : query.data?.total);

  if (role === null) return <Loading />;
  if (!club || !clubId) {
    return (
      <PageContainer width="full">
        <PageHeader title="Reservas" />
        <p className="text-sm text-muted-foreground">Requiere usuario CLUB con club asignado.</p>
      </PageContainer>
    );
  }
  if (!timeZone || !todayKey) {
    return clubTimeZone.isError ? (
      <PageContainer width="full">
        <PageHeader title="Reservas" sections="auto" />
        <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
      </PageContainer>
    ) : (
      <Loading />
    );
  }

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const filtered = !!search || unpaid || !!day;

  const toggle = (b: Booking) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (!next.delete(b.id)) next.set(b.id, b);
      return next;
    });

  // Todas las cancelables del filtro, no solo las de esta página
  const selectAll = async () => {
    if (!filters) return;
    setSelectingAll(true);
    try {
      // listAll pide página a página: su límite y desplazamiento mandan sobre los del filtro
      const all = await bookingsService.bookings.listAll({ ...filters, statuses: [...CANCELABLE_STATUSES] });
      setSelected(new Map(all.map((b) => [b.id, b])));
    } catch {
      toast.error("No se han podido seleccionar las reservas");
    } finally {
      setSelectingAll(false);
    }
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setUnpaid(false);
    setDay("");
    refilter();
  };

  return (
    <PageContainer width="full">
      <PageHeader
        title="Reservas"
        subtitle={query.data ? formatCount(total, "reserva", "reservas") : undefined}
        primaryAction={canWrite ? NEW_BOOKING : undefined}
        sections="auto"
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Segmented
            label="Qué reservas"
            value={tab}
            onValueChange={(next) => {
              setTab(next);
              setDay("");
              refilter();
            }}
            items={TABS}
          />
          {tab === "today" && (
            <DateField
              label="Día"
              value={day || todayKey}
              onChange={(next) => {
                setDay(next === todayKey ? "" : next);
                refilter();
              }}
              presets={["hoy", "mañana"]}
              today={todayKey}
            />
          )}
          <Checkbox
            label="Solo sin cobrar"
            checked={unpaid}
            onCheckedChange={(next) => {
              setUnpaid(next);
              refilter();
            }}
          />
        </div>

        <div className="space-y-1.5 sm:max-w-md">
          <SearchInput
            label="Buscar reservas"
            value={searchInput}
            onValueChange={setSearchInput}
            placeholder="Titular, jugador o código"
            aria-describedby={helpId}
          />
          {/* El back no enseña a un club los emails de los jugadores: por trozos podría adivinarlos */}
          <p id={helpId} className="text-xs text-muted-foreground">
            Busca por el nombre o el teléfono del titular, por quien juega o por el código (AMT-XXXX). El email, completo.
          </p>
        </div>

        {cancelResult && (
          <CancelResult result={cancelResult.result} byId={cancelResult.byId} timeZone={timeZone} onDismiss={() => setCancelResult(null)} />
        )}

        {canWrite && !query.isError && items.some(isCancelable) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void selectAll()} loading={selectingAll} loadingLabel="Seleccionando…">
              Seleccionar todas
            </Button>
            {selected.size > 0 && (
              <>
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
                  Quitar selección
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setShowCancelMany(true)}>
                  Cancelar varias ({selected.size})
                </Button>
              </>
            )}
          </div>
        )}

        {query.isError ? (
          <Card>
            <ErrorState message="No se pudieron cargar las reservas." onRetry={() => void query.refetch()} />
          </Card>
        ) : query.isLoading ? (
          <Skeleton variant="table" rows={5} />
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              kind="no-results"
              title={
                search
                  ? "Ninguna reserva coincide con la búsqueda"
                  : unpaid
                    ? "Ninguna reserva sin cobrar en este filtro"
                    : "Sin reservas en este filtro"
              }
              action={
                filtered ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Quitar filtros
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <Table label="Reservas">
            <Table.Head>
              {canWrite && <Table.Col select>Seleccionar</Table.Col>}
              <Table.Col>Hora</Table.Col>
              <Table.Col primary>Titular</Table.Col>
              <Table.Col>Pista</Table.Col>
              <Table.Col priority={2}>Jugadores</Table.Col>
              <Table.Col numeric>Importe</Table.Col>
              <Table.Col status>Cobro</Table.Col>
              {canWrite && <Table.Col actions>Acciones</Table.Col>}
            </Table.Head>
            {items.map((b) => (
              <BookingRow
                key={b.id}
                booking={b}
                timeZone={timeZone}
                canWrite={canWrite}
                selected={selected.has(b.id)}
                onToggle={() => toggle(b)}
                onCancel={() => setCancelling(b)}
              />
            ))}
          </Table>
        )}

        {!query.isLoading && !query.isError && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            itemLabel="reservas"
            busy={query.isFetching}
          />
        )}
      </div>

      {cancelling && <CancelBookingDialog booking={cancelling} timeZone={timeZone} onClose={() => setCancelling(null)} />}
      {showCancelMany && (
        <CancelManyBookingsDialog
          ids={[...selected.keys()]}
          refundable={refundableOf([...selected.values()])}
          refundLocked={canAccounts ? 0 : refundLockedCount([...selected.values()], timeZone)}
          onClose={() => setShowCancelMany(false)}
          onDone={(result) => {
            setCancelResult({ result, byId: selected });
            setSelected(new Map());
            setShowCancelMany(false);
          }}
        />
      )}
    </PageContainer>
  );
}

/** «Pista 2 · lun 9 nov · 18:00–19:00» */
function bookingLabel(b: Booking, timeZone: string): string {
  return `${b.court?.name ?? "Pista"} · ${formatDateShort(b.startsAt, timeZone)} · ${formatTimeRange(b.startsAt, b.endsAt, timeZone)}`;
}

/** Qué pasó con cada reserva marcada: las canceladas y las que no se pudieron, con el motivo. */
function CancelResult({
  result,
  byId,
  timeZone,
  onDismiss,
}: {
  result: CancelManyResult;
  byId: Map<string, Booking>;
  timeZone: string;
  onDismiss: () => void;
}) {
  const failed = result.failed.length;
  return (
    <Banner
      tone={failed > 0 ? "warning" : "success"}
      title={`${cancelledSummary(result)}${failed > 0 ? `; ${failed === 1 ? "1 no se ha" : `${failed} no se han`} podido cancelar` : ""}.`}
      onDismiss={onDismiss}
    >
      {failed > 0 && (
        <ul className="space-y-1">
          {result.failed.map((f) => {
            const b = byId.get(f.id);
            return (
              <li key={f.id}>
                {b ? bookingLabel(b, timeZone) : f.id}: {cancelFailureReason(f.code)}
              </li>
            );
          })}
        </ul>
      )}
    </Banner>
  );
}

function BookingRow({
  booking: b,
  timeZone,
  canWrite,
  selected,
  onToggle,
  onCancel,
}: {
  booking: Booking;
  timeZone: string;
  /** Sin escritura no hay casilla ni «⋯» (ni sus columnas). */
  canWrite: boolean;
  selected: boolean;
  onToggle: () => void;
  onCancel: () => void;
}) {
  const holder = bookingHolder(b);
  const phone = b.clubCustomer?.phone;
  const players = playersLabel(activeParticipants(b).length);
  const chips = [bookingPaymentChip(b), isFixedBooking(b) ? FIXED_CHIP : null, bookingStatusChip(b)].filter(
    (c): c is NonNullable<typeof c> => c !== null,
  );

  return (
    <Table.Row selected={selected}>
      {canWrite && (
        <Table.Cell>
          {isCancelable(b) && (
            <Checkbox
              label={<span className="sr-only">Seleccionar la reserva {b.shortCode}</span>}
              checked={selected}
              onCheckedChange={onToggle}
            />
          )}
        </Table.Cell>
      )}
      <Table.Cell>
        <span className="block font-semibold tabular-nums">{formatTimeRange(b.startsAt, b.endsAt, timeZone)}</span>
        <span className="block text-xs text-muted-foreground">{formatDateShort(b.startsAt, timeZone)}</span>
      </Table.Cell>
      <Table.Cell>
        <Table.Link href={bookingHref(b.id)}>{holder ?? "Sin titular"}</Table.Link>
        <span className="block text-xs text-muted-foreground">
          {[b.shortCode, phone && formatPhone(phone), MODE_LABELS[b.matchMode]].filter(Boolean).join(" · ")}
          {/* Los jugadores, aquí cuando su columna no cabe */}
          <span className="lg:hidden"> · {players}</span>
        </span>
      </Table.Cell>
      <Table.Cell>{b.court?.name ?? "—"}</Table.Cell>
      <Table.Cell>{players}</Table.Cell>
      <Table.Cell>{formatAmountCents(b.priceCents)}</Table.Cell>
      <Table.Cell>
        <span className="inline-flex flex-wrap gap-1">
          {chips.map((c) => (
            <StatusChip key={c.label} tone={c.tone}>
              {c.label}
            </StatusChip>
          ))}
        </span>
      </Table.Cell>
      {canWrite && (
        <Table.Cell>
          <RowActions
            menuLabel={`Más acciones de la reserva ${b.shortCode}`}
            items={isCancelable(b) ? [{ label: "Cancelar", danger: true, onSelect: onCancel }] : []}
          />
        </Table.Cell>
      )}
    </Table.Row>
  );
}
