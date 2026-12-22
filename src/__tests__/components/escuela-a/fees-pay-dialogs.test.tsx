/**
 * Cobrar a un alumno lo que debe (varias cuotas, reparto de la más antigua a la
 * más nueva) y «Cobrar todo lo pendiente del mes» (R4 E2): lo que se ve antes de
 * cobrar, lo que se manda al back (las cuotas que se veían, no las que haya
 * luego), el aviso con «Deshacer» solo donde se sabe qué cobro es, y qué pasa si
 * otro aparato ha cobrado algo entretanto.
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
const billing = vi.hoisted(() => ({ fees: { list: vi.fn(), collect: vi.fn(), undoCollection: vi.fn(), payPending: vi.fn() } }));
vi.mock("@/lib/services/school-billing", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/school-billing")>()),
  schoolBillingService: billing,
}));

import { FeesPayAll } from "@/components/admin/escuela-a/fees-pay-all";
import { StudentFeesDialog } from "@/components/admin/escuela-a/student-fees-dialog";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { SchoolFee, SchoolFeePayment } from "@/types/school-billing";
import { feeOf } from "../../golden/school-fee-rows";

const NOW = "2026-12-15T10:00:00.000Z";
const state = vi.hoisted(() => ({ accounts: true }));

const fee = (id: string, month: string, pendingCents: number, patch: Partial<SchoolFee> = {}): SchoolFee => ({
  ...feeOf("pending"), id, month, amountCents: pendingCents, pendingCents, customerName: "Ana López", ...patch,
});
const paymentOf = (collectionId: string, amountCents: number, method = "CASH"): SchoolFeePayment => ({
  id: `p-${collectionId}-${amountCents}`, collectionId, amountCents, paymentMethod: method, bizumPartnerName: null, paidAt: NOW, paidByName: "Marta",
});

/** Ana debe noviembre (30,00 €) y diciembre (45,00 €), con el de octubre anulado. */
const ANA_FEES = [
  fee("f-dic", "2026-12", 4500),
  fee("f-oct", "2026-10", 4500, { status: "CANCELLED", cancelledAt: "2026-10-05T10:00:00.000Z" }),
  fee("f-nov", "2026-11", 3000),
];

function renderWith(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return { user, invalidate };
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
  billing.fees.list.mockResolvedValue(ANA_FEES);
  billing.fees.undoCollection.mockResolvedValue([]);
});

describe("Cobrar al alumno lo que debe", () => {
  const renderStudent = () => {
    const onClose = vi.fn();
    const onDone = vi.fn();
    const r = renderWith(
      <StudentFeesDialog clubId="c1" clubCustomerId="cc1" studentName="Ana López" onClose={onClose} onDone={onDone} />,
    );
    return { ...r, onClose, onDone };
  };

  it("enseña lo que debe y el reparto, de la cuota más antigua a la más nueva, sin las anuladas", async () => {
    renderStudent();
    // Mientras llegan las cuotas, la ventana solo dice el nombre: se espera a la de cobro
    await screen.findByRole("textbox", { name: "Importe de Ana López" });
    expect(screen.getByRole("dialog", { name: "Cobrar al alumno" })).toHaveAccessibleDescription("Ana López · debe 75,00 €");
    expect(billing.fees.list).toHaveBeenCalledWith("c1", { clubCustomerId: "cc1" });

    const items = within(screen.getByRole("list", { name: "Reparto" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Noviembre de 2026 · Iniciación: falta 30,00 €",
      "Diciembre de 2026 · Iniciación: falta 45,00 €",
    ]);
    expect(screen.getByRole("textbox", { name: "Importe de Ana López" })).toHaveValue("75,00");
  });

  it("Efectivo cobra a un toque todo lo que debe, con las cuotas que se veían, y «Deshacer» quita ese cobro", async () => {
    // El cobro toca las dos cuotas con un mismo cobro
    billing.fees.collect.mockResolvedValue([
      fee("f-nov", "2026-11", 3000, { payments: [paymentOf("col-7", 3000)] }),
      fee("f-dic", "2026-12", 4500, { payments: [paymentOf("col-7", 4500)] }),
    ]);
    const { user, onClose, onDone, invalidate } = renderStudent();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc1", amountCents: 7500, paymentMethod: "CASH", feeIds: ["f-nov", "f-dic"],
      }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 75,00 € en efectivo · Cuotas de Ana López",
      href: "/mi-club/escuela?tab=cuotas",
    });
    expect(onClose).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate)).toBe(true);

    await lastUndo().onUndo();
    expect(billing.fees.undoCollection).toHaveBeenCalledWith("c1", "col-7");
  });

  it("un cobro parcial: bajar el importe lo manda y «Cobrar 40,00 €» lo cobra", async () => {
    billing.fees.collect.mockResolvedValue([
      fee("f-nov", "2026-11", 3000, { payments: [paymentOf("col-8", 3000, "CARD")] }),
      fee("f-dic", "2026-12", 4500, { payments: [paymentOf("col-8", 1000, "CARD")] }),
    ]);
    const { user } = renderStudent();
    const amount = await screen.findByRole("textbox", { name: "Importe de Ana López" });
    await user.clear(amount);
    await user.type(amount, "40");
    await user.click(screen.getByRole("radio", { name: "Tarjeta" }));
    await user.click(screen.getByRole("button", { name: "Cobrar 40,00 €" }));

    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", {
        clubCustomerId: "cc1", amountCents: 4000, paymentMethod: "CARD", feeIds: ["f-nov", "f-dic"],
      }),
    );
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 40,00 € con tarjeta · Cuotas de Ana López"));
  });

  it("no se cobra más de lo que debe: sin «cambio», lo dice dentro de la ventana y no cobra", async () => {
    const { user } = renderStudent();
    const amount = await screen.findByRole("textbox", { name: "Importe de Ana López" });
    await user.clear(amount);
    await user.type(amount, "100");
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    await user.click(screen.getByRole("button", { name: "Cobrar 100,00 €" }));

    expect(await screen.findByText("No puede pasar de lo que falta por cobrar (75,00 €)")).toBeInTheDocument();
    expect(billing.fees.collect).not.toHaveBeenCalled();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó y manda el socio", async () => {
    billing.fees.collect.mockResolvedValue([fee("f-nov", "2026-11", 3000, { payments: [paymentOf("col-9", 3000, "BIZUM")] })]);
    const { user } = renderStudent();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" })).getByRole("radio", { name: "Marta" }));

    await waitFor(() =>
      expect(billing.fees.collect).toHaveBeenCalledWith("c1", expect.objectContaining({ paymentMethod: "BIZUM", bizumPartnerId: "s1" })),
    );
  });

  it("si el alumno no debe nada, lo dice y no hay con qué cobrar", async () => {
    billing.fees.list.mockResolvedValue([fee("f-nov", "2026-11", 0, { status: "PAID" }), ANA_FEES[1]]);
    renderStudent();
    expect(await screen.findByText("El alumno no debe ninguna cuota.")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Efectivo" })).not.toBeInTheDocument();
    // La «X» de la ventana y el «Cerrar» del pie
    expect(screen.getAllByRole("button", { name: "Cerrar" })).toHaveLength(2);
  });

  it("si las cuotas no cargan, lo dice con «Reintentar»", async () => {
    billing.fees.list.mockRejectedValueOnce(new ApiError("Error del servidor", 500));
    const { user } = renderStudent();
    expect(await screen.findByText("No se han podido cargar las cuotas del alumno")).toBeInTheDocument();

    billing.fees.list.mockResolvedValue(ANA_FEES);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("radio", { name: "Efectivo" })).toBeInTheDocument();
  });

  it("si otro aparato las ha cobrado entretanto (400, ya no queda nada): recarga, lo dice en llano y cierra, como con un 409", async () => {
    billing.fees.collect.mockRejectedValueOnce(
      new ApiError("El alumno no tiene nada pendiente en esas cuotas", 400, "SCHOOL_FEE_INVALID"),
    );
    const { user, onClose, invalidate } = renderStudent();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Ya no queda nada pendiente en esas cuotas: otro aparato las ha cobrado. Hemos recargado la lista.",
      ),
    );
    expect(refreshed(invalidate)).toBe(true);
    expect(onClose).toHaveBeenCalled();
  });

  it("si alguna cuota se ha anulado entretanto (409): lo dice en llano y cierra", async () => {
    billing.fees.collect.mockRejectedValueOnce(new ApiError("Alguna cuota está anulada", 409, "SCHOOL_FEE_CANCELLED"));
    const { user, onClose } = renderStudent();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta cuota se ha anulado desde otro aparato. Hemos recargado la lista."),
    );
    expect(onClose).toHaveBeenCalled();
  });
});

describe("Cobrar todo lo pendiente del mes", () => {
  /** Las tres cuotas con algo pendiente que se veían: 135,00 € entre las tres. */
  const SEEN_FEES = [fee("f-a", "2026-12", 4500), fee("f-b", "2026-12", 4500), fee("f-c", "2026-12", 4500)];
  const SEEN_EXPECTED = [
    { feeId: "f-a", pendingCents: 4500 },
    { feeId: "f-b", pendingCents: 4500 },
    { feeId: "f-c", pendingCents: 4500 },
  ];

  const renderAll = (props: Partial<React.ComponentProps<typeof FeesPayAll>> = {}) => {
    const onClose = vi.fn();
    const onDone = vi.fn();
    const r = renderWith(
      <FeesPayAll
        clubId="c1"
        month="2026-12"
        groupId="g1"
        groupName="Iniciación"
        fees={SEEN_FEES}
        onClose={onClose}
        onDone={onDone}
        {...props}
      />,
    );
    return { ...r, onClose, onDone };
  };

  it("enseña el mes, el grupo, cuántas cuotas y el total, que no se puede cambiar", async () => {
    renderAll();
    const dialog = await screen.findByRole("dialog", { name: "Cobrar todo lo pendiente" });
    expect(dialog).toHaveAccessibleDescription("Diciembre de 2026 · Iniciación");
    expect(within(dialog).getByText(/3 cuotas sin cobrar\. Se cobran todas con el mismo método/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cobrar 135,00 €" })).toBeEnabled();
    expect(screen.queryByRole("textbox", { name: /Importe/ })).not.toBeInTheDocument();
  });

  it("el número de cuotas y el total salen de las cuotas que recibe, no de cifras sueltas", async () => {
    renderAll({ fees: [fee("f-a", "2026-12", 3000), fee("f-b", "2026-12", 4500)] });
    const dialog = await screen.findByRole("dialog", { name: "Cobrar todo lo pendiente" });
    expect(within(dialog).getByText(/2 cuotas sin cobrar\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cobrar 75,00 €" })).toBeEnabled();
  });

  it("sin grupo elegido habla de todos los grupos", async () => {
    renderAll({ groupId: undefined, groupName: undefined });
    expect(await screen.findByRole("dialog", { name: "Cobrar todo lo pendiente" })).toHaveAccessibleDescription(
      "Diciembre de 2026 · todos los grupos",
    );
  });

  it("Efectivo cobra a un toque el mes y el grupo que se veían y avisa sin «Deshacer» (el back no devuelve el cobro)", async () => {
    billing.fees.payPending.mockResolvedValue({ paid: 3, totalCents: 13500 });
    const { user, onClose, onDone, invalidate } = renderAll();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(billing.fees.payPending).toHaveBeenCalledWith("c1", "2026-12", "CASH", "g1", undefined, 13500, SEEN_EXPECTED),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Cobrado: 135,00 € en efectivo · Cuotas de diciembre de 2026 (Iniciación)"),
    );
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate)).toBe(true);
  });

  it("de todos los grupos no manda grupo", async () => {
    billing.fees.payPending.mockResolvedValue({ paid: 3, totalCents: 13500 });
    const { user } = renderAll({ groupId: undefined, groupName: undefined });
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() =>
      expect(billing.fees.payPending).toHaveBeenCalledWith("c1", "2026-12", "CASH", undefined, undefined, 13500, SEEN_EXPECTED),
    );
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó y lo manda (el club, como null)", async () => {
    billing.fees.payPending.mockResolvedValue({ paid: 3, totalCents: 13500 });
    const { user } = renderAll();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    expect(billing.fees.payPending).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" })).getByRole("radio", { name: "Móvil del club" }));

    await waitFor(() =>
      expect(billing.fees.payPending).toHaveBeenCalledWith("c1", "2026-12", "BIZUM", "g1", null, 13500, SEEN_EXPECTED),
    );
  });

  it("manda lo que se veía como guarda: el total y las cuotas con lo que falta de cada una, no lo que haya luego", async () => {
    billing.fees.payPending.mockResolvedValue({ paid: 2, totalCents: 7500 });
    const { user } = renderAll({ fees: [fee("f-a", "2026-12", 3000), fee("f-b", "2026-12", 4500)] });
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(billing.fees.payPending).toHaveBeenCalledTimes(1));
    expect(billing.fees.payPending.mock.calls[0][5]).toBe(7500);
    expect(billing.fees.payPending.mock.calls[0][6]).toEqual([
      { feeId: "f-a", pendingCents: 3000 },
      { feeId: "f-b", pendingCents: 4500 },
    ]);
  });

  it("si otro aparato ha movido lo pendiente (409): lo dice en llano, recarga, cierra y no reintenta ni avisa de cobro", async () => {
    billing.fees.payPending.mockRejectedValueOnce(
      new ApiError("Las cuotas pendientes han cambiado desde que viste el total: revísalo", 409, "SCHOOL_FEE_PENDING_CHANGED"),
    );
    const { user, onClose, onDone, invalidate } = renderAll();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Las cuotas pendientes han cambiado; revisa el total. Hemos recargado la lista."),
    );
    expect(onClose).toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(true);
    expect(billing.fees.payPending).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("si ya no quedaba ninguna, lo dice", async () => {
    billing.fees.payPending.mockResolvedValue({ paid: 0, totalCents: 0 });
    const { user, onClose } = renderAll();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("No quedaba ninguna cuota por cobrar"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("si el mes está archivado (409): lo dice en llano, recarga y cierra", async () => {
    billing.fees.payPending.mockRejectedValueOnce(
      new ApiError("La cuota tiene más de 6 años: está archivada y solo se puede consultar", 409, "SCHOOL_FEE_ARCHIVED"),
    );
    const { user, onClose, invalidate } = renderAll();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("La cuota tiene más de 6 años: está archivada y solo se puede consultar."),
    );
    expect(onClose).toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(true);
  });

  it("otro error (500): lo dice dentro de la ventana, sin recargar ni avisar", async () => {
    billing.fees.payPending.mockRejectedValueOnce(new ApiError("Error del servidor", 500));
    const { user, onClose, invalidate } = renderAll();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    expect(await screen.findByText("Error del servidor")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(refreshed(invalidate)).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});
