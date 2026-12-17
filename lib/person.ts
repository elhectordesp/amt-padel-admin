import type { PersonNameData } from "@/components/ui/person-name";
import type { ClubPartner } from "@/lib/services/accounts";
import type { ClubCustomer } from "@/lib/services/club-customers";

/**
 * Una persona que se puede elegir en el selector de persona (spec §4.17): lo que
 * pinta `PersonName` más su id y de dónde sale. `disabledReason` es el motivo
 * por el que no se puede elegir («Ya inscrito en Masculina 3.ª»); sin él, se puede.
 * El adaptador de cada contexto (clientes del club, jugadores de una categoría…)
 * convierte lo que le da su servicio en esto.
 */
export interface PersonOption extends PersonNameData {
  id: string;
  kind: "customer" | "player";
  /** Para el aviso de «sin contacto»: quien tiene email no lo lleva aunque no tenga teléfono. */
  email?: string | null;
  disabledReason?: string | null;
}

/**
 * Un cliente del club como opción: de baja si está archivado, con app si tiene
 * cuenta, menor o socio según su ficha; un menor de 14 sin el consentimiento del
 * tutor lleva «Menor de 14» (como en `enrollOptions`, `lib/person-search.ts`). Sin nombre (no lo tiene un anonimizado),
 * «Sin nombre», como en el resto del panel.
 */
export function customerPerson(c: ClubCustomer): PersonOption & { kind: "customer" } {
  return {
    id: c.id,
    kind: "customer",
    name: c.name ?? "Sin nombre",
    phone: c.phone,
    email: c.email,
    inactive: c.archivedAt !== null,
    hasApp: c.hasAccount,
    minor: !!(c.isMinor || c.guardianConsentMissing),
    guardianConsentMissing: !!c.guardianConsentMissing,
    member: c.isMember,
  };
}

/**
 * Un socio de las cuentas del club (receptor de Bizum, reparto) para nombrarlo:
 * «De baja» si ya no está activo.
 */
export function partnerPerson(p: Pick<ClubPartner, "id" | "name" | "active">): PersonNameData & { id: string } {
  return { id: p.id, name: p.name, inactive: !p.active };
}
