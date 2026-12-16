"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Coaches } from "@/components/admin/escuela-a/coaches";
import { escuelaTabItems, parseEscuelaTab, type EscuelaTab } from "@/components/admin/escuela-a/escuela-tabs";
import { FeesSection } from "@/components/admin/escuela-a/fees-section";
import { GroupSheet } from "@/components/admin/escuela-a/group-sheet";
import { GroupsList } from "@/components/admin/escuela-a/groups-list";
import { Inbox } from "@/components/admin/escuela-a/inbox";
import { PrivateClasses } from "@/components/admin/escuela-a/private-classes";
import { Recoveries } from "@/components/admin/escuela-a/recoveries";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { schoolRecoveryQK, schoolRecoveryService } from "@/lib/services/school-recovery";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Escuela" />
      <Skeleton variant="table" rows={5} />
    </PageContainer>
  );
}

/**
 * La Escuela en A (R4 E1): los grupos con su entrenador y su horario semanal, la
 * bandeja de solicitudes, las clases privadas, las cuotas mensuales, las
 * recuperaciones y los entrenadores. La pestaña va en `?tab=` (los enlaces de los
 * avisos de E2 llevan `?tab=cuotas` y `?tab=clases-privadas`); cambiarla no navega:
 * reescribe la URL (`history.replaceState`), como el calendario de Reservas. Un
 * entrenador (sin escribir la escuela) ve sus grupos, la bandeja y las clases
 * privadas, y desde cada clase pasa lista.
 */
export function EscuelaPage() {
  const { role, clubId } = useRole();
  const router = useRouter();
  const searchParams = useSearchParams();
  const enabled = !!clubId && isClub(role);
  const { can, known } = useClubAccess();
  const canWrite = can("school", "write");
  const canPickCustomer = can("customers", "read");
  const { timeZone, isError: timeZoneError, refetch: refetchTimeZone } = useClubTimeZone(clubId, enabled);
  const [showCreate, setShowCreate] = useState(false);

  // La pestaña es la de la URL; una elegida aquí vale mientras la URL no cambie por otro lado
  const urlTab = searchParams.get("tab");
  const [chosen, setChosen] = useState<{ from: string | null; tab: EscuelaTab } | null>(null);
  const tab = parseEscuelaTab(chosen && chosen.from === urlTab ? chosen.tab : urlTab, canWrite);
  const goTo = (next: EscuelaTab) => {
    setChosen({ from: urlTab, tab: next });
    window.history.replaceState(null, "", `${window.location.pathname}?tab=${next}`);
  };

  // Las solicitudes pendientes, para el contador de la pestaña (la bandeja usa la misma consulta)
  const pendingRequests = useQuery({
    queryKey: schoolRecoveryQK.requests(clubId ?? "", "PENDING"),
    queryFn: () => schoolRecoveryService.requests.list(clubId!, "PENDING"),
    enabled,
  });

  // Sin saber qué puede quien mira, las pestañas saltarían de sitio al llegar sus roles
  if (role === null || (enabled && !known)) return <Loading />;
  if (!enabled) {
    return (
      <PageContainer width="full">
        <PageHeader title="Escuela" />
        <p className="text-sm text-muted-foreground">Requiere usuario CLUB con club asignado.</p>
      </PageContainer>
    );
  }

  const withTimeZone = (render: (tz: string) => React.ReactNode) =>
    timeZone ? (
      render(timeZone)
    ) : timeZoneError ? (
      <ErrorState
        title="No se ha podido cargar la zona horaria del club"
        message="Sin ella no se pueden enseñar las horas de las clases."
        onRetry={() => void refetchTimeZone()}
      />
    ) : (
      <Skeleton variant="table" rows={4} />
    );

  return (
    <PageContainer width="full">
      <PageHeader
        title="Escuela"
        subtitle={
          canWrite
            ? "Los grupos de tu escuela con su entrenador y su horario semanal. Al generar las clases, el sistema reserva la pista de cada una."
            : "Tus grupos de la escuela. Desde cada clase puedes pasar lista."
        }
        primaryAction={canWrite && tab === "grupos" ? { label: "Nuevo grupo", icon: Plus, onSelect: () => setShowCreate(true) } : undefined}
      />

      <Tabs
        label="Secciones de la escuela"
        value={tab}
        onValueChange={goTo}
        items={escuelaTabItems(canWrite, pendingRequests.data?.length ?? 0)}
      >
        <Tabs.Panel value="grupos">
          <GroupsList clubId={clubId!} canWrite={canWrite} onCreate={() => setShowCreate(true)} />
        </Tabs.Panel>
        <Tabs.Panel value="bandeja">
          {withTimeZone((tz) => (
            <Inbox clubId={clubId!} timeZone={tz} canWrite={canWrite} canPickCustomer={canPickCustomer} />
          ))}
        </Tabs.Panel>
        <Tabs.Panel value="clases-privadas">
          {withTimeZone((tz) => (
            <PrivateClasses clubId={clubId!} timeZone={tz} canWrite={canWrite} />
          ))}
        </Tabs.Panel>
        {canWrite && (
          <>
            <Tabs.Panel value="cuotas">
              <FeesSection clubId={clubId!} canWrite={canWrite} />
            </Tabs.Panel>
            <Tabs.Panel value="recuperaciones">{withTimeZone((tz) => <Recoveries clubId={clubId!} timeZone={tz} />)}</Tabs.Panel>
            <Tabs.Panel value="entrenadores">
              <Coaches clubId={clubId!} canWrite={canWrite} />
            </Tabs.Panel>
          </>
        )}
      </Tabs>

      {showCreate && (
        <GroupSheet
          clubId={clubId!}
          onClose={() => setShowCreate(false)}
          onSaved={(groupId) => {
            setShowCreate(false);
            router.push(`/mi-club/escuela/grupos/${groupId}`);
          }}
        />
      )}
    </PageContainer>
  );
}
