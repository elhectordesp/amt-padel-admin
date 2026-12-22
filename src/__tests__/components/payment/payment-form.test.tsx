/**
 * Ventana de cobro en línea (spec §4.18 y contrato de R2a, E2-4): el camino
 * rápido con cada método (la tarjeta cobra al pulsarla), Bizum con y sin
 * Cuentas, lo que pide «Cobrar» (otro importe, un pagador desmarcado, «Queda a
 * deber», «Bono»), el pie siempre activo («Elige cómo paga» y el foco al
 * grupo), el doble toque = 1 llamada, todo apagado mientras cobra, el total
 * que se anuncia, el error del back y lo que recibe `onPaid` (el «Deshacer»
 * solo si el cobro lo devuelve).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaymentForm } from "@/components/admin/payment/payment-form";
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { paymentDoneMessage, type PaymentFormOptions, type PaymentResult } from "@/components/admin/payment/use-payment-form";
import type { ClubPartner } from "@/lib/services/accounts";

const BOOKING_METHODS: PaymentMethod[] = ["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER", "VOUCHER"];
const HOLDER: Payer[] = [{ id: "b1", name: "Carlos Fernández", amountCents: 2000 }];
const PARTS: Payer[] = [
  { id: "p1", name: "Pedro García", amountCents: 1000 },
  { id: "p2", name: "Sergio Mora", amountCents: 1000 },
];
const PARTNERS: ClubPartner[] = [
  { id: "s1", name: "Miguel", active: true },
  { id: "s2", name: "Moisés", active: true },
  { id: "s3", name: "Beatriz (de baja)", active: false },
];

function setup({ onSubmit: submitImpl, ...props }: Partial<PaymentFormOptions> = {}) {
  // Siempre un mock propio que envuelve el cobro del test: cuenta las llamadas de verdad
  const onSubmit = vi.fn<PaymentFormOptions["onSubmit"]>(submitImpl ?? (async () => ({})));
  const onPaid = vi.fn();
  const user = userEvent.setup();
  render(
    <PaymentForm
      payers={HOLDER}
      methods={BOOKING_METHODS}
      subject="Reserva de Carlos Fernández"
      onPaid={onPaid}
      {...props}
      onSubmit={onSubmit}
    />,
  );
  return { user, onSubmit, onPaid };
}

/** Una promesa que el test resuelve cuando quiere: el cobro sigue «en marcha» mientras tanto. */
function pending() {
  let resolve!: (r: PaymentResult) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<PaymentResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const method = (name: string) => screen.getByRole("radio", { name });

describe("PaymentForm · camino rápido", () => {
  it.each([
    ["Efectivo", "CASH", "Cobrado: 20,00 € en efectivo · Reserva de Carlos Fernández"],
    ["Tarjeta", "CARD", "Cobrado: 20,00 € con tarjeta · Reserva de Carlos Fernández"],
    ["Transferencia", "TRANSFER", "Cobrado: 20,00 € por transferencia · Reserva de Carlos Fernández"],
    ["Otro", "OTHER", "Cobrado: 20,00 € con otro método · Reserva de Carlos Fernández"],
  ])("tocar «%s» cobra al momento el importe entero", async (label, code, message) => {
    const { user, onSubmit, onPaid } = setup();
    await user.click(method(label));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      method: code,
      lines: [{ payerId: "b1", amountCents: 2000, edited: false }],
      totalCents: 2000,
    });
    await waitFor(() => expect(onPaid).toHaveBeenCalledWith({ message, undo: undefined }));
  });

  it("todas las partes pendientes de una vez también es camino rápido", async () => {
    const { user, onSubmit } = setup({ payers: PARTS });
    await user.click(method("Efectivo"));
    expect(onSubmit).toHaveBeenCalledWith({
      method: "CASH",
      lines: [
        { payerId: "p1", amountCents: 1000, edited: false },
        { payerId: "p2", amountCents: 1000, edited: false },
      ],
      totalCents: 2000,
    });
  });

  it("lo dice antes de tocar: «Al tocar el método se cobra.»", () => {
    setup();
    expect(screen.getByRole("radiogroup", { name: "¿Cómo paga?" })).toHaveAccessibleDescription("Al tocar el método se cobra.");
  });

  it("Bizum sin Cuentas no pregunta el receptor: cobra al tocarlo", async () => {
    const { user, onSubmit, onPaid } = setup();
    await user.click(method("Bizum"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "BIZUM" }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("receiverId");
    await waitFor(() =>
      expect(onPaid).toHaveBeenCalledWith({ message: "Cobrado: 20,00 € por Bizum · Reserva de Carlos Fernández", undo: undefined }),
    );
  });

  it("Bizum con Cuentas: tocarlo pregunta a qué móvil llegó (solo socios activos), y elegirlo cobra", async () => {
    const { user, onSubmit, onPaid } = setup({ bizumPartners: PARTNERS });
    await user.click(method("Bizum"));
    expect(onSubmit).not.toHaveBeenCalled();
    const receivers = screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(within(receivers).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Móvil del club", "Miguel", "Moisés"]);
    await user.click(within(receivers).getByRole("radio", { name: "Miguel" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "BIZUM", receiverId: "s1", totalCents: 2000 }));
    await waitFor(() =>
      expect(onPaid).toHaveBeenCalledWith({ message: "Cobrado: 20,00 € por Bizum a Miguel · Reserva de Carlos Fernández", undo: undefined }),
    );
  });

  it("Bizum al móvil del club manda receptor null", async () => {
    const { user, onSubmit, onPaid } = setup({ bizumPartners: PARTNERS });
    await user.click(method("Bizum"));
    await user.click(screen.getByRole("radio", { name: "Móvil del club" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "BIZUM", receiverId: null }));
    await waitFor(() =>
      expect(onPaid).toHaveBeenCalledWith({
        message: "Cobrado: 20,00 € por Bizum al móvil del club · Reserva de Carlos Fernández",
        undo: undefined,
      }),
    );
  });

  it("con las flechas solo se elige: no cobra", async () => {
    const { user, onSubmit } = setup();
    await user.tab();
    expect(method("Efectivo")).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(method("Tarjeta")).toHaveAttribute("aria-checked", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("PaymentForm · lo que pide «Cobrar»", () => {
  it("otro importe: la tarjeta solo elige y el pie cobra el importe escrito", async () => {
    const { user, onSubmit } = setup({ amountsEditable: true });
    const amount = screen.getByRole("textbox", { name: "Importe de Carlos Fernández" });
    expect(amount).toHaveValue("20,00");
    await user.clear(amount);
    await user.type(amount, "15");
    await user.click(method("Efectivo"));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cobrar 15,00 €" }));
    expect(onSubmit).toHaveBeenCalledWith({
      method: "CASH",
      lines: [{ payerId: "b1", amountCents: 1500, edited: true }],
      totalCents: 1500,
    });
  });

  it("el mismo importe escrito a mano sigue siendo camino rápido", async () => {
    const { user, onSubmit } = setup({ amountsEditable: true });
    const amount = screen.getByRole("textbox", { name: "Importe de Carlos Fernández" });
    await user.clear(amount);
    await user.type(amount, "20");
    await user.click(method("Tarjeta"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "CARD", totalCents: 2000 }));
  });

  it("un pagador desmarcado: el total baja, se anuncia y el pie cobra al otro", async () => {
    const { user, onSubmit } = setup({ payers: PARTS });
    const total = screen.getByText("Total a cobrar").closest("p");
    expect(total).toHaveAttribute("aria-live", "polite");
    expect(total).toHaveTextContent("Total a cobrar20,00 €");
    await user.click(screen.getByRole("checkbox", { name: "Sergio Mora" }));
    expect(total).toHaveTextContent("Total a cobrar10,00 €");
    await user.click(method("Efectivo"));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cobrar 10,00 €" }));
    expect(onSubmit).toHaveBeenCalledWith({
      method: "CASH",
      lines: [{ payerId: "p1", amountCents: 1000, edited: false }],
      totalCents: 1000,
    });
  });

  it("«Queda a deber» pide «Apuntar deuda de …» y no cobra al tocarla", async () => {
    const { user, onSubmit, onPaid } = setup({ payers: [PARTS[0]], methods: ["CASH", "CARD", "BIZUM", "DEBT"], subject: "Parte de Pedro García" });
    await user.click(method("Queda a deber"));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Apuntar deuda de 10,00 €" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "DEBT", totalCents: 1000 }));
    await waitFor(() =>
      expect(onPaid).toHaveBeenCalledWith({ message: "Apuntado a deber: 10,00 € · Parte de Pedro García", undo: undefined }),
    );
  });

  it("«Bono» solo sale si hay uno que sirva; con varios, pregunta cuál", async () => {
    const { user, onSubmit } = setup({
      vouchers: [
        { id: "v1", label: "Bono 10 pistas", hint: "Quedan 3" },
        { id: "v2", label: "Bono 5 pistas", hint: "Quedan 1" },
      ],
    });
    await user.click(method("Bono"));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("radiogroup", { name: "¿Qué bono?" })).toHaveAccessibleDescription("Elige el bono");
    await user.click(screen.getByRole("radio", { name: "Bono 5 pistas" }));
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "VOUCHER", voucherId: "v2" }));
  });

  it("sin bonos que sirvan, no se ofrece «Bono»", () => {
    setup();
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
  });

  it("con un solo bono, va elegido", async () => {
    const { user, onSubmit } = setup({ vouchers: [{ id: "v1", label: "Bono 10 pistas" }] });
    await user.click(method("Bono"));
    expect(screen.queryByRole("radiogroup", { name: "¿Qué bono?" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ method: "VOUCHER", voucherId: "v1" }));
  });
});

describe("PaymentForm · el pie siempre está activo", () => {
  it("sin método: «Elige cómo paga» y el foco al grupo", async () => {
    const { user, onSubmit } = setup();
    const submit = screen.getByRole("button", { name: "Cobrar 20,00 €" });
    expect(submit).toBeEnabled();
    await user.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("radiogroup", { name: "¿Cómo paga?" })).toHaveAccessibleDescription(
      "Al tocar el método se cobra. Elige cómo paga",
    );
    expect(method("Efectivo")).toHaveFocus();
    // Al elegir, el error se va
    await user.keyboard("{ArrowRight}");
    expect(screen.queryByText("Elige cómo paga")).not.toBeInTheDocument();
  });

  it("Bizum con Cuentas sin receptor: «Elige a qué móvil llegó» y el foco ahí", async () => {
    const { user, onSubmit } = setup({ bizumPartners: PARTNERS, payers: PARTS });
    await user.click(screen.getByRole("checkbox", { name: "Sergio Mora" }));
    await user.click(method("Bizum"));
    await user.click(screen.getByRole("button", { name: "Cobrar 10,00 €" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "Móvil del club" })).toHaveFocus();
    expect(screen.getByText("Elige a qué móvil llegó")).toBeInTheDocument();
  });

  it("un importe mal escrito: su error y el foco en el campo", async () => {
    const { user, onSubmit } = setup({ amountsEditable: true });
    const amount = screen.getByRole("textbox", { name: "Importe de Carlos Fernández" });
    await user.clear(amount);
    await user.type(amount, "12,x");
    await user.click(method("Efectivo"));
    await user.click(screen.getByRole("button", { name: "Cobrar" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(amount).toHaveFocus();
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription("Escribe un importe válido (por ejemplo 12,50)");
  });

  it("nadie marcado: lo dice", async () => {
    const { user, onSubmit } = setup({ payers: PARTS });
    await user.click(screen.getByRole("checkbox", { name: "Pedro García" }));
    await user.click(screen.getByRole("checkbox", { name: "Sergio Mora" }));
    await user.click(method("Efectivo"));
    await user.click(screen.getByRole("button", { name: "Cobrar 0,00 €" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Marca al menos a quién cobras")).toBeInTheDocument();
  });
});

describe("PaymentForm · mientras cobra y al terminar", () => {
  it("doble toque = 1 llamada", async () => {
    const call = pending();
    const { user, onSubmit } = setup({ onSubmit: vi.fn(() => call.promise) });
    await user.dblClick(method("Efectivo"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    call.resolve({});
  });

  it("doble toque en el receptor del Bizum = 1 llamada", async () => {
    const call = pending();
    const { user, onSubmit } = setup({ bizumPartners: PARTNERS, onSubmit: vi.fn(() => call.promise) });
    await user.click(method("Bizum"));
    await user.dblClick(screen.getByRole("radio", { name: "Moisés" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    call.resolve({});
  });

  it("mientras cobra todo se apaga y el formulario está ocupado; pulsar otra tarjeta no cobra otra vez", async () => {
    const call = pending();
    const onBusyChange = vi.fn();
    const { user, onSubmit, onPaid } = setup({ onSubmit: vi.fn(() => call.promise), onBusyChange });
    await user.click(method("Efectivo"));
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    const form = screen.getByRole("radiogroup", { name: "¿Cómo paga?" }).closest("form");
    expect(form).toHaveAttribute("aria-busy", "true");
    expect(method("Tarjeta")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Cobrando…" })).toHaveAttribute("aria-busy", "true");
    await user.click(method("Tarjeta"));
    await user.click(screen.getByRole("button", { name: "Cobrando…" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    call.resolve({});
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
  });

  it("si el cobro devuelve cómo deshacerlo, onPaid lo recibe", async () => {
    const undo = vi.fn(async () => {});
    const { user, onPaid } = setup({ onSubmit: vi.fn(async () => ({ undo })) });
    await user.click(method("Efectivo"));
    await waitFor(() =>
      expect(onPaid).toHaveBeenCalledWith({ message: "Cobrado: 20,00 € en efectivo · Reserva de Carlos Fernández", undo }),
    );
  });

  it("si el back falla: su mensaje, todo vuelve a estar activo y se puede reintentar", async () => {
    const onSubmit = vi
      .fn<PaymentFormOptions["onSubmit"]>()
      .mockRejectedValueOnce(new Error("Este cobro ha cambiado desde que lo viste: revisa la reserva"))
      .mockResolvedValueOnce({});
    const { user, onPaid } = setup({ onSubmit });
    await user.click(method("Efectivo"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Este cobro ha cambiado desde que lo viste: revisa la reserva");
    expect(onPaid).not.toHaveBeenCalled();
    expect(method("Tarjeta")).not.toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: "Cobrar 20,00 €" }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  });

  it("un error sin texto da el genérico", async () => {
    const { user } = setup({ onSubmit: vi.fn(async () => Promise.reject(new Error(""))) });
    await user.click(method("Efectivo"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se ha podido cobrar. Vuelve a intentarlo y, si sigue sin funcionar, avisa a AMT.",
    );
  });

  it("con un solo pagador sin nada que decidir no pinta la lista: solo el total", () => {
    setup();
    expect(screen.queryByRole("list", { name: "A quién se cobra" })).not.toBeInTheDocument();
    expect(screen.getByText("Total a cobrar").closest("p")).toHaveTextContent("20,00 €");
  });

  it("Intro en un importe cobra, como el pie", async () => {
    const { user, onSubmit } = setup({ amountsEditable: true });
    const amount = screen.getByRole("textbox", { name: "Importe de Carlos Fernández" });
    await user.clear(amount);
    await user.type(amount, "5");
    await user.click(method("Efectivo"));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.type(amount, "{Enter}");
    expect(onSubmit).toHaveBeenCalledWith({
      method: "CASH",
      lines: [{ payerId: "b1", amountCents: 500, edited: true }],
      totalCents: 500,
    });
  });
});

/**
 * El sujeto del aviso es libre: lo mismo vale para la reserva (R2a) que para una
 * venta, un bono o una deuda (R2b), sin tocar el texto de cada método.
 */
describe("paymentDoneMessage con el sujeto de R2b", () => {
  it.each([
    [{ method: "CASH" as const, totalCents: 600, subject: "Bolas Head ×1" }, "Cobrado: 6,00 € en efectivo · Bolas Head ×1"],
    [{ method: "CARD" as const, totalCents: 1200, subject: "Bolas Head ×2" }, "Cobrado: 12,00 € con tarjeta · Bolas Head ×2"],
    [{ method: "BIZUM" as const, totalCents: 12000, receiverName: "Marta", subject: "Bono 10 pistas" }, "Cobrado: 120,00 € por Bizum a Marta · Bono 10 pistas"],
    [{ method: "TRANSFER" as const, totalCents: 1800, subject: "Deuda de Ana López" }, "Cobrado: 18,00 € por transferencia · Deuda de Ana López"],
    [{ method: "DEBT" as const, totalCents: 600, subject: "Bolas Head ×1 · Ana López" }, "Apuntado a deber: 6,00 € · Bolas Head ×1 · Ana López"],
  ])("%o → %s", (args, text) => {
    expect(paymentDoneMessage(args)).toBe(text);
  });
});

describe("paymentDoneMessage", () => {
  it.each([
    [{ method: "CASH" as const, totalCents: 2000 }, "Cobrado: 20,00 € en efectivo · Reserva de Carlos"],
    [{ method: "BIZUM" as const, totalCents: 110100, receiverName: "Miguel" }, "Cobrado: 1.101,00 € por Bizum a Miguel · Reserva de Carlos"],
    [{ method: "BIZUM" as const, totalCents: 2000, receiverName: null }, "Cobrado: 20,00 € por Bizum al móvil del club · Reserva de Carlos"],
    [{ method: "BIZUM" as const, totalCents: 2000 }, "Cobrado: 20,00 € por Bizum · Reserva de Carlos"],
    [{ method: "DEBT" as const, totalCents: 1000 }, "Apuntado a deber: 10,00 € · Reserva de Carlos"],
    [{ method: "VOUCHER" as const, totalCents: 0 }, "Cobrado con bono · Reserva de Carlos"],
  ])("%o → %s", (args, text) => {
    expect(paymentDoneMessage({ ...args, subject: "Reserva de Carlos" })).toBe(text);
  });
});
