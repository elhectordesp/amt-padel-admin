/**
 * La búsqueda de personas para inscribir (R3 E1, spec §4.17): el adaptador
 * que se le da al selector de persona. Junta en una lista a los jugadores de
 * la categoría y a los clientes del club sin app, y dice en cada uno por qué no
 * se puede elegir: «Ya inscrito en esta categoría» (o «…en esta rueda») y
 * «Menor: apunta el consentimiento del tutor». Hoy el 409 de «ya inscrito»
 * llegaba al final; aquí el resultado sale desactivado antes de elegirlo. La
 * autoridad sigue siendo el back (`ALREADY_REGISTERED`,
 * `PLAYER_ALREADY_IN_CATEGORY`): no hay endpoint de búsqueda unificada (D1).
 */
import { clubCustomersService, type ClubCustomer } from "@/lib/services/club-customers";
import { searchPlayersForCategory } from "@/lib/utils/eligible-players";
import type { AdminRegistration, Gender, Player } from "@/types";
import type { PersonOption } from "@/lib/person";

/** Lo común con el selector de persona; `disabledReason`: por qué no se puede elegir. */
type EnrollOptionBase = Pick<PersonOption, "id" | "name" | "phone" | "email" | "disabledReason">;

/**
 * Una persona que se puede inscribir: un jugador con app, o un cliente del club
 * sin app (que, al elegirlo, se da de alta como jugador unido a su ficha). Lleva
 * lo que devolvió la búsqueda (`player` o `customer`) para quien elige.
 */
export type EnrollOption =
  | (EnrollOptionBase & { kind: "player"; hasApp: true; player: Player })
  | (EnrollOptionBase & { kind: "customer"; hasApp: false; minor: boolean; guardianConsentMissing: boolean; customer: ClubCustomer });

/** El motivo de quien ya tiene una inscripción viva donde se inscribe. */
export const alreadyEnrolledText = (isRueda: boolean) =>
  isRueda ? "Ya inscrito en esta rueda" : "Ya inscrito en esta categoría";

/** El motivo de un cliente menor de 14 sin el consentimiento del tutor apuntado: no se le puede dar de alta como jugador. */
export const MINOR_CONSENT_TEXT = "Menor: apunta el consentimiento del tutor";

const CUSTOMERS_FAILED_TEXT = "No se pudieron buscar los clientes del club";
const PLAYERS_FAILED_TEXT = "No se pudieron buscar los jugadores";

/**
 * Quién ya está inscrito en la categoría: titular o compañero de una
 * inscripción suya que no está cancelada, que es lo que cuenta el back
 * (`assertPlayersFree`). Sin categoría elegida, nadie.
 */
export function enrolledPlayerIds(
  registrations: readonly Pick<AdminRegistration, "categoryId" | "status" | "userId" | "partnerId">[] | undefined,
  categoryId: string | null | undefined,
): Set<string> {
  const ids = new Set<string>();
  if (!categoryId) return ids;
  for (const r of registrations ?? []) {
    if (r.categoryId !== categoryId || r.status === "CANCELLED") continue;
    ids.add(r.userId);
    if (r.partnerId) ids.add(r.partnerId);
  }
  return ids;
}

export interface PersonSearchParams {
  q: string;
  /** Los géneros que admite la categoría (`searchGendersFor`): null, todos; [], nadie. */
  genders: readonly Gender[] | null;
  /** El club del torneo: sus clientes sin app se ofrecen junto a los jugadores. */
  clubId?: string | null;
  /** Quien busca puede escribir en los clientes del club (`can("customers","write")`): darlos de alta como jugador lo exige el back. */
  canCustomers: boolean;
  /** Quién ya está inscrito donde se inscribe (`enrolledPlayerIds`) y si es una rueda, para el motivo. */
  enrolled: { ids: ReadonlySet<string>; isRueda: boolean };
  /** No salen: el otro jugador de la pareja, ya elegido. */
  excludeIds?: ReadonlySet<string>;
  /** Una de las dos búsquedas ha fallado: se ve la otra y esto dice cuál faltó (un aviso que no se pierda). */
  onPartialFailure?: (message: string) => void;
}

/**
 * Busca a quien se puede inscribir: los jugadores de la categoría
 * (`searchPlayersForCategory`) y, si el club tiene acceso, sus clientes sin app
 * (`hasAccount: "false"`, como el alta de hoy). Son dos búsquedas
 * independientes: si falla una se devuelve la otra y se avisa por
 * `onPartialFailure`; si fallan todas las que se hicieron, el error llega a
 * quien busca (no se disfraza de «sin resultados»).
 */
export async function searchPeopleForEnrollment({
  q, genders, clubId, canCustomers, enrolled, excludeIds, onPartialFailure,
}: PersonSearchParams): Promise<EnrollOption[]> {
  const customersClubId = canCustomers && clubId ? clubId : null;
  const [players, customers] = await Promise.allSettled([
    searchPlayersForCategory(q, genders),
    customersClubId
      ? clubCustomersService.list(customersClubId, { q, hasAccount: "false", pageSize: 5 })
      : Promise.resolve(null),
  ]);
  if (players.status === "rejected" && (!customersClubId || customers.status === "rejected")) throw players.reason;
  if (players.status === "rejected") onPartialFailure?.(PLAYERS_FAILED_TEXT);
  if (customers.status === "rejected") onPartialFailure?.(CUSTOMERS_FAILED_TEXT);

  const alreadyEnrolled = alreadyEnrolledText(enrolled.isRueda);
  const playerOptions: EnrollOption[] = (players.status === "fulfilled" ? players.value : [])
    .filter((p) => !excludeIds?.has(p.id))
    .map((p) => ({
      kind: "player" as const, hasApp: true as const, id: p.id, name: p.name, phone: p.phone, email: p.email, player: p,
      ...(enrolled.ids.has(p.id) ? { disabledReason: alreadyEnrolled } : {}),
    }));
  const customerOptions: EnrollOption[] = (customers.status === "fulfilled" && customers.value ? customers.value.items : [])
    .map((c) => ({
      kind: "customer" as const, hasApp: false as const, id: c.id, name: c.name ?? "", phone: c.phone, email: c.email,
      minor: !!(c.isMinor || c.guardianConsentMissing), guardianConsentMissing: !!c.guardianConsentMissing, customer: c,
      ...(c.guardianConsentMissing ? { disabledReason: MINOR_CONSENT_TEXT } : {}),
    }));
  return [...playerOptions, ...customerOptions];
}
