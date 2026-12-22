/**
 * Dar de alta a la persona que se inscribe, sin salir de la hoja (R3 E2): un
 * jugador nuevo desde el alta rápida del selector (nombre, género y, si se
 * sabe, el teléfono) o un cliente del club sin app, que se da de alta como
 * jugador unido a su ficha (`fromCustomerId`: el back usa su teléfono y su email
 * y los vacía de la ficha, así que no se mandan). Es lo que hacía el
 * formulario «Nuevo jugador» de `enroll-team-modal.tsx`, con el género
 * obligatorio.
 */
import type { QuickCreateDraft } from "@/components/admin/person-picker";
import { adminService } from "@/lib/services/admin";
import type { AutomaticInvite } from "@/lib/player-invite";
import type { ClubCustomer } from "@/lib/services/club-customers";
import type { EnrollOption } from "@/lib/person-search";
import { splitFullName } from "@/lib/utils/registration-enroll";
import type { Gender, Player } from "@/types";

/** Un jugador recién creado como opción de la hoja, con la invitación que salió sola (si salió). */
export interface CreatedPlayerOption {
  option: EnrollOption & { kind: "player" };
  invitation?: AutomaticInvite;
}

function asOption(
  created: { id: string; email: string | null },
  { firstName, lastName, gender, phone }: { firstName: string; lastName: string; gender: Gender; phone: string | null },
): EnrollOption & { kind: "player" } {
  const name = `${firstName} ${lastName}`;
  const player: Player = {
    id: created.id, name, email: created.email ?? null, phone, gender,
    level: null, played: 0, wins: 0, points: 0, trend: "stable", managedByAdmin: true,
  };
  return { kind: "player", hasApp: true, id: created.id, name, phone, email: created.email ?? null, player };
}

/** Falta el apellido: el back pide nombre y apellidos y el selector solo tiene un campo de nombre. */
export const FULL_NAME_REQUIRED = "Escribe nombre y apellidos";

/** El alta rápida del selector: un jugador nuevo con nombre y apellidos, género y, si se escribió, teléfono. */
export async function createPlayerFromDraft(draft: QuickCreateDraft): Promise<CreatedPlayerOption> {
  const name = splitFullName(draft.name);
  if (!name) throw new Error(FULL_NAME_REQUIRED);
  if (!draft.gender) throw new Error("Elige el género");
  const created = await adminService.players.create({
    firstName: name.firstName,
    lastName:  name.lastName,
    gender:    draft.gender,
    ...(draft.phone ? { phone: draft.phone } : {}),
  });
  return {
    option: asOption(created, { ...name, gender: draft.gender, phone: draft.phone ?? null }),
    invitation: created.invitation,
  };
}

/** Lo que se pide para dar de alta a un cliente sin app como jugador: su nombre (el del cliente guarda uno solo) y el género. */
export interface CustomerPlayerInput {
  firstName: string;
  lastName:  string;
  gender:    Gender | "";
}

/** El nombre del cliente partido en nombre y apellidos (la primera palabra y el resto); el apellido puede faltar. */
export function customerNameParts(name: string | null | undefined): { firstName: string; lastName: string } {
  const [firstName = "", ...rest] = (name ?? "").trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
}

/** Lo que falta para dar de alta al cliente como jugador, o `null` si se puede. */
export function customerPlayerError({ firstName, lastName, gender }: CustomerPlayerInput): string | null {
  if (!firstName.trim() || !lastName.trim()) return FULL_NAME_REQUIRED;
  if (!gender) return "Elige el género";
  return null;
}

/** Da de alta al cliente sin app como jugador, unido a su ficha. */
export async function createPlayerFromCustomer(customer: ClubCustomer, input: CustomerPlayerInput): Promise<CreatedPlayerOption> {
  const error = customerPlayerError(input);
  if (error || !input.gender) throw new Error(error ?? "Elige el género");
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const created = await adminService.players.create({
    firstName, lastName, gender: input.gender, fromCustomerId: customer.id,
  });
  return {
    option: asOption(created, { firstName, lastName, gender: input.gender, phone: customer.phone }),
    invitation: created.invitation,
  };
}
