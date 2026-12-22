/**
 * Ventana de cobro (spec §4.18): `Modal` con el título y el concepto, el pie con
 * «Cancelar» y «Cobrar 20,00 €»; ocupada mientras cobra (ni Escape ni
 * «Cancelar» la cierran); al terminar se cierra y da el aviso a `onPaid`; al
 * volver a abrirla empieza de cero.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { PaymentFormOptions, PaymentResult } from "@/components/admin/payment/use-payment-form";

function Harness({ onSubmit, onPaid = vi.fn() }: { onSubmit: PaymentFormOptions["onSubmit"]; onPaid?: PaymentFormOptions["onPaid"] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Cobrar la reserva</button>
      <PaymentDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cobrar reserva"
        concept="Pista 2 · jue 3 dic, 10:00–11:30"
        payers={[
          { id: "p1", name: "Pedro García", amountCents: 1000 },
          { id: "p2", name: "Sergio Mora", amountCents: 1000 },
        ]}
        methods={["CASH", "CARD", "BIZUM"]}
        subject="Reserva de Pedro García"
        onSubmit={onSubmit}
        onPaid={onPaid}
      />
    </>
  );
}

async function openDialog(props: Parameters<typeof Harness>[0]) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  await user.click(screen.getByRole("button", { name: "Cobrar la reserva" }));
  const dialog = await screen.findByRole("dialog", { name: "Cobrar reserva" });
  return { user, dialog };
}

describe("PaymentDialog", () => {
  it("lleva el título, el concepto y el pie con «Cancelar» y «Cobrar 20,00 €»", async () => {
    const { dialog } = await openDialog({ onSubmit: vi.fn(async () => ({})) });
    expect(dialog).toHaveAccessibleDescription("Pista 2 · jue 3 dic, 10:00–11:30");
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cobrar 20,00 €" })).toBeEnabled();
  });

  it("el pie cobra lo elegido, se cierra y da el aviso", async () => {
    const onSubmit = vi.fn<PaymentFormOptions["onSubmit"]>(async () => ({}));
    const onPaid = vi.fn();
    const { user } = await openDialog({ onSubmit, onPaid });
    await user.click(screen.getByRole("checkbox", { name: "Sergio Mora" }));
    await user.click(screen.getByRole("radio", { name: "Tarjeta" }));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cobrar 10,00 €" }));
    expect(onSubmit).toHaveBeenCalledWith({
      method: "CARD",
      lines: [{ payerId: "p1", amountCents: 1000, edited: false }],
      totalCents: 1000,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onPaid).toHaveBeenCalledWith({ message: "Cobrado: 10,00 € con tarjeta · Reserva de Pedro García", undo: undefined });
  });

  it("mientras cobra no se cierra: ni Escape ni «Cancelar»", async () => {
    let resolve!: (r: PaymentResult) => void;
    const onSubmit = vi.fn(() => new Promise<PaymentResult>((res) => (resolve = res)));
    const { user } = await openDialog({ onSubmit });
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cobrando…" })).toHaveAttribute("aria-busy", "true");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Cobrar reserva" })).toBeInTheDocument();
    resolve({});
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("al volver a abrirla empieza de cero", async () => {
    const { user } = await openDialog({ onSubmit: vi.fn(async () => ({})) });
    await user.click(screen.getByRole("checkbox", { name: "Sergio Mora" }));
    await user.click(screen.getByRole("radio", { name: "Bizum" }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Cobrar la reserva" }));
    await screen.findByRole("dialog", { name: "Cobrar reserva" });
    expect(screen.getByRole("checkbox", { name: "Sergio Mora" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Bizum" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Cobrar 20,00 €" })).toBeInTheDocument();
  });
});
