"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { CajaDay, useCashDay } from "@/components/admin/caja-a/caja-day";
import { cajaHref, viewFromParam, type CajaView } from "@/components/admin/caja-a/caja-model";
import { CajaPending, pendingCount, usePendingDebts } from "@/components/admin/caja-a/caja-pending";
import { useNow } from "@/components/admin/reservas-a/calendar-data";
import { dayFromParam, daySubtitle } from "@/components/admin/reservas-a/calendar-model";
import { SellButton } from "@/components/admin/sale/sell-button";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { DayNavigator } from "@/components/ui/day-navigator";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import { printCash } from "@/lib/utils/print-cash";
import { zonedDayKey } from "@/lib/utils/time-zone";

function Frame({ subtitle, children }: { subtitle?: string; children: React.ReactNode }) {
  return (
    <PageContainer width="full">
      <PageHeader title="Caja" subtitle={subtitle} />
      {children}
    </PageContainer>
  );
}

/**
 * /caja en el diseño nuevo (R2b E7): la caja del club al cerrar el día y lo que
 * se debe, en dos pestañas («Caja del día» y «Sin cobrar · N», `?vista=`), con
 * el día en `?dia=` («Días sin cerrar» de la portada llega así), «Imprimir» y
 * «Vender». Es una pantalla solo de club: vive aquí, sin `ui-a`. AMT ve el
 * armazón y un aviso; sin permiso de leer la caja, la puerta del armazón
 * (`AccessGate`) ya lo ha parado.
 */
export default function CajaPage() {
  // ?dia= y ?vista= salen de la URL (useSearchParams): dentro de Suspense
  return (
    <Suspense
      fallback={
        <Frame>
          <Skeleton variant="block" />
        </Frame>
      }
    >
      <CajaContent />
    </Suspense>
  );
}

function CajaContent() {
  const { role, clubId } = useRole();
  const club = isClub(role);
  const access = useClubAccess();
  const clubTimeZone = useClubTimeZone(clubId, club);

  // Hasta saber qué puede quien mira, nada que pueda no tocarle («Cobrar» a un entrenador)
  if (role === null || (club && !access.known)) {
    return (
      <Frame>
        <Skeleton variant="block" />
      </Frame>
    );
  }
  if (!club || !clubId) {
    return (
      <Frame>
        <EmptyState
          kind="first-use"
          title="Solo para el equipo del club"
          description="Entra con un usuario del club para ver su caja."
        />
      </Frame>
    );
  }
  if (clubTimeZone.isError) {
    return (
      <Frame>
        <ErrorState title="No se pudo cargar tu club" onRetry={() => void clubTimeZone.refetch()} />
      </Frame>
    );
  }
  // Sin la zona del club no hay «hoy» ni horas que pintar
  if (!clubTimeZone.timeZone) {
    return (
      <Frame>
        <Skeleton variant="block" />
      </Frame>
    );
  }
  return <CajaBody clubId={clubId} timeZone={clubTimeZone.timeZone} />;
}

function CajaBody({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const now = useNow();
  const todayKey = zonedDayKey(now, timeZone);
  const searchParams = useSearchParams();
  // El día y la vista se eligen sin navegar (`replaceState`) y siguen a la URL si un enlace cambia `?dia=` o `?vista=`
  // null: hoy, y lo sigue siendo pasada la medianoche
  const dayFromUrl = (value: string | null) => {
    const fromUrl = dayFromParam(value);
    return fromUrl === todayKey ? null : fromUrl;
  };
  const askedDay = searchParams.get("dia");
  const [seenAskedDay, setSeenAskedDay] = useState(askedDay);
  const [pickedDay, setPickedDay] = useState<string | null>(() => dayFromUrl(askedDay));
  if (seenAskedDay !== askedDay) {
    setSeenAskedDay(askedDay);
    setPickedDay(dayFromUrl(askedDay));
  }
  const day = pickedDay ?? todayKey;
  const asked = searchParams.get("vista");
  const [seenAsked, setSeenAsked] = useState(asked);
  const [view, setView] = useState<CajaView>(viewFromParam(asked));
  if (seenAsked !== asked) {
    setSeenAsked(asked);
    setView(viewFromParam(asked));
  }

  const cash = useCashDay(clubId, day);
  const debts = usePendingDebts(clubId);

  const chooseView = (next: CajaView) => {
    setView(next);
    window.history.replaceState(null, "", cajaHref(next, pickedDay));
  };
  const goToDay = (next: string) => {
    const picked = next === todayKey ? null : next;
    setPickedDay(picked);
    window.history.replaceState(null, "", cajaHref(view, picked));
  };

  const tabs: TabItem<CajaView>[] = [
    { value: "dia", label: "Caja del día" },
    { value: "sin-cobrar", label: "Sin cobrar", count: debts.data ? pendingCount(debts.data.people) : undefined },
  ];

  return (
    <Frame subtitle={view === "dia" ? daySubtitle(day, null) : undefined}>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        {view === "dia" && <DayNavigator label="Día de la caja" value={day} today={todayKey} onChange={goToDay} />}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {view === "dia" && (
            // La impresión es la de siempre: con la caja del día que se ve y sin el nombre del club
            <Button
              variant="secondary"
              size="md"
              iconStart={Printer}
              disabled={!cash.data}
              onClick={() => cash.data && printCash(cash.data, null)}
            >
              Imprimir
            </Button>
          )}
          <SellButton clubId={clubId} />
        </div>
      </div>
      <Tabs label="Caja" value={view} onValueChange={chooseView} items={tabs}>
        <Tabs.Panel value="dia">
          <CajaDay clubId={clubId} date={day} today={todayKey} timeZone={timeZone} />
        </Tabs.Panel>
        <Tabs.Panel value="sin-cobrar">
          <CajaPending clubId={clubId} timeZone={timeZone} />
        </Tabs.Panel>
      </Tabs>
    </Frame>
  );
}
