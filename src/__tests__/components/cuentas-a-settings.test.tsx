/**
 * «Ajustes» de Cuentas en el tema A: los ajustes de cuentas (plazo de las
 * deudas con el aviso de las que se perderían, días de aviso y comisión del
 * datáfono; quien solo lee los ve sin guardar), los de la tesorería (inicio,
 * colchón y fondo; se guarda solo lo que cambia) y cómo se componen los socios,
 * los precios especiales y esos ajustes según la tesorería y los permisos.
 * Mismos casos que `accounts-config-section.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const access = vi.hoisted(() => ({ settingsWrite: true, accountsRead: true, accountsWrite: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: ["OWNER"],
    can: (area: string, level = "read") =>
      area === "settings" ? (level === "write" ? access.settingsWrite : true)
      : area === "accounts" ? (level === "write" ? access.accountsWrite : access.accountsRead)
      : true,
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const svc = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/services/accounts-config", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts-config")>()),
  accountsConfigService: svc,
}));
const debts = vi.hoisted(() => ({ expiryPreview: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
const accounts = vi.hoisted(() => ({
  partners: { list: vi.fn(), create: vi.fn(), update: vi.fn() },
  partPrices: { list: vi.fn() },
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { AccountsSettings } from "@/components/admin/cuentas-a/accounts-settings";
import { Settings } from "@/components/admin/cuentas-a/settings";
import { toast } from "@/lib/toast";

function wrap(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { user: userEvent.setup(), ...render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>) };
}
const renderSection = (treasuryOn = false) => wrap(<AccountsSettings clubId="club-1" treasuryOn={treasuryOn} />);

const DEFAULTS = { debtExpiryDays: null, debtWarnDays: [], cardFeeBps: 0 };
const save = () => screen.getByRole("button", { name: "Guardar ajustes" });
const expiryRadio = (name: string) => screen.getByRole("radio", { name });

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  access.settingsWrite = true;
  access.accountsRead = true;
  access.accountsWrite = true;
  svc.get.mockResolvedValue(DEFAULTS);
  svc.update.mockImplementation((_club: string, input: object) => Promise.resolve(input));
  debts.expiryPreview.mockResolvedValue({ count: 0, totalCents: 0 });
});

describe("ajustes de cuentas: aviso al poner o acortar el plazo", () => {
  it("al poner un plazo, enseña cuántas deudas se perderían y no guarda hasta confirmar", async () => {
    debts.expiryPreview.mockResolvedValue({ count: 3, totalCents: 1350 });
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Caducan pasados unos días" }));
    await user.type(screen.getByLabelText("Días para que caduque una deuda"), "30");
    await user.click(save());
    const dialog = await screen.findByRole("alertdialog");
    expect(debts.expiryPreview).toHaveBeenCalledWith("club-1", 30);
    expect(dialog).toHaveTextContent("3 deudas abiertas");
    expect(dialog).toHaveTextContent("13,50");
    expect(svc.update).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Guardar el plazo" }));
    await waitFor(() =>
      expect(svc.update).toHaveBeenCalledWith("club-1", { debtExpiryDays: 30, debtWarnDays: [], cardFeeBps: 0 }),
    );
    expect(toast.success).toHaveBeenCalledWith("Ajustes de cuentas guardados");
  });

  it("al acortar el plazo también pregunta; si se cancela, no guarda", async () => {
    svc.get.mockResolvedValue({ debtExpiryDays: 30, debtWarnDays: [], cardFeeBps: 0 });
    debts.expiryPreview.mockResolvedValue({ count: 1, totalCents: 450 });
    const { user } = renderSection();
    const days = await screen.findByLabelText("Días para que caduque una deuda");
    await user.clear(days);
    await user.type(days, "10");
    await user.click(save());
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("1 deuda abierta");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(svc.update).not.toHaveBeenCalled();
  });

  it("alargar el plazo no consulta nada y guarda directo", async () => {
    svc.get.mockResolvedValue({ debtExpiryDays: 10, debtWarnDays: [], cardFeeBps: 0 });
    const { user } = renderSection();
    const days = await screen.findByLabelText("Días para que caduque una deuda");
    await user.clear(days);
    await user.type(days, "20");
    await user.click(save());
    await waitFor(() => expect(svc.update).toHaveBeenCalled());
    expect(debts.expiryPreview).not.toHaveBeenCalled();
  });

  it("al acortar sin deudas afectadas guarda sin preguntar", async () => {
    svc.get.mockResolvedValue({ debtExpiryDays: 30, debtWarnDays: [], cardFeeBps: 0 });
    const { user } = renderSection();
    const days = await screen.findByLabelText("Días para que caduque una deuda");
    await user.clear(days);
    await user.type(days, "10");
    await user.click(save());
    await waitFor(() => expect(svc.update).toHaveBeenCalled());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("si la comprobación falla, no guarda nada y lo dice", async () => {
    debts.expiryPreview.mockRejectedValue(new Error("caído"));
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Caducan pasados unos días" }));
    await user.type(screen.getByLabelText("Días para que caduque una deuda"), "30");
    await user.click(save());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No se pudo comprobar cuántas deudas se perderían con ese plazo: no se ha guardado nada"),
    );
    expect(svc.update).not.toHaveBeenCalled();
  });
});

describe("ajustes de cuentas", () => {
  it("sin ajustes guardados: las deudas no caducan, sin avisos y sin comisión, y no hay nada que guardar", async () => {
    renderSection();
    await screen.findByLabelText("Días de aviso de las deudas");
    expect(expiryRadio("No caducan")).toBeChecked();
    expect(screen.queryByLabelText("Días para que caduque una deuda")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Días de aviso de las deudas")).toHaveValue("");
    expect(screen.getByLabelText("Comisión del datáfono (%)")).toHaveValue("0");
    expect(save()).toBeDisabled();
  });

  it("guarda el plazo, los avisos ordenados y la comisión en puntos básicos", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Caducan pasados unos días" }));
    await user.type(screen.getByLabelText("Días para que caduque una deuda"), "30");
    await user.type(screen.getByLabelText("Días de aviso de las deudas"), "10, 5 7");
    const fee = screen.getByLabelText("Comisión del datáfono (%)");
    await user.clear(fee);
    await user.type(fee, "1,5");
    await user.click(save());
    // Sin deudas que se pierdan, guarda tras comprobarlo
    await waitFor(() =>
      expect(svc.update).toHaveBeenCalledWith("club-1", { debtExpiryDays: 30, debtWarnDays: [5, 7, 10], cardFeeBps: 150 }),
    );
  });

  it("carga lo guardado y «No caducan» manda null", async () => {
    svc.get.mockResolvedValue({ debtExpiryDays: 20, debtWarnDays: [5, 10], cardFeeBps: 125 });
    const { user } = renderSection();
    expect(await screen.findByLabelText("Días para que caduque una deuda")).toHaveValue("20");
    expect(screen.getByLabelText("Días de aviso de las deudas")).toHaveValue("5, 10");
    expect(screen.getByLabelText("Comisión del datáfono (%)")).toHaveValue("1,25");
    await user.click(expiryRadio("No caducan"));
    await user.click(save());
    await waitFor(() =>
      expect(svc.update).toHaveBeenCalledWith("club-1", { debtExpiryDays: null, debtWarnDays: [5, 10], cardFeeBps: 125 }),
    );
  });

  it("un aviso que pasa del plazo, o una comisión fuera de rango, no deja guardar", async () => {
    svc.get.mockResolvedValue({ debtExpiryDays: 10, debtWarnDays: [5], cardFeeBps: 0 });
    const { user } = renderSection();
    const warn = await screen.findByLabelText("Días de aviso de las deudas");
    await user.clear(warn);
    await user.type(warn, "5, 12");
    expect(screen.getByText(/Ningún aviso puede pasar del plazo de la deuda \(10 días\)/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.clear(warn);
    await user.type(warn, "5");
    const fee = screen.getByLabelText("Comisión del datáfono (%)");
    await user.clear(fee);
    await user.type(fee, "11");
    expect(screen.getByText(/Un porcentaje de 0 a 10/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("unos días de aviso que no son números lo dicen", async () => {
    const { user } = renderSection();
    await user.type(await screen.findByLabelText("Días de aviso de las deudas"), "a");
    expect(screen.getByText("Números enteros de 1 a 365, separados por comas")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("un plazo que no es un número entero de 1 a 365 lo dice", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Caducan pasados unos días" }));
    await user.type(screen.getByLabelText("Días para que caduque una deuda"), "400");
    expect(screen.getByText("Un número entero de 1 a 365")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("quien solo lee los ve pero no los cambia", async () => {
    access.settingsWrite = false;
    renderSection();
    expect(await screen.findByLabelText("Comisión del datáfono (%)")).toBeDisabled();
    expect(screen.getByLabelText("Días de aviso de las deudas")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar ajustes" })).not.toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto, y si falla lo dice y deja reintentar", async () => {
    svc.get.mockReturnValueOnce(new Promise(() => {}));
    const first = renderSection();
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    first.unmount();

    svc.get.mockRejectedValueOnce(new Error("boom"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar los ajustes de cuentas")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByLabelText("Comisión del datáfono (%)")).toBeInTheDocument();
  });

  it("con cambios sin guardar, recargar la página pregunta; sin cambios, no", async () => {
    const { user } = renderSection();
    const fee = await screen.findByLabelText("Comisión del datáfono (%)");
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    await user.clear(fee);
    await user.type(fee, "2");
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("si guardar falla, lo dice con el mensaje del back", async () => {
    svc.update.mockRejectedValueOnce(new Error("No se ha podido guardar"));
    const { user } = renderSection();
    const fee = await screen.findByLabelText("Comisión del datáfono (%)");
    await user.clear(fee);
    await user.type(fee, "2");
    await user.click(save());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido guardar"));
  });
});

describe("ajustes de la tesorería (inicio, colchón y fondo)", () => {
  const saveTreasury = () => screen.getByRole("button", { name: "Guardar tesorería" });

  beforeEach(() => {
    svc.get.mockResolvedValue({
      ...DEFAULTS, debtWarnDays: [5], treasuryStartDate: null, reserveCents: 0, fundOpeningCents: 0,
    });
  });

  it("apagada, no salen sus ajustes", async () => {
    renderSection(false);
    await screen.findByLabelText("Días de aviso de las deudas");
    expect(screen.queryByLabelText("Inicio de la tesorería")).not.toBeInTheDocument();
  });

  it("encendida pero sin acceso a Cuentas, tampoco", async () => {
    access.accountsRead = false;
    renderSection(true);
    await screen.findByLabelText("Días de aviso de las deudas");
    expect(screen.queryByLabelText("Inicio de la tesorería")).not.toBeInTheDocument();
  });

  it("encendida, guarda solo lo que cambia y manda las deudas como estaban", async () => {
    const { user } = renderSection(true);
    const start = await screen.findByLabelText("Inicio de la tesorería");
    expect(saveTreasury()).toBeDisabled();
    fireEvent.change(start, { target: { value: "2026-11-01" } });
    const reserve = screen.getByLabelText("Colchón");
    await user.clear(reserve);
    await user.type(reserve, "1500");
    await user.click(saveTreasury());
    await waitFor(() =>
      expect(svc.update).toHaveBeenCalledWith("club-1", {
        debtExpiryDays: null, debtWarnDays: [5], cardFeeBps: 0, treasuryStartDate: "2026-11-01", reserveCents: 150000,
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Ajustes de tesorería guardados");
  });

  it("carga lo guardado, también el fondo", async () => {
    svc.get.mockResolvedValue({
      ...DEFAULTS, treasuryStartDate: "2026-11-01", reserveCents: 50000, fundOpeningCents: 25050,
    });
    renderSection(true);
    expect(await screen.findByLabelText("Inicio de la tesorería")).toHaveValue("2026-11-01");
    expect(screen.getByLabelText("Colchón")).toHaveValue("500,00");
    expect(screen.getByLabelText("Saldo inicial del fondo")).toHaveValue("250,50");
  });

  it("un importe que no vale no deja guardar y dice por qué", async () => {
    const { user } = renderSection(true);
    await screen.findByLabelText("Inicio de la tesorería");
    const fund = screen.getByLabelText("Saldo inicial del fondo");
    await user.clear(fund);
    await user.type(fund, "mucho");
    expect(saveTreasury()).toBeDisabled();
    expect(screen.getByText(/Escribe un importe de 0 a 100.000 €/)).toBeInTheDocument();
  });

  it("un importe por encima de 100.000 € no deja guardar", async () => {
    const { user } = renderSection(true);
    await screen.findByLabelText("Inicio de la tesorería");
    const reserve = screen.getByLabelText("Colchón");
    await user.clear(reserve);
    await user.type(reserve, "100000,01");
    expect(saveTreasury()).toBeDisabled();
  });

  it("un inicio en el futuro no deja guardar", async () => {
    renderSection(true);
    fireEvent.change(await screen.findByLabelText("Inicio de la tesorería"), { target: { value: "2999-01-01" } });
    expect(screen.getByText("El inicio no puede ser futuro")).toBeInTheDocument();
    expect(saveTreasury()).toBeDisabled();
  });

  it("si guardar falla (409 por un traspaso ya apuntado), lo dice con el mensaje del back", async () => {
    svc.update.mockRejectedValueOnce(new Error("El inicio no puede quedar después de un traspaso ya apuntado"));
    renderSection(true);
    fireEvent.change(await screen.findByLabelText("Inicio de la tesorería"), { target: { value: "2026-11-01" } });
    fireEvent.click(saveTreasury());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El inicio no puede quedar después de un traspaso ya apuntado"));
  });

  it("quien solo lee los ve sin botón de guardar", async () => {
    access.accountsWrite = false;
    renderSection(true);
    expect(await screen.findByLabelText("Inicio de la tesorería")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar tesorería" })).not.toBeInTheDocument();
  });
});

describe("Settings: qué se compone", () => {
  beforeEach(() => {
    accounts.partners.list.mockResolvedValue([{ id: "s1", name: "Marta", active: true }]);
    accounts.partPrices.list.mockResolvedValue([]);
  });

  it("con la tesorería apagada: socios, precios especiales y ajustes de cuentas", async () => {
    wrap(<Settings clubId="club-1" treasuryOn={false} />);
    expect(await screen.findByRole("table", { name: "Socios del club" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Precios especiales" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Ajustes de cuentas" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Inicio de la tesorería")).not.toBeInTheDocument();
  });

  it("con la tesorería encendida los socios se gestionan en «Socios y reparto»: aquí salen sus ajustes", async () => {
    svc.get.mockResolvedValue({ ...DEFAULTS, treasuryStartDate: null, reserveCents: 0, fundOpeningCents: 0 });
    wrap(<Settings clubId="club-1" treasuryOn />);
    expect(await screen.findByLabelText("Inicio de la tesorería")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Precios especiales" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Socios del club" })).not.toBeInTheDocument();
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });

  it("con la tesorería encendida, quien no lleva las cuentas sigue viendo la lista de socios", async () => {
    access.accountsRead = false;
    access.accountsWrite = false;
    wrap(<Settings clubId="club-1" treasuryOn />);
    expect(await screen.findByRole("table", { name: "Socios del club" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Dar de baja/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Inicio de la tesorería")).not.toBeInTheDocument();
  });
});
