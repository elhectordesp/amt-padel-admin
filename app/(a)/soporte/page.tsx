"use client";

import { useState } from "react";
import { SoporteAyuda } from "@/components/admin/amt-a/soporte-ayuda";
import { SoporteMensajes } from "@/components/admin/amt-a/soporte-mensajes";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs } from "@/components/ui/tabs";

type SoporteTab = "mensajes" | "ayuda";

/**
 * /soporte en A (T2, R5 E2): los mensajes que escriben los jugadores y la ayuda del
 * panel. Solo AMT; con un rol de club la ruta la bloquea el middleware. El número de
 * mensajes nuevos lo calcula la lista y sube aquí para ir en la pestaña; la lista queda
 * montada al pasar a la ayuda, para no perder el filtro ni la búsqueda.
 */
export default function SoportePage() {
  const [tab, setTab] = useState<SoporteTab>("mensajes");
  const [newCount, setNewCount] = useState(0);

  return (
    <PageContainer width="full">
      <PageHeader title="Soporte" subtitle="Mensajes de los jugadores y ayuda para el equipo de AMT" />
      <Tabs
        label="Secciones de Soporte"
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "mensajes", label: "Mensajes de jugadores", count: newCount > 0 ? newCount : undefined },
          { value: "ayuda", label: "Ayuda del panel" },
        ]}
      >
        <Tabs.Panel value="mensajes" keepMounted>
          <SoporteMensajes onNewCount={setNewCount} />
        </Tabs.Panel>
        <Tabs.Panel value="ayuda">
          <SoporteAyuda />
        </Tabs.Panel>
      </Tabs>
    </PageContainer>
  );
}
