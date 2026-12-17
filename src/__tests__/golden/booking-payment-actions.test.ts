/**
 * Dorados de permisos de cobro, columna de la lógica común (R2a, E1): las
 * mismas filas que hizo la ficha del tema actual (`tema-actual.test.tsx`, ya borrado), contra
 * `bookingPaymentActions` y `partPaymentActions` con los permisos de verdad de
 * cada rol (`club-permissions.ts`). Lo que pinta cada tema sale de aquí.
 */
import { describe, it, expect } from "vitest";
import { canAccess, type AccessLevel, type ClubArea } from "@/lib/club-permissions";
import { bookingPaymentActions, partPaymentActions } from "@/lib/utils/booking-payment";
import {
  NOW, PART_PERMISSION_ROWS, PERMISSION_ROWS, bookingFor, partsViewFor,
  type GoldenContext, type PartOffer, type PaymentOffer,
} from "./booking-money-rows";

const canOf = (c: GoldenContext) => (area: ClubArea, level: AccessLevel = "read") => canAccess([c.role], area, level);
const label = (c: GoldenContext) =>
  `${c.role} · ${c.accounts ? "con" : "sin"} Cuentas · ${c.booking}${c.parts === "none" ? "" : ` · partes ${c.parts}`}`;
const ORDER: PaymentOffer[] = ["sheet", "collect", "voucher", "removeVoucher", "undo", "undoLocked"];

describe("bookingPaymentActions: lo que ofrece la ficha para cobrar", () => {
  it.each(PERMISSION_ROWS.map((row) => [label(row.context), row] as const))("%s", (_name, row) => {
    const actions = bookingPaymentActions(bookingFor(row.context), canOf(row.context), {
      accountsOn: row.context.accounts, timeZone: "Europe/Madrid", now: new Date(NOW),
    });
    expect(ORDER.filter((offer) => actions[offer])).toEqual(row.offers);
  });

  it("una cancelada no ofrece nada, ni con Cuentas", () => {
    const booking = { ...bookingFor(PERMISSION_ROWS[0].context), status: "CANCELLED" as const };
    const actions = bookingPaymentActions(booking, () => true, { accountsOn: true, timeZone: "Europe/Madrid", now: new Date(NOW) });
    expect(ORDER.filter((offer) => actions[offer])).toEqual([]);
  });
});

describe("partPaymentActions: devolver o deshacer una parte cobrada", () => {
  it.each(PART_PERMISSION_ROWS.map((row) => [label(row.context), row] as const))("%s", (_name, row) => {
    const part = partsViewFor(row.context).parts[0];
    const actions = partPaymentActions(part, canOf(row.context), { timeZone: "Europe/Madrid", now: new Date(NOW) });
    const offers: PartOffer[] = (["refund", "undo"] as const).filter((offer) => actions[offer]);
    expect(offers).toEqual(row.offers);
  });

  it("sin la zona del club aún, solo quien lleva las cuentas (como el cobro de otro día)", () => {
    const part = partsViewFor(PART_PERMISSION_ROWS[2].context).parts[0];
    expect(partPaymentActions(part, (area) => area !== "accounts", { timeZone: null, now: new Date(NOW) }))
      .toEqual({ refund: false, undo: false });
    expect(partPaymentActions(part, () => true, { timeZone: null, now: new Date(NOW) }))
      .toEqual({ refund: true, undo: true });
  });
});
