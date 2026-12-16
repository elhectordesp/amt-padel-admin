"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";
import { Coaches } from "@/components/admin/cuentas-a/coaches";
import { Debts } from "@/components/admin/cuentas-a/debts";
import { LedgerCategories } from "@/components/admin/cuentas-a/ledger-categories";
import { LedgerEntries } from "@/components/admin/cuentas-a/ledger-entries";
import { Occupancy } from "@/components/admin/cuentas-a/occupancy";
import { Profit } from "@/components/admin/cuentas-a/profit";
import { Settings } from "@/components/admin/cuentas-a/settings";
import { Shop } from "@/components/admin/cuentas-a/shop";
import { Summary } from "@/components/admin/cuentas-a/summary";
import { Treasury } from "@/components/admin/cuentas-a/treasury";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { NO_SECTION_ACCESS_MESSAGE } from "@/lib/club-permissions";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";

/**
 * Las pestañas de Cuentas. `needsTreasury`: solo con la tesorería encendida (la enciende AMT
 * sobre «Cuentas»). A la página solo entra quien tiene `accounts` (propietario y gestor): la
 * recepción cobra deudas y vende desde la Caja.
 */
const TABS = [
  { value: "resumen", label: "Resumen", needsTreasury: false },
  { value: "gastos", label: "Gastos e ingresos", needsTreasury: false },
  { value: "entrenadores", label: "Entrenadores", needsTreasury: false },
  { value: "ocupacion", label: "Ocupación", needsTreasury: false },
  { value: "tesoreria", label: "Tesorería", needsTreasury: true },
  { value: "socios", label: "Socios y reparto", needsTreasury: true },
  { value: "deudas", label: "Deudas", needsTreasury: false },
  { value: "tienda", label: "Tienda", needsTreasury: false },
  { value: "ajustes", label: "Ajustes", needsTreasury: false },
] as const;

type TabId = (typeof TABS)[number]["value"];

const HOME = "/mi-club/cuentas";

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Cuentas" />
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * /mi-club/cuentas en el diseño nuevo (R4 E3a y E3b): el módulo «Cuentas» del club, en pestañas
 * (`?tab=`; una que no existe o que el rol no ve cae en la primera). Resumen, Gastos e
 * ingresos (con sus fijos), Entrenadores, Ocupación, Tesorería, Socios y reparto, Deudas (con
 * las cuentas abiertas), Tienda y Ajustes (socios, precios especiales, ajustes de cuentas y
 * categorías). Solo con el módulo encendido (lo enciende AMT).
 */
export default function CuentasPage() {
  // ?tab= sale de la URL (useSearchParams): dentro de Suspense
  return (
    <Suspense fallback={<Loading />}>
      <CuentasContent />
    </Suspense>
  );
}

function CuentasContent() {
  const { role, clubId } = useRole();
  const enabled = !!clubId && isClub(role);
  const accounts = useClubAccounts(clubId, enabled);
  const canAccounts = useClubAccess().can("accounts", "read");
  const asked = useSearchParams().get("tab");
  // Se elige sin navegar (`replaceState`, como la ficha del torneo) y sigue a la URL si un enlace
  // de la propia página cambia `?tab=` (los avisos de «Requiere atención»)
  const [seenAsked, setSeenAsked] = useState(asked);
  const [picked, setPicked] = useState(asked);
  if (seenAsked !== asked) {
    setSeenAsked(asked);
    setPicked(asked);
  }

  if (role === null) return <Loading />;
  if (!enabled || !clubId) {
    return (
      <PageContainer width="full">
        <PageHeader title="Cuentas" />
        <EmptyState
          kind="first-use"
          title="Solo para el equipo del club"
          description="Entra con una cuenta de un club para ver sus cuentas."
        />
      </PageContainer>
    );
  }

  // La puerta del panel (`AccessGate`) ya corta antes; sin `accounts` no hay pestañas que elegir
  if (!canAccounts) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Cuentas" />
        <EmptyState
          kind="first-use"
          icon={Lock}
          title={NO_SECTION_ACCESS_MESSAGE}
          description="Si lo necesitas, pídele al propietario del club que amplíe tus roles."
        />
      </PageContainer>
    );
  }

  const tabs: TabItem<TabId>[] = TABS.filter((t) => accounts.treasuryOn || !t.needsTreasury).map(
    ({ value, label }) => ({ value, label }),
  );
  const tab: TabId = tabs.find((t) => t.value === picked)?.value ?? tabs[0].value;
  const select = (next: TabId) => {
    setPicked(next);
    window.history.replaceState(null, "", `${HOME}?tab=${next}`);
  };

  return (
    <PageContainer width="full">
      <PageHeader title="Cuentas" />
      {accounts.isError ? (
        <ErrorState title="No se pudo cargar tu club" onRetry={() => void accounts.refetch()} />
      ) : !accounts.known ? (
        <Skeleton variant="block" />
      ) : !accounts.on ? (
        <EmptyState
          kind="first-use"
          title="El módulo Cuentas no está activado en tu club"
          description="Si lo quieres, pídeselo a AMT."
        />
      ) : (
        <Tabs label="Cuentas" value={tab} onValueChange={select} items={tabs}>
          {tabs.map((t) => (
            <Tabs.Panel key={t.value} value={t.value}>
              {t.value === "resumen" && <Summary clubId={clubId} />}
              {t.value === "gastos" && <LedgerEntries clubId={clubId} />}
              {t.value === "entrenadores" && <Coaches clubId={clubId} />}
              {t.value === "ocupacion" && <Occupancy clubId={clubId} />}
              {t.value === "tesoreria" && <Treasury clubId={clubId} />}
              {t.value === "socios" && <Profit clubId={clubId} />}
              {t.value === "deudas" && <Debts clubId={clubId} />}
              {t.value === "tienda" && <Shop clubId={clubId} />}
              {t.value === "ajustes" && (
                <div className="space-y-8">
                  <Settings clubId={clubId} treasuryOn={accounts.treasuryOn} />
                  <LedgerCategories clubId={clubId} />
                </div>
              )}
            </Tabs.Panel>
          ))}
        </Tabs>
      )}
    </PageContainer>
  );
}
