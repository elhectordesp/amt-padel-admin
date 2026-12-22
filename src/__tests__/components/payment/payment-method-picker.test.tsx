/**
 * Método de cobro (spec §4.18): los métodos que admite el contexto, en
 * tarjetas de 56 px o en la variante compacta de la fila de una parte.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaymentMethodPicker } from "@/components/admin/payment/payment-method-picker";

describe("PaymentMethodPicker", () => {
  it("pinta los métodos del contexto, en su orden y con sus nombres", () => {
    render(<PaymentMethodPicker methods={["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER", "DEBT", "VOUCHER"]} value={null} onValueChange={() => {}} />);
    expect(screen.getByRole("radiogroup", { name: "¿Cómo paga?" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "Efectivo",
      "Tarjeta",
      "Bizum",
      "Transferencia",
      "Otro",
      "Queda a deber",
      "Bono",
    ]);
  });

  it("la variante compacta de la fila de una parte: del alto de un control y con su nombre", async () => {
    const onActivate = vi.fn();
    render(
      <PaymentMethodPicker
        methods={["CASH", "CARD", "BIZUM"]}
        size="sm"
        label="Cobrar la parte de Pedro García"
        labelHidden
        value={null}
        onValueChange={() => {}}
        onActivate={onActivate}
      />,
    );
    expect(screen.getByRole("radiogroup", { name: "Cobrar la parte de Pedro García" })).toBeInTheDocument();
    expect(screen.getByText("Cobrar la parte de Pedro García")).toHaveClass("sr-only");
    const cash = screen.getByRole("radio", { name: "Efectivo" });
    expect(cash).toHaveClass("h-(--control-h)");
    await userEvent.click(cash);
    expect(onActivate).toHaveBeenCalledWith("CASH");
  });
});
