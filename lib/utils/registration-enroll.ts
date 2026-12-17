/**
 * Lo que «Inscribir pareja» decide sin pantalla (R3 E2): qué categoría se lleva
 * elegida, si está llena, el aviso de la lista de espera que sale antes de
 * cobrar, el cuerpo del alta y lo que dice el aviso al terminar. Es el código
 * de `enroll-team-modal.tsx` (la categoría, el cuerpo y los avisos) movido
 * sin cambiar su resultado, con el aviso de «categoría llena» que antes solo
 * salía como una línea al pie.
 */
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import {
  categoryGenderLabel, genderRejection, genderRejectionNotice, isCategoryGender, searchGendersFor,
  type GenderRejection,
} from "@/lib/category-gender";
import { playerGender } from "@/lib/constants";
import { eurosToCents, playerShareCents } from "@/lib/utils/payment-methods";
import type { AdminEnrollTeamPayload, Gender, Player, TournamentCategory } from "@/types";

/**
 * Quién inscribe, cambia la pareja o la categoría, cancela y confirma (R3, tabla
 * de roles): escribir en los torneos (`tournaments: write`: propietario, gestor y
 * organizador de torneos). Recepción y resultados ven la lista y no pintan
 * ninguna de estas acciones; cobrar es otra cosa (`REGISTRATION_PAYMENT_AREAS`).
 */
export function canManageRegistrations(can: (area: ClubArea, level?: AccessLevel) => boolean): boolean {
  return can("tournaments", "write");
}

/** Lo que se sabe de una categoría para inscribir en ella. */
export type EnrollCategory = Pick<
  TournamentCategory,
  "id" | "gender" | "level" | "totalSpots" | "occupiedCount" | "waitlistCount" | "price"
>;

/**
 * La categoría con la que se abre la hoja: la del filtro activo si es una de
 * las del torneo; la única, si solo hay una; si no, ninguna. Nunca la primera
 * «por defecto»: podría estar llena, y se elige a propósito.
 */
export function defaultEnrollCategoryId(
  categories: readonly Pick<EnrollCategory, "id">[],
  filterCategoryId?: string | null,
): string {
  if (categories.length === 1) return categories[0].id;
  if (filterCategoryId && categories.some((c) => c.id === filterCategoryId)) return filterCategoryId;
  return "";
}

/**
 * Llena o con cola: el alta irá a la lista de espera (antes de él, la cola sube
 * a las plazas libres; el alta espera si después no queda plaza o sigue habiendo
 * cola). Con «forzar» se salta.
 */
export function categoryIsFull(category: Pick<EnrollCategory, "totalSpots" | "occupiedCount" | "waitlistCount">): boolean {
  return category.occupiedCount + category.waitlistCount >= category.totalSpots;
}

/**
 * El aviso que sale sobre el cobro cuando la categoría está llena (y no se
 * fuerza): la pareja irá a la lista de espera y, si se cobra ahora, se cobra
 * pero no se confirma. `null` si hay plaza.
 */
export function waitlistWarning(
  category: Pick<EnrollCategory, "totalSpots" | "occupiedCount" | "waitlistCount"> | undefined,
  { isRueda, single, force }: { isRueda: boolean; single: boolean; force: boolean },
): string | null {
  if (!category || force || !categoryIsFull(category)) return null;
  const place = isRueda ? "La rueda" : "La categoría";
  const who = single ? "el suelto irá" : "la pareja irá";
  return `${place} está llena: ${who} a la lista de espera. Si cobras ahora, se cobra pero no se confirma.`;
}

/** El motivo del 409 `PAYMENT_REQUIRED_TO_CONFIRM`: un torneo que exige el pago no deja confirmar antes de cobrar. */
export const PAYMENT_REQUIRED_TO_CONFIRM = "PAYMENT_REQUIRED_TO_CONFIRM";

export interface EnrollFormValues {
  categoryId:         string;
  player1Id:          string;
  /** Sin compañero (un suelto de rueda, o una pareja que aún no la tiene). */
  player2Id:          string | null;
  /** Se inscribe ya confirmada (por defecto, por confirmar). */
  confirmed:          boolean;
  /** Inscribir aunque la categoría esté llena. */
  forceEnroll:        boolean;
  /** No avisar a los jugadores. */
  skipPlayerNotices:  boolean;
}

/**
 * El cuerpo del alta (`registrations.enroll`): el compañero o `noPartner`, el
 * estado inicial y solo las banderas puestas. No manda `paid`: marcaría pagado
 * sin método ni importe y no entra en la caja; el cobro es la llamada
 * `payPair` de después.
 */
export function buildEnrollPayload(values: EnrollFormValues): AdminEnrollTeamPayload {
  return {
    categoryId: values.categoryId,
    player1Id:  values.player1Id,
    ...(values.player2Id ? { player2Id: values.player2Id } : { noPartner: true }),
    status: values.confirmed ? "CONFIRMED" : "PENDING",
    ...(values.forceEnroll ? { forceEnroll: true } : {}),
    ...(values.skipPlayerNotices ? { skipPlayerNotices: true } : {}),
  };
}

/** Lo que dice el aviso al inscribir sin cobrar. `pendingUntilPaid`: se pidió confirmada pero el torneo exige el pago. */
export function enrolledNotice(
  { isRueda, single, movedToWaitlist, pendingUntilPaid }: {
    isRueda: boolean; single: boolean; movedToWaitlist: boolean; pendingUntilPaid: boolean;
  },
): { tone: "success" | "warning"; message: string } {
  if (movedToWaitlist) {
    return {
      tone: "warning",
      message: isRueda
        ? `La rueda está llena o tiene cola: ${single ? "el suelto va" : "la pareja va"} a la lista de espera.`
        : "La categoría está llena o tiene cola: la pareja va a la lista de espera.",
    };
  }
  const base = !isRueda ? "Pareja inscrita correctamente."
    : single ? "Suelto inscrito en la rueda: se juntará con otro antes de empezar."
    : "Pareja inscrita en la rueda.";
  // Se pidió «Confirmada» y el torneo exige el pago: entró por confirmar
  return {
    tone: "success",
    message: pendingUntilPaid ? `${base} Queda por confirmar hasta que se cobre.` : base,
  };
}

// ── Cobrar al inscribir ─────────────────────────────────────────────────────

/** Los importes escritos por jugador, en euros tal cual se escriben («15,00»); `null` en el del compañero si no hay. */
export interface EnrollAmounts {
  titular: string;
  partner: string | null;
}

/** El importe por defecto de cada jugador: la mitad del precio de la categoría; sin precio, vacío (se escribe a propósito). */
export function defaultShareText(category: Pick<EnrollCategory, "price"> | undefined): string {
  return category?.price === undefined ? "" : (playerShareCents(category.price) / 100).toFixed(2).replace(".", ",");
}

/**
 * La ventana de cobro de A, para la inscripción ya hecha: lo escrito en la hoja
 * como `PaymentValues`. `null` si falta algún importe válido (la hoja lo dice
 * junto al campo antes de inscribir).
 */
export function enrollPaymentValues(
  { method, receiverId, amounts, shareCents }: {
    method: PaymentValues["method"]; receiverId?: string | null; amounts: EnrollAmounts;
    /** El reparto por defecto de cada jugador, si se conoce el precio: lo que se aparta de él va marcado como editado. */
    shareCents?: number;
  },
): PaymentValues | null {
  const titular = eurosToCents(amounts.titular);
  const partner = amounts.partner === null ? undefined : eurosToCents(amounts.partner);
  if (titular === null || partner === null) return null;
  const edited = (cents: number) => shareCents === undefined || cents !== shareCents;
  const lines: PaymentValues["lines"] = [{ payerId: "titular", amountCents: titular, edited: edited(titular) }];
  if (partner !== undefined) lines.push({ payerId: "partner", amountCents: partner, edited: edited(partner) });
  return {
    method,
    ...(receiverId !== undefined ? { receiverId } : {}),
    lines,
    totalCents: lines.reduce((total, line) => total + line.amountCents, 0),
  };
}

/** «Ana López» → nombre y apellidos (la primera palabra y el resto); `null` si falta uno. */
export function splitFullName(name: string): { firstName: string; lastName: string } | null {
  const [firstName = "", ...rest] = name.trim().split(/\s+/);
  const lastName = rest.join(" ");
  return firstName && lastName ? { firstName, lastName } : null;
}

// ── El género de la categoría ───────────────────────────────────────────────

/**
 * Debajo del buscador de una categoría con regla: a quién ofrece. Sin la
 * segunda frase de hoy para un club («Si falta alguien, es que aún no tiene el
 * género puesto»): quien no lo tiene se da de alta o se completa en la misma
 * hoja. `canEditPlayer`: quien lo lee puede abrir la ficha del jugador (AMT; un
 * club no la ve), y a él sí se le dice dónde ponerle el género a quien falte.
 */
export function enrollGenderHint(
  categoryGender: string | undefined,
  otherGender: Gender | null,
  { canEditPlayer = false }: { canEditPlayer?: boolean } = {},
): string | null {
  if (!categoryGender) return null;
  const genders = searchGendersFor(categoryGender, otherGender);
  if (!genders) return null;
  if (!isCategoryGender(categoryGender)) {
    return `El panel no conoce el género de esta categoría («${categoryGender}»): no sale nadie.`;
  }
  const rule = categoryGender === "MX" ? "Mixta, un jugador y una jugadora" : categoryGenderLabel(categoryGender);
  const who = genders.length > 1 ? "jugadores y jugadoras" : genders[0] === "F" ? "jugadoras" : "jugadores";
  const hint = `${rule}: solo salen ${who} con el género puesto en su ficha.`;
  return canEditPlayer ? `${hint} Si falta alguien, ponle el género en su ficha.` : hint;
}

/** El aviso de un jugador ya elegido que no puede jugar la categoría por su género, y por qué. */
export interface GenderNotice {
  text: string;
  rejection: GenderRejection;
}

/**
 * El aviso del jugador elegido que no puede jugar la categoría por su género,
 * solo o con el otro de la pareja (`otherGender`); `null` si puede o si aún no
 * hay categoría. `goal`: inscribirlo o buscarle pareja.
 */
export function selectedPlayerNotice(
  player: Pick<Player, "name" | "gender" | "hasGender"> | null,
  categoryGender: string | undefined,
  otherGender: Gender | null,
  goal: "enroll" | "partner",
): GenderNotice | null {
  if (!player || !categoryGender) return null;
  const rejection = genderRejection(categoryGender, playerGender(player), otherGender);
  return rejection
    ? { rejection, text: genderRejectionNotice(rejection, categoryGender, player.name, { goal }) }
    : null;
}
