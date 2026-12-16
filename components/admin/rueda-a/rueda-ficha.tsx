"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { RuedaCourts } from "@/components/admin/rueda-a/rueda-courts";
import { RuedaHeader } from "@/components/admin/rueda-a/rueda-header";
import { RuedaInscritos } from "@/components/admin/rueda-a/rueda-inscritos";
import { useRuedaPhaseActions } from "@/components/admin/rueda-a/rueda-phase-actions";
import { RuedaRounds } from "@/components/admin/rueda-a/rueda-rounds";
import { RuedaSettings } from "@/components/admin/rueda-a/rueda-settings";
import { RuedaStandings } from "@/components/admin/rueda-a/rueda-standings";
import { parseRuedaTab, ruedaTabItems, type RuedaTab } from "@/components/admin/rueda-a/rueda-tabs";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { tournamentsBase } from "@/lib/league";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import type { RuedaView, Tournament } from "@/types";

function Loading() {
  return (
    <PageContainer width="full">
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * La ficha de una rueda (americana o pozo) en A (R3 E5): una página propia, no
 * la de torneos. Tres datos la alimentan —el torneo, la rueda (`GET .../rueda`:
 * reglas, pistas, parejas, rondas, clasificación y si se puede empezar) y, en
 * la pestaña de inscritos, las inscripciones con sus cobros— y cada pestaña es
 * un componente de `rueda-a/`. Las rutas de la rueda que escriben devuelven su
 * vista, y con ella se repinta sin recargar.
 *
 * Un torneo o una liga abiertos por `/ruedas/:id` pasan a su ficha (y al revés,
 * lo hace la de torneos).
 */
export function RuedaFicha({ id }: { id: string }) {
  const router = useRouter();

  const tournamentQuery = useQuery({
    queryKey: ["tournament", id],
    queryFn: () => adminService.tournaments.adminDetail(id),
  });
  const tournament = tournamentQuery.data;
  const isRueda = tournament?.kind === "RUEDA";

  // La vista, solo cuando se sabe que es una rueda: el back da 404 a lo que no lo es
  const viewQuery = useQuery({
    queryKey: ruedaViewQK(id),
    queryFn: () => adminService.rueda.view(id),
    enabled: isRueda,
  });

  // Un torneo o una liga abiertos por /ruedas/:id pasan a su ficha
  useEffect(() => {
    if (tournament && tournament.kind !== "RUEDA") router.replace(`${tournamentsBase(tournament.kind)}/${id}`);
  }, [tournament, id, router]);

  if (tournamentQuery.isLoading || (tournament && !isRueda)) return <Loading />;
  if (tournamentQuery.isError || !tournament) {
    return (
      <PageContainer width="full">
        <ErrorState message="No se pudo cargar la rueda." onRetry={() => void tournamentQuery.refetch()} />
      </PageContainer>
    );
  }
  const view = viewQuery.data;
  if (!view) {
    return viewQuery.isError ? (
      <PageContainer width="full">
        <ErrorState message="No se pudo cargar la rueda." onRetry={() => void viewQuery.refetch()} />
      </PageContainer>
    ) : (
      <Loading />
    );
  }

  return <RuedaFichaContent tournament={tournament} view={view} />;
}

/** La ficha con la rueda ya cargada: cabecera, pestañas y los diálogos de fase. */
function RuedaFichaContent({ tournament, view }: { tournament: Tournament; view: RuedaView }) {
  const { can } = useClubAccess();
  const searchParams = useSearchParams();
  // Sin permiso de escritura (un rol del club con «torneos» o «resultados» solo en lectura) no salen
  // los botones que cambian algo. El back es quien manda: esto evita ofrecer lo que daría 403
  const canEdit = can("tournaments", "write");
  const canResults = can("results", "write");

  // Sin elegir pestaña, la que toca según la fase; las inscripciones marcadas, las que impiden empezar
  const [rawTab, setRawTab] = useState(searchParams.get("tab"));
  const [highlight, setHighlight] = useState<string[]>([]);
  const tab = parseRuedaTab(rawTab, view.phase);

  /** La pestaña va en `?tab=` sin navegar (como la ficha de un torneo). */
  const goTo = (next: RuedaTab) => {
    setRawTab(next);
    window.history.replaceState(null, "", `${window.location.pathname}?tab=${next}`);
  };
  /** Lleva a los inscritos con solo esas inscripciones (lo que impide empezar). */
  const showRegistrations = (registrationIds: string[]) => {
    setHighlight(registrationIds);
    goTo("inscritos");
  };

  const phase = useRuedaPhaseActions({ tournament, view, canEdit, onShowRegistrations: showRegistrations });

  return (
    <PageContainer width="full">
      <RuedaHeader tournament={tournament} view={view} canEdit={canEdit} phaseAction={phase.action} />
      <Tabs
        label="Secciones de la rueda"
        value={tab}
        onValueChange={(next) => {
          setHighlight([]);
          goTo(next);
        }}
        items={ruedaTabItems(tournament.categories[0])}
      >
        <Tabs.Panel value="inscritos" className="pt-4">
          <RuedaInscritos tournament={tournament} view={view} highlight={highlight} onShowAll={() => setHighlight([])} />
        </Tabs.Panel>
        <Tabs.Panel value="pistas" className="pt-4">
          <RuedaCourts tournamentId={tournament.id} view={view} editable={canEdit && view.phase === "REGISTRATION"} />
        </Tabs.Panel>
        <Tabs.Panel value="rondas" className="pt-4">
          <RuedaRounds
            tournament={tournament}
            view={view}
            canEdit={canEdit}
            canResults={canResults}
            onShowRegistrations={showRegistrations}
          />
        </Tabs.Panel>
        <Tabs.Panel value="clasificacion" className="pt-4">
          <RuedaStandings view={view} />
        </Tabs.Panel>
        <Tabs.Panel value="ajustes" className="pt-4">
          <RuedaSettings tournament={tournament} view={view} canEdit={canEdit} />
        </Tabs.Panel>
      </Tabs>
      {phase.dialogs}
    </PageContainer>
  );
}
