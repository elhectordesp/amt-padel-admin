"use client";

import Image from "next/image";
import Link from "next/link";
import { Mail, MapPin, Phone, Trophy } from "lucide-react";
import { winRateOf } from "@/components/admin/amt-a/jugadores-model";
import { buttonVariants } from "@/components/ui/button";
import { initialsOf } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { CATEGORY_LABEL, levelLabel, playerGenderLabel } from "@/lib/constants";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Player } from "@/types";

/** Quién es: foto o iniciales, dónde vive, cómo contactarlo y su presentación. */
function Identity({ player }: { player: Player }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-4">
        {player.photoUrl ? (
          <Image
            src={player.photoUrl}
            alt={player.name}
            width={64}
            height={64}
            unoptimized
            className="size-16 shrink-0 rounded-full border border-border object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-muted text-xl font-semibold text-foreground"
          >
            {initialsOf(player.name)}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {player.city && (
              <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="size-4" />{player.city}</span>
            )}
            {player.email ? (
              <span className="inline-flex items-center gap-1.5"><Mail aria-hidden className="size-4" />{player.email}</span>
            ) : (
              <span title="Sin email: este jugador no puede activar su cuenta ni recibir notificaciones">
                <StatusChip tone="warning">Sin email</StatusChip>
              </span>
            )}
            {player.phone && (
              <span className="inline-flex items-center gap-1.5"><Phone aria-hidden className="size-4" />{player.phone}</span>
            )}
          </div>
          {player.bio && <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">{player.bio}</p>}
        </div>
      </div>
    </Card>
  );
}

const BAR_TONE = { primary: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-danger" } as const;

function Bar({ percent, tone }: { percent: number; tone: keyof typeof BAR_TONE }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full", BAR_TONE[tone])} style={{ width: `${width}%` }} />
    </div>
  );
}

/** El perfil SPA: nivel, puntos, partidos, progresión y fiabilidad. Solo si el jugador ya lo tiene. */
function SpaProfile({ spa }: { spa: NonNullable<Player["spa"]> }) {
  const reliabilityPct = Math.round(spa.spaReliability * 100);
  const reliabilityTone = reliabilityPct >= 70 ? "success" : reliabilityPct >= 40 ? "warning" : "danger";
  return (
    <Card title="Perfil SPA" actions={spa.isCalibrating ? <StatusChip tone="warning">Calibrando</StatusChip> : undefined}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg bg-surface-muted p-3 text-center">
          <p className="text-2xl font-bold">{CATEGORY_LABEL[spa.spaLevel]}</p>
          <p className="text-xs text-muted-foreground">Nivel SPA</p>
        </div>
        <div className="rounded-lg bg-surface-muted p-3 text-center">
          <p className="text-2xl font-bold tabular-nums">{spa.spaPoints.toFixed(0)}</p>
          <p className="text-xs text-muted-foreground">SPA pts</p>
        </div>
        <div className="rounded-lg bg-surface-muted p-3 text-center">
          <p className="text-2xl font-bold tabular-nums">{spa.spaMatches}</p>
          <p className="text-xs text-muted-foreground">Partidos SPA</p>
        </div>
        <div className="rounded-lg bg-surface-muted p-3">
          <p className="mb-2 text-xs text-muted-foreground">Progresión</p>
          <Bar percent={(spa.spaProgression / 10) * 100} tone="primary" />
          <p className="mt-1 text-right text-xs tabular-nums text-muted-foreground">{spa.spaProgression.toFixed(1)} / 10</p>
        </div>
      </div>
      <div className="mt-3 border-t border-border pt-3">
        <p className="mb-1.5 text-xs text-muted-foreground">Fiabilidad</p>
        <div className="flex items-center gap-3">
          <div className="flex-1"><Bar percent={reliabilityPct} tone={reliabilityTone} /></div>
          <span className="w-12 text-right text-sm font-semibold tabular-nums">{formatPercent(reliabilityPct)}</span>
        </div>
      </div>
    </Card>
  );
}

/** El resumen de la ficha (T3): identidad, cifras, compañero habitual y perfil SPA. */
export function JugadorResumen({ player }: { player: Player }) {
  const winRate = winRateOf(player);
  return (
    <div className="space-y-4">
      <Identity player={player} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Stat label="Puntos AMT" value={player.points.toLocaleString("es-ES")} />
        <Stat label="Partidos" value={player.played} hint={`${player.wins} ganados · ${player.played - player.wins} perdidos`} />
        <Stat label="% de victorias" value={formatPercent(winRate)} />
        <Stat label="Ranking global" value={player.globalRank ? `#${player.globalRank}` : "—"} hint={playerGenderLabel(player)} />
        <Stat label="Ranking categoría" value={player.categoryRank ? `#${player.categoryRank}` : "—"} hint={levelLabel(player.level)} />
      </div>
      {player.partner && (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <Trophy className="size-5 text-muted-foreground" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">Compañero habitual</p>
              <p className="truncate text-sm font-semibold">{player.partner}</p>
            </div>
            {player.partnerId && (
              <Link href={`/jugadores/${player.partnerId}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                Ver ficha
              </Link>
            )}
          </div>
        </Card>
      )}
      {player.spa && <SpaProfile spa={player.spa} />}
    </div>
  );
}
