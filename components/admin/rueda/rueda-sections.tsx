"use client";

import { ErrorState } from "@/components/admin/error-state";
import { RuedaCourts } from "@/components/admin/rueda/rueda-courts";
import { RuedaInscritos } from "@/components/admin/rueda/rueda-inscritos";
import { RuedaRounds } from "@/components/admin/rueda/rueda-rounds";
import { RuedaSettings } from "@/components/admin/rueda/rueda-settings";
import { RuedaStandings } from "@/components/admin/rueda/rueda-standings";
import type { AdminRegistration, RuedaView, Tournament } from "@/types";

/** Lo que la ficha le da a cada una de sus secciones. */
export interface RuedaFichaContext {
  tournament: Tournament;
  /** La rueda en el momento: con ella se repinta la ficha (las rutas que escriben la devuelven). */
  view:       RuedaView;
  registrations: {
    data:      AdminRegistration[];
    isLoading: boolean;
    isError:   boolean;
    refetch:   () => void;
  };
  /** Puede cambiar la rueda (inscripciones, pistas, ajustes). */
  canEdit:    boolean;
  /** Puede cobrar. */
  canCash:    boolean;
  /** Puede meter y corregir resultados. */
  canResults: boolean;
  /** Lleva a la pestaña de inscritos con esas inscripciones marcadas (lo que impide empezar). */
  showRegistrations: (registrationIds: string[]) => void;
  /** Las inscripciones marcadas en la pestaña de inscritos. */
  highlight:  string[];
}

/** Una sección de la ficha: una pestaña con su contenido. */
export interface RuedaSection {
  key:    string;
  label:  (ctx: RuedaFichaContext) => string;
  render: (ctx: RuedaFichaContext) => React.ReactNode;
}

function Inscritos(ctx: RuedaFichaContext) {
  const { registrations, tournament, view, canEdit, canCash, highlight } = ctx;
  if (registrations.isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => <div key={i} className="h-16 rounded-lg bg-card animate-pulse border border-border" />)}
      </div>
    );
  }
  if (registrations.isError) {
    return <ErrorState message="No se pudieron cargar las inscripciones." onRetry={registrations.refetch} />;
  }
  return (
    <RuedaInscritos
      tournament={tournament}
      view={view}
      registrations={registrations.data}
      canEdit={canEdit}
      canCash={canCash}
      highlight={highlight}
    />
  );
}

/**
 * Las secciones de la ficha, en el orden de las pestañas. Para añadir una basta
 * una entrada aquí: recibe la rueda entera (`ctx.view`: rondas, clasificación,
 * cola y lo que impide empezar), las inscripciones y los permisos.
 */
export const RUEDA_SECTIONS: RuedaSection[] = [
  {
    key:    "inscritos",
    // Jugadores con plaza, como en la cabecera (una pareja son dos): contar inscripciones daba otra cifra
    label:  ({ tournament }) => {
      const players = tournament.categories[0]?.occupiedCount;
      return players === undefined ? "Inscritos" : `Inscritos (${players} ${players === 1 ? "jugador" : "jugadores"})`;
    },
    render: (ctx) => <Inscritos {...ctx} />,
  },
  {
    key:    "pistas",
    label:  () => "Pistas",
    render: ({ tournament, view, canEdit }) => (
      <RuedaCourts tournamentId={tournament.id} view={view} editable={canEdit && view.phase === "REGISTRATION"} />
    ),
  },
  {
    key:    "rondas",
    label:  () => "Rondas",
    render: ({ tournament, view, canEdit, canResults, showRegistrations }) => (
      <RuedaRounds
        tournament={tournament}
        view={view}
        canEdit={canEdit}
        canResults={canResults}
        onShowRegistrations={showRegistrations}
      />
    ),
  },
  {
    key:    "clasificacion",
    label:  () => "Clasificación",
    render: ({ view }) => <RuedaStandings view={view} />,
  },
  {
    key:    "ajustes",
    label:  () => "Ajustes",
    render: ({ tournament, view, canEdit }) => <RuedaSettings tournament={tournament} view={view} canEdit={canEdit} />,
  },
];
