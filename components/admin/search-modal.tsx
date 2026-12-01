"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search, Trophy, Users, X } from "lucide-react";
import { adminService } from "@/lib/services/admin";
import { CATEGORY_LABEL_SHORT, levelLabel, playerGenderLabel } from "@/lib/constants";
import { useSearch } from "@/components/admin/search-context";
import { tournamentsBase } from "@/lib/league";
import type { Tournament, Player } from "@/types";
import { formatDateRange } from "@/lib/utils/formatDateRange";
import { matchesSearch } from "@/lib/utils/search";
import { isClub, useRole } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import { useState } from "react";

interface SearchResult {
  type:  "tournament" | "player";
  id:    string;
  title: string;
  sub:   string;
  href:  string;
}

export function SearchModal() {
  const router        = useRouter();
  const { open, close, toggle } = useSearch();
  const [query, setQuery] = useState("");

  // Cmd+K / Ctrl+K
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); toggle(); }
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [toggle, close]);

  // Lo escrito, tras 300 ms sin teclear: es lo que se pregunta al servidor
  const [playerQuery, setPlayerQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setPlayerQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // Un club no abre fichas de jugador (/jugadores es solo de AMT)
  const { role } = useRole();
  const searchPlayers = !isClub(role);

  // Los torneos solo los lee quien tiene el área (el entrenador de un club no)
  const access = useClubAccess();
  const { data: tournaments = [] } = useQuery({
    // Con las ruedas, que no están en «all» (Inscripciones y Resultados no las usan)
    queryKey: ["tournaments", "search"],
    queryFn:  adminService.tournaments.listEveryKind,
    enabled:  open && (!isClub(role) || access.can("tournaments")),
  });

  // Los jugadores los busca el servidor, en todos y sin mirar tildes (el
  // mismo criterio que el listado de Jugadores). Antes se filtraban aquí los
  // 50 con más puntos de cada género, y «nunez» no encontraba a «Núñez»
  const { data: players } = useQuery({
    queryKey: ["search-players", playerQuery],
    queryFn:  () => adminService.players.list({ q: playerQuery, pageSize: 4 }),
    enabled:  open && searchPlayers && playerQuery.length >= 2,
  });

  // Fixed: useMemo instead of useCallback()()
  const results: SearchResult[] = useMemo(() => {
    if (!query.trim()) return [];

    // Nombre, sede y ciudad, sin tildes («malaga» encuentra «Málaga»)
    const tResults: SearchResult[] = (tournaments as Tournament[])
      .filter((t) => matchesSearch(query, t.name, t.club?.name, t.club?.city))
      .slice(0, 4)
      .map((t) => ({
        type: "tournament", id: t.id,
        title: t.name,
        // Las ligas y las ruedas, con su etiqueta y su propia ficha
        sub:   `${t.kind === "LEAGUE" ? "Liga · " : t.kind === "RUEDA" ? "Rueda · " : ""}${formatDateRange(t.startDate, t.endDate)} · ${t.club?.name ?? ""}`,
        href:  `${tournamentsBase(t.kind)}/${t.id}`,
      }));

    // Solo si responden a lo que hay escrito ahora (no a una búsqueda anterior)
    const pResults: SearchResult[] = (playerQuery === query.trim() ? players?.data ?? [] : [])
      .slice(0, 4)
      .map((p: Player) => ({
        type: "player", id: p.id,
        title: p.name,
        sub:   `${playerGenderLabel(p)} ${levelLabel(p.level, CATEGORY_LABEL_SHORT)} · ${p.points.toLocaleString()} pts`,
        href:  `/jugadores/${p.id}`,
      }));

    return [...tResults, ...pResults];
  }, [query, tournaments, players, playerQuery]);

  const navigate = (href: string) => { router.push(href); close(); setQuery(""); };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => { close(); setQuery(""); }} />
      <div className="relative w-full max-w-xl bg-card border border-border rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search size={16} className="text-muted-foreground shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar torneos, ligas, jugadores..."
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
          />
          {query && (
            <button onClick={() => setQuery("")} className="text-muted-foreground hover:text-foreground">
              <X size={14} />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-border text-[10px] text-muted-foreground">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {!query.trim() ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">Escribe para buscar torneos, ligas y jugadores</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">Sin resultados para &quot;{query}&quot;</div>
          ) : (
            <div className="py-2">
              {results.map((r) => (
                <button
                  key={`${r.type}-${r.id}`}
                  onClick={() => navigate(r.href)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-secondary/60 transition-colors text-left"
                >
                  <div className={`p-1.5 rounded-md ${r.type === "tournament" ? "bg-[rgba(212,175,55,0.1)]" : "bg-secondary"}`}>
                    {r.type === "tournament" ? <Trophy size={13} className="text-[#D4AF37]" /> : <Users size={13} className="text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{r.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{r.sub}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 px-4 py-2 border-t border-border">
          <span className="text-[10px] text-muted-foreground flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded border border-border">↵</kbd> Seleccionar
          </span>
          <span className="text-[10px] text-muted-foreground flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded border border-border">⌘K</kbd> Abrir/cerrar
          </span>
        </div>
      </div>
    </div>
  );
}
