"use client";

import { Suspense, use, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { BookingSeriesNotice } from "@/components/admin/booking-series-notice";
import { BookingShopSales } from "@/components/admin/booking-shop-sales";
import { CancelBookingDialog } from "@/components/admin/cancel-booking-dialog";
import { ErrorState } from "@/components/admin/error-state";
import { RescheduleBookingDialog } from "@/components/admin/reschedule-booking-dialog";
import { FIXED_CHIP, bookingPaymentChip, bookingStatusChip } from "@/components/admin/reservas-a/booking-chips";
import { BookingDetailInfo } from "@/components/admin/reservas-a/booking-detail-info";
import { BookingPaymentSection } from "@/components/admin/reservas-a/booking-payment-section";
import { CALENDAR_PATH } from "@/components/admin/reservas-a/calendar-model";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateShort, formatTimeRange } from "@/lib/format";
import type { NavLink } from "@/lib/nav-config";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { refreshBookingMoney } from "@/lib/use-booking-payment";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import { CANCELABLE_STATUSES, bookingHolder } from "@/lib/utils/booking-labels";
import { dayRangeIso } from "@/lib/utils/booking-day-grid";
import { isFixedBooking } from "@/lib/utils/booking-series";

const LIST: NavLink = { label: "Reservas", href: "/mi-club/reservas/bookings" };
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * El tramo de las migas (spec §3.5): si se llegó del calendario (`?volver=`),
 * «Calendario · jue 3 dic», con el día de su `?fecha=` (sin él, el calendario
 * enseñaba hoy) y la vuelta tal cual; si no, la lista. Solo rutas del propio
 * calendario: la URL llega del navegador.
 */
function backCrumb(volver: string | null, timeZone: string): NavLink {
  if (!volver || !(volver === CALENDAR_PATH || volver.startsWith(`${CALENDAR_PATH}?`))) return LIST;
  const day = new URLSearchParams(volver.slice(CALENDAR_PATH.length)).get("fecha");
  const date = day && DAY_KEY.test(day) ? dayRangeIso(day, day, timeZone).fromDate : new Date();
  return { label: `Calendario · ${formatDateShort(date, timeZone)}`, href: volver };
}

/** Mover solo antes de empezar (cancelar, `CANCELABLE_STATUSES`: mientras sigue en pie). */
const MOVABLE = ["PENDING_INVITES", "CONFIRMED"];

function Loading() {
  return (
    <PageContainer width="narrow">
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * La ficha de una reserva en el diseño nuevo (R2a E3-5, T3 estrecha de 720 px):
 * migas en vez de pestañas, el titular con sus chips, «Cambiar hora o pista»
 * como principal y «Cancelar reserva» en «⋯»; la sección «Cobro» y, tal cual,
 * lo vendido en ella, los participantes, el resultado, las notas, la
 * cancelación, las normas y los datos. Si la reserva cambia por fuera (otro
 * aparato, el refresco), se pinta lo nuevo.
 */
export default function BookingDetailAPage({ params }: { params: Promise<{ id: string }> }) {
  // `?volver=` sale de la URL (useSearchParams) y `params` suspende: dentro de Suspense
  return (
    <Suspense fallback={<Loading />}>
      <BookingDetail params={params} />
    </Suspense>
  );
}

function BookingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const volver = useSearchParams().get("volver");
  const { role, clubId } = useRole();
  const club = isClub(role);
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const canWrite = can("bookings", "write");
  const clubTimeZone = useClubTimeZone(clubId, club);
  const { on: accountsOn, treasuryOn } = useClubAccounts(clubId, club);
  const [dialog, setDialog] = useState<"reschedule" | "cancel" | null>(null);

  const query = useQuery({
    queryKey: bookingsQK.bookingDetail(id),
    queryFn: () => bookingsService.bookings.detail(id),
    enabled: !!id && !!clubId && club,
  });

  // Qué cambia al mover el dinero de la reserva: ella, sus listas y la caja
  const refresh = () => refreshBookingMoney(qc, id);

  if (role === null) return <Loading />;
  if (!club || !clubId) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Reserva" breadcrumbs={[LIST]} />
        <p className="text-sm text-muted-foreground">Requiere usuario CLUB con club asignado.</p>
      </PageContainer>
    );
  }
  if (clubTimeZone.isError) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Reserva" breadcrumbs={[LIST]} />
        <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
      </PageContainer>
    );
  }
  // Sin la zona del club no se pinta ninguna fecha ni hora
  const tz = clubTimeZone.timeZone;
  if (!tz || query.isLoading) return <Loading />;
  const crumb = backCrumb(volver, tz);
  // Una recarga fallida (con la reserva ya pintada) no tapa la ficha: solo si no ha llegado nunca
  if (query.isLoadingError || !query.data) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Reserva" breadcrumbs={[crumb]} />
        <Card>
          <p className="text-sm text-muted-foreground">Reserva no encontrada o sin permisos.</p>
        </Card>
      </PageContainer>
    );
  }

  const b = query.data;
  const canCancel = canWrite && CANCELABLE_STATUSES.includes(b.status);
  const canReschedule = canWrite && MOVABLE.includes(b.status) && new Date(b.startsAt) > new Date();
  const chips = [bookingPaymentChip(b), isFixedBooking(b) ? FIXED_CHIP : null, bookingStatusChip(b)].filter(
    (c): c is NonNullable<typeof c> => c !== null,
  );
  const subtitle = [
    b.court?.name,
    `${formatDateShort(b.startsAt, tz)}, ${formatTimeRange(b.startsAt, b.endsAt, tz)}`,
    `${b.durationMinutes} min`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PageContainer width="narrow">
      <PageHeader
        title={bookingHolder(b) ?? `Reserva ${b.shortCode}`}
        subtitle={subtitle}
        breadcrumbs={[crumb]}
        status={chips}
        primaryAction={
          canReschedule ? { label: "Cambiar hora o pista", icon: CalendarClock, onSelect: () => setDialog("reschedule") } : undefined
        }
        menu={canCancel ? [{ label: "Cancelar reserva", danger: true, onSelect: () => setDialog("cancel") }] : []}
      />
      <div className="space-y-4">
        {/* De una reserva fija: de quién, qué día y hora, hasta cuándo, y su enlace */}
        {b.recurringGroupId && <BookingSeriesNotice clubId={clubId} seriesId={b.recurringGroupId} />}
        <BookingPaymentSection
          clubId={clubId}
          booking={b}
          timeZone={tz}
          accountsOn={accountsOn}
          treasuryOn={treasuryOn}
          onChanged={refresh}
        />
        <BookingShopSales clubId={clubId} bookingId={b.id} status={b.status} hasCustomer={!!b.clubCustomerId} onChanged={refresh} />
        <BookingDetailInfo booking={b} timeZone={tz} />
      </div>

      {dialog === "reschedule" && canReschedule && (
        <RescheduleBookingDialog booking={b} timeZone={tz} onClose={() => setDialog(null)} />
      )}
      {dialog === "cancel" && canCancel && <CancelBookingDialog booking={b} timeZone={tz} onClose={() => setDialog(null)} />}
    </PageContainer>
  );
}
