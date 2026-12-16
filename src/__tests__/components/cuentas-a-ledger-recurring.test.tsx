/**
 * «Gastos e ingresos fijos» en A (R4 E3a, F8 fase 2): el fijo con su día, su pago y su último
 * apunte; pausarlo; borrarlo con confirmación (y el aviso de «ya ha apuntado cosas»); el
 * diálogo sin la categoría de entrenadores y con día e importe validados. Port de «fijos» de
 * `open-accounts-and-ledger-settings.test.tsx` (que sigue probando la sección de siempre).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const ledger = vi.hoisted(() => ({ recurring: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners: { list: vi.fn().mockResolvedValue([]) } },
}));

import { LedgerRecurring } from "@/components/admin/cuentas-a/ledger-recurring";
import { toast } from "@/lib/toast";

const CATEGORIES = [
  { id: "cat-luz", name: "Luz", kind: "EXPENSE", activity: "COURTS", vatPercent: 21, systemKey: "ELECTRICITY", active: true, displayOrder: 10, inUse: true, isFund: false },
  { id: "cat-propia", name: "Césped", kind: "EXPENSE", activity: "COURTS", vatPercent: null, systemKey: null, active: true, displayOrder: 20, inUse: false },
  { id: "cat-usada", name: "Reformas", kind: "EXPENSE", activity: "OTHER", vatPercent: null, systemKey: null, active: false, displayOrder: 30, inUse: true },
];
const FIXED = {
  id: "r1", categoryId: "cat-luz", categoryName: "Luz", concept: "Alquiler", amountCents: 150000, dayOfMonth: 5,
  payment: "BANK", partnerId: null, partnerName: null, startMonth: "2026-10", active: true, lastMonth: "2026-11",
};

function renderFixed(categories: unknown[] = CATEGORIES) {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <LedgerRecurring clubId="c1" categories={categories as never} today="2026-11-23" />
    </QueryClientProvider>,
  );
  return { user };
}

async function fromMenu(user: ReturnType<typeof userEvent.setup>, concept: string, item: string) {
  await user.click(await screen.findByRole("button", { name: `Más acciones de ${concept}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

beforeEach(() => {
  vi.clearAllMocks();
  ledger.recurring.list.mockResolvedValue([]);
});

describe("fijos (A)", () => {
  it("sin ninguno, lo dice", async () => {
    renderFixed();
    expect(await screen.findByText("Todavía no hay ningún fijo")).toBeInTheDocument();
  });

  it("lista el fijo con su día, su pago y su último apunte, y lo pausa", async () => {
    ledger.recurring.list.mockResolvedValue([FIXED]);
    ledger.recurring.update.mockResolvedValue({ ...FIXED, active: false });
    const { user } = renderFixed();
    expect(await screen.findByText(/el día 5 · Banco/)).toBeInTheDocument();
    expect(screen.getByText(/último apunte: noviembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText("1.500,00 €")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pausar Alquiler" }));
    await waitFor(() => expect(ledger.recurring.update).toHaveBeenCalledWith("c1", "r1", { active: false }));
    expect(toast.success).toHaveBeenCalledWith("Fijo en pausa");
  });

  it("uno en pausa lo dice y se activa", async () => {
    ledger.recurring.list.mockResolvedValue([{ ...FIXED, active: false, lastMonth: null }]);
    ledger.recurring.update.mockResolvedValue({ ...FIXED, active: true });
    const { user } = renderFixed();
    expect(await screen.findByText("En pausa")).toBeInTheDocument();
    expect(screen.getByText(/sin apuntes todavía/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Activar Alquiler" }));
    await waitFor(() => expect(ledger.recurring.update).toHaveBeenCalledWith("c1", "r1", { active: true }));
  });

  it("borrar pide confirmar y borra; con apuntes (409) dice que se pause", async () => {
    ledger.recurring.list.mockResolvedValue([FIXED]);
    ledger.recurring.remove.mockRejectedValue(Object.assign(new Error("x"), { code: "ACCOUNTS_IN_USE" }));
    const { user } = renderFixed();
    await fromMenu(user, "Alquiler", "Borrar");
    expect(ledger.recurring.remove).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole("alertdialog", { name: "¿Borrar este fijo?" })).getByRole("button", { name: "Borrar" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Este fijo ya ha apuntado cosas: no se borra, ponlo en pausa."),
    );
    expect(ledger.recurring.remove).toHaveBeenCalledWith("c1", "r1");
  });

  it("borrar uno sin apuntes lo borra", async () => {
    ledger.recurring.list.mockResolvedValue([FIXED]);
    ledger.recurring.remove.mockResolvedValue(undefined);
    const { user } = renderFixed();
    await fromMenu(user, "Alquiler", "Borrar");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Fijo borrado"));
  });

  it("el diálogo de fijos no ofrece la categoría de entrenadores", async () => {
    const withCoaches = [
      { id: "cat-ent", name: "Entrenadores", kind: "EXPENSE", activity: "SCHOOL", vatPercent: null, systemKey: "COACHES", active: true, displayOrder: 5, inUse: true },
      ...CATEGORIES,
    ];
    const { user } = renderFixed(withCoaches);
    await user.click(await screen.findByRole("button", { name: /Nuevo fijo/ }));
    const dialog = await screen.findByRole("dialog");
    // Con ella a la vista sería la primera elegida: sale la primera de las demás (y las desactivadas, no)
    expect(within(within(dialog).getByLabelText("Categoría")).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Luz", "Césped",
    ]);
  });

  it("un fijo nuevo exige importe y día válidos y se manda en céntimos", async () => {
    ledger.recurring.create.mockResolvedValue(FIXED);
    const { user } = renderFixed();
    await user.click(await screen.findByRole("button", { name: /Nuevo fijo/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Concepto"), { target: { value: "Alquiler" } });
    fireEvent.change(within(dialog).getByLabelText("Día del mes"), { target: { value: "32" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Un día del 1 al 31")).toBeInTheDocument();
    expect(ledger.recurring.create).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Día del mes"), { target: { value: "31" } });
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "1500" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.recurring.create).toHaveBeenCalled());
    expect(ledger.recurring.create.mock.calls[0][1]).toMatchObject({
      categoryId: "cat-luz", concept: "Alquiler", amountCents: 150000, dayOfMonth: 31, payment: "BANK", startMonth: "2026-11",
      partnerId: null,
    });
  });

  it("editar lleva los datos del fijo y manda su id", async () => {
    ledger.recurring.list.mockResolvedValue([FIXED]);
    ledger.recurring.update.mockResolvedValue(FIXED);
    const { user } = renderFixed();
    await fromMenu(user, "Alquiler", "Editar");
    const dialog = await screen.findByRole("dialog", { name: "Editar fijo" });
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("1500,00");
    expect(within(dialog).getByLabelText("Día del mes")).toHaveValue("5");
    fireEvent.change(within(dialog).getByLabelText("Importe"), { target: { value: "1600" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.recurring.update).toHaveBeenCalled());
    expect(ledger.recurring.update.mock.calls[0].slice(0, 2)).toEqual(["c1", "r1"]);
    expect(ledger.recurring.update.mock.calls[0][2]).toMatchObject({ amountCents: 160000, dayOfMonth: 5 });
  });
});
