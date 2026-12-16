"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { AvailabilityModal } from "@/components/admin/availability-modal";
import { ErrorState } from "@/components/admin/error-state";
import { EnrollSheet } from "@/components/admin/inscripciones-a/enroll-sheet";
import { TournamentSelectOptions } from "@/components/admin/tournament-select-options";
import { ENROLLABLE } from "@/components/admin/torneo-a/tournament-header";
import { TournamentRegistrationsTab } from "@/components/admin/torneo-a/tournament-registrations-tab";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { kindWord, tournamentsBase } from "@/lib/league";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { isActiveTournamentStatus } from "@/lib/utils/dashboard-tournaments";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import type { Tournament } from "@/types";

/** Cada cuánto se vuelven a pedir las inscripciones: la lista se queda abierta en el mostrador. */
const REFRESH_MS = 30_000;

/** La URL de Inscripciones con el torneo elegido (el dashboard y las alertas enlazan así). */
function inscripcionesHref(tournamentId: string): string {
  return tournamentId ? `/inscripciones?torneo=${encodeURIComponent(tournamentId)}` : "/inscripciones";
}

/** La página con su cabecera, para lo que sale antes de saber qué torneo se enseña. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <PageContainer width="full">
      <PageHeader title="Inscripciones" />
      {children}
    </PageContainer>
  );
}

/**
 * Inscripciones en A (R3 E5, contrato §E4: la lista global monta `RegistrationTable`
 * de E2, no la reescribe): el torneo o la liga que se elige arriba, con las mismas
 * inscripciones, filtros y acciones que su ficha (`TournamentRegistrationsTab`).
 *
 * El elegido va en la URL (`?torneo=`): las alertas y la actividad del dashboard
 * abren la página con él, y sobrevive a recargar y a volver atrás. Uno que no está
 * en la lista (borrado, mal copiado) cuenta como ninguno y se quita de la URL. Sin
 * ninguno en la URL y con un solo torneo activo, se abre ese. El contenido se monta
 * de nuevo al cambiar de torneo (también por la URL): filtros, selección y página
 * empiezan de cero. La lista no trae las ruedas (su ficha las lleva): se inscribe
 * y se cobra a sus jugadores desde ella.
 */
export function InscripcionesPage() {
  const param = useSearchParams().get("torneo") ?? "";
  const { data: tournaments, isError, refetch } = useQuery({
    queryKey: ["tournaments", "all"],
    queryFn: adminService.tournaments.listAll,
  });
  const unknown = !!param && !!tournaments && !tournaments.some((t: Tournament) => t.id === param);

  useEffect(() => {
    if (unknown) window.history.replaceState(null, "", inscripcionesHref(""));
  }, [unknown]);

  if (isError) {
    return (
      <Shell>
        <ErrorState message="No se pudieron cargar los torneos y las ligas." onRetry={() => void refetch()} />
      </Shell>
    );
  }
  // Sin la lista no se sabe si el torneo existe: no se piden sus inscripciones
  if (!tournaments) {
    return (
      <Shell>
        <Skeleton variant="block" />
      </Shell>
    );
  }

  const onlyActive = tournaments.filter((t: Tournament) => isActiveTournamentStatus(t.status));
  const fallback = !param && onlyActive.length === 1 ? onlyActive[0].id : "";
  const tournamentId = unknown ? "" : param || fallback;
  return <InscripcionesContent key={tournamentId} tournaments={tournaments} tournamentId={tournamentId} />;
}

function InscripcionesContent({ tournaments, tournamentId }: { tournaments: Tournament[]; tournamentId: string }) {
  // Sin escribir «tournaments» (altas, estados, categoría, pareja, disponibilidad) no salen los botones
  // que cambian algo; cobrar y corregir el cobro los decide la tabla por el rol. El back manda
  const { can } = useClubAccess();
  const manage = canManageRegistrations(can);
  const canEdit = can("tournaments", "write");

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [availRegId, setAvailRegId] = useState<string | null>(null);

  const selected = tournaments.find((t) => t.id === tournamentId);
  // El detalle, con sus categorías y su calendario: el mismo que usa la ficha, con su misma clave
  const detail = useQuery({
    queryKey: ["tournament", tournamentId],
    queryFn: () => adminService.tournaments.adminDetail(tournamentId),
    enabled: !!selected,
  });
  const registrations = useTournamentRegistrations(tournamentId, !!selected, REFRESH_MS);

  const tournament = detail.data;
  // Como en la cabecera de la ficha: solo mientras el torneo admite inscripciones a mano
  const primaryAction: PageAction | undefined =
    selected && manage && ENROLLABLE.includes(selected.status)
      ? { label: "Inscribir pareja", icon: UserPlus, disabled: !tournament, onSelect: () => setEnrollOpen(true) }
      : undefined;
  const actions: PageAction[] = selected
    ? [{ label: `Ver ${kindWord(selected.kind)}`, href: `${tournamentsBase(selected.kind)}/${selected.id}` }]
    : [];

  return (
    <PageContainer width="full">
      <PageHeader title="Inscripciones" primaryAction={primaryAction} actions={actions} />

      {tournaments.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Aún no hay torneos ni ligas"
          description="Cuando crees uno, sus inscripciones se gestionan aquí."
        />
      ) : (
        <>
          <div className="mb-5 max-w-md">
            <Field label="Torneo o liga">
              {/* Sin ir al servidor: Next sincroniza useSearchParams con replaceState, y la página monta el contenido de nuevo */}
              <Select
                value={tournamentId}
                onChange={(e) => window.history.replaceState(null, "", inscripcionesHref(e.target.value))}
              >
                <option value="">Elige un torneo o una liga</option>
                <TournamentSelectOptions tournaments={tournaments} />
              </Select>
            </Field>
          </div>

          {!selected ? (
            <EmptyState
              kind="first-use"
              title="Elige un torneo o una liga"
              description="Aquí gestionas sus inscripciones: confirmar, cobrar, cambiar de categoría o de pareja."
            />
          ) : tournament ? (
            <TournamentRegistrationsTab tournament={tournament} registrations={registrations} onAvailability={setAvailRegId} />
          ) : detail.isError ? (
            <ErrorState message="No se pudo cargar el torneo." onRetry={() => void detail.refetch()} />
          ) : (
            <Skeleton variant="table" />
          )}
        </>
      )}

      {enrollOpen && manage && tournament && (
        <EnrollSheet
          tournament={tournament}
          initialCategoryId={registrations.regCatFilter !== "all" ? registrations.regCatFilter : null}
          onClose={() => setEnrollOpen(false)}
          onEnrolled={setAvailRegId}
        />
      )}

      {availRegId && <AvailabilityModal registrationId={availRegId} onClose={() => setAvailRegId(null)} canEdit={canEdit} />}
    </PageContainer>
  );
}
