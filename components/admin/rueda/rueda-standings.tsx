"use client";

import { RUEDA_RANKING_OPTIONS } from "@/lib/utils/rueda";
import { ruedaPairNamer } from "@/lib/utils/rueda-rounds";
import type { RuedaView } from "@/types";

interface Props {
  view: RuedaView;
}

/** La diferencia con su signo: «+3», «0» o «-2». */
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * La clasificación de la rueda, en el orden que da el back (y con el puesto
 * que da, compartido si se iguala en todo: 1-2-2-4). Pareja, jugados, ganados,
 * empatados (solo si el formato admite empate), a favor, en contra, diferencia
 * y, en el pozo, la pista en la que acaba. «Jugados» sirve para ver si todas
 * han jugado lo mismo: con descansos desiguales, quien jugó más suma más.
 */
export function RuedaStandings({ view }: Props) {
  const { config, standings, phase } = view;
  const nameOf = ruedaPairNamer(view);
  const courtOf = new Map(view.courts.map((c) => [c.position, c.name]));
  const ranking = RUEDA_RANKING_OPTIONS.find((o) => o.value === config.ranking);
  const pozo = config.format === "POZO";

  if (phase === "REGISTRATION" || standings.length === 0) {
    return (
      <section className="bg-card border border-border rounded-lg p-5">
        <h3 className="font-heading text-base text-foreground">Aún no hay clasificación</h3>
        <p className="text-sm text-muted-foreground mt-1">Aparece cuando la rueda empieza y se apuntan los primeros resultados.</p>
      </section>
    );
  }

  const th = "px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground";
  const td = "px-3 py-3 text-sm tabular-nums text-center";
  return (
    <section className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border">
        <h3 className="font-heading text-base text-foreground">Clasificación</h3>
        {ranking && <p className="text-xs text-muted-foreground mt-0.5">{ranking.label}: {ranking.help}</p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border bg-secondary/50">
              <th className={`${th} text-center`}>Pos.</th>
              <th className={`${th} text-left`}>Pareja</th>
              <th className={th} title="Partidos jugados">Jug.</th>
              <th className={th} title="Partidos ganados">Gan.</th>
              {config.allowDraw && <th className={th} title="Partidos empatados">Emp.</th>}
              <th className={th} title="A favor">A favor</th>
              <th className={th} title="En contra">En contra</th>
              <th className={th} title="Diferencia">Dif.</th>
              {pozo && <th className={th} title="La pista en la que acaba">Pista final</th>}
            </tr>
          </thead>
          <tbody>
            {standings.map((s) => (
              <tr key={s.registrationId} className="border-b border-border last:border-0 hover:bg-secondary/30 transition-colors">
                <td className={`${td} font-heading text-foreground`}>{s.position ?? "–"}</td>
                <td className="px-3 py-3 text-sm text-foreground">{nameOf(s.registrationId)}</td>
                <td className={td}>{s.played}</td>
                <td className={td}>{s.wins}</td>
                {config.allowDraw && <td className={td}>{s.draws}</td>}
                <td className={td}>{s.scoreFor}</td>
                <td className={td}>{s.scoreAgainst}</td>
                <td className={td}>{signed(s.diff)}</td>
                {pozo && (
                  <td className={td}>
                    {s.finalCourt === null ? "–" : (courtOf.get(s.finalCourt) ?? `Pista ${s.finalCourt}`)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
