"use client";

import {
  CLUB_STAFF_ROLES, ROLE_DESCRIPTION, ROLE_LABEL, type ClubStaffRole,
} from "@/lib/club-permissions";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusChip } from "@/components/ui/status-chip";

/** Casillas de roles, cada una con una línea que explica qué puede hacer. */
export function StaffRolePicker({
  value, onChange, disabled,
}: {
  value: ClubStaffRole[];
  onChange: (roles: ClubStaffRole[]) => void;
  disabled?: boolean;
}) {
  const toggle = (role: ClubStaffRole) =>
    onChange(value.includes(role) ? value.filter((r) => r !== role) : [...value, role]);

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-foreground">
        Roles <span className="font-normal text-muted-foreground">(se pueden combinar)</span>
      </legend>
      {CLUB_STAFF_ROLES.map((role) => (
        <Checkbox
          key={role}
          checked={value.includes(role)}
          onCheckedChange={() => toggle(role)}
          // Un `fieldset` deshabilitado no apaga la casilla: se le dice a cada una
          disabled={disabled}
          className="w-full items-start rounded-lg border border-border px-3 py-2 pointer-fine:hover:bg-muted/40"
          label={
            <>
              <span className="block text-sm font-medium text-foreground">{ROLE_LABEL[role]}</span>
              <span className="block text-sm text-muted-foreground">{ROLE_DESCRIPTION[role]}</span>
            </>
          }
        />
      ))}
    </fieldset>
  );
}

/** Los roles de una persona en chips. */
export function RoleChips({ roles }: { roles: ClubStaffRole[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((role) => (
        <StatusChip key={role} tone="neutral" icon={null}>
          {ROLE_LABEL[role]}
        </StatusChip>
      ))}
    </span>
  );
}
