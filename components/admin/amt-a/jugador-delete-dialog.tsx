"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Checkbox } from "@/components/ui/checkbox";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { Player } from "@/types";

/**
 * «Eliminar jugador»: no se deshace. Con «La baja la pide el propio jugador»
 * (derecho de supresión) también se le quita el nombre de los cuadros y resultados.
 */
export function JugadorDeleteDialog({ player, onClose }: { player: Player; onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  // La baja la pide el propio jugador (derecho de supresión)
  const [atRequest, setAtRequest] = useState(false);

  const deleteMutation = useMutation({
    mutationFn: () => adminService.players.delete(player.id, { erasure: atRequest }),
    onSuccess: (res: { erasure?: boolean } | undefined) => {
      qc.invalidateQueries({ queryKey: ["admin-players"] });
      if (atRequest && res?.erasure !== true) {
        // El servidor no hizo la supresión pedida (versión anterior de la API)
        toast.error("Se ha eliminado, pero sin anonimizar su nombre. Avisa al equipo técnico.");
      } else {
        toast.success(atRequest ? "Jugador eliminado y anonimizado" : "Jugador eliminado");
      }
      router.push("/jugadores");
    },
    onError: (err: Error) => toast.error(err.message ?? "Error al eliminar"),
  });

  const nameRule = atRequest
    ? "Su nombre se quita también de los cuadros y resultados en los que jugó (aparecerá como «Usuario eliminado»), y se borran sus mensajes de soporte."
    : "Su nombre se mantiene en los cuadros y resultados en los que jugó.";

  return (
    <ConfirmModal
      open
      danger
      irreversible
      title="Eliminar jugador"
      description={`¿Seguro que quieres eliminar a ${player.name}? No podrá volver a entrar con esta cuenta y se borrarán sus datos de contacto. ${nameRule} Sus inscripciones en torneos que aún no tienen cuadro se cancelan, también la de su pareja, a la que se avisa. Su email queda libre: si vuelve, será como una cuenta nueva, sin su historial.`}
      confirmLabel="Eliminar jugador"
      loading={deleteMutation.isPending}
      onClose={() => { if (!deleteMutation.isPending) onClose(); }}
      onConfirm={() => deleteMutation.mutate()}
    >
      <div className="space-y-1">
        <Checkbox
          label="La baja la pide el propio jugador"
          checked={atRequest}
          disabled={deleteMutation.isPending}
          onCheckedChange={setAtRequest}
        />
        <p className="text-xs text-muted-foreground">
          Derecho de supresión: igual que si borrara él su cuenta. Si lo pide más adelante, se anonimiza desde «Cuentas borradas», en Jugadores.
        </p>
      </div>
    </ConfirmModal>
  );
}
