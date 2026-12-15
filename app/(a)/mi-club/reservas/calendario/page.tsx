"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { DayNavigator } from "@/components/ui/day-navigator";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/admin/error-state";
import { BookingCreateSheet, type BookingCreateInitial } from "@/components/admin/reservas-a/booking-create-sheet";
import { BookingSheet } from "@/components/admin/reservas-a/booking-sheet";
import { useCalendarDay, useCalendarWeek, useNow } from "@/components/admin/reservas-a/calendar-data";
import { CALENDAR_GRID_ID, CalendarDayGrid, CalendarLegend } from "@/components/admin/reservas-a/calendar-day-grid";
import {
  calendarBackHref, calendarHref, dayFromParam, daySubtitle, viewFromParam, type CalendarView,
} from "@/components/admin/reservas-a/calendar-model";
import { canCharge } from "@/components/admin/reservas-a/booking-money";
import { CalendarWeekGrid } from "@/components/admin/reservas-a/calendar-week-grid";
import { ShopSellButton } from "@/components/admin/shop-day-sales";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { formatCount } from "@/lib/format";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import { parseDayPeriod, weekDayKeys, type DayPeriod } from "@/lib/utils/booking-day-grid";
import { isFixedBooking } from "@/lib/utils/booking-series";
import { addDaysToKey, formatDayKey, zonedDayKey, zonedMinutes } from "@/lib/utils/time-zone";
import type { Booking } from "@/types/bookings";

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: "day", label: "Día" },
  { value: "week", label: "Semana" },
];

const PERIODS: { value: DayPeriod; label: string }[] = [
  { value: "todo", label: "Todo" },
  { value: "manana", label: "Mañana" },
  { value: "tarde", label: "Tarde" },
];

/**
 * La página no se desplaza: ocupa el alto que se ve (con el teclado, el de
 * `--vv-height`) menos el armazón (barra de arriba y, en el móvil, la de abajo)
 * y los márgenes de `PageContainer`, y la rejilla se queda el resto (plantilla
 * T1 con desplazamiento interno, spec §3.4). Girado o en una pantalla muy baja,
 * la rejilla no baja de 16 rem y la página se desplaza un poco.
 */
const FRAME_CLASS =
  "flex h-[calc(var(--vv-height,100dvh)-var(--calendar-chrome))] flex-col [--calendar-chrome:calc(9rem+env(safe-area-inset-bottom))] sm:[--calendar-chrome:6.25rem] xl:[--calendar-chrome:7.25rem]";

/** La caja de la rejilla: el alto que queda. */
const GRID_SLOT_CLASS = "min-h-64 flex-1";

function CalendarFrame({ subtitle, children }: { subtitle?: string; children: React.ReactNode }) {
  return (
    <PageContainer width="full" className={FRAME_CLASS}>
      <PageHeader title="Reservas" subtitle={subtitle} sections="auto" />
      {children}
    </PageContainer>
  );
}

/**
 * El calendario de reservas en A (contrato de R2a, E3-1 y E3-2). Cabecera
 * «Reservas» con las pestañas Calendario · Lista · Fijas; una barra con el día,
 * Día · Semana, la franja, «Nueva reserva» y «Vender»; la rejilla en su caja.
 * Un bloque abre la hoja de la reserva (cobrar en 2 toques); un hueco libre,
 * «Nueva reserva» con la pista y la hora. Lee `?fecha`, `?franja` y `?nueva=1`.
 */
export default function CalendarioPage() {
  // La franja, el día y «nueva» salen de la URL: sin Suspense, el build no prerenderiza la página
  return (
    <Suspense
      fallback={
        <CalendarFrame>
          <Skeleton variant="block" />
        </CalendarFrame>
      }
    >
      <Calendar />
    </Suspense>
  );
}

function Calendar() {
  const { role, clubId } = useRole();
  const access = useClubAccess();
  const club = isClub(role);
  const clubTimeZone = useClubTimeZone(clubId, club);
  // Con Cuentas, los socios a cuyo móvil llega un Bizum: ya a mano al abrir la hoja de una reserva, solo para quien cobra
  // (a los demás el back les respondería 403)
  useBizumReceivers(club && access.known && canCharge(access.can) ? clubId : null);

  // Hasta saber qué puede quien mira, nada que pueda no tocarle («Nueva reserva» a un entrenador)
  if (role === null || (club && !access.known)) {
    return (
      <CalendarFrame>
        <Skeleton variant="block" />
      </CalendarFrame>
    );
  }
  if (!club || !clubId) {
    return (
      <CalendarFrame>
        <EmptyState kind="no-results" title="El calendario es del equipo de un club" />
      </CalendarFrame>
    );
  }
  if (clubTimeZone.isError) {
    return (
      <CalendarFrame>
        <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
      </CalendarFrame>
    );
  }
  // Sin la zona del club no hay «hoy» ni horas que pintar
  if (!clubTimeZone.timeZone) {
    return (
      <CalendarFrame>
        <Skeleton variant="block" />
      </CalendarFrame>
    );
  }
  return <CalendarBody clubId={clubId} timeZone={clubTimeZone.timeZone} canCreate={access.can("bookings", "write")} />;
}

/** Lo que comparten la vista del día y la de la semana. */
interface Shared {
  clubId: string;
  timeZone: string;
  canCreate: boolean;
  now: Date;
  todayKey: string;
  day: string;
  period: DayPeriod;
  selectedId: string | null;
  goToDay: (day: string) => void;
  toolbarStart: React.ReactNode;
  toolbarEnd: React.ReactNode;
  onBooking: (booking: Booking) => void;
}

function CalendarBody({ clubId, timeZone, canCreate }: { clubId: string; timeZone: string; canCreate: boolean }) {
  const now = useNow();
  const todayKey = zonedDayKey(now, timeZone);
  const searchParams = useSearchParams();
  const period = parseDayPeriod(searchParams.get("franja"));
  // null: hoy, y lo sigue siendo pasada la medianoche
  const [pickedDay, setPickedDay] = useState<string | null>(() => {
    const fromUrl = dayFromParam(searchParams.get("fecha"));
    return fromUrl === todayKey ? null : fromUrl;
  });
  const day = pickedDay ?? todayKey;
  // Día o semana, como la franja: de la URL, para que «‹ Calendario» desde la ficha vuelva a la vista de la que vino
  const view = viewFromParam(searchParams.get("vista"));
  const [sheetBooking, setSheetBooking] = useState<Booking | null>(null);
  // «Nueva reserva» de Hoy llega con ?nueva=1: el alta se abre sola
  const [openedCreate, setCreate] = useState<BookingCreateInitial | null>(() =>
    searchParams.get("nueva") === "1" ? {} : null,
  );
  const createInitial = canCreate ? openedCreate : null;

  // Sin ir al servidor: Next sincroniza useSearchParams con replaceState
  const showDay = (next: string | null) => {
    setPickedDay(next);
    window.history.replaceState(null, "", calendarHref(period, next, view));
  };
  const goToDay = (next: string) => showDay(next === todayKey ? null : next);
  const choosePeriod = (next: DayPeriod) => window.history.replaceState(null, "", calendarHref(next, pickedDay, view));
  const chooseView = (next: CalendarView) => window.history.replaceState(null, "", calendarHref(period, pickedDay, next));

  const toolbarStart = (
    <Segmented<CalendarView> label="Vista del calendario" value={view} onValueChange={chooseView} items={VIEWS} />
  );
  const toolbarEnd = (
    <>
      {view === "day" && (
        <Segmented<DayPeriod> label="Franja del día" value={period} onValueChange={choosePeriod} items={PERIODS} />
      )}
      {canCreate && (
        <Button size="md" iconStart={Plus} onClick={() => setCreate({ date: day })} aria-haspopup="dialog">
          Nueva reserva
        </Button>
      )}
      <ShopSellButton clubId={clubId} />
    </>
  );

  const shared: Shared = {
    clubId,
    timeZone,
    canCreate,
    now,
    todayKey,
    day,
    period,
    selectedId: sheetBooking?.id ?? null,
    goToDay,
    toolbarStart,
    toolbarEnd,
    onBooking: setSheetBooking,
  };

  return (
    <>
      {view === "day" ? (
        <DayPanel {...shared} onSlot={canCreate ? (slot) => setCreate({ ...slot, date: day }) : undefined} />
      ) : (
        <WeekPanel {...shared} />
      )}
      {sheetBooking && (
        <BookingSheet
          clubId={clubId}
          booking={sheetBooking}
          timeZone={timeZone}
          backHref={calendarBackHref(zonedDayKey(sheetBooking.startsAt, timeZone), period, view)}
          onClose={() => setSheetBooking(null)}
        />
      )}
      {/* Se monta al abrir: cada alta empieza con lo elegido en la rejilla */}
      {createInitial && (
        <BookingCreateSheet
          clubId={clubId}
          timeZone={timeZone}
          initial={createInitial}
          onClose={() => {
            setCreate(null);
            // Sin ?nueva=1: recargar no vuelve a abrir el alta
            if (searchParams.get("nueva") === "1") window.history.replaceState(null, "", calendarHref(period, pickedDay, view));
          }}
        />
      )}
    </>
  );
}

/** «Saltar al calendario», delante de la barra (spec §4.22): lleva a la caja de la rejilla. */
function SkipToGrid() {
  return (
    <a
      href={`#${CALENDAR_GRID_ID}`}
      className="sr-only focus:not-sr-only focus:mb-2 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:bg-surface focus:px-3 focus:text-sm focus:font-semibold"
    >
      Saltar al calendario
    </a>
  );
}

function Toolbar({ navigator, start, end }: { navigator: React.ReactNode; start: React.ReactNode; end: React.ReactNode }) {
  return (
    <div data-slot="calendar-toolbar" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      {navigator}
      {start}
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">{end}</div>
    </div>
  );
}

function DayPanel({
  clubId,
  timeZone,
  now,
  todayKey,
  day,
  period,
  selectedId,
  goToDay,
  toolbarStart,
  toolbarEnd,
  onBooking,
  onSlot,
}: Shared & { onSlot?: (slot: { courtId: string; startsAt: string }) => void }) {
  const data = useCalendarDay(clubId, timeZone, day);
  const live = useMemo(() => (data.bookings ?? []).filter((b) => b.status !== "CANCELLED"), [data.bookings]);
  const isToday = day === todayKey;

  return (
    <CalendarFrame subtitle={daySubtitle(day, data.bookings ? live.length : null)}>
      <SkipToGrid />
      <Toolbar
        navigator={<DayNavigator label="Día del calendario" value={day} today={todayKey} onChange={goToDay} />}
        start={toolbarStart}
        end={toolbarEnd}
      />
      {data.refreshFailed && !data.failed && (
        <Banner tone="warning" className="mb-3">
          No se pudo actualizar el día; se ve lo último que llegó y se vuelve a intentar solo.
        </Banner>
      )}
      {data.loading ? (
        <Skeleton variant="block" />
      ) : data.failed ? (
        <ErrorState title="No se pudo cargar el día" onRetry={data.retry} />
      ) : data.courts.length === 0 ? (
        <NoCourts />
      ) : (
        <>
          <CalendarLegend showFixed={live.some(isFixedBooking)} />
          <CalendarDayGrid
            date={day}
            timeZone={timeZone}
            courts={data.courts}
            bookings={data.bookings ?? []}
            occupations={data.occupations}
            window={data.dayWindow}
            period={period}
            nowMinutes={isToday ? zonedMinutes(now, timeZone) : null}
            now={now}
            selectedId={selectedId}
            onBooking={onBooking}
            onSlot={onSlot}
            className={GRID_SLOT_CLASS}
          />
        </>
      )}
    </CalendarFrame>
  );
}

function WeekPanel({ clubId, timeZone, now, todayKey, day, selectedId, goToDay, toolbarStart, toolbarEnd, onBooking }: Shared) {
  const weekKeys = useMemo(() => weekDayKeys(day), [day]);
  const data = useCalendarWeek(clubId, timeZone, weekKeys);
  const live = useMemo(() => (data.bookings ?? []).filter((b) => b.status !== "CANCELLED"), [data.bookings]);
  const range = `${formatDayKey(weekKeys[0], { day: "numeric", month: "short" })} – ${formatDayKey(weekKeys[6], {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
  const thisWeek = weekKeys.includes(todayKey);

  return (
    <CalendarFrame subtitle={data.bookings ? `${range} · ${formatCount(live.length, "reserva", "reservas")}` : range}>
      <SkipToGrid />
      <Toolbar
        navigator={
          <div role="group" aria-label="Semana del calendario" className="flex items-center gap-2">
            <IconButton label="Semana anterior" icon={ChevronLeft} variant="secondary" onClick={() => goToDay(addDaysToKey(day, -7))} />
            <Button variant="secondary" disabled={thisWeek} onClick={() => goToDay(todayKey)}>
              Esta semana
            </Button>
            <IconButton label="Semana siguiente" icon={ChevronRight} variant="secondary" onClick={() => goToDay(addDaysToKey(day, 7))} />
          </div>
        }
        start={toolbarStart}
        end={toolbarEnd}
      />
      {data.refreshFailed && !data.failed && (
        <Banner tone="warning" className="mb-3">
          No se pudo actualizar la semana; se ve lo último que llegó.
        </Banner>
      )}
      {data.loading ? (
        <Skeleton variant="block" />
      ) : data.failed ? (
        <ErrorState title="No se pudo cargar la semana" onRetry={data.retry} />
      ) : data.courts.length === 0 ? (
        <NoCourts />
      ) : (
        <CalendarWeekGrid
          weekKeys={weekKeys}
          timeZone={timeZone}
          courts={data.courts}
          bookings={data.bookings ?? []}
          occupations={data.occupations}
          now={now}
          selectedId={selectedId}
          onBooking={onBooking}
          className={GRID_SLOT_CLASS}
        />
      )}
    </CalendarFrame>
  );
}

function NoCourts() {
  // Las pistas se crean en Mi club: quien no lo escribe no tiene a dónde ir
  const canCreateCourts = useClubAccess().can("settings", "write");
  return (
    <EmptyState
      kind="first-use"
      title="Sin pistas activas"
      description={canCreateCourts ? "Las pistas se crean en Mi club." : undefined}
      action={
        canCreateCourts ? (
          <Link href="/mi-club" className="text-sm font-medium underline underline-offset-2">
            Ir a Mi club
          </Link>
        ) : undefined
      }
    />
  );
}
