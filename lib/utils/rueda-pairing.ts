/**
 * Las inscripciones de una rueda, repartidas como las lleva la ficha (parejas,
 * sueltos y lista de espera), y la propuesta de parejas al azar para juntar a
 * los sueltos. La que junta de verdad es el back (`pairs/join`: todas o
 * ninguna); aquí solo se propone y se retoca.
 */

import { compareWaitlist } from "@/lib/utils/registration-pairs";
import type { AdminRegistration, Gender, RuedaView } from "@/types";

/** Si la inscripción ocupa plaza: pendiente o confirmada (la espera y la cancelada, no). */
export function isLiveRegistration(reg: Pick<AdminRegistration, "status">): boolean {
  return reg.status === "PENDING" || reg.status === "CONFIRMED";
}

/** Las parejas: inscripciones vivas con compañero, en el orden en que llegan. */
export function pairedRegistrations(regs: readonly AdminRegistration[]): AdminRegistration[] {
  return regs.filter((r) => isLiveRegistration(r) && !!r.partnerId);
}

/** Los sueltos que se pueden juntar: inscripciones vivas sin compañero (la espera no se junta). */
export function soloRegistrations(regs: readonly AdminRegistration[]): AdminRegistration[] {
  return regs.filter((r) => isLiveRegistration(r) && !r.partnerId);
}

/** La lista de espera, en el orden en que sube (el mismo que usa el back). */
export function waitlistRegistrations(regs: readonly AdminRegistration[]): AdminRegistration[] {
  return regs.filter((r) => r.status === "WAITLIST").sort(compareWaitlist);
}

// ── Juntar ───────────────────────────────────────────────────────────────────

/**
 * Cuántas de las parejas recién juntadas han quedado pendientes. El back
 * confirma la pareja solo si lo estaban los dos (y, si la rueda exige el pago
 * para confirmar, si ya pagaron): se lee de la vista que devuelve «juntar», no
 * se adivina. De cada pareja sobrevive una de sus dos inscripciones.
 */
export function pendingJoined(view: Pick<RuedaView, "pairs">, joined: readonly (readonly [string, string])[]): number {
  return joined.filter(([a, b]) =>
    view.pairs.some((p) => !p.solo && p.status === "PENDING" && (p.registrationId === a || p.registrationId === b)),
  ).length;
}

/** El aviso de «juntar»: lo que se formó y, si alguna pareja quedó pendiente, por qué. */
export function joinedMessage(total: number, pending: number): string {
  const formed = total === 1 ? "Pareja formada" : `${total} parejas formadas`;
  if (pending === 0) return formed;
  const why = "Una pareja se confirma sola solo si los dos estaban confirmados (y cobrados, si la rueda exige el pago).";
  if (pending === total) return `${formed}, pero ${total === 1 ? "queda pendiente" : "quedan pendientes"}. ${why}`;
  return `${formed}; ${pending} ${pending === 1 ? "queda pendiente" : "quedan pendientes"}. ${why}`;
}

// ── Emparejar al azar ────────────────────────────────────────────────────────

/** Un suelto para la propuesta: su inscripción y su género (para la mixta). */
export interface PairingCandidate {
  id:      string;
  gender?: Gender | null;
}

/**
 * Lo que se propone: las parejas (dos inscripciones cada una) y los que se
 * quedan sin pareja (uno si son impares; más en la mixta si sobran de un
 * género o no tienen el suyo en la ficha).
 */
export interface PairingProposal {
  pairs: [string, string][];
  left:  string[];
}

/** Baraja una copia (Fisher-Yates); `random` da un número de 0 a 1 (sin incluir el 1). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Propone las parejas barajando a los sueltos. En la mixta (`mixed`) cada pareja
 * es un jugador y una jugadora —el back rechaza otra—: los que sobran de un
 * género, o no tienen el suyo en la ficha, se quedan sin pareja y el
 * trabajador decide qué hacer con ellos.
 */
export function proposeRandomPairs(
  candidates: readonly PairingCandidate[],
  { mixed = false, random = Math.random }: { mixed?: boolean; random?: () => number } = {},
): PairingProposal {
  if (!mixed) {
    const ids = shuffled(candidates.map((c) => c.id), random);
    const pairs: [string, string][] = [];
    for (let i = 0; i + 1 < ids.length; i += 2) pairs.push([ids[i], ids[i + 1]]);
    return { pairs, left: ids.length % 2 === 1 ? [ids[ids.length - 1]] : [] };
  }
  const men = shuffled(candidates.filter((c) => c.gender === "M").map((c) => c.id), random);
  const women = shuffled(candidates.filter((c) => c.gender === "F").map((c) => c.id), random);
  const unknown = candidates.filter((c) => c.gender !== "M" && c.gender !== "F").map((c) => c.id);
  const together = Math.min(men.length, women.length);
  return {
    pairs: Array.from({ length: together }, (_, i): [string, string] => [men[i], women[i]]),
    left:  [...men.slice(together), ...women.slice(together), ...unknown],
  };
}

/** Dónde está cada jugador de la propuesta: una pareja (y su lado) o los que se quedan sin ella. */
export type ProposalSlot = { kind: "pair"; pair: number; side: 0 | 1 } | { kind: "left"; index: number };

const slotValue = (p: PairingProposal, slot: ProposalSlot): string =>
  slot.kind === "pair" ? p.pairs[slot.pair][slot.side] : p.left[slot.index];

/** Dónde está esa inscripción en la propuesta; null si no está. */
export function findInProposal(proposal: PairingProposal, id: string): ProposalSlot | null {
  for (let pair = 0; pair < proposal.pairs.length; pair++) {
    for (const side of [0, 1] as const) {
      if (proposal.pairs[pair][side] === id) return { kind: "pair", pair, side };
    }
  }
  const index = proposal.left.indexOf(id);
  return index >= 0 ? { kind: "left", index } : null;
}

/**
 * Pone a `id` en el sitio `slot` y al que estaba ahí, donde estaba `id`: así
 * el trabajador retoca la propuesta sin que nadie se pierda ni se repita.
 * Igual si `id` ya está ahí o no está en la propuesta.
 */
export function swapInProposal(proposal: PairingProposal, slot: ProposalSlot, id: string): PairingProposal {
  const from = findInProposal(proposal, id);
  if (!from) return proposal;
  const current = slotValue(proposal, slot);
  if (current === id) return proposal;
  const pairs = proposal.pairs.map(([a, b]): [string, string] => [a, b]);
  const left = [...proposal.left];
  const put = (target: ProposalSlot, value: string) => {
    if (target.kind === "pair") pairs[target.pair][target.side] = value;
    else left[target.index] = value;
  };
  put(slot, id);
  put(from, current);
  return { pairs, left };
}
