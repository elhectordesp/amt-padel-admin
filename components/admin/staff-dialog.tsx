"use client";

/**
 * Ventana del equipo del club: invitar a alguien (email + roles) o cambiar los
 * roles de un miembro. Los roles se eligen con casillas, cada una explicada.
 */

import { useState } from "react";
import { StaffRolePicker } from "@/components/admin/staff-role-picker";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import type { ClubStaffRole } from "@/lib/club-permissions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type StaffDialogTarget =
  | { mode: "invite" }
  | { mode: "edit"; userId: string; name: string; roles: ClubStaffRole[] };

export function StaffDialog({
  target, loading, error, onClose, onInvite, onSaveRoles,
}: {
  target: StaffDialogTarget;
  loading: boolean;
  error?: string | null;
  onClose: () => void;
  onInvite: (email: string, roles: ClubStaffRole[]) => void;
  onSaveRoles: (userId: string, roles: ClubStaffRole[]) => void;
}) {
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<ClubStaffRole[]>(target.mode === "edit" ? target.roles : []);
  const [touched, setTouched] = useState(false);

  const invite = target.mode === "invite";
  const emailOk = EMAIL_RE.test(email.trim());
  const canSubmit = roles.length > 0 && (!invite || emailOk) && !loading;
  // Cambios sin enviar: cerrar con Escape o «Cerrar» pregunta antes de perderlos
  const dirty =
    target.mode === "edit"
      ? roles.length !== target.roles.length || roles.some((r) => !target.roles.includes(r))
      : email !== "" || roles.length > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!canSubmit) return;
    if (target.mode === "invite") onInvite(email.trim(), roles);
    else onSaveRoles(target.userId, roles);
  };

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={target.mode === "invite" ? "Invitar al equipo" : `Roles de ${target.name}`}
      busy={loading}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" disabled={loading} onClick={onClose}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form="staff-form" size="md" loading={loading} loadingLabel={invite ? "Enviando…" : "Guardando…"}>
              {invite ? "Enviar invitación" : "Guardar roles"}
            </Button>
          }
        />
      }
    >
      <form id="staff-form" noValidate className="space-y-4" onSubmit={submit}>
        {invite && (
          <Field
            label="Email"
            id="staff-email"
            hint="Le llega un enlace por email, válido 7 días. Tiene que entrar con la cuenta de ese email (vale la de jugador de la app)."
            error={touched && !emailOk ? "Introduce un email válido" : undefined}
          >
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="persona@suclub.com"
              autoComplete="off"
            />
          </Field>
        )}

        <StaffRolePicker value={roles} onChange={setRoles} disabled={loading} />
        {touched && roles.length === 0 && <p className="text-sm text-danger">Elige al menos un rol</p>}
        {error && <Banner tone="danger">{error}</Banner>}
      </form>
    </Modal>
  );
}
