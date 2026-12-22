"use client";

import { Ban, Copy, ExternalLink, Pencil, Share2, Trash2, Tv2, UserPlus } from "lucide-react";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import type { MenuItem } from "@/components/ui/menu";
import { resolveTier } from "@/lib/constants";
import { useClubAccess } from "@/lib/use-club-access";
import { kindWord, type tournamentsBase } from "@/lib/league";
import { formatDateRange } from "@/lib/utils/formatDateRange";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import { standardNextStatuses } from "@/lib/utils/tournament-status";
import { dateOnlyKey, formatDayKey } from "@/lib/utils/time-zone";
import type { Tournament, TournamentStatus } from "@/types";
import { tournamentStatusChip } from "./tournament-status-chip";

/** Mientras el torneo admite inscripciones a mano, «Inscribir pareja» es la acción principal (también en Inscripciones). */
export const ENROLLABLE: readonly TournamentStatus[] = ["DRAFT", "OPEN", "SCHEDULED"];

/**
 * La cabecera de la ficha de un torneo o de una liga (R3 E3, plantilla T3
 * ancha con fases): su nombre con el estado, las fechas y el club; «Inscribir
 * pareja» como acción principal mientras admite inscripciones; «Editar» y, en
 * «⋯», el visor público, duplicar, cancelar y eliminar.
 *
 * Cada acción pide el área que le pide su endpoint (`tournaments: write` para
 * cambiar el torneo e inscribir; el back es quien manda de verdad): quien solo
 * mira ve la cabecera sin ninguna acción que cambie nada. «Duplicar» abre el
 * `DuplicateDialog` de R3 E4 (lo monta la ficha).
 */
export function TournamentHeader({
  tournament,
  base,
  onEnroll,
  onShare,
  onDuplicate,
  onCancelTournament,
  onDelete,
}: {
  tournament: Tournament;
  base: ReturnType<typeof tournamentsBase>;
  onEnroll: () => void;
  onShare: () => void;
  onDuplicate: () => void;
  onCancelTournament: () => void;
  onDelete: () => void;
}) {
  const { can } = useClubAccess();
  const canEdit = can("tournaments", "write");
  const league = tournament.kind === "LEAGUE";
  const word = kindWord(tournament.kind);
  const isDraft = tournament.status === "DRAFT";

  const tier = resolveTier(tournament.spaTier, tournament.tier);
  const status = [
    tournamentStatusChip(tournament.status, tournament.kind),
    ...(league ? [{ tone: "event" as const, label: "Liga" }] : []),
    ...(tier ? [{ tone: "primary" as const, label: tier.label }] : []),
  ];

  const subtitle = [
    formatDateRange(tournament.startDate, tournament.endDate),
    league && tournament.groupsEndDate
      ? `Grupos hasta el ${formatDayKey(dateOnlyKey(tournament.groupsEndDate), { day: "numeric", month: "short" })}`
      : null,
    tournament.club?.name,
    tournament.prize,
  ]
    .filter(Boolean)
    .join(" · ");

  const primaryAction: PageAction | undefined =
    canManageRegistrations(can) && ENROLLABLE.includes(tournament.status)
      ? { label: "Inscribir pareja", icon: UserPlus, onSelect: onEnroll }
      : undefined;

  const actions: PageAction[] = canEdit
    ? [{ label: `Editar ${word}`, icon: Pencil, href: `${base}/${tournament.id}/editar` }]
    : [];

  // Un borrador no se ve fuera del panel: el visor y el widget salen apagados
  const draftHint = `Publica ${league ? "la liga" : "el torneo"} para compartirlo`;
  const open = (path: string) => () => window.open(path, "_blank", "noopener,noreferrer");
  const menu: MenuItem[] = [
    { label: "Compartir visor público", icon: Share2, onSelect: onShare, disabled: isDraft },
    { label: "Abrir visor público", icon: ExternalLink, onSelect: open(`/torneo/${tournament.id}`), disabled: isDraft },
    { label: "Widget TV", icon: Tv2, onSelect: open(`/torneo/${tournament.id}/live`), disabled: isDraft },
    ...(canEdit ? [{ label: `Duplicar ${word}`, icon: Copy, onSelect: onDuplicate } satisfies MenuItem] : []),
    ...(canEdit && standardNextStatuses(tournament.status).includes("CANCELLED")
      ? [{ label: `Cancelar ${word}`, icon: Ban, onSelect: onCancelTournament } satisfies MenuItem]
      : []),
    ...(canEdit ? [{ label: `Eliminar ${word}`, icon: Trash2, danger: true, onSelect: onDelete } satisfies MenuItem] : []),
  ];

  return (
    <PageHeader
      title={tournament.name}
      subtitle={
        <>
          {subtitle}
          {isDraft && <span className="mt-0.5 block">{draftHint}.</span>}
        </>
      }
      breadcrumbs={[{ label: league ? "Ligas" : "Torneos", href: base }]}
      status={status}
      primaryAction={primaryAction}
      actions={actions}
      menu={menu}
    />
  );
}
