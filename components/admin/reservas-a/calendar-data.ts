"use client";

import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { adminService } from "@/lib/services/admin";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { dayRangeIso, resolveDayWindow } from "@/lib/utils/booking-day-grid";

/**
 * Los datos del calendario de A: las consultas del día o la semana (reservas,
 * ocupaciones, pistas, horario y excepciones). Las reservas cuelgan de la clave
 * de las listas, así que lo que recargan los hooks comunes al cobrar o crear
 * (`["bookings", "list"]`) recarga también este calendario.
 */

/** Recepción tiene el día abierto: lo que reservan otros (la app, otro puesto) entra solo. */
export const CALENDAR_REFRESH_MS = 60_000;
/** La línea de la hora actual avanza sola, y «hoy» cambia solo a medianoche. */
const CLOCK_TICK_MS = 30_000;

/** La hora actual, puesta al día cada 30 s. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Las pistas activas del club, en su orden, con los bloqueos de los días que se
 * ven (la escuela crea uno por clase de toda la temporada). Al pasar de día se
 * quedan las de antes mientras llegan las nuevas.
 */
function useCalendarCourts(clubId: string, fromDay: string, toDay: string) {
  const query = useQuery({
    queryKey: ["admin-courts", clubId, fromDay, toDay],
    queryFn: () => adminService.courts.list(clubId, { from: fromDay, to: toDay }),
    placeholderData: keepPreviousData,
  });
  const courts = useMemo(() => (query.data ?? []).filter((c) => c.active), [query.data]);
  return { courts, query };
}

/**
 * El día `dateStr` del club: pistas, horario, reservas y lo que ocupa cada
 * pista. Las reservas y las ocupaciones se refrescan cada 60 s y al volver a
 * la pestaña. `failed`, si algo no llegó a cargar; `refreshFailed`, si falla
 * un refresco: se sigue viendo lo último que llegó.
 */
export function useCalendarDay(clubId: string, timeZone: string, dateStr: string) {
  const range = useMemo(() => dayRangeIso(dateStr, dateStr, timeZone), [dateStr, timeZone]);
  const { courts, query: courtsQuery } = useCalendarCourts(clubId, dateStr, dateStr);

  const hoursQuery = useQuery({
    queryKey: bookingsQK.operatingHours(clubId),
    queryFn: () => bookingsService.operatingHours.list(clubId),
  });
  const exceptionsQuery = useQuery({
    queryKey: bookingsQK.exceptions(clubId, dateStr, dateStr),
    queryFn: () => bookingsService.exceptions.list(clubId, { fromDate: dateStr, toDate: dateStr }),
  });
  const filters = { clubId, ...range };
  const bookingsQuery = useQuery({
    queryKey: bookingsQK.bookingsAll(filters),
    queryFn: () => bookingsService.bookings.listAll(filters),
    refetchInterval: CALENDAR_REFRESH_MS,
    refetchOnWindowFocus: "always",
  });
  const occupationsQuery = useQuery({
    queryKey: bookingsQK.occupations(clubId, range.fromDate, range.toDate),
    queryFn: () => bookingsService.occupations.list(clubId, { from: range.fromDate, to: range.toDate }),
    refetchInterval: CALENDAR_REFRESH_MS,
    refetchOnWindowFocus: "always",
  });

  const dayWindow = useMemo(
    () => resolveDayWindow(dateStr, hoursQuery.data ?? [], exceptionsQuery.data ?? []),
    [dateStr, hoursQuery.data, exceptionsQuery.data],
  );
  const queries = [courtsQuery, hoursQuery, exceptionsQuery, bookingsQuery, occupationsQuery];
  return {
    courts,
    bookings: bookingsQuery.data,
    occupations: occupationsQuery.data ?? [],
    dayWindow,
    loading: queries.some((q) => q.isLoading),
    failed: queries.some((q) => q.isLoadingError),
    refreshFailed: queries.some((q) => q.isRefetchError),
    retry: () => queries.filter((q) => q.isError).forEach((q) => void q.refetch()),
  };
}

/** La semana `weekKeys` (lunes a domingo): pistas, reservas y ocupaciones. */
export function useCalendarWeek(clubId: string, timeZone: string, weekKeys: readonly string[]) {
  const first = weekKeys[0];
  const last = weekKeys[weekKeys.length - 1];
  const range = useMemo(() => dayRangeIso(first, last, timeZone), [first, last, timeZone]);
  const { courts, query: courtsQuery } = useCalendarCourts(clubId, first, last);
  const filters = { clubId, ...range };
  const bookingsQuery = useQuery({
    queryKey: bookingsQK.bookingsAll(filters),
    queryFn: () => bookingsService.bookings.listAll(filters),
  });
  const occupationsQuery = useQuery({
    queryKey: bookingsQK.occupations(clubId, range.fromDate, range.toDate),
    queryFn: () => bookingsService.occupations.list(clubId, { from: range.fromDate, to: range.toDate }),
  });
  const queries = [courtsQuery, bookingsQuery, occupationsQuery];
  return {
    courts,
    bookings: bookingsQuery.data,
    occupations: occupationsQuery.data ?? [],
    loading: queries.some((q) => q.isLoading),
    failed: queries.some((q) => q.isLoadingError),
    refreshFailed: queries.some((q) => q.isRefetchError),
    retry: () => queries.filter((q) => q.isError).forEach((q) => void q.refetch()),
  };
}
