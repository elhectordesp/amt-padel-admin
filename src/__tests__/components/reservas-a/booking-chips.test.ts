/**
 * Los chips de una reserva en A (spec §5.3): una sola fuente para la hoja del
 * calendario, la ficha y la lista. Antes de unirlos, el calendario y la ficha
 * decían cosas distintas de la misma reserva con partes: «Cobrada en parte» sin
 * nada cobrado, «Cobrada» con una deuda sin su importe, o un importe que podía no
 * ser el que falta.
 */
import { describe, it, expect } from "vitest";
import { FIXED_CHIP, bookingPaymentChip, bookingStatusChip } from "@/components/admin/reservas-a/booking-chips";
import type { BookingPartsSummary } from "@/types/bookings";

type ChipInput = Parameters<typeof bookingPaymentChip>[0];

const whole = (patch: Partial<ChipInput> = {}): ChipInput => ({
  status: "CONFIRMED", paymentMethod: "PENDING", priceCents: 2000, partsSummary: null, ...patch,
});
const withParts = (summary: Partial<BookingPartsSummary>): ChipInput =>
  whole({ partsSummary: { count: 4, paid: 0, pending: 0, debt: 0, invited: 0, ...summary } });

describe("bookingPaymentChip · reserva entera", () => {
  it.each<[string, ChipInput, ReturnType<typeof bookingPaymentChip>]>([
    ["sin cobrar, con su importe", whole(), { tone: "warning", label: "Sin cobrar · 20,00 €" }],
    ["cobrada", whole({ paymentMethod: "CASH" }), { tone: "success", label: "Cobrada" }],
    ["con bono", whole({ paymentMethod: "VOUCHER" }), { tone: "success", label: "Con bono" }],
    ["sin nada que cobrar (precio 0): sin chip", whole({ priceCents: 0 }), null],
    ["cancelada: sin chip", whole({ status: "CANCELLED" }), null],
    ["sin datos de cobro (borrados a los 6 años): sin chip", whole({ paymentMethod: null }), null],
  ])("%s", (_name, input, chip) => {
    expect(bookingPaymentChip(input)).toEqual(chip);
  });
});

describe("bookingPaymentChip · con partes", () => {
  it.each<[string, ChipInput, ReturnType<typeof bookingPaymentChip>]>([
    // Cada parte puede tener otro precio: lo que falta solo lo sabe su hoja
    ["ninguna cobrada: «Sin cobrar», sin un importe que puede no ser el que falta", withParts({ pending: 4 }), { tone: "warning", label: "Sin cobrar" }],
    ["alguna cobrada y alguna sin cobrar", withParts({ paid: 1, pending: 3 }), { tone: "warning", label: "Cobrada en parte" }],
    // Con una a deber y ninguna cobrada no está «cobrada en parte»
    ["una a deber y las demás sin cobrar: «Sin cobrar»", withParts({ debt: 1, pending: 3 }), { tone: "warning", label: "Sin cobrar" }],
    ["sin ninguna pendiente y con una a deber: lo que se debe", withParts({ paid: 3, debt: 1, debtCents: 550 }), { tone: "warning", label: "A deber · 5,50 €" }],
    // Un back anterior no manda el importe de la deuda: «A deber» a secas, nunca «Cobrada»
    ["a deber sin su importe", withParts({ paid: 3, debt: 1 }), { tone: "warning", label: "A deber" }],
    ["todas cobradas o invitadas", withParts({ paid: 3, invited: 1 }), { tone: "success", label: "Cobrada" }],
  ])("%s", (_name, input, chip) => {
    expect(bookingPaymentChip(input)).toEqual(chip);
  });
});

describe("bookingStatusChip y FIXED_CHIP", () => {
  it("confirmada es lo normal: sin chip", () => {
    expect(bookingStatusChip({ status: "CONFIRMED" })).toBeNull();
  });

  it.each([
    ["PENDING_INVITES", "warning", "Esperando invitaciones"],
    ["IN_PROGRESS", "info", "En curso"],
    ["COMPLETED", "neutral", "Completada"],
    ["WITHOUT_RESULT", "neutral", "Sin resultado"],
    ["CANCELLED", "neutral", "Cancelada"],
  ] as const)("%s (%s): «%s»", (status, tone, label) => {
    expect(bookingStatusChip({ status })).toEqual({ tone, label });
  });

  it("una fija lleva «Fija»", () => {
    expect(FIXED_CHIP).toEqual({ tone: "neutral", label: "Fija" });
  });
});
