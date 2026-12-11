"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Contact, Trophy, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { SearchInput } from "@/components/ui/input";
import { useSearch } from "@/components/admin/search-context";
import { adminService } from "@/lib/services/admin";
import { clubCustomersQK, clubCustomersService, type ClubCustomersQuery } from "@/lib/services/club-customers";
import { CATEGORY_LABEL_SHORT, levelLabel, playerGenderLabel } from "@/lib/constants";
import { formatPhone } from "@/lib/format";
import { tournamentsBase } from "@/lib/league";
import { tournamentDatesText } from "@/lib/utils/rueda-ficha";
import { matchesSearch } from "@/lib/utils/search";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";
import type { Player, Tournament } from "@/types";

/** Lo que el servidor busca (clientes y jugadores), tras 300 ms sin teclear y con 2 letras como mínimo. */
const DEBOUNCE_MS = 300;
const MIN_SERVER_QUERY = 2;
const PER_GROUP = 4;

interface Result {
  id: string;
  title: string;
  sub: string;
  href: string;
}

interface ResultGroup {
  key: string;
  label: string;
  icon: LucideIcon;
  items: Result[];
}

/** Si el foco está en un sitio donde se escribe: ahí «/» es una barra, no un atajo. */
function isTypingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * La ventana de búsqueda del tema A (spec §3.3): la variante `search` de la
 * ventana base (a pantalla completa en el móvil). Resultados agrupados: clientes
 * del club, torneos y ligas y, solo para AMT, jugadores. Ctrl K o ⌘K la abren y
 * la cierran, y «/» la abre si no se está escribiendo. Las flechas recorren los
 * resultados, Intro abre el elegido y Escape cierra; el foco vuelve a donde estaba.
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
      { key: "tournaments", label: "Torneos y ligas", icon: Trophy, items: tournamentItems },
      { key: "players", label: "Jugadores", icon: Users, items: playerItems },
    ].filter((group) => group.items.length > 0);
  }, [typed, serverReady, customers.data, tournaments.data, players.data]);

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

  const go = (href: string) => {
    router.push(href);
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

  const hint = club
    ? "Escribe el nombre de un cliente, un torneo o una liga."
    : "Escribe el nombre de un torneo, una liga o un jugador.";
  const searching = customers.isFetching || players.isFetching || serverQuery !== typed;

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
        placeholder={club ? "Cliente, torneo o liga" : "Torneo, liga o jugador"}
        role="combobox"
        aria-expanded={flat.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        onKeyDown={onKeyDown}
      />
      {!typed ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{hint}</p>
      ) : flat.length === 0 ? (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {searching ? "Buscando…" : `Sin resultados para «${typed}»`}
        </p>
      ) : null}
      <div id={listId} role="listbox" aria-label="Resultados" className={cn(flat.length === 0 && "hidden")}>
        {groups.map((group, gi) => {
          const Icon = group.icon;
          const labelId = `${listId}-${group.key}`;
          return (
            <div key={group.key} role="group" aria-labelledby={labelId} className="pb-2">
              <div id={labelId} role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                {group.label}
              </div>
              {group.items.map((item, ii) => {
                const i = offsets[gi] + ii;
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
