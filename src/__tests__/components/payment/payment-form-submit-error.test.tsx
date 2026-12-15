/**
 * La ventana de cobro deja que quien la abre atienda un error suyo
 * (`onSubmitError`, el mismo contrato que `CollectModal`): un 409 de la guarda
 * del dinero que ya ha recargado y avisado, o el cobro en una inscripción
 * anulada, que abre otro diálogo. Atendido (`true`), la ventana no pinta el
 * error ni se cierra sola; sin atender, enseña el mensaje como siempre.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import { PaymentForm } from "@/components/admin/payment/payment-form";
import type { PaymentFormOptions } from "@/components/admin/payment/use-payment-form";
import { ApiError } from "@/lib/api";

const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa las deudas", 409, "PAYMENT_CHANGED");
const BASE = {
  payers: [{ id: "d1", name: "Ana López", amountCents: 600 }],
  methods: ["CASH", "CARD"] as PaymentFormOptions["methods"],
  subject: "Deuda de Ana López",
};

function Harness({ options }: { options: Partial<PaymentFormOptions> & Pick<PaymentFormOptions, "onSubmit"> }) {
  const [open, setOpen] = useState(true);
  return (
    <PaymentDialog open={open} onClose={() => setOpen(false)} title="Cobrar deuda" {...BASE} {...options} />
  );
}

describe("PaymentForm · onSubmitError", () => {
  it("atendido (true): no pinta el error, recibe el error y lo que se intentó cobrar, y no da el aviso de cobrado", async () => {
    const onSubmit = vi.fn<PaymentFormOptions["onSubmit"]>(() => Promise.reject(CHANGED));
    const onSubmitError = vi.fn<NonNullable<PaymentFormOptions["onSubmitError"]>>(() => true);
    const onPaid = vi.fn();
    const user = userEvent.setup();
    render(<PaymentForm {...BASE} onSubmit={onSubmit} onSubmitError={onSubmitError} onPaid={onPaid} />);

    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(onSubmitError).toHaveBeenCalledTimes(1));
    expect(onSubmitError).toHaveBeenCalledWith(CHANGED, {
      method: "CASH",
      lines: [{ payerId: "d1", amountCents: 600, edited: false }],
      totalCents: 600,
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onPaid).not.toHaveBeenCalled();
    // La ventana vuelve a estar libre: no se queda cobrando
    expect(screen.getByRole("radio", { name: "Efectivo" })).toBeEnabled();
  });

  it("sin atender (false): enseña el mensaje del error, como sin manejador", async () => {
    const onSubmitError = vi.fn(() => false);
    const user = userEvent.setup();
    render(<PaymentForm {...BASE} onSubmit={() => Promise.reject(CHANGED)} onSubmitError={onSubmitError} />);

    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CHANGED.message);
    expect(onSubmitError).toHaveBeenCalledTimes(1);
  });

  it("sin manejador: enseña el mensaje del error", async () => {
    const user = userEvent.setup();
    render(<PaymentForm {...BASE} onSubmit={() => Promise.reject(CHANGED)} />);
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(CHANGED.message);
  });

  it("un error que no es un Error: el manejador recibe uno y, sin atender, sale el texto genérico", async () => {
    const onSubmitError = vi.fn(() => false);
    const user = userEvent.setup();
    render(<PaymentForm {...BASE} onSubmit={() => Promise.reject("sin red")} onSubmitError={onSubmitError} />);
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se ha podido cobrar");
    expect(onSubmitError.mock.calls[0]).toEqual([expect.any(Error), expect.anything()]);
  });

  it("en la ventana (PaymentDialog), atendido: no pinta el error y es quien la abrió quien decide cerrarla", async () => {
    const onClose = vi.fn();
    const onSubmitError = vi.fn(() => true);
    const user = userEvent.setup();
    render(
      <PaymentDialog
        open
        onClose={onClose}
        title="Cobrar deuda"
        {...BASE}
        onSubmit={() => Promise.reject(CHANGED)}
        onSubmitError={onSubmitError}
      />,
    );
    await user.click(screen.getByRole("radio", { name: "Tarjeta" }));
    await waitFor(() => expect(onSubmitError).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("en la ventana, un cobro bien hecho no llama al manejador de errores", async () => {
    const onSubmitError = vi.fn(() => true);
    const user = userEvent.setup();
    render(<Harness options={{ onSubmit: vi.fn(async () => ({})), onSubmitError }} />);
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onSubmitError).not.toHaveBeenCalled();
  });
});
