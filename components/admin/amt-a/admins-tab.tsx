"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { canManageAdmins, roleLabel, useMe } from "@/lib/use-me";
import type { AdminMember } from "@/types";

type AdminRole = AdminMember["role"];
type InviteForm = { email: string; firstName: string; lastName: string; role: AdminRole };

const EMPTY_INVITE: InviteForm = { email: "", firstName: "", lastName: "", role: "ADMIN" };
const otherRole = (role: AdminRole): AdminRole => (role === "SUPERADMIN" ? "ADMIN" : "SUPERADMIN");
const ROLE_OPTIONS = [
  { value: "ADMIN", label: "Admin" },
  { value: "SUPERADMIN", label: "Super Admin" },
];

/**
 * Configuración › Administradores. Todos los admins ven la lista; invitar,
 * cambiar el rol y revocar es solo del Super Admin (D4: lo exige el back), y
 * nunca sobre uno mismo. Si el back no dice el rol (una versión anterior) o no
 * se sabe quién es, los botones salen y decide el back.
 */
export function AdminsTab() {
  const qc = useQueryClient();
  const [showInvite, setShowInvite] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<AdminMember | null>(null);
  const [roleTarget, setRoleTarget] = useState<AdminMember | null>(null);
  const [inviteForm, setInviteForm] = useState<InviteForm>(EMPTY_INVITE);

  const { data: admins = [], isLoading } = useQuery({
    queryKey: ["admin-members"],
    queryFn: adminService.admins.list,
  });

  const { data: me, isError: meFailed } = useMe();
  const canManage = meFailed || canManageAdmins(me);
  const refreshList = () => qc.invalidateQueries({ queryKey: ["admin-members"] });

  // A quién se le hace cada cosa va en las variables de la mutación, no en
  // el estado de la ventana (que puede cambiar mientras tanto)
  const changeRole = useMutation({
    mutationFn: (target: { id: string; name: string; role: AdminRole }) =>
      adminService.admins.updateRole(target.id, target.role),
    onSuccess: (updated, target) => {
      toast.success(`${target.name} ahora es ${roleLabel(updated?.role ?? target.role)}`);
      setRoleTarget(null);
      refreshList();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const invite = useMutation({
    mutationFn: (form: InviteForm) => adminService.admins.invite(form),
    onSuccess: (invited, form) => {
      // A quien ya era admin y no había activado su cuenta se le reenvía la
      // invitación, sin cambiarle el rol: el back devuelve el que tiene
      if (invited?.role && invited.role !== form.role) {
        toast.info(
          `${form.email} ya era ${roleLabel(invited.role)}: le hemos reenviado la invitación sin cambiarle el rol. Para cambiarlo, usa «Cambiar rol».`,
        );
      } else {
        toast.success(`Invitación enviada a ${form.email} como ${roleLabel(invited?.role ?? form.role)}`);
      }
      setShowInvite(false);
      setInviteForm(EMPTY_INVITE);
      refreshList();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: (target: { id: string; name: string }) => adminService.admins.revoke(target.id),
    onSuccess: (_result, target) => {
      toast.success(`Acceso de ${target.name} revocado`);
      setRevokeTarget(null);
      refreshList();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setField = <K extends keyof InviteForm>(key: K, value: InviteForm[K]) =>
    setInviteForm((prev) => ({ ...prev, [key]: value }));
  const canSend = !!inviteForm.email && !!inviteForm.firstName && !!inviteForm.lastName && !invite.isPending;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {admins.length} administrador{admins.length !== 1 ? "es" : ""}
        </p>
        {canManage ? (
          <Button variant="primary" size="md" iconStart={UserPlus} onClick={() => setShowInvite(true)}>
            Invitar administrador
          </Button>
        ) : (
          me && (
            <p className="text-sm text-muted-foreground">
              Solo un Super Admin puede invitar, cambiar el rol o revocar administradores.
            </p>
          )
        )}
      </div>

      {isLoading ? (
        <Skeleton variant="table" rows={3} />
      ) : admins.length === 0 ? (
        <EmptyState kind="first-use" title="No hay administradores registrados" />
      ) : (
        <Table label="Administradores">
          <Table.Head>
            <Table.Col>Nombre</Table.Col>
            <Table.Col priority={2}>Email</Table.Col>
            <Table.Col status>Rol</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {admins.map((admin) => (
            <Table.Row key={admin.id}>
              <Table.Cell>
                <span className="text-sm font-semibold">{admin.name}</span>
                {admin.id === me?.id && <span className="ml-2 text-xs text-muted-foreground">(tú)</span>}
                {admin.pendingActivation && (
                  <span className="ml-2 text-xs text-muted-foreground">(pendiente de activar)</span>
                )}
              </Table.Cell>
              <Table.Cell className="text-muted-foreground">{admin.email}</Table.Cell>
              <Table.Cell>
                <StatusChip tone={admin.role === "SUPERADMIN" ? "primary" : "neutral"}>{roleLabel(admin.role)}</StatusChip>
              </Table.Cell>
              <Table.Cell>
                {/* Ni sobre uno mismo: el back no deja cambiarse el rol ni revocarse */}
                {canManage && admin.id !== me?.id && (
                  <div className="flex items-center justify-end gap-2 max-sm:contents">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Cambiar rol de ${admin.name}`}
                      onClick={() => setRoleTarget(admin)}
                    >
                      Cambiar rol
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Revocar acceso de ${admin.name}`}
                      className="text-danger hover:bg-danger-soft hover:text-danger"
                      onClick={() => setRevokeTarget(admin)}
                    >
                      Revocar
                    </Button>
                  </div>
                )}
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}

      <Modal
        open={showInvite}
        onOpenChange={setShowInvite}
        title="Invitar administrador"
        busy={invite.isPending}
        footer={
          <ModalFooter
            secondary={
              <Button variant="secondary" size="md" disabled={invite.isPending} onClick={() => setShowInvite(false)}>
                Cancelar
              </Button>
            }
            primary={
              <Button size="md" disabled={!canSend} loading={invite.isPending} onClick={() => invite.mutate(inviteForm)}>
                Invitar
              </Button>
            }
          />
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre">
              <Input value={inviteForm.firstName} onChange={(e) => setField("firstName", e.target.value)} placeholder="Nombre" />
            </Field>
            <Field label="Apellidos">
              <Input value={inviteForm.lastName} onChange={(e) => setField("lastName", e.target.value)} placeholder="Apellidos" />
            </Field>
          </div>
          <Field label="Email">
            <Input type="email" value={inviteForm.email} onChange={(e) => setField("email", e.target.value)} placeholder="admin@email.com" />
          </Field>
          <Field
            label="Rol"
            hint="Si ya es administrador y no ha activado su cuenta, se le reenvía la invitación con el rol que tiene."
          >
            <Select value={inviteForm.role} onChange={(e) => setField("role", e.target.value as AdminRole)} options={ROLE_OPTIONS} />
          </Field>
        </div>
      </Modal>

      <ConfirmModal
        open={!!roleTarget}
        title={`¿Cambiar el rol de ${roleTarget?.name}?`}
        description={
          roleTarget?.role === "SUPERADMIN"
            ? "Pasará a Admin: dejará de poder invitar, cambiar el rol o revocar administradores. Lo demás del panel lo sigue haciendo igual."
            : "Pasará a Super Admin: podrá invitar, cambiar el rol y revocar administradores, también el tuyo."
        }
        confirmLabel={roleTarget ? `Pasar a ${roleLabel(otherRole(roleTarget.role))}` : "Cambiar rol"}
        loading={changeRole.isPending}
        onClose={() => {
          if (!changeRole.isPending) setRoleTarget(null);
        }}
        onConfirm={() =>
          roleTarget && changeRole.mutate({ id: roleTarget.id, name: roleTarget.name, role: otherRole(roleTarget.role) })
        }
      />

      <ConfirmModal
        open={!!revokeTarget}
        title={`¿Revocar acceso de ${revokeTarget?.name}?`}
        description="El usuario perderá todos los permisos de administración. Su cuenta de jugador (si existe) se mantendrá."
        confirmLabel="Revocar acceso"
        danger
        loading={revoke.isPending}
        onClose={() => {
          if (!revoke.isPending) setRevokeTarget(null);
        }}
        onConfirm={() => revokeTarget && revoke.mutate({ id: revokeTarget.id, name: revokeTarget.name })}
      />
    </div>
  );
}
