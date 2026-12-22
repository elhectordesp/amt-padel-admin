"use client";

/**
 * Equipo de un club, visto por AMT desde Clubes: quién lo
 * administra, las invitaciones sin aceptar (pendientes y caducadas) con
 * Reenviar y Anular, e Invitar admin a ese mismo club. Cada persona tiene un
 * solo enlace vivo: invitar de nuevo o reenviar deja sin valor el anterior.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCw, Send, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { RoleChips } from "@/components/admin/staff-role-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { adminService } from "@/lib/services/admin";
import { clubStaffQueryKey, staffErrorMessage } from "@/lib/utils/club-staff";
import { clubStatus } from "@/lib/utils/club-status";
import {
  adminSinceLabel, clubAdminsQueryKey, invitationDetail, invitationEmailFailed,
  invitationErrorMessage, invitationStatusLabel, invitationsChangedMeanwhile,
} from "@/lib/utils/club-invitations";
import type { Club, ClubAdminInvitation, ClubStaffMember } from "@/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lo que se confirma: se guarda entero al abrirlo, un refresco no lo cambia. */
type InvitationConfirm = { action: "resend" | "revoke"; invitation: ClubAdminInvitation };

export function ClubAdminsModal({
  club,
  onClose,
}: {
  club: Pick<Club, "id" | "name" | "active" | "status">;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [confirm, setConfirm] = useState<InvitationConfirm | null>(null);
  // Su admin no podría entrar: el back no deja invitar ni reenviar (D5)
  const deactivated = clubStatus(club) === "deactivated";

  const queryKey = clubAdminsQueryKey(club.id);
  const query = useQuery({
    queryKey,
    queryFn: () => adminService.clubs.admins(club.id),
  });
  const refresh = () => qc.invalidateQueries({ queryKey });

  // El equipo del club, con los roles de cada uno (lo que se lista como administradores)
  const staffKey = clubStaffQueryKey(club.id);
  const staff = useQuery({
    queryKey: staffKey,
    queryFn: () => adminService.clubs.staff(club.id),
  });
  const [removing, setRemoving] = useState<ClubStaffMember | null>(null);
  const remove = useMutation({
    mutationFn: (member: ClubStaffMember) => adminService.clubs.removeStaff(club.id, member.userId),
    onSuccess: async (_res, member) => {
      await qc.invalidateQueries({ queryKey: staffKey });
      toast.success(`${member.name} ya no forma parte del equipo`);
    },
    onError: (err: Error) => toast.error(staffErrorMessage(err)),
    onSettled: () => setRemoving(null),
  });

  const onError = (err: Error) => {
    toast.error(invitationErrorMessage(err));
    if (invitationsChangedMeanwhile(err)) refresh();
  };

  const invite = useMutation({
    mutationFn: (to: string) => adminService.clubs.inviteAdmin(club.id, to),
    onSuccess: async (_res, to) => {
      await refresh();
      setEmail("");
      toast.success(`Invitación enviada a ${to}`);
    },
    onError: (err: Error) => {
      onError(err);
      // Quedó creada: ya sale en la lista para reenviarla
      if (invitationEmailFailed(err)) setEmail("");
    },
  });

  // La invitación va en las variables: el modal de confirmación se cierra
  // al acabar, pase lo que pase
  const resend = useMutation({
    mutationFn: (invitation: ClubAdminInvitation) =>
      adminService.clubs.resendInvitation(club.id, invitation.id),
    onSuccess: async (_res, invitation) => {
      await refresh();
      toast.success(`Invitación reenviada a ${invitation.email}`);
    },
    onError,
    onSettled: () => setConfirm(null),
  });

  const revoke = useMutation({
    mutationFn: (invitation: ClubAdminInvitation) =>
      adminService.clubs.revokeInvitation(club.id, invitation.id),
    onSuccess: async (_res, invitation) => {
      await refresh();
      toast.success(`Invitación a ${invitation.email} anulada`);
    },
    onError,
    onSettled: () => setConfirm(null),
  });

  const confirming = resend.isPending || revoke.isPending;

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!EMAIL_RE.test(to)) {
      toast.error("Introduce un email válido");
      return;
    }
    invite.mutate(to);
  };

  const data = query.data;

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={`Administradores — ${club.name}`}
      size="lg"
    >
      {query.isLoading ? (
        <Skeleton variant="block" />
      ) : query.isError || !data ? (
        <p className="text-sm text-danger">No se pudieron cargar los administradores del club.</p>
      ) : (
        <>
          <section className="space-y-2" aria-labelledby="club-admins-list">
            <h3 id="club-admins-list" className="text-sm font-semibold">
              Administradores
            </h3>
            {staff.isLoading ? (
              <Skeleton variant="block" />
            ) : staff.isError || !staff.data ? (
              <p className="text-sm text-danger">No se pudo cargar el equipo del club.</p>
            ) : staff.data.members.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no tiene ningún administrador.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {staff.data.members.map((member) => (
                  <li key={member.userId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <div className="min-w-0 space-y-1">
                      <p className="break-words font-medium text-foreground">{member.name}</p>
                      <p className="break-all text-muted-foreground">
                        {member.email ?? "Sin email"} · {adminSinceLabel(member.createdAt)}
                      </p>
                      <RoleChips roles={member.roles} />
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconStart={Trash2}
                      aria-label={`Quitar a ${member.name} del equipo`}
                      onClick={() => setRemoving(member)}
                    >
                      Quitar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2" aria-labelledby="club-invitations-list">
            <h3 id="club-invitations-list" className="text-sm font-semibold">
              Invitaciones sin aceptar
            </h3>
            {data.invitations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay invitaciones pendientes.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {data.invitations.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-col gap-2 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="break-all font-medium text-foreground">{invitation.email}</span>
                        <StatusChip tone={invitation.status === "expired" ? "danger" : "warning"} icon={null}>
                          {invitationStatusLabel(invitation.status)}
                        </StatusChip>
                      </p>
                      <p className="text-muted-foreground">{invitationDetail(invitation)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        iconStart={RotateCw}
                        onClick={() => setConfirm({ action: "resend", invitation })}
                        disabled={deactivated || confirming}
                        title={deactivated ? "Reactiva el club para reenviarla" : undefined}
                        aria-label={`Reenviar la invitación a ${invitation.email}`}
                      >
                        Reenviar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconStart={Trash2}
                        onClick={() => setConfirm({ action: "revoke", invitation })}
                        disabled={confirming}
                        aria-label={`Anular la invitación a ${invitation.email}`}
                      >
                        Anular
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <form noValidate onSubmit={handleInvite} className="space-y-3 border-t border-border pt-4">
        <Field
          label="Invitar admin"
          id="club-admin-invite-email"
          hint={
            deactivated
              ? "El club está desactivado: reactívalo desde su tarjeta para invitar a su admin."
              : "Le llegará un enlace de 7 días para crear su cuenta de este club. Si ya tenía una invitación, la anterior deja de valer."
          }
        >
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@suclub.com"
            autoComplete="email"
            disabled={deactivated}
          />
        </Field>
        <div className="flex justify-end">
          <Button
            type="submit"
            iconStart={Send}
            disabled={deactivated}
            loading={invite.isPending}
            loadingLabel="Invitando…"
          >
            Invitar
          </Button>
        </div>
      </form>

      {/* Dentro de la ventana, para que pulsar en ellas no cuente como «fuera» y la cierre */}
      <ConfirmModal
        open={!!removing}
        title={`¿Quitar a ${removing?.name ?? ""} del equipo?`}
        description="Dejará de poder entrar al panel de este club. Su cuenta no se borra. Si da clases, las futuras se quedan sin entrenador; lo ya dado y lo que se le deba se conserva."
        confirmLabel="Quitar del equipo"
        danger
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setRemoving(null);
        }}
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />

      <ConfirmModal
        open={!!confirm}
        title={
          confirm?.action === "revoke"
            ? `¿Anular la invitación a ${confirm.invitation.email}?`
            : `¿Reenviar la invitación a ${confirm?.invitation.email}?`
        }
        description={
          confirm?.action === "revoke"
            ? "Su enlace dejará de valer. Para que administre el club habrá que invitarle de nuevo."
            : "Le llegará un enlace nuevo, válido 7 días. El que tenga ahora dejará de valer."
        }
        confirmLabel={confirm?.action === "revoke" ? "Anular invitación" : "Reenviar"}
        danger={confirm?.action === "revoke"}
        loading={confirming}
        onClose={() => {
          if (!confirming) setConfirm(null);
        }}
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.action === "revoke") revoke.mutate(confirm.invitation);
          else resend.mutate(confirm.invitation);
        }}
      />
    </Modal>
  );
}
