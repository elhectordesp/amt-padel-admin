"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AccountsConfigSection } from "@/components/admin/accounts-config-section";
import { AccountsDebtsSection } from "@/components/admin/accounts-debts-section";
import { AccountsPartnersSection } from "@/components/admin/accounts-partners-section";
import { AccountsPartPricesSection } from "@/components/admin/accounts-part-prices-section";
import { AccountsProfitSection } from "@/components/admin/accounts-profit-section";
import { AccountsShopSection } from "@/components/admin/accounts-shop-section";
import { AccountsTreasurySection } from "@/components/admin/accounts-treasury-section";
import { Coaches } from "@/components/admin/cuentas-a/coaches";
import { LedgerCategories } from "@/components/admin/cuentas-a/ledger-categories";
import { LedgerEntries } from "@/components/admin/cuentas-a/ledger-entries";
import { Occupancy } from "@/components/admin/cuentas-a/occupancy";
import { Summary } from "@/components/admin/cuentas-a/summary";
import { ErrorState } from "@/components/admin/error-state";
import { OpenAccountsSection } from "@/components/admin/open-accounts-section";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";

/**
 * Las pestañas de Cuentas. `needsAccounts`: solo propietario y gestor; `needsTreasury`:
 * solo con la tesorería encendida (la enciende AMT sobre «Cuentas»). Las reglas son las de
 * la página de siempre.
 */
const TABS = [
  { value: "resumen", label: "Resumen", needsAccounts: true, needsTreasury: false },
  { value: "gastos", label: "Gastos e ingresos", needsAccounts: true, needsTreasury: false },
  { value: "entrenadores", label: "Entrenadores", needsAccounts: true, needsTreasury: false },
  { value: "ocupacion", label: "Ocupación", needsAccounts: true, needsTreasury: false },
  { value: "tesoreria", label: "Tesorería", needsAccounts: true, needsTreasury: true },
  { value: "socios", label: "Socios y reparto", needsAccounts: true, needsTreasury: true },
  { value: "deudas", label: "Deudas", needsAccounts: false, needsTreasury: false },
  { value: "tienda", label: "Tienda", needsAccounts: false, needsTreasury: false },
  { value: "ajustes", label: "Ajustes", needsAccounts: false, needsTreasury: false },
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
 * /mi-club/cuentas en el diseño nuevo (R4 E3a): el módulo «Cuentas» del club, en pestañas
 * (`?tab=`; una que no existe o que el rol no ve cae en la primera). Resumen, Gastos e
 * ingresos (con sus fijos), Entrenadores y Ocupación son de aquí; Tesorería, Socios y
 * reparto, Deudas, Tienda y Ajustes siguen siendo las secciones de siempre hasta R4 E3b.
 * Solo con el módulo encendido (lo enciende AMT).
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

  const tabs: TabItem<TabId>[] = TABS.filter(
    (t) => (canAccounts || !t.needsAccounts) && (accounts.treasuryOn || !t.needsTreasury),
  ).map(({ value, label }) => ({ value, label }));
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
          {/* Resumen, Gastos e ingresos, Entrenadores y Ocupación, en A. El resto, las secciones de
              hoy tal cual hasta R4 E3b, que las porta a A y las cambia aquí. */}
          {tabs.map((t) => (
            <Tabs.Panel key={t.value} value={t.value}>
              {t.value === "resumen" && <Summary clubId={clubId} />}
              {t.value === "gastos" && <LedgerEntries clubId={clubId} />}
              {t.value === "entrenadores" && <Coaches clubId={clubId} />}
              {t.value === "ocupacion" && <Occupancy clubId={clubId} />}
              {t.value === "tesoreria" && <AccountsTreasurySection clubId={clubId} />}
              {t.value === "socios" && <AccountsProfitSection clubId={clubId} />}
              {t.value === "deudas" && (
                <div className="space-y-6">
                  {canAccounts && <OpenAccountsSection clubId={clubId} />}
                  <AccountsDebtsSection clubId={clubId} />
                </div>
              )}
              {t.value === "tienda" && <AccountsShopSection clubId={clubId} />}
              {t.value === "ajustes" && (
                <div className="space-y-6">
                  <AccountsPartnersSection clubId={clubId} treasuryOn={accounts.treasuryOn && canAccounts} />
                  <AccountsPartPricesSection clubId={clubId} />
                  <AccountsConfigSection clubId={clubId} treasuryOn={accounts.treasuryOn} />
                  {canAccounts && <LedgerCategories clubId={clubId} />}
                </div>
              )}
            </Tabs.Panel>
          ))}
        </Tabs>
      )}
    </PageContainer>
  );
}
