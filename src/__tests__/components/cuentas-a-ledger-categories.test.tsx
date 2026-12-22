/**
 * Categorías de gastos e ingresos en A (R4 E3a, F8 fase 2) y el aviso de justificantes: las de serie
 * y las usadas no se borran; desactivar y activar; una categoría nueva (tipo, actividad, IVA, fondo);
 * editar sin tocar el fondo no lo manda; el aviso de justificantes se guarda con el resto de ajustes.
 * Port de «categorías y aviso de justificantes (Ajustes)» de `open-accounts-and-ledger-settings.test.tsx`
 * (que sigue probando la sección de siempre).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// El aviso de salir con cambios (`useLeaveGuard`) pide el router
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const ledger = vi.hoisted(() => ({ categories: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }, entries: { list: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
const config = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/services/accounts-config", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts-config")>()),
  accountsConfigService: config,
}));

import { LedgerCategories } from "@/components/admin/cuentas-a/ledger-categories";
import { toast } from "@/lib/toast";

const CATEGORIES = [
  { id: "cat-luz", name: "Luz", kind: "EXPENSE", activity: "COURTS", vatPercent: 21, systemKey: "ELECTRICITY", active: true, displayOrder: 10, inUse: true, isFund: false },
  { id: "cat-propia", name: "Césped", kind: "EXPENSE", activity: "COURTS", vatPercent: null, systemKey: null, active: true, displayOrder: 20, inUse: false },
  { id: "cat-usada", name: "Reformas", kind: "EXPENSE", activity: "OTHER", vatPercent: null, systemKey: null, active: false, displayOrder: 30, inUse: true },
  { id: "cat-pat", name: "Patrocinios", kind: "INCOME", activity: "OTHER", vatPercent: null, systemKey: "SPONSORSHIP", active: true, displayOrder: 40, inUse: false, isFund: true },
];

function renderCategories() {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <LedgerCategories clubId="c1" />
    </QueryClientProvider>,
  );
  return { user };
}

async function menuOf(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: `Más acciones de ${name}` }));
  return screen.findByRole("menu");
}

beforeEach(() => {
  vi.clearAllMocks();
  ledger.categories.list.mockResolvedValue(CATEGORIES);
  config.get.mockResolvedValue({ debtExpiryDays: 30, debtWarnDays: [5], cardFeeBps: 100, receiptsRequiredFrom: null });
});

describe("categorías (A)", () => {
  it("separa gastos e ingresos y marca las desactivadas y los fondos", async () => {
    renderCategories();
    const expenses = within(await screen.findByRole("table", { name: "Categorías de gastos" }));
    expect(expenses.getByText("Luz")).toBeInTheDocument();
    expect(expenses.getByText("Desactivada")).toBeInTheDocument();
    const income = within(screen.getByRole("table", { name: "Categorías de ingresos" }));
    expect(income.getByText("Patrocinios")).toBeInTheDocument();
    expect(income.getByText("Fondo")).toBeInTheDocument();
  });

  it("las de serie y las usadas no tienen borrar; las propias sin usar, sí", async () => {
    const { user } = renderCategories();
    const luz = await menuOf(user, "Luz");
    expect(within(luz).queryByRole("menuitem", { name: "Borrar" })).not.toBeInTheDocument();
    expect(within(luz).getByRole("menuitem", { name: "Editar" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    const reformas = await menuOf(user, "Reformas");
    expect(within(reformas).queryByRole("menuitem", { name: "Borrar" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    const cesped = await menuOf(user, "Césped");
    expect(within(cesped).getByRole("menuitem", { name: "Borrar" })).toBeInTheDocument();
  });

  it("desactivar y activar mandan active", async () => {
    ledger.categories.update.mockResolvedValue({});
    const { user } = renderCategories();
    await user.click(await screen.findByRole("button", { name: "Desactivar Luz" }));
    await waitFor(() => expect(ledger.categories.update).toHaveBeenCalledWith("c1", "cat-luz", { active: false }));
    await user.click(screen.getByRole("button", { name: "Activar Reformas" }));
    await waitFor(() => expect(ledger.categories.update).toHaveBeenCalledWith("c1", "cat-usada", { active: true }));
  });

  it("una categoría nueva se manda con tipo, actividad e IVA", async () => {
    ledger.categories.create.mockResolvedValue({});
    const { user } = renderCategories();
    await user.click(await screen.findByRole("button", { name: /Nueva categoría/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nueva categoría" });
    // Sin nombre no se guarda y se dice
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Escribe el nombre")).toBeInTheDocument();
    expect(ledger.categories.create).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Seguros" } });
    fireEvent.change(within(dialog).getByLabelText("IVA informativo"), { target: { value: "21" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.categories.create).toHaveBeenCalled());
    expect(ledger.categories.create.mock.calls[0][1]).toEqual({
      name: "Seguros", kind: "EXPENSE", activity: "OTHER", vatPercent: 21, isFund: false,
    });
  });

  it("un IVA que no es un entero de 0 a 21 no se envía", async () => {
    const { user } = renderCategories();
    await user.click(await screen.findByRole("button", { name: /Nueva categoría/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Seguros" } });
    fireEvent.change(within(dialog).getByLabelText("IVA informativo"), { target: { value: "25" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Un número entero de 0 a 21")).toBeInTheDocument();
    expect(ledger.categories.create).not.toHaveBeenCalled();
  });

  it("una categoría se marca como fondo con su casilla", async () => {
    ledger.categories.create.mockResolvedValue({});
    const { user } = renderCategories();
    await user.click(await screen.findByRole("button", { name: /Nueva categoría/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Fondo de pistas" } });
    await user.click(within(dialog).getByRole("checkbox", { name: /Es un fondo/ }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.categories.create).toHaveBeenCalled());
    expect(ledger.categories.create.mock.calls[0][1]).toMatchObject({ name: "Fondo de pistas", isFund: true });
  });

  it("editar una categoría sin tocar el fondo no lo manda; cambiarlo con apuntes (409) dice por qué", async () => {
    ledger.categories.update.mockResolvedValue({});
    const { user } = renderCategories();
    await user.click(await (await menuOf(user, "Luz")).querySelector('[role="menuitem"]') as HTMLElement);
    let dialog = await screen.findByRole("dialog", { name: "Editar categoría" });
    expect(dialog).toHaveTextContent("Solo en categorías sin apuntes");
    // Editar no deja cambiar el tipo
    expect(within(dialog).queryByLabelText("Tipo")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Luz de las pistas" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.categories.update).toHaveBeenCalled());
    expect(ledger.categories.update.mock.calls[0][2]).not.toHaveProperty("isFund");
    expect(ledger.categories.update.mock.calls[0][2]).toMatchObject({ name: "Luz de las pistas" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    ledger.categories.update.mockRejectedValue(Object.assign(new Error("x"), { code: "LEDGER_CATEGORY_HAS_ENTRIES" }));
    await user.click(await (await menuOf(user, "Luz")).querySelector('[role="menuitem"]') as HTMLElement);
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox", { name: /Es un fondo/ }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(ledger.categories.update.mock.calls[1][2]).toMatchObject({ isFund: true }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/ya tiene apuntes o fijos/)));
  });

  it("borrar una propia pide confirmar; con apuntes (409) dice que se desactive", async () => {
    ledger.categories.remove.mockRejectedValue(Object.assign(new Error("x"), { code: "ACCOUNTS_IN_USE" }));
    const { user } = renderCategories();
    await user.click(within(await menuOf(user, "Césped")).getByRole("menuitem", { name: "Borrar" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Borrar «Césped»?" });
    expect(ledger.categories.remove).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/desactívala/)));
    expect(ledger.categories.remove).toHaveBeenCalledWith("c1", "cat-propia");
  });
});

describe("aviso de justificantes (A)", () => {
  it("se enciende con un día y se guarda con el resto de ajustes", async () => {
    config.update.mockResolvedValue({});
    const { user } = renderCategories();
    const toggle = await screen.findByRole("checkbox", { name: "Avisar de los gastos sin justificante" });
    expect(screen.queryByLabelText("Avisar desde el día")).not.toBeInTheDocument();
    // Sin cambios no hay nada que guardar
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await user.click(toggle);
    fireEvent.change(screen.getByLabelText("Avisar desde el día"), { target: { value: "2026-12-01" } });
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(config.update).toHaveBeenCalled());
    expect(config.update.mock.calls[0][1]).toEqual({
      debtExpiryDays: 30, debtWarnDays: [5], cardFeeBps: 100, receiptsRequiredFrom: "2026-12-01",
    });
    expect(toast.success).toHaveBeenCalledWith("Aviso de justificantes guardado");
  });

  it("encendido sin día no se guarda y «Descartar» vuelve a lo guardado", async () => {
    const { user } = renderCategories();
    await user.click(await screen.findByRole("checkbox", { name: "Avisar de los gastos sin justificante" }));
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByText("Elige un día válido")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByRole("checkbox", { name: "Avisar de los gastos sin justificante" })).not.toBeChecked();
    expect(config.update).not.toHaveBeenCalled();
  });

  it("apagarlo manda null", async () => {
    config.get.mockResolvedValue({ debtExpiryDays: 30, debtWarnDays: [5], cardFeeBps: 100, receiptsRequiredFrom: "2026-10-01" });
    config.update.mockResolvedValue({});
    const { user } = renderCategories();
    const toggle = await screen.findByRole("checkbox", { name: "Avisar de los gastos sin justificante" });
    await waitFor(() => expect(toggle).toBeChecked());
    expect(screen.getByLabelText("Avisar desde el día")).toHaveValue("2026-10-01");
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(config.update).toHaveBeenCalled());
    expect(config.update.mock.calls[0][1]).toMatchObject({ receiptsRequiredFrom: null });
  });
});
