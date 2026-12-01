"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Header } from "@/components/admin/header";
import { RuedaHeader } from "@/components/admin/rueda/rueda-header";
import { RuedaPhaseActions } from "@/components/admin/rueda/rueda-phase-actions";
import { RUEDA_SECTIONS, type RuedaFichaContext } from "@/components/admin/rueda/rueda-sections";
import { REGISTRATION_PAYMENT_AREAS } from "@/lib/club-permissions";
import { tournamentsBase } from "@/lib/league";
import { adminService, registrationsQK, ruedaViewQK } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";

/**
 * La ficha de una rueda (americana o pozo): una página propia, no la de torneos.
 * Tres datos la alimentan —el torneo, la rueda (`GET .../rueda`: reglas, pistas,
 * parejas, rondas, clasificación y si se puede empezar) y las inscripciones (con
 * los cobros)— y cada pestaña es una sección de RUEDA_SECTIONS. Las rutas de la
 * rueda que escriben devuelven su vista, y con ella se repinta sin recargar.
 *
 * Las acciones de fase (empezar, terminar, reabrir) van en `actions` de la
 * cabecera. La pestaña con la que se abre depende de la fase: antes de empezar,
 * los inscritos; ya empezada, las rondas.
 */
export default function RuedaFichaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const access = useClubAccess();
  // Sin elegir pestaña, la que toca según la fase; las inscripciones marcadas, las que impiden empezar
  const [tab, setTab] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string[]>([]);

  const tournamentQuery = useQuery({
    queryKey: ["tournament", id],
    queryFn:  () => adminService.tournaments.adminDetail(id),
  });
  const tournament = tournamentQuery.data;
  const isRueda = tournament?.kind === "RUEDA";

  // La vista y las inscripciones, solo cuando se sabe que es una rueda: el back da 404 a lo que no lo es
  const viewQuery = useQuery({
    queryKey: ruedaViewQK(id),
    queryFn:  () => adminService.rueda.view(id),
    enabled:  isRueda,
  });
  const registrationsQuery = useQuery({
    queryKey: registrationsQK.list(id),
    queryFn:  () => adminService.registrations.list(id),
    enabled:  isRueda,
    staleTime: 60_000,
  });

  // Un torneo o una liga abiertos por /ruedas/:id pasan a su ficha
  useEffect(() => {
    if (tournament && tournament.kind !== "RUEDA") router.replace(`${tournamentsBase(tournament.kind)}/${id}`);
  }, [tournament, id, router]);

  // Sin permiso de escritura (un rol del club con «torneos», «resultados» o «caja» solo en lectura)
  // no salen los botones que cambian algo. El back es quien manda: esto evita ofrecer lo que daría 403
  const canEdit    = access.can("tournaments", "write");
  const canResults = access.can("results", "write");
  const canCash    = REGISTRATION_PAYMENT_AREAS.some((area) => access.can(area, "write"));

  if (tournamentQuery.isLoading || (tournament && !isRueda)) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title="Rueda" />
        <div className="flex-1 p-6 space-y-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-16 rounded-lg bg-card animate-pulse border border-border" />
          ))}
        </div>
      </div>
    );
  }
  if (tournamentQuery.isError || !tournament) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title="Rueda" />
        <ErrorState message="No se pudo cargar la rueda." onRetry={() => tournamentQuery.refetch()} />
      </div>
    );
  }

  const view = viewQuery.data;
  if (!view) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title={tournament.name} />
        {viewQuery.isError
          ? <ErrorState message="No se pudo cargar la rueda." onRetry={() => viewQuery.refetch()} />
          : (
            <div className="flex-1 p-6 space-y-4">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-16 rounded-lg bg-card animate-pulse border border-border" />
              ))}
            </div>
          )}
      </div>
    );
  }

  const ctx: RuedaFichaContext = {
    tournament,
    view,
    registrations: {
      data:      registrationsQuery.data ?? [],
      isLoading: registrationsQuery.isLoading,
      isError:   registrationsQuery.isError,
      refetch:   () => { void registrationsQuery.refetch(); },
    },
    canEdit,
    canResults,
    canCash,
    showRegistrations: (ids) => { setHighlight(ids); setTab("inscritos"); },
    highlight,
  };
  const activeTab = tab ?? (view.phase === "REGISTRATION" ? "inscritos" : "rondas");
  const section = RUEDA_SECTIONS.find((s) => s.key === activeTab) ?? RUEDA_SECTIONS[0];

  return (
    <div className="flex flex-col min-h-full">
      <Header title={tournament.name} />

      <div className="flex-1 p-6 space-y-5 max-[1024px]:p-4 max-[1024px]:space-y-3">
        {/* Migas (en tablet sobran: el título y el menú ya dicen dónde estás) */}
        <div className="flex items-center gap-2 text-sm max-[1024px]:hidden text-muted-foreground">
          <Link href="/ruedas" className="hover:text-foreground transition-colors flex items-center gap-1">
            <ChevronLeft size={14} /> Ruedas
          </Link>
          <span>/</span>
          <span className="text-foreground">{tournament.name}</span>
        </div>

        <RuedaHeader
          tournament={tournament}
          view={view}
          canEdit={canEdit}
          actions={(
            <RuedaPhaseActions
              tournament={tournament}
              view={view}
              canEdit={canEdit}
              onShowRegistrations={ctx.showRegistrations}
            />
          )}
        />

        <div className="overflow-x-auto no-scrollbar scroll-mask-x border-b border-border">
          <div role="tablist" className="flex items-center gap-0 w-max min-w-full">
            {RUEDA_SECTIONS.map((s) => (
              <button
                key={s.key}
                role="tab"
                aria-selected={section.key === s.key}
                onClick={() => { setTab(s.key); setHighlight([]); }}
                className={`whitespace-nowrap px-5 py-3 text-sm font-medium border-b-2 transition-colors -mb-px ${
                  section.key === s.key
                    ? "border-[#D4AF37] text-[#D4AF37]"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label(ctx)}
              </button>
            ))}
          </div>
        </div>

        <div role="tabpanel">{section.render(ctx)}</div>
      </div>
    </div>
  );
}
