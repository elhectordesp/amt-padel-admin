"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Pencil, Send, Share2, Trash2 } from "lucide-react";
import { JugadorCategoryDialog } from "@/components/admin/amt-a/jugador-category-dialog";
import { JugadorDeleteDialog } from "@/components/admin/amt-a/jugador-delete-dialog";
import { JugadorEditDialog } from "@/components/admin/amt-a/jugador-edit-dialog";
import { JugadorQrDialog, JugadorShareDialog, type InviteQr } from "@/components/admin/amt-a/jugador-invite-dialogs";
import { JugadorResumen } from "@/components/admin/amt-a/jugador-resumen";
import {
  JugadorActividad, JugadorCategorias, JugadorInscripciones, JugadorPartidos,
} from "@/components/admin/amt-a/jugador-tablas";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api";
import { levelLabel, playerGenderLabel, trendLabel } from "@/lib/constants";
import { adminService } from "@/lib/services/admin";
import type { StatusTone } from "@/lib/status";
import { toast } from "@/lib/toast";
import type { AuditLogEntry, CategoryChange, PlayerRegistrationEntry } from "@/types";

/** El back responde 404 a un jugador borrado o inexistente. */
const isNotFound = (err: unknown) => err instanceof ApiError && err.status === 404;

const ACTIVATION_CHIP: Record<string, { tone: StatusTone; label: string }> = {
  pending_invite: { tone: "warning", label: "Sin invitar" },
  invited:        { tone: "info",    label: "Invitado — pendiente" },
  invite_expired: { tone: "danger",  label: "Invitación caducada" },
  active:         { tone: "neutral", label: "Cuenta gestionada" },
};

const TREND_TONE: Record<string, StatusTone> = { up: "success", down: "danger", stable: "neutral" };

type TabId = "torneos" | "partidos" | "actividad" | "categoria";
type DialogId = "edit" | "category" | "share" | "delete";

const JUGADORES_CRUMB = [{ label: "Jugadores", href: "/jugadores" }];

/**
 * /jugadores/[id] en A (T3 ancha): cabecera con el estado y las acciones del
 * jugador, resumen con sus cifras y su perfil SPA, y pestañas con sus
 * inscripciones, partidos, actividad de los administradores e historial de
 * categoría. Editar, cambiar de categoría, invitar y eliminar abren su ventana.
 */
export function JugadorFicha() {
  const { id } = useParams<{ id: string }>();
  const [dialog, setDialog] = useState<DialogId | null>(null);
  const [qr, setQr] = useState<InviteQr | null>(null);
  const [tab, setTab] = useState<TabId>("torneos");

  const { data: player, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["player", id],
    queryFn:  () => adminService.players.detail(id),
    // Un 404 no se reintenta: el jugador no va a aparecer. Lo demás, una vez,
    // como el resto del panel (retry: 1 en components/providers.tsx)
    retry: (count, err) => !isNotFound(err) && count < 1,
  });
  const { data: catHistory = [] } = useQuery({
    queryKey: ["player-cat-history", id],
    queryFn:  () => adminService.players.categoryHistory(id),
  });
  const { data: playerRegs = [] } = useQuery({
    queryKey: ["player-registrations", id],
    queryFn:  () => adminService.players.registrations(id),
  });
  const { data: playerAudit = [] } = useQuery({
    queryKey: ["player-audit", id],
    queryFn:  () => adminService.players.auditLog(id),
  });

  const resend = useMutation({
    mutationFn: () => adminService.players.resendInvite(id),
    onSuccess: () => toast.success("Invitación reenviada"),
    onError:   (err: Error) => toast.error(err.message ?? "Error al reenviar"),
  });

  if (isLoading) {
    return (
      <PageContainer width="full">
        <PageHeader title="Jugador" />
        <div className="space-y-4">
          <Skeleton variant="block" />
          <Skeleton variant="block" />
          <Skeleton variant="block" />
        </div>
      </PageContainer>
    );
  }

  // Borrado o inexistente (p. ej. un enlace antiguo): antes, pantalla en blanco (P3-7)
  if (!player || !player.name) {
    const failed = isError && !isNotFound(error);
    const back = (
      <Link href="/jugadores" className={buttonVariants({ variant: "secondary", size: "md" })}>
        Volver a jugadores
      </Link>
    );
    return (
      <PageContainer width="full">
        <PageHeader title="Jugador" />
        {failed ? (
          <div className="flex flex-col items-center">
            <ErrorState
              title="No se pudo cargar el jugador"
              message="Ha fallado la conexión con el servidor. Vuelve a intentarlo en un momento."
              onRetry={() => void refetch()}
            />
            {back}
          </div>
        ) : (
          <EmptyState
            kind="first-use"
            title="Jugador no encontrado"
            description="Puede que se haya eliminado su cuenta o que el enlace no sea correcto."
            action={back}
          />
        )}
      </PageContainer>
    );
  }

  const invitable = !!player.managedByAdmin && player.activationStatus !== "active";
  const activation = player.managedByAdmin ? (ACTIVATION_CHIP[player.activationStatus ?? "active"] ?? ACTIVATION_CHIP.active) : null;
  const menu: MenuItem[] = [
    ...(invitable
      ? [
          {
            label: player.activationStatus === "pending_invite" ? "Enviar invitación" : "Reenviar invitación",
            icon: Send,
            onSelect: () => resend.mutate(),
            disabled: resend.isPending,
          },
          { label: "Compartir invitación", icon: Share2, onSelect: () => setDialog("share") },
        ]
      : []),
    { label: "Eliminar jugador", icon: Trash2, danger: true, onSelect: () => setDialog("delete") },
  ];

  const tabs: TabItem<TabId>[] = [
    { value: "torneos",   label: "Torneos",   count: playerRegs.length },
    { value: "partidos",  label: "Partidos",  count: player.matches?.length ?? 0 },
    { value: "actividad", label: "Actividad", count: playerAudit.length },
    { value: "categoria", label: "Categoría", count: catHistory.length },
  ];

  return (
    <PageContainer width="full">
      <PageHeader
        title={player.name}
        breadcrumbs={JUGADORES_CRUMB}
        status={[
          { tone: "primary", label: `${playerGenderLabel(player)} ${levelLabel(player.level)}` },
          ...(activation ? [activation] : []),
          { tone: TREND_TONE[player.trend] ?? "neutral", label: trendLabel(player.trend) },
        ]}
        primaryAction={{ label: "Editar datos", icon: Pencil, onSelect: () => setDialog("edit") }}
        actions={[{ label: "Cambiar categoría", onSelect: () => setDialog("category") }]}
        menu={menu}
      />

      <div className="space-y-6">
        <JugadorResumen player={player} />

        <Tabs label="Secciones del jugador" value={tab} onValueChange={setTab} items={tabs}>
          {/* Todas montadas: la actividad y el historial no se vuelven a pedir ni a pintar al cambiar de pestaña */}
          <Tabs.Panel value="torneos" keepMounted>
            <JugadorInscripciones registrations={playerRegs as PlayerRegistrationEntry[]} />
          </Tabs.Panel>
          <Tabs.Panel value="partidos" keepMounted>
            <JugadorPartidos matches={player.matches ?? []} />
          </Tabs.Panel>
          <Tabs.Panel value="actividad" keepMounted>
            <JugadorActividad entries={playerAudit as AuditLogEntry[]} playerName={player.name} />
          </Tabs.Panel>
          <Tabs.Panel value="categoria" keepMounted>
            <JugadorCategorias changes={catHistory as CategoryChange[]} />
          </Tabs.Panel>
        </Tabs>
      </div>

      {dialog === "edit" && <JugadorEditDialog player={player} onClose={() => setDialog(null)} />}
      {dialog === "category" && <JugadorCategoryDialog player={player} onClose={() => setDialog(null)} />}
      {dialog === "share" && (
        <JugadorShareDialog player={player} onClose={() => setDialog(null)} onQr={setQr} />
      )}
      {dialog === "delete" && <JugadorDeleteDialog player={player} onClose={() => setDialog(null)} />}
      {qr && <JugadorQrDialog qr={qr} onClose={() => setQr(null)} />}
    </PageContainer>
  );
}
