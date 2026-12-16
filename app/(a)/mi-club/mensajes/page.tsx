"use client";

import { useState } from "react";
import { MessageForm } from "@/components/admin/mensajes-a/message-form";
import { MessageHistory } from "@/components/admin/mensajes-a/message-history";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";

/**
 * /mi-club/mensajes en el diseño nuevo (R2b E4): el club escribe a un grupo de
 * sus clientes («cerramos el sábado por el torneo») y ve lo que ya ha enviado.
 * Es una pantalla solo de club: vive aquí, sin `ui-a`. Escribir es de quien
 * escribe el área de clientes; quien solo la lee ve el historial sin el
 * formulario. AMT ve el armazón y un aviso; sin permiso de leer clientes, la
 * puerta del armazón (`AccessGate`) ya lo ha parado. Quien se da de baja desde
 * el email no recibe más.
 */
export default function MensajesPage() {
  const { role, clubId } = useRole();
  const canWrite = useClubAccess().can("customers", "write");
  const [page, setPage] = useState(1);

  if (role === null) {
    return (
      <PageContainer width="full">
        <PageHeader title="Mensajes" sections="auto" />
        <Skeleton variant="table" rows={6} />
      </PageContainer>
    );
  }
  if (!isClub(role) || !clubId) {
    return (
      <PageContainer width="full">
        <PageHeader title="Mensajes" />
        <EmptyState
          kind="first-use"
          title="Solo para el equipo del club"
          description="Entra con un usuario del club para ver esta pantalla."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="full">
      <PageHeader title="Mensajes" sections="auto" />
      <div className="space-y-8">
        {canWrite && <MessageForm clubId={clubId} onSent={() => setPage(1)} />}
        <MessageHistory clubId={clubId} canWrite={canWrite} page={page} onPageChange={setPage} />
      </div>
    </PageContainer>
  );
}
