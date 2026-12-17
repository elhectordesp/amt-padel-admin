/**
 * Qué ofrece la fila de una inscripción en A (R3 E2, contrato §E2), sin
 * pantalla: **una acción principal por fila** según su estado y el resto en
 * «⋯». Junta los dos permisos (gestionar la inscripción: `tournaments: write`;
 * cobrar: `cash` o `tournaments` en escritura, `registrationPaymentActions`) para
 * que la fila y su prueba por rol compartan una sola regla.
 *
 * - **Principal:** «Cobrar a {nombre}» (o «Cobrar pareja») si hay algo por cobrar y
 *   no es gratuita; si no, «Confirmar» cuando está «Por confirmar» y ya no
 *   queda nada por cobrar (o es gratuita); si no, nada.
 * - **Cancelada:** «Reactivar…» (quien gestiona), «Disponibilidad», lo que
 *   añada quien monta la tabla y «Corregir cobro de {nombre}» si alguien pagó
 *   (quien puede cobrar): no se cobra, pero sí se corrige o se quita el cobro
 *   devuelto, que es lo que deja borrar el torneo o la categoría
 *   (`registrationPaymentActions`).
 * - **Recepción y Resultados** no gestionan: no se pintan Confirmar, Mover a
 *   espera, Cambiar pareja ni categoría ni Cancelar. Recepción cobra y corrige
 *   el cobro; Resultados solo mira.
 * - **Bloqueada** (`locked`: una rueda que ya empezó, terminó o se canceló): las
 *   inscripciones ya no cambian, así que nada de lo que gestiona se ofrece a
 *   nadie (el back respondería 409 `RUEDA_ALREADY_STARTED`); cobrar y corregir
 *   el cobro siguen igual: los cobros se pueden hacer siempre.
 */
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import { isFreeRegistration } from "@/lib/utils/registration-amounts";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { registrationPaymentActions } from "@/lib/utils/registration-payment";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import type { AdminRegistration, RegistrationStatus } from "@/types";

type Can = (area: ClubArea, level?: AccessLevel) => boolean;

export type RowActionId =
  | "collect"
  | "confirm"
  | "waitlist"
  | "reactivate"
  | "reactivateWaitlist"
  | "partner"
  | "category"
  | "availability"
  | "correct"
  | "cancel";

export interface RowAction {
  id: RowActionId;
  label: string;
  /** Solo en «Corregir cobro»: de quién es el cobro. */
  player?: PaymentPlayer;
}

export interface RowPlan {
  primary: RowAction | null;
  /** El resto, para «⋯»; la destructiva (`cancel`) va la última. */
  menu: RowAction[];
}

export function registrationRowPlan({
  reg,
  status,
  can,
  perPlayer = false,
  locked = false,
  severalCategories,
}: {
  reg: AdminRegistration;
  /** El estado de la pareja (`PairRegistration.status`). */
  status: RegistrationStatus;
  can: Can;
  /** Una rueda: se cobra por jugador y no se cambia el compañero desde aquí. */
  perPlayer?: boolean;
  /** Las inscripciones ya no cambian (solo se cobra): una rueda empezada, terminada o cancelada. */
  locked?: boolean;
  /** Hay otra categoría a la que moverla. */
  severalCategories: boolean;
}): RowPlan {
  const manage = canManageRegistrations(can) && !locked;
  const pay = registrationPaymentActions(reg, can);
  const players = pairPlayers(reg);
  const unpaid = players.filter((p) => !p.payment.paid);
  const free = isFreeRegistration(reg);
  const cancelled = status === "CANCELLED";

  const collect: RowAction | null = pay.collect
    ? { id: "collect", label: unpaid.length === 1 ? `Cobrar a ${unpaid[0].name.trim()}` : "Cobrar pareja" }
    : null;
  const confirm: RowAction | null =
    manage && (status === "PENDING" || status === "WAITLIST") ? { id: "confirm", label: "Confirmar" } : null;

  let primary: RowAction | null = null;
  if (collect && !free) primary = collect;
  else if (confirm && status === "PENDING" && (unpaid.length === 0 || free)) primary = confirm;

  const menu: RowAction[] = [];
  if (collect && primary !== collect) menu.push(collect);
  if (confirm && primary !== confirm) menu.push(confirm);
  if (manage && !cancelled && status !== "WAITLIST") menu.push({ id: "waitlist", label: "Mover a espera" });
  if (manage && cancelled) {
    menu.push({ id: "reactivate", label: "Reactivar como confirmada" });
    menu.push({ id: "reactivateWaitlist", label: "Reactivar en espera" });
  }
  if (manage && !cancelled && !perPlayer) menu.push({ id: "partner", label: reg.partnerId ? "Cambiar pareja" : "Poner pareja" });
  if (manage && !cancelled && severalCategories) menu.push({ id: "category", label: "Cambiar categoría" });
  if (!perPlayer) menu.push({ id: "availability", label: "Disponibilidad" });
  if (pay.correct) {
    for (const p of players) {
      if (p.payment.paid) menu.push({ id: "correct", label: `Corregir cobro de ${p.name.trim()}`, player: p.player });
    }
  }
  if (manage && !cancelled) menu.push({ id: "cancel", label: "Cancelar inscripción" });

  return { primary, menu };
}
