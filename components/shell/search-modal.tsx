"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Contact, Trophy, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { SearchInput } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import { useSearch } from "@/components/admin/search-context";
import { bookingPaymentChip, bookingStatusChip, type BookingChip } from "@/components/admin/reservas-a/booking-chips";
import { bookingHref } from "@/components/admin/reservas-a/calendar-model";
import { adminService } from "@/lib/services/admin";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { clubCustomersQK, clubCustomersService, type ClubCustomersQuery } from "@/lib/services/club-customers";
import { CATEGORY_LABEL_SHORT, levelLabel, playerGenderLabel } from "@/lib/constants";
import { formatDateTimeShort, formatPhone } from "@/lib/format";
import { tournamentsBase } from "@/lib/league";
import { bookingHolder } from "@/lib/utils/booking-labels";
import { dayRangeIso } from "@/lib/utils/booking-day-grid";
import { tournamentDatesText } from "@/lib/utils/rueda-ficha";
import { matchesSearch } from "@/lib/utils/search";
import { zonedDayKey } from "@/lib/utils/time-zone";
import { useClubAccess } from "@/lib/use-club-access";
import { askBeforeLeaving } from "@/lib/use-leave-guard";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import type { Player, Tournament } from "@/types";
import type { Booking, BookingFiltersQuery } from "@/types/bookings";

/** Lo que el servidor busca (clientes, reservas y jugadores), tras 300 ms sin teclear y con 2 letras como mínimo. */
const DEBOUNCE_MS = 300;
const MIN_SERVER_QUERY = 2;
const PER_GROUP = 4;

interface Result {
  id: string;
  title: string;
  sub: string;
  href: string;
  /** El cobro de una reserva, a la derecha de la fila. */
  chip?: BookingChip | null;
  /** Otro icono que el del grupo (el de «Ver todas las reservas»). */
  icon?: LucideIcon;
}

interface ResultGroup {
  key: string;
  label: string;
  icon: LucideIcon;
  items: Result[];
}

/** Lo que un club busca según lo que su rol lee: el nombre en el campo («Cliente, reserva…») y en la pista de debajo. */
const CLUB_SEARCHABLE = [
  { area: "customers", nouns: ["cliente"], phrases: ["un cliente"] },
  { area: "bookings", nouns: ["reserva"], phrases: ["una reserva"] },
  { area: "tournaments", nouns: ["torneo", "liga"], phrases: ["un torneo", "una liga"] },
] as const;

/** «a», «a o b», «a, b o c». */
function joinOr(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} o ${words[words.length - 1]}`;
}

/**
 * Las reservas del buscador: primero las próximas (de la más cercana a la más lejana), luego las
 * pasadas (de la más reciente hacia atrás), sin repetir la que cae justo en el límite, hasta `PER_GROUP`.
 */
function bookingResults(upcoming: Booking[], past: Booking[], timeZone: string): Result[] {
  const seen = new Set<string>();
  return [...upcoming, ...past]
    .filter((b) => {
      if (seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    })
    .slice(0, PER_GROUP)
    .map((b) => ({
      id: b.id,
      title: bookingHolder(b) ?? "Sin titular",
      sub: `${b.court?.name ?? "Pista"} · ${formatDateTimeShort(b.startsAt, timeZone)}`,
      href: bookingHref(b.id),
      // Una cancelada no lleva chip de cobro: sin decirlo, parecería una reserva en pie
      chip: bookingPaymentChip(b) ?? (b.status === "CANCELLED" ? bookingStatusChip(b) : null),
    }));
}

/** Si el foco está en un sitio donde se escribe: ahí «/» es una barra, no un atajo. */
function isTypingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * La ventana de búsqueda del tema A (spec §3.3): la variante `search` de la
 * ventana base (a pantalla completa en el móvil). Resultados agrupados: clientes
 * y reservas del club (según lo que el rol lee), torneos y ligas y, solo para AMT,
 * jugadores. Ctrl K o ⌘K la abren y la cierran, y «/» la abre si no se está
 * escribiendo. Las flechas recorren los resultados, Intro abre el elegido y
 * Escape cierra; el foco vuelve a donde estaba.
 *
 * Usa el mismo estado que la del tema actual (`SearchProvider`); solo hay una
 * montada a la vez (`Providers` no pinta la suya con una pantalla A).
 */
export function ShellSearchModal() {
  const router = useRouter();
  const { open, toggle, close } = useSearch();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [serverQuery, setServerQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const { role, clubId } = useRole();
  const club = isClub(role);
  const access = useClubAccess();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggle();
      } else if (e.key === "/" && !open && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingIn(e.target)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, open]);

  useEffect(() => {
    const t = setTimeout(() => setServerQuery(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const typed = query.trim();
  // Solo si responden a lo que hay escrito ahora (no a una búsqueda anterior)
  const serverReady = serverQuery.length >= MIN_SERVER_QUERY && serverQuery === typed;

  const customersParams: ClubCustomersQuery = { q: serverQuery, pageSize: PER_GROUP };
  const customers = useQuery({
    queryKey: clubCustomersQK.list(clubId ?? "", customersParams),
    queryFn: () => clubCustomersService.list(clubId!, customersParams),
    enabled: open && club && !!clubId && access.can("customers") && serverQuery.length >= MIN_SERVER_QUERY,
  });

  // Reservas: dos consultas, porque el back solo ordena por fecha. Las próximas (desde el inicio de
  // hoy en la zona del club, de la más cercana a la más lejana) y las pasadas (hasta ese inicio, de
  // la más reciente hacia atrás). Sin la zona no hay «hoy» con el que pedir.
  const bookingsEnabled =
    open && club && !!clubId && access.can("bookings") && serverQuery.length >= MIN_SERVER_QUERY;
  const clubTimeZone = useClubTimeZone(clubId, bookingsEnabled);
  const timeZone = clubTimeZone.timeZone;
  const todayKey = timeZone ? zonedDayKey(new Date(), timeZone) : null;
  const todayStart = useMemo(
    () => (timeZone && todayKey ? dayRangeIso(todayKey, todayKey, timeZone).fromDate : null),
    [timeZone, todayKey],
  );
  const upcomingFilters: BookingFiltersQuery = {
    clubId: clubId ?? undefined,
    q: serverQuery,
    fromDate: todayStart ?? undefined,
    order: "asc",
    limit: PER_GROUP,
  };
  const pastFilters: BookingFiltersQuery = {
    clubId: clubId ?? undefined,
    q: serverQuery,
    toDate: todayStart ?? undefined,
    limit: PER_GROUP,
  };
  const upcomingBookings = useQuery({
    queryKey: bookingsQK.bookingsList(upcomingFilters),
    queryFn: () => bookingsService.bookings.list(upcomingFilters),
    enabled: bookingsEnabled && !!todayStart,
  });
  const pastBookings = useQuery({
    queryKey: bookingsQK.bookingsList(pastFilters),
    queryFn: () => bookingsService.bookings.list(pastFilters),
    enabled: bookingsEnabled && !!todayStart,
  });
  // Un fallo de cualquiera de las dos (o de la zona) deja el grupo en el aviso: con solo una mitad
  // se vería una lista que parece completa
  const bookingsError = serverReady && bookingsEnabled && (clubTimeZone.isError || upcomingBookings.isError || pastBookings.isError);
  // Hasta que llegan las dos no se enseña nada: si no, las pasadas saldrían primero y saltarían
  const bookingsLoading = bookingsEnabled && !bookingsError && (upcomingBookings.isPending || pastBookings.isPending);

  // La misma consulta que la búsqueda del tema actual: con las ruedas
  const tournaments = useQuery({
    queryKey: ["tournaments", "search"],
    queryFn: adminService.tournaments.listEveryKind,
    enabled: open && (!club || access.can("tournaments")),
  });

  // Un club no abre fichas de jugador (/jugadores es solo de AMT)
  const players = useQuery({
    queryKey: ["search-players", serverQuery],
    queryFn: () => adminService.players.list({ q: serverQuery, pageSize: PER_GROUP }),
    enabled: open && !club && role !== null && serverQuery.length >= MIN_SERVER_QUERY,
  });

  const groups: ResultGroup[] = useMemo(() => {
    if (!typed) return [];
    const customerItems: Result[] = (serverReady ? customers.data?.items ?? [] : []).map((c) => ({
      id: c.id,
      title: c.name ?? "Sin nombre",
      sub: [c.phone ? formatPhone(c.phone) : null, c.email].filter(Boolean).join(" · "),
      href: `/mi-club/clientes/${c.id}`,
    }));
    const bookingsReady = serverReady && !bookingsError && !bookingsLoading && !!timeZone;
    const bookingItems: Result[] = bookingsReady
      ? bookingResults(upcomingBookings.data?.items ?? [], pastBookings.data?.items ?? [], timeZone)
      : [];
    if (bookingItems.length > 0) {
      bookingItems.push({
        id: "all",
        title: `Ver todas las reservas con "${typed}"`,
        sub: "",
        href: `/mi-club/reservas/bookings?vista=todas&q=${encodeURIComponent(typed)}`,
        icon: ArrowRight,
      });
    }
    const tournamentItems: Result[] = ((tournaments.data ?? []) as Tournament[])
      .filter((t) => matchesSearch(typed, t.name, t.club?.name, t.club?.city))
      .slice(0, PER_GROUP)
      .map((t) => ({
        id: t.id,
        title: t.name,
        sub: `${t.kind === "LEAGUE" ? "Liga · " : t.kind === "RUEDA" ? "Rueda · " : ""}${tournamentDatesText(t)} · ${t.club?.name ?? ""}`,
        href: `${tournamentsBase(t.kind)}/${t.id}`,
      }));
    const playerItems: Result[] = (serverReady ? players.data?.data ?? [] : []).slice(0, PER_GROUP).map((p: Player) => ({
      id: p.id,
      title: p.name,
      sub: `${playerGenderLabel(p)} ${levelLabel(p.level, CATEGORY_LABEL_SHORT)} · ${p.points.toLocaleString("es-ES")} pts`,
      href: `/jugadores/${p.id}`,
    }));
    return [
      { key: "customers", label: "Clientes", icon: Contact, items: customerItems },
      { key: "bookings", label: "Reservas", icon: CalendarDays, items: bookingItems },
      { key: "tournaments", label: "Torneos y ligas", icon: Trophy, items: tournamentItems },
      { key: "players", label: "Jugadores", icon: Users, items: playerItems },
    ].filter((group) => group.items.length > 0);
  }, [
    typed,
    serverReady,
    customers.data,
    upcomingBookings.data,
    pastBookings.data,
    bookingsError,
    bookingsLoading,
    timeZone,
    tournaments.data,
    players.data,
  ]);

  const flat = groups.flatMap((group) => group.items);
  // Dónde empieza cada grupo en la lista plana que recorren las flechas
  const offsets = groups.map((_, gi) => groups.slice(0, gi).reduce((n, g) => n + g.items.length, 0));
  const active = flat.length > 0 ? Math.min(activeIndex, flat.length - 1) : -1;
  const optionId = (index: number) => `${listId}-${index}`;

  const reset = () => {
    setQuery("");
    setServerQuery("");
    setActiveIndex(0);
  };

  const closeSearch = () => {
    close();
    reset();
  };

  // Con cambios sin guardar en la pantalla, no se va: se cierra la búsqueda y pregunta su aviso
  const go = (href: string) => {
    if (!askBeforeLeaving(href)) router.push(href);
    closeSearch();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flat.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((active + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((active - 1 + flat.length) % flat.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(flat[active].href);
    }
  };

  // Lo que el rol puede leer (el de AMT, siempre lo mismo)
  const readable = CLUB_SEARCHABLE.filter(({ area }) => access.can(area));
  const clubNouns = joinOr(readable.flatMap((r) => [...r.nouns]));
  const hint = !club
    ? "Escribe el nombre de un torneo, una liga o un jugador."
    : readable.length > 0
      ? `Escribe el nombre de ${joinOr(readable.flatMap((r) => [...r.phrases]))}.`
      : "Escribe lo que buscas.";
  const placeholder = !club
    ? "Torneo, liga o jugador"
    : clubNouns
      ? clubNouns[0].toUpperCase() + clubNouns.slice(1)
      : "Buscar";
  const searching = customers.isFetching || players.isFetching || bookingsLoading || serverQuery !== typed;

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) closeSearch();
      }}
      title="Buscar"
      variant="search"
    >
      <SearchInput
        label="Buscar"
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          setActiveIndex(0);
        }}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={flat.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        onKeyDown={onKeyDown}
      />
      {!typed ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{hint}</p>
      ) : flat.length === 0 && (searching || !bookingsError) ? (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {searching ? "Buscando…" : `Sin resultados para «${typed}»`}
        </p>
      ) : null}
      {/* Un grupo que falla no tapa a los otros: ni se dice «Sin resultados» con las reservas sin buscar */}
      {bookingsError && (
        <p role="status" className="px-3 py-2 text-sm text-danger">
          No se pudieron buscar reservas
        </p>
      )}
      <div id={listId} role="listbox" aria-label="Resultados" className={cn(flat.length === 0 && "hidden")}>
        {groups.map((group, gi) => {
          const labelId = `${listId}-${group.key}`;
          return (
            <div key={group.key} role="group" aria-labelledby={labelId} className="pb-2">
              <div id={labelId} role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                {group.label}
              </div>
              {group.items.map((item, ii) => {
                const i = offsets[gi] + ii;
                const Icon = item.icon ?? group.icon;
                return (
                  <div
                    key={`${group.key}-${item.id}`}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === active}
                    onClick={() => go(item.href)}
                    onMouseMove={() => setActiveIndex(i)}
                    className={cn(
                      "flex min-h-(--row-h) cursor-pointer items-center gap-3 rounded-md px-3 py-2",
                      i === active && "bg-accent text-accent-foreground",
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      {item.sub && <span className="block truncate text-xs text-muted-foreground">{item.sub}</span>}
                    </span>
                    {item.chip && <StatusChip tone={item.chip.tone}>{item.chip.label}</StatusChip>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
