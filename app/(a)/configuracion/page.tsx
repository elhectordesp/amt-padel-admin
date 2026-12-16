"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AdminsTab } from "@/components/admin/amt-a/admins-tab";
import { CONFIG_SECTIONS, ConfigNav, configSectionOf, type ConfigSectionId } from "@/components/admin/amt-a/config-nav";
import { ConfigCircuit } from "@/components/admin/amt-a/config-circuit";
import { ConfigEmail } from "@/components/admin/amt-a/config-email";
import { ConfigFaqs } from "@/components/admin/amt-a/config-faqs";
import { ConfigGeneral } from "@/components/admin/amt-a/config-general";
import { ConfigSkeleton } from "@/components/admin/amt-a/config-parts";
import { ConfigPush } from "@/components/admin/amt-a/config-push";
import { ConfigSeason } from "@/components/admin/amt-a/config-season";
import { ConfigSpa } from "@/components/admin/amt-a/config-spa";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";

const SECTION: Record<ConfigSectionId, () => React.ReactNode> = {
  general: () => <ConfigGeneral />,
  temporada: () => <ConfigSeason />,
  circuito: () => <ConfigCircuit />,
  comunicaciones: () => <ConfigEmail />,
  notificaciones: () => <ConfigPush />,
  spa: () => <ConfigSpa />,
  faqs: () => <ConfigFaqs />,
  administradores: () => <AdminsTab />,
};

/**
 * /configuracion en el diseño nuevo (R5 E2, plantilla T4): solo AMT. La sección sale
 * de `?tab=` (una que no existe cae en la primera); cada una lleva su «Guardar» y avisa
 * al salir con cambios. El rol «club» no llega: lo para el middleware.
 */
export default function ConfiguracionPage() {
  // ?tab= sale de la URL (useSearchParams): dentro de Suspense
  return (
    <Suspense
      fallback={
        <PageContainer width="settings">
          <PageHeader title="Configuración" />
          <ConfigSkeleton />
        </PageContainer>
      }
    >
      <ConfiguracionContent />
    </Suspense>
  );
}

function ConfiguracionContent() {
  const active = configSectionOf(useSearchParams().get("tab"));
  const section = CONFIG_SECTIONS.find((s) => s.id === active)!;

  return (
    <PageContainer width="settings">
      <PageHeader title="Configuración" />
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        <ConfigNav active={active} />
        <div className="min-w-0">
          <h2 className="sr-only">{section.label}</h2>
          {/* Con `key`, al cambiar de sección no se arrastra el estado de la anterior */}
          <div key={active}>{SECTION[active]()}</div>
        </div>
      </div>
    </PageContainer>
  );
}
