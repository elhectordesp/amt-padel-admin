"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, RotateCw, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { RoleChips } from "@/components/admin/staff-role-picker";
import { StaffDialog, type StaffDialogTarget } from "@/components/admin/staff-dialog";
import { SettingsPage } from "@/components/shell/settings-nav";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { adminService } from "@/lib/services/admin";
import { coachesQK, coachesService } from "@/lib/services/coaches";
import type { ClubStaffRole } from "@/lib/club-permissions";
import { useRole, isClub } from "@/lib/use-role";
import { ME_QUERY_KEY } from "@/lib/use-me";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { formatCents } from "@/lib/utils/booking-price";
import { currentMonth } from "@/lib/utils/school-billing";
import { clubStaffQueryKey, staffDate, staffErrorMessage } from "@/lib/utils/club-staff";
import type { ClubStaffInvitation, ClubStaffMember } from "@/types";

const TITLE = "Equipo";

type Confirm =
  | { kind: "remove"; member: ClubStaffMember }
  | { kind: "resend" | "revoke"; invitation: ClubStaffInvitation };

function confirmTitle(c: Confirm | null): string {
  if (!c) return "";
  if (c.kind === "remove") return `¿Quitar a ${c.member.name} del equipo?`;
  if (c.kind === "revoke") return `¿Anular la invitación a ${c.invitation.email}?`;
  return `¿Reenviar la invitación a ${c.invitation.email}?`;
}

function confirmDescription(c: Confirm | null): string {
  if (c?.kind === "remove")
    return "Dejará de poder entrar al panel de este club. Su cuenta no se borra: si tiene la de jugador, la conserva. Si da clases, las futuras se quedan sin entrenador; lo ya dado y lo que se le deba se conserva.";
  if (c?.kind === "revoke")
    return "Su enlace dejará de valer. Para que entre al equipo habrá que invitarle de nuevo.";
  return "Le llegará un enlace nuevo, válido 7 días. El que tenga ahora dejará de valer.";
}

function confirmLabel(c: Confirm | null): string {
  if (c?.kind === "remove") return "Quitar del equipo";
  if (c?.kind === "revoke") return "Anular invitación";
  return "Reenviar";
}

/**
 * /mi-club/equipo en el diseño nuevo (R5 E1, T4): la gente que trabaja en el club, con sus roles, y
 * las invitaciones sin aceptar. Todo son acciones inmediatas (invitar, cambiar roles, quitar,
 * reenviar, anular), cada una en su ventana o con su confirmación: no hay «Guardar» en el pie. Quien
 * solo lee el área `staff` (Gestor) lo ve entero, sin botones ni columna de acciones.
 */
export function TeamSettings() {
  const { role, clubId } = useRole();
  const { can } = useClubAccess();
  const canWrite = can("staff", "write");
  const enabled = !!clubId && isClub(role);
  const qc = useQueryClient();
  const [now] = useState(() => Date.now());

  const [dialog, setDialog] = useState<StaffDialogTarget | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const queryKey = clubStaffQueryKey(clubId ?? "");
  const staff = useQuery({
    queryKey,
    queryFn: () => adminService.clubs.staff(clubId!),
    enabled,
  });
  const refresh = () => qc.invalidateQueries({ queryKey });

  const invite = useMutation({
    mutationFn: (v: { email: string; roles: ClubStaffRole[] }) =>
      adminService.clubs.inviteStaff(clubId!, v.email, v.roles),
    onSuccess: async (_r, v) => {
      await refresh();
      setDialog(null);
      toast.success(`Invitación enviada a ${v.email}`);
    },
    onError: (err: Error) => setDialogError(staffErrorMessage(err)),
  });

  const saveRoles = useMutation({
    mutationFn: (v: { userId: string; roles: ClubStaffRole[] }) =>
      adminService.clubs.updateStaffRoles(clubId!, v.userId, v.roles),
    onSuccess: async () => {
      await refresh();
      // Puede haberse cambiado los suyos: el menú se rehace con los nuevos
      qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      setDialog(null);
      toast.success("Roles actualizados");
    },
    onError: (err: Error) => setDialogError(staffErrorMessage(err)),
  });

  const act = useMutation({
    mutationFn: (c: Confirm) => {
      if (c.kind === "remove") return adminService.clubs.removeStaff(clubId!, c.member.userId);
      if (c.kind === "resend") return adminService.clubs.resendStaffInvitation(clubId!, c.invitation.id);
      return adminService.clubs.revokeStaffInvitation(clubId!, c.invitation.id);
    },
    onSuccess: async (_r, c) => {
      await refresh();
      if (c.kind === "remove") {
        qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        toast.success(`${c.member.name} ya no forma parte del equipo`);
      } else if (c.kind === "resend") {
        toast.success(`Invitación reenviada a ${c.invitation.email}`);
      } else {
        toast.success(`Invitación a ${c.invitation.email} anulada`);
      }
    },
    onError: (err: Error) => toast.error(staffErrorMessage(err)),
    onSettled: () => setConfirm(null),
  });

  // Al quitar a un entrenador con horas sin pagar se avisa de lo que se le debe: se conserva y sigue en el pago a entrenadores
  const accountsOn = useClubAccounts(clubId ?? null).on;
  const { timeZone } = useClubTimeZone(clubId ?? null);
  const removing = confirm?.kind === "remove" ? confirm.member : null;
  const coachMonth = timeZone ? currentMonth(new Date(), timeZone) : "";
  const coaches = useQuery({
    queryKey: coachesQK.overview(clubId ?? "", coachMonth),
    queryFn: () => coachesService.overview(clubId!, coachMonth),
    enabled: !!removing && !!clubId && !!coachMonth && accountsOn && can("accounts", "read"),
  });
  const coachRow = removing ? coaches.data?.coaches.find((c) => c.userId === removing.userId) : undefined;
  const owedCents = coachRow ? coachRow.owedCents + coachRow.previousOwedCents : 0;
  const owesCoach = !!coachRow && (coachRow.owedCents !== 0 || coachRow.previousOwedCents !== 0);

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  const data = staff.data;

  const openDialog = (target: StaffDialogTarget) => {
    setDialogError(null);
    setDialog(target);
  };

  const inviteButton = (variant: "primary" | "secondary", size: "sm" | "md") => (
    <Button variant={variant} size={size} iconStart={UserPlus} onClick={() => openDialog({ mode: "invite" })}>
      Invitar
    </Button>
  );

  return (
    <SettingsPage
      title={TITLE}
      subtitle={
        canWrite
          ? "La gente que trabaja contigo en el club, cada uno con su cuenta y sus roles."
          : "La gente que trabaja en el club. Solo el propietario puede cambiar el equipo."
      }
    >
      <div className="space-y-6">
        {staff.isLoading ? (
          <Skeleton variant="table" rows={3} />
        ) : staff.isError || !data ? (
          <ErrorState message="No se pudo cargar el equipo del club." onRetry={() => void staff.refetch()} />
        ) : (
          <>
            {data.members.length === 0 ? (
              <section aria-labelledby="equipo-sin-miembros" className="space-y-3">
                <h2 id="equipo-sin-miembros" className="text-base font-semibold">
                  Miembros
                </h2>
                <Card>
                  <EmptyState
                    kind="first-use"
                    icon={Users}
                    title="Aún no hay nadie en el equipo"
                    action={canWrite ? inviteButton("primary", "md") : undefined}
                  />
                </Card>
              </section>
            ) : (
              <Table
                label="Miembros del equipo"
                title="Miembros"
                actions={canWrite ? inviteButton("secondary", "sm") : undefined}
              >
                <Table.Head>
                  <Table.Col primary>Nombre</Table.Col>
                  <Table.Col>Email</Table.Col>
                  <Table.Col>Roles</Table.Col>
                  {canWrite && <Table.Col actions>Acciones</Table.Col>}
                </Table.Head>
                {data.members.map((m) => (
                  <Table.Row key={m.userId}>
                    <Table.Cell>
                      <span className="font-medium">{m.name}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="break-all text-muted-foreground">{m.email ?? "Sin email"}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <RoleChips roles={m.roles} />
                    </Table.Cell>
                    {canWrite && (
                      <Table.Cell>
                        <Button
                          variant="ghost"
                          size="sm"
                          iconStart={Pencil}
                          aria-label={`Cambiar los roles de ${m.name}`}
                          onClick={() => openDialog({ mode: "edit", userId: m.userId, name: m.name, roles: m.roles })}
                        >
                          Roles
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          iconStart={Trash2}
                          aria-label={`Quitar a ${m.name} del equipo`}
                          onClick={() => setConfirm({ kind: "remove", member: m })}
                        >
                          Quitar
                        </Button>
                      </Table.Cell>
                    )}
                  </Table.Row>
                ))}
              </Table>
            )}

            {data.invitations.length === 0 ? (
              <section aria-labelledby="equipo-invitaciones" className="space-y-1">
                <h2 id="equipo-invitaciones" className="text-base font-semibold">
                  Invitaciones pendientes
                </h2>
                <p className="text-sm text-muted-foreground">No hay invitaciones pendientes.</p>
              </section>
            ) : (
              <Table label="Invitaciones pendientes" title="Invitaciones pendientes">
                <Table.Head>
                  <Table.Col primary>Email</Table.Col>
                  <Table.Col>Roles</Table.Col>
                  <Table.Col>Enviada</Table.Col>
                  <Table.Col>Caduca</Table.Col>
                  {canWrite && <Table.Col actions>Acciones</Table.Col>}
                </Table.Head>
                {data.invitations.map((inv) => {
                  const expired = new Date(inv.expiresAt).getTime() < now;
                  return (
                    <Table.Row key={inv.id}>
                      <Table.Cell>
                        <span className="break-all font-medium">{inv.email}</span>
                      </Table.Cell>
                      <Table.Cell>
                        <RoleChips roles={inv.roles} />
                      </Table.Cell>
                      <Table.Cell>{staffDate(inv.createdAt)}</Table.Cell>
                      <Table.Cell>
                        {staffDate(inv.expiresAt)}
                        {expired && (
                          <>
                            {" "}
                            <StatusChip tone="warning" icon={null}>
                              Caducada
                            </StatusChip>
                          </>
                        )}
                      </Table.Cell>
                      {canWrite && (
                        <Table.Cell>
                          <Button
                            variant="ghost"
                            size="sm"
                            iconStart={RotateCw}
                            aria-label={`Reenviar la invitación a ${inv.email}`}
                            onClick={() => setConfirm({ kind: "resend", invitation: inv })}
                          >
                            Reenviar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            iconStart={Trash2}
                            aria-label={`Anular la invitación a ${inv.email}`}
                            onClick={() => setConfirm({ kind: "revoke", invitation: inv })}
                          >
                            Anular
                          </Button>
                        </Table.Cell>
                      )}
                    </Table.Row>
                  );
                })}
              </Table>
            )}
          </>
        )}
      </div>

      {dialog && (
        <StaffDialog
          target={dialog}
          loading={invite.isPending || saveRoles.isPending}
          error={dialogError}
          onClose={() => setDialog(null)}
          onInvite={(email, roles) => invite.mutate({ email, roles })}
          onSaveRoles={(userId, roles) => saveRoles.mutate({ userId, roles })}
        />
      )}

      <ConfirmModal
        open={!!confirm}
        title={confirmTitle(confirm)}
        description={confirmDescription(confirm)}
        confirmLabel={confirmLabel(confirm)}
        danger={confirm?.kind !== "resend"}
        loading={act.isPending}
        onClose={() => {
          if (!act.isPending) setConfirm(null);
        }}
        onConfirm={() => {
          if (confirm) act.mutate(confirm);
        }}
      >
        {removing && owesCoach && (
          <Banner tone="warning" blocking>
            Se le deben {formatCents(owedCents)} de horas. Seguirá en el pago a entrenadores hasta que se le pague.
          </Banner>
        )}
      </ConfirmModal>
    </SettingsPage>
  );
}
