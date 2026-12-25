/**
 * Cobrar a un alumno de una clase privada (R4 E2): el precio es el del alumno en
 * la clase y no se cambia al cobrar; un método del mostrador cobra a un toque y
 * avisa con «Deshacer» (quita el pago del alumno); «Bono» solo sale si el alumno
 * tiene uno que sirva, y pagar con él no es dinero (sin «Deshacer»); el Bizum
 * pregunta a qué móvil llegó solo con Cuentas; y si la clase ya estaba pagada o
 * cancelada (409), lo dice en llano y recarga.
 *
 * Hoy es el 15/12/2026 a las 11:00 de Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const billing = vi.hoisted(() => ({ privateClasses: { vouchers: vi.fn(), pay: vi.fn(), unpay: vi.fn() } }));
vi.mock("@/lib/services/school-billing", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/school-billing")>()),
  schoolBillingService: billing,
}));

import { PrivateClassPay } from "@/components/admin/escuela-a/private-class-pay";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const NOW = "2026-12-15T10:00:00.000Z";
const state = vi.hoisted(() => ({ accounts: true }));

const voucher = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
  id, name, remainingSessions: 3, sessions: 5, expiresAt: null, paid: true, ...patch,
});

function renderPay() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onClose = vi.fn();
  const onDone = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <PrivateClassPay
        clubId="c1"
        classId="cl1"
        studentId="st1"
        studentName="Lucía Ortega"
        priceCents={4000}
        subtitle="jue 17 dic, 18:00 · Pista 2"
        timeZone="Europe/Madrid"
        onClose={onClose}
        onDone={onDone}
      />
    </QueryClientProvider>,
  );
  return { user, invalidate, onClose, onDone };
}

const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];
const refreshed = (invalidate: { mock: { calls: unknown[][] } }) =>
  invalidate.mock.calls.some(([filters]) => JSON.stringify((filters as { queryKey: unknown }).queryKey) === '["school-billing","c1"]');

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  state.accounts = true;
  admin.clubs.findOne.mockImplementation(async () => ({ id: "c1", timezone: "Europe/Madrid", accountsEnabled: state.accounts }));
  accounts.partners.list.mockResolvedValue([{ id: "s1", name: "Marta", active: true }]);
  billing.privateClasses.vouchers.mockResolvedValue([]);
  // Lo que devuelve el back al cobrar: la clase con el cobro apuntado al alumno (el método que se mandó, ahora)
  billing.privateClasses.pay.mockImplementation(async (_club: string, classId: string, studentId: string, body: { paymentMethod?: string }) => ({
    id: classId, students: [{ id: studentId, paymentMethod: body.paymentMethod ?? "VOUCHER", paidAt: NOW }],
  }));
  billing.privateClasses.unpay.mockResolvedValue({ id: "cl1" });
});

describe("Cobrar una clase privada", () => {
  it("lleva el alumno, la clase y el precio, que no se cambia al cobrar", async () => {
    renderPay();
    const dialog = await screen.findByRole("dialog", { name: "Cobrar clase privada" });
    expect(dialog).toHaveAccessibleDescription("Lucía Ortega · jue 17 dic, 18:00 · Pista 2");
    expect(screen.getByRole("button", { name: "Cobrar 40,00 €" })).toBeEnabled();
    // El precio es el del alumno en la clase: para cambiarlo se edita antes la clase
    expect(screen.queryByRole("textbox", { name: /Importe/ })).not.toBeInTheDocument();
  });

  it("Efectivo cobra a un toque y avisa con «Deshacer», que quita el pago de ese alumno", async () => {
    const { user, onClose, onDone, invalidate } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(billing.privateClasses.pay).toHaveBeenCalledWith("c1", "cl1", "st1", { paymentMethod: "CASH" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 40,00 € en efectivo · Clase privada de Lucía Ortega",
      href: "/mi-club/escuela?tab=clases-privadas",
      place: "la clase privada",
    });
    expect(onClose).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate)).toBe(true);

    // Quita el cobro que apuntó el back, con su método y su fecha como guarda
    await lastUndo().onUndo();
    expect(billing.privateClasses.unpay).toHaveBeenCalledWith("c1", "cl1", "st1", { method: "CASH", paidAt: NOW });
  });

  it.each([
    ["no trae al alumno", { id: "cl1", students: [] }],
    ["trae otro cobro (otro método) del alumno", { id: "cl1", students: [{ id: "st1", paymentMethod: "CARD", paidAt: NOW }] }],
    ["trae el cobro sin método", { id: "cl1", students: [{ id: "st1", paymentMethod: null, paidAt: NOW }] }],
  ])("si lo que devuelve el back %s, no se ofrece «Deshacer»: antes eso que quitar el cobro de otro", async (_name, klass) => {
    billing.privateClasses.pay.mockResolvedValue(klass);
    const { user, onDone } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(toast.undo).not.toHaveBeenCalled();
    expect(billing.privateClasses.unpay).not.toHaveBeenCalled();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó y manda el socio elegido", async () => {
    const { user } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    const receivers = screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(within(receivers).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Móvil del club", "Marta"]);
    expect(billing.privateClasses.pay).not.toHaveBeenCalled();

    await user.click(within(receivers).getByRole("radio", { name: "Marta" }));
    await waitFor(() =>
      expect(billing.privateClasses.pay).toHaveBeenCalledWith("c1", "cl1", "st1", { paymentMethod: "BIZUM", bizumPartnerId: "s1" }),
    );
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 40,00 € por Bizum a Marta · Clase privada de Lucía Ortega"));
  });

  it("sin Cuentas, el Bizum cobra a un toque sin receptor", async () => {
    state.accounts = false;
    const { user } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));

    await waitFor(() => expect(billing.privateClasses.pay).toHaveBeenCalledWith("c1", "cl1", "st1", { paymentMethod: "BIZUM" }));
    expect(screen.queryByRole("radiogroup", { name: "¿A qué móvil llegó?" })).not.toBeInTheDocument();
  });
});

describe("Con un bono de clases privadas", () => {
  it("«Bono» no sale si el alumno no tiene ninguno que sirva", async () => {
    renderPay();
    await screen.findByRole("radio", { name: "Efectivo" });
    await waitFor(() => expect(billing.privateClasses.vouchers).toHaveBeenCalledWith("c1", "cl1", "st1"));
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
  });

  it("con uno solo, «Bono» lo paga sin «Deshacer» (el bono no es dinero)", async () => {
    billing.privateClasses.vouchers.mockResolvedValue([voucher("v1", "Bono 5 clases")]);
    const { user, onClose } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Bono" }));
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));

    await waitFor(() => expect(billing.privateClasses.pay).toHaveBeenCalledWith("c1", "cl1", "st1", { voucherId: "v1" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado con bono · Clase privada de Lucía Ortega"));
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("con varios bonos hay que elegir uno, con sus sesiones y su caducidad a la vista", async () => {
    billing.privateClasses.vouchers.mockResolvedValue([
      voucher("v1", "Bono 5 clases"),
      voucher("v2", "Bono 10 clases", { remainingSessions: 8, sessions: 10, expiresAt: "2027-03-01T10:00:00.000Z", paid: false }),
    ]);
    const { user } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Bono" }));
    const choices = screen.getByRole("radiogroup", { name: "¿Qué bono?" });
    expect(within(choices).getByRole("radio", { name: /Bono 5 clases/ })).toHaveTextContent("3 de 5 sesiones · Sin caducidad");
    expect(within(choices).getByRole("radio", { name: /Bono 10 clases/ })).toHaveTextContent("8 de 10 sesiones · Caduca el 1/3/2027 · sin cobrar");

    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    expect(await screen.findByText("Elige el bono")).toBeInTheDocument();
    expect(billing.privateClasses.pay).not.toHaveBeenCalled();

    await user.click(within(choices).getByRole("radio", { name: /Bono 10 clases/ }));
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    await waitFor(() => expect(billing.privateClasses.pay).toHaveBeenCalledWith("c1", "cl1", "st1", { voucherId: "v2" }));
  });
});

describe("Cuando otro aparato ha movido la clase", () => {
  it("el alumno ya había pagado (409): lo dice en llano, recarga y cierra la ventana", async () => {
    billing.privateClasses.pay.mockRejectedValueOnce(new ApiError("El alumno ya ha pagado", 409, "SCHOOL_PRIVATE_CLASS_PAID"));
    const { user, onClose, onDone, invalidate } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Este alumno ya había pagado la clase: otro aparato la ha cobrado. Hemos recargado la lista."),
    );
    expect(onClose).toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(true);
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("la clase se ha cancelado (409): lo dice en llano y recarga", async () => {
    billing.privateClasses.pay.mockRejectedValueOnce(new ApiError("La clase está cancelada", 409, "SCHOOL_PRIVATE_CLASS_CANCELLED"));
    const { user, invalidate } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("La clase se ha cancelado desde otro aparato. Hemos recargado la lista."),
    );
    expect(refreshed(invalidate)).toBe(true);
  });

  it("otro error (500): lo dice dentro de la ventana, sin recargar ni avisar", async () => {
    billing.privateClasses.pay.mockRejectedValueOnce(new ApiError("Error del servidor", 500));
    const { user, onClose, invalidate } = renderPay();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    expect(await screen.findByText("Error del servidor")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});
