// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PartsTotals } from "@/components/admin/reservas-a/parts-totals";
import type { BookingPartsView } from "@/lib/services/booking-parts";

type Totals = BookingPartsView["totals"];

const TOTALS: Totals = {
  partsCents: 1800,
  discountCents: 200,
  collectedCents: 500,
  pendingCents: 1000,
  debtCents: 200,
  invitedCents: 100,
  adjustmentCents: -200,
};

function renderTotals(totals: Partial<Totals> = {}, priceCents = 2000) {
  render(<PartsTotals view={{ priceCents, totals: { ...TOTALS, ...totals } }} />);
  return screen.getByLabelText("Totales de la reserva");
}

const equation = () => screen.getByText(/^Precio .* = total a cobrar/);

describe("Totales de las partes de la ficha A", () => {
  it("enseña las siete cifras y cuadra: precio = total a cobrar + invitaciones + otros precios", () => {
    const totals = renderTotals();
    expect(within(totals).getByText("Precio de la pista").nextSibling).toHaveTextContent("20,00 €");
    expect(within(totals).getByText("Invitaciones").nextSibling).toHaveTextContent("1,00 €");
    expect(within(totals).getByText("Otros precios").nextSibling).toHaveTextContent("−2,00 €");
    expect(within(totals).getByText("Total a cobrar").nextSibling).toHaveTextContent("17,00 €");
    expect(within(totals).getByText("Cobrado").nextSibling).toHaveTextContent("5,00 €");
    expect(within(totals).getByText("A deber").nextSibling).toHaveTextContent("2,00 €");
    expect(within(totals).getByText("Por cobrar").nextSibling).toHaveTextContent("10,00 €");
    // 20,00 = 17,00 a cobrar + 1,00 invitaciones + 2,00 de otros precios
    expect(equation()).toHaveTextContent("Precio 20,00 € = total a cobrar 17,00 € + invitaciones 1,00 € + otros precios 2,00 €");
  });

  it("un precio por encima (otros precios positivo) se resta en la ecuación y se ve con «+»", () => {
    const totals = renderTotals({ partsCents: 2200, invitedCents: 0, adjustmentCents: 200 }, 2000);
    expect(within(totals).getByText("Otros precios").nextSibling).toHaveTextContent("+2,00 €");
    expect(within(totals).getByText("Total a cobrar").nextSibling).toHaveTextContent("22,00 €");
    // 20,00 = 22,00 + 0,00 − 2,00
    expect(equation()).toHaveTextContent("Precio 20,00 € = total a cobrar 22,00 € + invitaciones 0,00 € − otros precios 2,00 €");
  });

  it("sin ajustes ni invitaciones, «Otros precios» queda en 0,00 € sin signo", () => {
    const totals = renderTotals({ partsCents: 2000, invitedCents: 0, adjustmentCents: 0, collectedCents: 0, pendingCents: 2000, debtCents: 0 });
    expect(within(totals).getByText("Otros precios").nextSibling).toHaveTextContent(/^0,00 €$/);
    expect(within(totals).getByText("Total a cobrar").nextSibling).toHaveTextContent("20,00 €");
    expect(equation()).toHaveTextContent("Precio 20,00 € = total a cobrar 20,00 € + invitaciones 0,00 € + otros precios 0,00 €");
  });
});
