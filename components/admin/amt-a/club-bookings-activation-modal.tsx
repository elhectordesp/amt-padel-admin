"use client";

/**
 * Reservas de un club, vistas por AMT desde Clubes: en qué estado está el
 * módulo y, si aún no está activado, el botón de aprobar la activación (el
 * club la pide desde su panel y a AMT le llega el aviso). Aprobada, el club
 * la prueba con sus jugadores de prueba y la abre al público él mismo.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/toast";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { formatInTimeZone, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Club } from "@/types";

export function ClubBookingsActivationModal({
  club,
  onClose,
}: {
  /** Con su zona: las fechas de sus reservas van en ella, no en la de AMT. */
  club: Pick<Club, "id" | "name" | "timezone">;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: bookingsQK.activation(club.id),
    queryFn: () => bookingsService.activation.state(club.id),
  });

  const approve = useMutation({
    mutationFn: () => bookingsService.activation.approve(club.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: bookingsQK.activation(club.id) });
      toast.success("Activación aprobada: el club ya puede probar las reservas con sus jugadores de prueba");
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ??
        "No se pudo aprobar la activación";
      toast.error(msg);
    },
  });

  const state = query.data;

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={`Reservas — ${club.name}`} size="sm" busy={approve.isPending}>
      {query.isLoading ? (
        <Skeleton variant="block" />
      ) : query.isError || !state ? (
        <p className="text-sm text-danger">No se pudo cargar el estado de las reservas del club.</p>
      ) : state.status === "INACTIVE" ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            El módulo de reservas no está activado. Si el club ha pedido la activación y tiene la configuración lista,
            apruébala: podrá probarlo con sus jugadores de prueba y abrirlo al público cuando quiera.
          </p>
          <Button
            variant="primary"
            iconStart={CircleCheck}
            loading={approve.isPending}
            onClick={() => approve.mutate()}
            className="w-full"
          >
            Aprobar activación
          </Button>
        </div>
      ) : state.status === "TESTER_MODE" ? (
        <p className="text-sm text-muted-foreground">
          Aprobado, en modo prueba: solo lo ven sus {state.activeTesterCount} jugadores de prueba activos. Lo abre al
          público el club desde su panel.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Abierto al público
          {state.bookingPublicAt
            ? ` desde el ${formatInTimeZone(state.bookingPublicAt, tournamentTimeZone(club), { dateStyle: "short" })}`
            : ""}
          .
        </p>
      )}
    </Modal>
  );
}
