"use client";

import { categoryLabel } from "@/lib/category-gender";
import { TIER_LABEL } from "@/lib/constants";
import { scoringFormatLabel } from "@/lib/scoring-format";
import {
  FORMAT_LABEL,
  LEAGUE_FORMAT,
  SCORING_LABEL,
  type CatData,
  type ConfigData,
  type InfoData,
  type ScheduleData,
} from "@/lib/tournament-form";
import { weekdayLabel, type LeagueDayForm } from "@/lib/utils/league-days";
import {
  capitalizeFirst,
  formatDayKey,
  formatInTimeZone,
  timeZoneLabel,
  zonedDateTimeToIso,
} from "@/lib/utils/time-zone";
import {
  hideFromAppLabel,
  participantsVisibilityLabel,
  plainText,
} from "@/lib/utils/tournament-options";
import { FormSection } from "./tournament-form-fields";

type Row = readonly [label: string, value: React.ReactNode];

/** Una lista de datos del resumen: la etiqueta a la izquierda y el valor a la derecha. */
function SummaryList({ rows }: { rows: readonly Row[] }) {
  return (
    <dl className="space-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-sm">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Un texto largo (la descripción, las normas): debajo de su etiqueta, tal como se manda. */
function SummaryText({ label, text }: { label: string; text: string }) {
  return (
    <div className="space-y-0.5 text-sm">
      <p className="text-muted-foreground">{label}</p>
      <p className="line-clamp-4 break-words whitespace-pre-line text-foreground">{text}</p>
    </div>
  );
}

const shortDate = (day: string) => formatDayKey(day, { day: "numeric", month: "short", year: "numeric" });

/**
 * Paso 5 del asistente, «Confirmación»: lo que se va a crear, para revisarlo
 * antes de pulsar «Crear torneo» o «Crear liga». Muestra los datos como se
 * mandan (los textos sin los espacios de los bordes, el cierre en la hora del
 * torneo).
 */
export function WizardSummaryStep({
  league, info, categories, config, schedule, leagueDays, clubName,
}: {
  league: boolean;
  info: InfoData;
  categories: CatData;
  config: ConfigData;
  schedule: ScheduleData | null;
  leagueDays: readonly LeagueDayForm[];
  clubName: string;
}) {
  // Los textos, como se mandan (sin los espacios de los bordes): los escritos, debajo de la lista; los vacíos, con «—»
  const texts = [
    [`Sobre ${league ? "la liga" : "el torneo"}`, plainText(info.description)],
    ["Normas", plainText(info.rules)],
  ] as const;

  const infoRows: Row[] = [
    ["Nombre", info.name],
    ["Club", clubName],
    ["Fechas", `${shortDate(info.startDate)} → ${shortDate(info.endDate)}`],
    ...(league ? [["Fin de la fase de grupos", info.groupsEndDate ? shortDate(info.groupsEndDate) : "—"] as const] : []),
    ["Premio", info.prize || "—"],
    ...texts.filter(([, text]) => !text).map(([label]) => [label, "—"] as const),
  ];

  const configRows: Row[] = [
    ["Nivel en el circuito AMT", TIER_LABEL[config.tier] ?? config.tier],
    ["Formato", FORMAT_LABEL[league ? LEAGUE_FORMAT : config.format] ?? config.format],
    ["Formato de partido", scoringFormatLabel(config.scoringFormat)],
    ["Sistema de puntuación", SCORING_LABEL[config.scoringSystem] ?? config.scoringSystem],
    ["Duración por partido", `${config.matchDuration} minutos`],
    [
      "Cierre de inscripciones",
      config.registrationDeadline
        ? formatInTimeZone(zonedDateTimeToIso(config.registrationDeadline, config.timezone), config.timezone, {
            day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
          })
        : "—",
    ],
    ["Zona horaria", timeZoneLabel(config.timezone)],
    ["Camisetas", config.hasShirts ? "Sí" : "No"],
    ["Cabezas de serie", config.useSeeding ? "Sí (por SPA)" : "No (sorteo)"],
    ["Exigir el pago para confirmar", config.requirePaymentToConfirm ? "Sí" : "No"],
    ["Lista de inscritos", participantsVisibilityLabel(config.participantsVisibility)],
    ["El club en vez de la pista", config.showClubInsteadOfCourt ? "Sí" : "No"],
    ["Quitarlo del listado de la app", hideFromAppLabel(config.hideFromAppAfterDays)],
  ];

  const blocksText = (blocks: readonly { start: string; end: string }[]) =>
    blocks.map((b) => `${b.start}-${b.end}`).join(", ");

  const scheduleRows: Row[] = league
    ? leagueDays.map((d) => [weekdayLabel(d.weekday), blocksText(d.blocks)] as const)
    : (schedule?.days ?? []).map(
        (d) => [capitalizeFirst(formatDayKey(d.date, { weekday: "short", day: "numeric" })), blocksText(d.blocks)] as const,
      );

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Revisa los datos antes de crear {league ? "la liga" : "el torneo"}.
      </p>

      <FormSection title="Información básica">
        <SummaryList rows={infoRows} />
        {texts.map(([label, text]) => (text ? <SummaryText key={label} label={label} text={text} /> : null))}
      </FormSection>

      <FormSection title={`Categorías (${categories.categories.length})`}>
        <ul className="space-y-3">
          {categories.categories.map((c, i) => (
            <li key={i} className="space-y-0.5">
              <div className="flex flex-wrap justify-between gap-x-4 text-sm">
                <span className="font-medium text-foreground">{categoryLabel(c)}</span>
                <span className="text-foreground">
                  {c.totalSpots} plazas · {c.price} €/pareja
                </span>
              </div>
              {(c.prizeChampion || c.prizeRunnerUp || (c.hasConsolation && c.prizeConsolation)) && (
                <div className="space-y-0.5 pl-3 text-xs text-muted-foreground">
                  {c.prizeChampion && (
                    <p>
                      Campeón: <span className="text-foreground">{c.prizeChampion}</span>
                    </p>
                  )}
                  {c.prizeRunnerUp && (
                    <p>
                      Subcampeón: <span className="text-foreground">{c.prizeRunnerUp}</span>
                    </p>
                  )}
                  {c.hasConsolation && c.prizeConsolation && (
                    <p>
                      Consolación: <span className="text-foreground">{c.prizeConsolation}</span>
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </FormSection>

      <FormSection title="Configuración">
        <SummaryList rows={configRows} />
      </FormSection>

      <FormSection title={league ? "Días de juego" : "Horarios"}>
        <SummaryList rows={scheduleRows} />
      </FormSection>
    </div>
  );
}
