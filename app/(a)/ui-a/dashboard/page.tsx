"use client";

import { useEffect } from "react";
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
import { useClubAccess } from "@/lib/use-club-access";
import { useClubDay } from "@/lib/use-club-day";
import { isClub, useRole } from "@/lib/use-role";
import { bookingHolder } from "@/lib/utils/booking-labels";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import { StatGroup, STAT_ROW_ON_MOBILE } from "./stat-group";
import { TodayClasses } from "./today-classes";
import { LaunchChecklist, TodayNotices } from "./today-notices";
import { TodayTournaments } from "./today-tournaments";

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
 * jugados y las próximas reservas. Los datos y las consultas son los de «Hoy en
 * el club» del tema actual (`useClubDay`, el mismo origen), salvo la cifra de lo
 * que se debe: antes juntaba las reservas futuras, que se cobran al jugar, con
 * las deudas de días pasados (revisión M5). Aquí es la de la pestaña «Histórico»
 * del listado (`unpaidToDate`).
 */
function ClubDay({ clubId }: { clubId: string }) {
  const { timeZone, range, view, failed, loading, unpaid: unpaidQ, retry } = useClubDay(clubId, { unpaidToDate: true });

  if (failed) {
    return (
      <Card>
        <ErrorState title="No se pudo cargar el día del club" onRetry={retry} />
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
  const access = useClubAccess();

  // La versión A de Hoy es del equipo de un club: AMT tiene su portada
  useEffect(() => {
    if (role !== null && !club) router.replace("/dashboard");
  }, [role, club, router]);

  // Hasta saber quién es (el rol sale del token tras el primer pintado y los
  // roles del equipo, de /auth/me) no se pide nada que pueda dar 403. Si
  // /auth/me falla, tampoco: el armazón da un solo aviso, no uno por consulta
  const ready = club && !!clubId && access.known;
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
          <TodayClasses clubId={clubId} />
          {showTournaments && <TodayTournaments launchPending={launch.pending} />}
        </div>
      )}
    </PageContainer>
  );
}
