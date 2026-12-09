"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Plus, Wallet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { Table } from "@/components/ui/table";
import { ErrorState } from "@/components/admin/error-state";
import { useLaunchSteps } from "@/components/admin/club-today";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { formatDateLong, formatPercent, formatTime } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useMe } from "@/lib/use-me";
import { isClub, useRole } from "@/lib/use-role";
import { bookingHolder } from "@/lib/utils/booking-labels";
import { dayRangeIso, resolveDayWindow } from "@/lib/utils/booking-day-grid";
import { liveBookings, todayOccupancy, upcomingBookings } from "@/lib/utils/club-today";
import { tournamentTimeZone, zonedDayKey } from "@/lib/utils/time-zone";
import { StatGroup, STAT_ROW_ON_MOBILE } from "./stat-group";
import { LaunchChecklist, TodayNotices } from "./today-notices";
import { TodayTournaments } from "./today-tournaments";

const REFRESH_MS = 60_000;

/** El listado de reservas con «Sin cobrar» puesto, en «Histórico»: lo que se debe de días ya jugados. */
const UNPAID_PAST_HREF = "/mi-club/reservas/bookings?sinpagar=1&vista=historial";

/** El club (su zona horaria): la misma consulta que Mi club, compartida por la cabecera y el día. */
function useMyClub(clubId: string | null) {
  return useQuery({
    queryKey: ["my-club", clubId],
    queryFn: () => adminService.clubs.findOne(clubId!),
    enabled: !!clubId,
  });
}

// Horas con una cifra decimal y coma, en es-ES: «1,5 h» (§5.6)
const HOURS = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
const hours1 = (minutes: number) => HOURS.format(minutes / 60);

/**
 * El día del club: reservas de hoy, ocupación, lo que se debe de días ya
 * jugados y las próximas reservas. Los mismos datos y consultas que «Hoy en el
 * club» del tema actual (`club-today.tsx`), salvo la cifra de lo que se debe:
 * antes juntaba las reservas futuras, que se cobran al jugar, con las deudas de
 * días pasados (revisión M5). Ahora es la de la pestaña «Histórico» del listado:
 * hasta el inicio de hoy en la zona del club. Las de hoy no cuentan, porque aún
 * se pueden cobrar al jugar.
 */
function ClubDay({ clubId }: { clubId: string }) {
  const clubQ = useMyClub(clubId);
  const timeZone = clubQ.data ? tournamentTimeZone(clubQ.data) : null;
  const dayKey = timeZone ? zonedDayKey(new Date(), timeZone) : null;
  const range = useMemo(
    () => (dayKey && timeZone ? dayRangeIso(dayKey, dayKey, timeZone) : null),
    [dayKey, timeZone],
  );

  const courtsQ = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId),
  });
  const hoursQ = useQuery({
    queryKey: bookingsQK.operatingHours(clubId),
    queryFn: () => bookingsService.operatingHours.list(clubId),
  });
  const exceptionsQ = useQuery({
    queryKey: bookingsQK.exceptions(clubId, dayKey ?? "", dayKey ?? ""),
    queryFn: () => bookingsService.exceptions.list(clubId, { fromDate: dayKey!, toDate: dayKey! }),
    enabled: !!dayKey,
  });
  const bookingsFilters = { clubId, ...(range ?? { fromDate: "", toDate: "" }) };
  const bookingsQ = useQuery({
    queryKey: bookingsQK.bookingsAll(bookingsFilters),
    queryFn: () => bookingsService.bookings.listAll(bookingsFilters),
    enabled: !!range,
    refetchInterval: REFRESH_MS,
  });
  const occupationsQ = useQuery({
    queryKey: bookingsQK.occupations(clubId, range?.fromDate ?? "", range?.toDate ?? ""),
    queryFn: () => bookingsService.occupations.list(clubId, { from: range!.fromDate, to: range!.toDate }),
    enabled: !!range,
    refetchInterval: REFRESH_MS,
  });
  // Sin cobrar de días ya jugados: el mismo filtro que «Histórico» del listado
  const unpaidFilters = { clubId, unpaid: "true" as const, toDate: range?.fromDate ?? "", limit: 1, offset: 0 };
  const unpaidQ = useQuery({
    queryKey: bookingsQK.bookingsList(unpaidFilters),
    queryFn: () => bookingsService.bookings.list(unpaidFilters),
    enabled: !!range,
    refetchInterval: REFRESH_MS,
  });

  const queries = [clubQ, courtsQ, hoursQ, exceptionsQ, bookingsQ, occupationsQ];
  const failed = queries.some((q) => q.isLoadingError) || unpaidQ.isLoadingError;
  const loading = !failed && queries.some((q) => q.isPending);

  const view = useMemo(() => {
    if (!timeZone || !dayKey || !bookingsQ.data) return null;
    const courts = (courtsQ.data ?? []).filter((c) => c.active);
    const window = resolveDayWindow(dayKey, hoursQ.data ?? [], exceptionsQ.data ?? []);
    return {
      count: liveBookings(bookingsQ.data).length,
      occupancy: todayOccupancy({
        courtIds: courts.map((c) => c.id),
        window,
        bookings: bookingsQ.data,
        occupations: occupationsQ.data ?? [],
        dayKey,
        timeZone,
      }),
      next: upcomingBookings(bookingsQ.data, bookingsQ.dataUpdatedAt),
      courtNames: new Map(courts.map((c) => [c.id, c.name])),
    };
  }, [timeZone, dayKey, bookingsQ.data, bookingsQ.dataUpdatedAt, courtsQ.data, hoursQ.data, exceptionsQ.data, occupationsQ.data]);

  if (failed) {
    return (
      <Card>
        <ErrorState
          title="No se pudo cargar el día del club"
          onRetry={() => {
            for (const q of [...queries, unpaidQ]) if (q.isError) q.refetch();
          }}
        />
      </Card>
    );
  }

  const occupancy = view?.occupancy;
  return (
    <>
      <StatGroup label="Cifras de hoy">
        <Stat
          label="Reservas de hoy"
          value={view?.count ?? "—"}
          loading={loading}
          className={STAT_ROW_ON_MOBILE}
        />
        <Stat
          label="Ocupación de hoy"
          value={occupancy?.percent == null ? "—" : formatPercent(occupancy.percent)}
          hint={
            occupancy
              ? occupancy.percent == null
                ? "Cerrado hoy o sin pistas activas"
                : `${hours1(occupancy.occupiedMinutes)} h de ${hours1(occupancy.openMinutes)} h abiertas`
              : undefined
          }
          loading={loading}
          className={STAT_ROW_ON_MOBILE}
        />
        <Stat
          label="Sin cobrar de días ya jugados"
          value={unpaidQ.data?.total ?? "—"}
          hint="Hasta ayer"
          href={UNPAID_PAST_HREF}
          loading={!range || unpaidQ.isPending}
          className={STAT_ROW_ON_MOBILE}
        />
      </StatGroup>

      {loading ? (
        <Card title="Próximas reservas">
          <Skeleton variant="table" rows={3} />
        </Card>
      ) : !view || view.next.length === 0 ? (
        <Card title="Próximas reservas">
          <p className="text-sm text-muted-foreground">No quedan reservas para hoy</p>
        </Card>
      ) : (
        <Table label="Próximas reservas" title="Próximas reservas">
          <Table.Head>
            <Table.Col>Hora</Table.Col>
            <Table.Col primary>Titular</Table.Col>
            <Table.Col>Pista</Table.Col>
          </Table.Head>
          {view.next.map((b) => (
            <Table.Row key={b.id}>
              <Table.Cell className="font-semibold tabular-nums">{formatTime(b.startsAt, timeZone!)}</Table.Cell>
              <Table.Cell>
                <Table.Link href={`/mi-club/reservas/bookings/${b.id}`}>{bookingHolder(b) ?? "Sin titular"}</Table.Link>
              </Table.Cell>
              <Table.Cell>{view.courtNames.get(b.courtId) ?? ""}</Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}
    </>
  );
}

/**
 * «Hoy» en el diseño nuevo (spec §3.7): la portada del equipo del club, la
 * misma información que la del tema actual y sin el saludo. Cabecera con la
 * fecha larga, «Nueva reserva» como acción principal y «Abrir calendario» y
 * «Caja del día» como secundarias (en el móvil, en «⋯»); la lista de puesta en
 * marcha, los avisos, las tres cifras, las próximas reservas y, para quien los
 * lee, los torneos.
 */
export default function TodayPage() {
  const router = useRouter();
  const { role, clubId } = useRole();
  const club = isClub(role);
  const { isLoading: meLoading } = useMe();
  const access = useClubAccess();

  // La versión A de Hoy es del equipo de un club: AMT tiene su portada
  useEffect(() => {
    if (role !== null && !club) router.replace("/dashboard");
  }, [role, club, router]);

  // Hasta saber quién es (el rol sale del token tras el primer pintado y los
  // roles del equipo, de /auth/me) no se pide nada que pueda dar 403
  const ready = club && !!clubId && !meLoading;
  const canSeeSettings = ready && access.can("settings");
  const canSeeBookings = ready && access.can("bookings");
  const showTournaments = ready && access.can("tournaments");
  const launch = useLaunchSteps(canSeeSettings ? clubId : null);

  const clubQ = useMyClub(club ? clubId : null);
  const timeZone = clubQ.data ? tournamentTimeZone(clubQ.data) : null;

  // Quien solo lee las reservas no las crea: sin «Nueva reserva»
  const primaryAction: PageAction | undefined =
    canSeeBookings && access.can("bookings", "write")
      ? { label: "Nueva reserva", icon: Plus, href: "/mi-club/reservas/calendario?nueva=1" }
      : undefined;
  const actions: PageAction[] = canSeeBookings
    ? [
        { label: "Abrir calendario", icon: CalendarDays, href: "/mi-club/reservas/calendario" },
        ...(access.can("cash", "read") ? [{ label: "Caja del día", icon: Wallet, href: "/caja" }] : []),
      ]
    : [];

  return (
    <PageContainer width="full">
      <PageHeader
        title="Hoy"
        subtitle={timeZone ? formatDateLong(new Date(), timeZone) : undefined}
        primaryAction={primaryAction}
        actions={actions}
      />
      {ready && clubId && (
        <div className="space-y-6">
          {canSeeSettings && <LaunchChecklist clubId={clubId} />}
          {canSeeBookings && (
            <section aria-label="El día del club" className="space-y-4">
              <TodayNotices clubId={clubId} />
              <ClubDay clubId={clubId} />
            </section>
          )}
          {showTournaments && <TodayTournaments launchPending={launch.pending} />}
        </div>
      )}
    </PageContainer>
  );
}
