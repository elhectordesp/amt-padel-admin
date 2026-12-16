"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { accessWarning, winRateOf, type JugadoresSort, type JugadoresSortId } from "@/components/admin/amt-a/jugadores-model";
import { CATEGORY_LABEL_SHORT as CATEGORY_LABEL, levelLabel, playerGenderLabel, trendLabel } from "@/lib/constants";
import { formatPercent } from "@/lib/format";
import type { Player } from "@/types";

const TREND_ICON = { up: TrendingUp, down: TrendingDown, stable: Minus } as const;
const TREND_COLOR = { up: "text-success", down: "text-danger", stable: "text-muted-foreground" } as const;

/** La cabecera de una columna que se ordena en el back: botón con la flecha y, con orden, su sentido para los lectores. */
function SortHeader({
  id, label, sort, onSort,
}: { id: JugadoresSortId; label: string; sort: JugadoresSort; onSort: (id: JugadoresSortId) => void }) {
  const active = sort.id === id;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      data-touch="expand"
      onClick={() => onSort(id)}
      className="inline-flex items-center gap-1 font-semibold text-muted-foreground pointer-fine:hover:text-foreground"
    >
      {label}
      <Icon aria-hidden className="size-3.5" />
      {active && <span className="sr-only">{sort.dir === "asc" ? ", de menor a mayor" : ", de mayor a menor"}</span>}
    </button>
  );
}

/** El nivel y los puntos SPA («3ª · 940 pts»); null si aún no tiene perfil SPA. */
function spaText(player: Player): string | null {
  const spa = player.spa;
  return spa ? `${CATEGORY_LABEL[spa.spaLevel]} · ${spa.spaPoints.toFixed(0)} pts` : null;
}

/**
 * La lista de jugadores como tabla (T2): la fila entera lleva a la ficha. Las
 * columnas de prioridad 2 y 3 se ocultan en pantallas estrechas y pasan a la
 * segunda línea del nombre, que es lo que se ve en el móvil.
 */
export function JugadoresTable({
  players, firstRank, sort, onSort,
}: { players: readonly Player[]; firstRank: number; sort: JugadoresSort; onSort: (id: JugadoresSortId) => void }) {
  return (
    <Table label="Jugadores">
      <Table.Head>
        <Table.Col priority={3} label="Puesto">#</Table.Col>
        <Table.Col primary label="Jugador"><SortHeader id="name" label="Jugador" sort={sort} onSort={onSort} /></Table.Col>
        <Table.Col priority={2}>Género</Table.Col>
        <Table.Col label="Categoría"><SortHeader id="level" label="Categoría" sort={sort} onSort={onSort} /></Table.Col>
        <Table.Col numeric label="Puntos"><SortHeader id="points" label="Puntos" sort={sort} onSort={onSort} /></Table.Col>
        <Table.Col priority={3}>SPA</Table.Col>
        <Table.Col priority={2} label="Partidos"><SortHeader id="played" label="Partidos" sort={sort} onSort={onSort} /></Table.Col>
      </Table.Head>
      {players.map((p, i) => {
        const warning = accessWarning(p.activationStatus);
        const TrendIcon = TREND_ICON[p.trend] ?? Minus;
        const spa = spaText(p);
        return (
          <Table.Row key={p.id}>
            <Table.Cell>
              <span className="tabular-nums text-muted-foreground">{firstRank + i}</span>
            </Table.Cell>
            <Table.Cell>
              <Table.Link href={`/jugadores/${p.id}`}>{p.name}</Table.Link>
              {p.partner && <p className="text-xs text-muted-foreground">c/ {p.partner}</p>}
              {warning && (
                <StatusChip tone="warning" className="mt-1">
                  {warning}
                </StatusChip>
              )}
              {/* Lo que las columnas ocultas dejan de enseñar: bajo 1024 px, género y partidos; bajo 1280, el SPA */}
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground lg:hidden">
                <span>{playerGenderLabel(p)}</span>
                <span>{p.played} partidos · {formatPercent(winRateOf(p))}</span>
              </p>
              {spa && <p className="mt-0.5 text-xs text-muted-foreground xl:hidden">SPA {spa}</p>}
            </Table.Cell>
            <Table.Cell>
              <span className="text-muted-foreground">{playerGenderLabel(p)}</span>
            </Table.Cell>
            <Table.Cell>
              <StatusChip tone="neutral">{levelLabel(p.level, CATEGORY_LABEL)}</StatusChip>
            </Table.Cell>
            <Table.Cell>
              <span className="inline-flex items-center justify-end gap-1.5">
                {(p.points ?? 0).toLocaleString("es-ES")}
                <TrendIcon aria-hidden className={`size-4 ${TREND_COLOR[p.trend] ?? TREND_COLOR.stable}`} />
                <span className="sr-only">{trendLabel(p.trend)}</span>
              </span>
            </Table.Cell>
            <Table.Cell>
              <span className="text-muted-foreground">{spa ?? "—"}</span>
            </Table.Cell>
            <Table.Cell>
              <span className="text-muted-foreground">
                {p.played} <span className="text-xs">({formatPercent(winRateOf(p))})</span>
              </span>
            </Table.Cell>
          </Table.Row>
        );
      })}
    </Table>
  );
}
