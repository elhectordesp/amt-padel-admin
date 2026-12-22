/**
 * «A quién y cuánto» (spec §4.18, punto 2): lista con nombre, una casilla por
 * pagador si hay varios y el importe editable con su nombre.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PayerLines, type Payer } from "@/components/admin/payment/payer-lines";

describe("PayerLines", () => {
  const PAYERS: Payer[] = [
    { id: "p1", name: "Pedro García", amountCents: 1000 },
    { id: "p2", name: "Sergio Mora", amountCents: 1250 },
  ];
  const base = {
    payers: PAYERS,
    isIncluded: (id: string) => id === "p1",
    onIncludedChange: () => {},
    amountText: (id: string) => (id === "p1" ? "10,00" : "12,50"),
    onAmountChange: () => {},
    amountInputId: (id: string) => `importe-${id}`,
  };

  it("es una lista con nombre; con varios, una casilla por pagador", async () => {
    const onIncludedChange = vi.fn();
    render(<PayerLines {...base} editable={false} onIncludedChange={onIncludedChange} />);
    const list = screen.getByRole("list", { name: "A quién se cobra" });
    expect(list).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Pedro García" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "Sergio Mora" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("12,50 €")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Sergio Mora" }));
    expect(onIncludedChange).toHaveBeenCalledWith("p2", true);
  });

  it("editable: un importe por pagador con su nombre; el del desmarcado, apagado", async () => {
    const onAmountChange = vi.fn();
    render(<PayerLines {...base} editable onAmountChange={onAmountChange} amountErrors={{ p1: "Escribe un importe válido" }} />);
    const pedro = screen.getByRole("textbox", { name: "Importe de Pedro García" });
    expect(pedro).toHaveValue("10,00");
    expect(pedro).toHaveAttribute("aria-invalid", "true");
    expect(pedro).toHaveAccessibleDescription("Escribe un importe válido");
    expect(screen.getByRole("textbox", { name: "Importe de Sergio Mora" })).toBeDisabled();
    await userEvent.type(pedro, "5");
    expect(onAmountChange).toHaveBeenLastCalledWith("p1", "10,005");
  });

  it("un solo pagador no lleva casilla, salvo que se pida", () => {
    const { rerender } = render(<PayerLines {...base} payers={[PAYERS[0]]} editable={false} />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    rerender(<PayerLines {...base} payers={[{ ...PAYERS[0], selectable: true }]} editable={false} />);
    expect(screen.getByRole("checkbox", { name: "Pedro García" })).toBeInTheDocument();
  });
});
