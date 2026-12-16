"use client";

import { Banner } from "@/components/ui/banner";
import { StatusChip } from "@/components/ui/status-chip";
import { clubStatus, type ClubStatus } from "@/lib/utils/club-status";
import type { Club } from "@/types";

/**
 * Etiqueta del estado de un club que no está activo (en la fila y en la ficha).
 * `inactive` es el de un back anterior, que no manda `status`.
 */
export function ClubStatusChip({ status }: { status: ClubStatus }) {
  if (status === "deactivated") return <StatusChip tone="danger">Desactivado</StatusChip>;
  if (status === "pending") return <StatusChip tone="warning">Por configurar</StatusChip>;
  if (status === "inactive") return <StatusChip tone="neutral">Inactivo</StatusChip>;
  return null;
}

/** En la ficha: por qué está inactivo (se cambia desde su fila de la lista). */
export function ClubStatusNote({ club }: { club: Club }) {
  const status = clubStatus(club);
  if (status === "deactivated" && club.deactivatedAt)
    return (
      <Banner tone="neutral" title="Desactivado">
        {`AMT lo desactivó el ${new Date(club.deactivatedAt).toLocaleDateString("es-ES")}: no sale en la app y su admin no puede entrar al panel. Se reactiva desde su fila de la lista.`}
      </Banner>
    );
  if (status === "pending")
    return (
      <Banner tone="warning" title="Por configurar">
        {club.pendingSetup === false
          ? "Ya tiene sus datos, pero sigue sin activar y no sale en la app. Actívalo con «Activar club» en su fila de la lista."
          : "Tiene el nombre o la ciudad de relleno. Se activará y saldrá en la app en cuanto se guarden su nombre y su ciudad reales (también si lo haces tú aquí)."}
      </Banner>
    );
  return null;
}
