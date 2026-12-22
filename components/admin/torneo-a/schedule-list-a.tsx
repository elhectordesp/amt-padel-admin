"use client";

import { CalendarOff, EyeOff, Send } from "lucide-react";
import { matchScore } from "@/components/admin/torneo-a/draw-match-line";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { StatusChip } from "@/components/ui/status-chip";
import { categoryLabel } from "@/lib/category-gender";
import { phaseLabel } from "@/lib/constants";
import { hasBothPairs } from "@/lib/utils/match-status";
import { NO_DATE_KEY, type ScheduleListCategory } from "@/lib/utils/tournament-schedule";
import { formatDayKey, formatInTimeZone, zonedTime } from "@/lib/utils/time-zone";
import type { MatchResult } from "@/types";

/** Lo que se hace con un partido desde su fila. */
export interface ScheduleRowHandlers {
  onEnterResult: (match: MatchResult) => void;
  onCorrectResult: (match: MatchResult) => void;
  onEdit: (match: MatchResult) => void;
  onEditPairs: (match: MatchResult) => void;
  onReopen: (match: MatchResult) => void;
  onDelete: (match: MatchResult) => void;
}

const titleOf = (m: MatchResult) => `${m.team1.join(" / ") || "Por definir"} vs ${m.team2.join(" / ") || "Por definir"}`;

/**
 * Un partido de la lista: hora, pista, fase, las dos parejas y cómo va. La
 * acción principal es «Meter resultado» (con permiso de resultados y las dos
 * parejas definidas); el resto, en «⋯»: corregir el resultado, reabrir, cambiar
 * las parejas, editar fecha y pista y borrar (esto, con permiso de torneos).
 */
function MatchRow({
  match,
  timeZone,
  canEdit,
  canResults,
  handlers,
}: {
  match: MatchResult;
  timeZone: string;
  canEdit: boolean;
  canResults: boolean;
  handlers: ScheduleRowHandlers;
}) {
  const both = hasBothPairs(match);
  const title = titleOf(match);
  const score = match.isResult ? matchScore(match) : null;

  // Un pase directo (una sola pareja) no se corrige ni se reabre: el back lo rechaza
  const items: MenuItem[] = [
    ...(canResults && match.isResult && both
      ? [
          { label: "Corregir resultado", onSelect: () => handlers.onCorrectResult(match) },
          { label: "Reabrir partido", onSelect: () => handlers.onReopen(match) },
        ]
      : []),
    ...(canEdit && match.categoryId ? [{ label: "Cambiar parejas", onSelect: () => handlers.onEditPairs(match) }] : []),
    ...(canEdit ? [{ label: "Editar fecha y pista", onSelect: () => handlers.onEdit(match) }] : []),
    ...(canEdit ? [{ label: "Borrar partido", danger: true, onSelect: () => handlers.onDelete(match) }] : []),
  ];

  const primary =
    canResults && !match.isResult && both ? (
      <Button variant="secondary" size="sm" aria-label={`Meter resultado: ${title}`} onClick={() => handlers.onEnterResult(match)}>
        Meter resultado
      </Button>
    ) : undefined;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-sm">
      <span className="w-12 shrink-0 font-mono tabular-nums text-foreground">
        {match.date ? zonedTime(match.date, timeZone) : "—"}
      </span>
      <span className={`w-24 shrink-0 truncate ${match.court ? "text-foreground" : "text-muted-foreground"}`}>
        {match.court || "Sin pista"}
      </span>
      <StatusChip tone="neutral" icon={null}>
        {phaseLabel(match.phase)}
      </StatusChip>
      <span className="order-last min-w-0 basis-full truncate font-medium text-foreground sm:order-none sm:flex-1 sm:basis-auto">
        {title}
      </span>
      {match.isResult ? (
        <span className="flex shrink-0 items-center gap-2">
          <StatusChip tone="success">Jugado</StatusChip>
          {score && score !== "vs" && <span className="font-mono text-xs tabular-nums text-foreground">{score}</span>}
        </span>
      ) : (
        <StatusChip tone="warning">Por jugar</StatusChip>
      )}
      {(primary || items.length > 0) && (
        <span className="ml-auto sm:ml-0">
          <RowActions primary={primary} menuLabel={`Más acciones del partido ${title}`} items={items} />
        </span>
      )}
    </div>
  );
}

/**
 * La lista de partidos de un torneo por categoría y día (R3 E3b, pestaña
 * Horarios): cada categoría dice si su horario está publicado y, con permiso de
 * torneos, se publica, republica o despublica desde su cabecera.
 */
export function ScheduleListA({
  groups,
  timeZone,
  canEdit,
  isPublishing,
  isUnpublishing,
  onPublish,
  onUnpublish,
  handlers,
  canResults,
}: {
  groups: readonly ScheduleListCategory[];
  timeZone: string;
  canEdit: boolean;
  canResults: boolean;
  /** Se está publicando el horario de esa categoría. */
  isPublishing: (categoryId: string) => boolean;
  isUnpublishing: (categoryId: string) => boolean;
  onPublish: (categoryId: string) => void;
  onUnpublish: (categoryId: string) => void;
  handlers: ScheduleRowHandlers;
}) {
  if (groups.length === 0) {
    return (
      <EmptyState
        kind="first-use"
        icon={CalendarOff}
        title="Aún no hay partidos"
        description="Genera el cuadro en la pestaña Cuadro y aquí podrás asignarles hora y pista y publicar el horario."
      />
    );
  }

  return (
    <div className="space-y-4">
      {groups.map(({ category, days, total }) => {
        const publishedAt = category.schedulePublishedAt;
        const label = categoryLabel(category);
        return (
          <section key={category.id} aria-label={label} className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-muted/50 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-foreground">{label}</h3>
                <span className="text-sm text-muted-foreground">
                  {total} partido{total === 1 ? "" : "s"}
                </span>
                {publishedAt ? (
                  <StatusChip tone="success">
                    Publicado ·{" "}
                    {formatInTimeZone(publishedAt, timeZone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </StatusChip>
                ) : (
                  <StatusChip tone="neutral">Sin publicar</StatusChip>
                )}
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  {publishedAt && (
                    <Button
                      variant="secondary"
                      size="sm"
                      iconStart={EyeOff}
                      loading={isUnpublishing(category.id)}
                      aria-label={`Despublicar el horario de ${label}`}
                      onClick={() => onUnpublish(category.id)}
                    >
                      Despublicar
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    iconStart={Send}
                    loading={isPublishing(category.id)}
                    aria-label={`${publishedAt ? "Republicar" : "Publicar"} el horario de ${label}`}
                    onClick={() => onPublish(category.id)}
                  >
                    {publishedAt ? "Republicar" : "Publicar horario"}
                  </Button>
                </div>
              )}
            </div>

            {days.map((day) => (
              <div key={day.dayKey}>
                <h4 className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-2 text-sm font-semibold text-foreground">
                  <span className="capitalize">
                    {day.dayKey === NO_DATE_KEY
                      ? "Sin fecha asignada"
                      : formatDayKey(day.dayKey, { weekday: "long", day: "numeric", month: "long" })}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {day.toPlay} por jugar · {day.played} jugado{day.played === 1 ? "" : "s"}
                  </span>
                </h4>
                <div className="divide-y divide-border border-b border-border last:border-b-0">
                  {day.matches.map((m) => (
                    <MatchRow key={m.id} match={m} timeZone={timeZone} canEdit={canEdit} canResults={canResults} handlers={handlers} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
