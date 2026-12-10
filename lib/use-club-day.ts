"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminService } from "@/lib/services/admin";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { dayRangeIso, resolveDayWindow } from "@/lib/utils/booking-day-grid";
import { liveBookings, todayOccupancy, upcomingBookings } from "@/lib/utils/club-today";
import { tournamentTimeZone, zonedDayKey } from "@/lib/utils/time-zone";

const REFRESH_MS = 60_000;

/**
 * El día del club de la portada «Hoy», en los dos temas (`club-today.tsx` y la
 * versión A): reservas de hoy, ocupación, lo que se debe y las próximas
 * reservas, con sus consultas. Un solo origen: durante la ventana de R1 los
 * arreglos van aquí y llegan a las dos (spec §2.9, «Congelación»).
 *
 * Lo que se debe:
 * - sin `unpaidToDate` (tema actual), el total de cualquier día: el mismo número
 *   que enseña el listado con «Sin cobrar»;
 * - con `unpaidToDate` (tema A), solo de días ya jugados: el filtro de la pestaña
 *   «Histórico» del listado, hasta el inicio de hoy en la zona del club. Las de
 *   hoy no cuentan, porque aún se pueden cobrar al jugar (revisión M5).
 */
export function useClubDay(clubId: string, { unpaidToDate = false }: { unpaidToDate?: boolean } = {}) {
  const club = useQuery({
    queryKey: ["my-club", clubId],
    queryFn: () => adminService.clubs.findOne(clubId),
  });
  const timeZone = club.data ? tournamentTimeZone(club.data) : null;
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
  const unpaidFilters = unpaidToDate
    ? { clubId, unpaid: "true" as const, toDate: range?.fromDate ?? "", limit: 1, offset: 0 }
    : { clubId, unpaid: "true" as const, limit: 1, offset: 0 };
  const unpaidQ = useQuery({
    queryKey: bookingsQK.bookingsList(unpaidFilters),
    queryFn: () => bookingsService.bookings.list(unpaidFilters),
    // Con el tope de fecha, hasta saber dónde empieza hoy no se pide
    enabled: !unpaidToDate || !!range,
    refetchInterval: REFRESH_MS,
  });

  const queries = [club, courtsQ, hoursQ, exceptionsQ, bookingsQ, occupationsQ];
  const failed = queries.some((q) => q.isLoadingError) || unpaidQ.isLoadingError;
  const loading = !failed && queries.some((q) => q.isPending);

  const view = useMemo(() => {
    if (!timeZone || !dayKey || !bookingsQ.data) return null;
    const courts = (courtsQ.data ?? []).filter((c) => c.active);
    const window = resolveDayWindow(dayKey, hoursQ.data ?? [], exceptionsQ.data ?? []);
    const occupancy = todayOccupancy({
      courtIds: courts.map((c) => c.id),
      window,
      bookings: bookingsQ.data,
      occupations: occupationsQ.data ?? [],
      dayKey,
      timeZone,
    });
    return {
      count: liveBookings(bookingsQ.data).length,
      occupancy,
      next: upcomingBookings(bookingsQ.data, bookingsQ.dataUpdatedAt),
      courtNames: new Map(courts.map((c) => [c.id, c.name])),
    };
  }, [timeZone, dayKey, bookingsQ.data, bookingsQ.dataUpdatedAt, courtsQ.data, hoursQ.data, exceptionsQ.data, occupationsQ.data]);

  /** Vuelve a pedir lo que ha fallado. */
  const retry = () => {
    for (const q of [...queries, unpaidQ]) if (q.isError) q.refetch();
  };

  return { timeZone, range, view, failed, loading, unpaid: unpaidQ, retry };
}
