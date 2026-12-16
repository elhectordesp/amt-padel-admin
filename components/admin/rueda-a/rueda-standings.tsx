"use client";

import { Card } from "@/components/ui/card";
import { Table } from "@/components/ui/table";
import { RUEDA_RANKING_OPTIONS } from "@/lib/utils/rueda";
import { ruedaPairNamer } from "@/lib/utils/rueda-rounds";
import type { RuedaView } from "@/types";

/** La diferencia con su signo: «+3», «0» o «-2». */
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Una cabecera abreviada: el texto corto en pantalla y el entero para el lector y para la tarjeta del móvil. */
function Abbr({ short, full }: { short: string; full: string }) {
  return <abbr title={full}>{short}</abbr>;
}

/**
 * La clasificación de la rueda en A (R3 E5), en el orden que da el back (y con
 * el puesto que da, compartido si se iguala en todo: 1-2-2-4). Pareja, jugados,
 * ganados, empatados (solo si el formato admite empate), a favor, en contra,
 * diferencia y, en el pozo, la pista en la que acaba. «Jugados» sirve para ver
 * si todas han jugado lo mismo: con descansos desiguales, quien jugó más suma
 * más.
 */
export function RuedaStandings({ view }: { view: RuedaView }) {
  const { config, standings, phase } = view;
  const nameOf = ruedaPairNamer(view);
  const courtOf = new Map(view.courts.map((c) => [c.position, c.name]));
  const ranking = RUEDA_RANKING_OPTIONS.find((o) => o.value === config.ranking);
  const pozo = config.format === "POZO";

  if (phase === "REGISTRATION" || standings.length === 0) {
    return (
      <Card title="Aún no hay clasificación">
        <p className="text-sm text-muted-foreground">Aparece cuando la rueda empieza y se apuntan los primeros resultados.</p>
      </Card>
    );
  }

  const cell = "tabular-nums";
  return (
    <section aria-label="Clasificación" className="space-y-3">
      {ranking && (
        <p className="text-sm text-muted-foreground">
          {ranking.label}: {ranking.help}
        </p>
      )}
      <Table label="Clasificación de la rueda">
        <Table.Head>
          <Table.Col label="Posición">Pos.</Table.Col>
          <Table.Col primary>Pareja</Table.Col>
          <Table.Col label="Jugados"><Abbr short="Jug." full="Partidos jugados" /></Table.Col>
          <Table.Col label="Ganados"><Abbr short="Gan." full="Partidos ganados" /></Table.Col>
          {config.allowDraw && <Table.Col label="Empatados"><Abbr short="Emp." full="Partidos empatados" /></Table.Col>}
          <Table.Col label="A favor">A favor</Table.Col>
          <Table.Col label="En contra">En contra</Table.Col>
          <Table.Col label="Diferencia"><Abbr short="Dif." full="Diferencia" /></Table.Col>
          {pozo && <Table.Col label="Pista final">Pista final</Table.Col>}
        </Table.Head>
        {standings.map((s) => (
          <Table.Row key={s.registrationId}>
            <Table.Cell className={`${cell} font-semibold`}>{s.position ?? "–"}</Table.Cell>
            <Table.Cell>{nameOf(s.registrationId)}</Table.Cell>
            <Table.Cell className={cell}>{s.played}</Table.Cell>
            <Table.Cell className={cell}>{s.wins}</Table.Cell>
            {config.allowDraw && <Table.Cell className={cell}>{s.draws}</Table.Cell>}
            <Table.Cell className={cell}>{s.scoreFor}</Table.Cell>
            <Table.Cell className={cell}>{s.scoreAgainst}</Table.Cell>
            <Table.Cell className={cell}>{signed(s.diff)}</Table.Cell>
            {pozo && (
              <Table.Cell className={cell}>
                {s.finalCourt === null ? "–" : (courtOf.get(s.finalCourt) ?? `Pista ${s.finalCourt}`)}
              </Table.Cell>
            )}
          </Table.Row>
        ))}
      </Table>
    </section>
  );
}
