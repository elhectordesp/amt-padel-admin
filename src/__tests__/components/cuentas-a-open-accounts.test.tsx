/**
 * «Cuentas abiertas» (dentro de Deudas) en el tema A: lo que debe cada cuenta y
 * cuándo pagó por última vez, «Cobrar» (pide sus deudas abiertas y abre la
 * ventana de cobro con el total), cerrar la cuenta con el foco en «Cancelar»,
 * abrir una cuenta eligiendo un cliente, y los permisos (cobrar es de la caja;
 * abrir y cerrar, del área «accounts»). Porte de la parte de cuentas abiertas
 * del test del tema anterior (`open-accounts-and-ledger-settings`, ya borrado).
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const access = vi.hoisted(() => ({ cash: true, accounts: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: ["OWNER"],
    can: (area: string) => (area === "accounts" ? access.accounts : area === "cash" ? access.cash : true),
  }),
}));
const zone = vi.hoisted(() => ({ timeZone: "Europe/Madrid" as string | null }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: zone.timeZone, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => true,
  useClubAccounts: () => ({ on: true, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
const ledger = vi.hoisted(() => ({ openAccounts: { list: vi.fn(), set: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
const debts = vi.hoisted(() => ({ list: vi.fn(), pay: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners: { list: vi.fn().mockResolvedValue([]) } },
}));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/components/admin/booking-customer-picker", () => ({
  BookingCustomerPicker: ({ onChange }: { onChange: (c: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ id: "cc9", name: "Rodri" })}>Elegir cliente</button>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), undo: vi.fn() } }));

import { OpenAccounts } from "@/components/admin/cuentas-a/open-accounts";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const RODRI = { clubCustomerId: "cc1", name: "Rodri", openCents: 9000, openDebts: 3, lastPaidAt: "2026-11-10T10:00:00Z" };
const PLD = { clubCustomerId: "cc2", name: "PLD", openCents: 0, openDebts: 0, lastPaidAt: null };

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <OpenAccounts clubId="c1" />
    </QueryClientProvider>,
  );
  return { user, invalidate };
}
/** La fila de una cuenta, ya cargada. */
const rowOf = async (name: string) =>
  within(await screen.findByRole("table", { name: "Cuentas abiertas" })).getByRole("rowheader", { name: new RegExp(name) }).closest("tr") as HTMLElement;

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  access.cash = true;
  access.accounts = true;
  zone.timeZone = "Europe/Madrid";
  ledger.openAccounts.list.mockResolvedValue([RODRI, PLD]);
});

describe("lista", () => {
  it("lista lo que debe cada una y cuándo pagó por última vez, con el enlace a su ficha", async () => {
    renderSection();
    const rodri = await rowOf("Rodri");
    expect(within(rodri).getByRole("link", { name: "Rodri" })).toHaveAttribute("href", "/mi-club/clientes/cc1");
    expect(rodri).toHaveTextContent("90,00 €");
    expect(rodri).toHaveTextContent("3 deudas");
    expect(rodri).toHaveTextContent("10/11/2026");
    const pld = await rowOf("PLD");
    expect(pld).toHaveTextContent("Todavía no se le ha cobrado");
    expect(pld).toHaveTextContent("0 deudas");
  });

  it("una sola deuda se dice en singular", async () => {
    ledger.openAccounts.list.mockResolvedValue([{ ...RODRI, openDebts: 1 }]);
    renderSection();
    expect(await rowOf("Rodri")).toHaveTextContent("1 deuda");
  });

  it("sin deudas abiertas, «Cobrar» no se puede pulsar", async () => {
    renderSection();
    expect(within(await rowOf("PLD")).getByRole("button", { name: "Cobrar la cuenta de PLD" })).toBeDisabled();
    expect(within(await rowOf("Rodri")).getByRole("button", { name: "Cobrar la cuenta de Rodri" })).toBeEnabled();
  });

  it("sin clientes con la cuenta abierta lo dice", async () => {
    ledger.openAccounts.list.mockResolvedValueOnce([]);
    renderSection();
    expect(await screen.findByText("Ningún cliente tiene la cuenta abierta")).toBeInTheDocument();
  });

  it("si la lista falla, dice qué no ha cargado y «Reintentar» la pide otra vez", async () => {
    ledger.openAccounts.list.mockRejectedValueOnce(new Error("x"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar las cuentas abiertas")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await rowOf("Rodri")).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto", () => {
    ledger.openAccounts.list.mockReturnValueOnce(new Promise(() => {}));
    renderSection();
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
  });

  it("si aún no se sabe la zona horaria, no inventa la fecha del último pago", async () => {
    zone.timeZone = null;
    renderSection();
    expect(await rowOf("Rodri")).not.toHaveTextContent("10/11/2026");
  });
});

describe("cobrar", () => {
  it("«Cobrar» pide sus deudas abiertas y abre el cobro con el total", async () => {
    ledger.openAccounts.list.mockResolvedValue([{ ...RODRI, openCents: 1500, openDebts: 2 }]);
    debts.list.mockResolvedValue([
      { key: "customer:cc1", name: "Rodri", clubCustomerId: "cc1", openCents: 1500, debts: [
        { id: "d1", status: "OPEN", amountCents: 1000 }, { id: "d2", status: "OPEN", amountCents: 500 },
      ] },
    ]);
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la cuenta de Rodri" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(debts.list).toHaveBeenCalledWith("c1", "OPEN", "cc1");
    expect(dialog).toHaveAccessibleDescription("Rodri · 2 deudas");
    expect(within(dialog).getByRole("button", { name: "Cobrar 15,00 €" })).toBeInTheDocument();
  });

  it("solo cobra las abiertas de ese cliente", async () => {
    debts.list.mockResolvedValue([
      { key: "customer:cc1", name: "Rodri", clubCustomerId: "cc1", openCents: 1000, debts: [
        { id: "d1", status: "OPEN", amountCents: 1000 }, { id: "d9", status: "PAID", amountCents: 700 },
      ] },
    ]);
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 1000, debts: [] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la cuenta de Rodri" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(dialog).toHaveAccessibleDescription("Rodri · 1 deuda");
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1"], method: "CASH" }));
  });

  it("si al pedirlas ya no debe nada, lo dice y no abre el cobro", async () => {
    debts.list.mockResolvedValue([{ key: "customer:cc1", name: "Rodri", clubCustomerId: "cc1", openCents: 0, debts: [] }]);
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la cuenta de Rodri" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("No debe nada ahora mismo"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si pedir las deudas falla, lo dice", async () => {
    debts.list.mockRejectedValueOnce(new ApiError("Cuentas no está activado", 403, "ACCOUNTS_DISABLED"));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la cuenta de Rodri" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("cerrar y abrir una cuenta", () => {
  // Revisión de C6: cerrar la cuenta cambia el plazo de sus deudas nuevas, así que un Intro de más no debe cerrarla:
  // el diálogo se abre desde el menú «⋯» y el foco tiene que quedarse en «Cancelar», dentro de él.
  it("«¿Cerrar la cuenta abierta?» pide confirmar, con el foco en «Cancelar», y no cierra nada al abrirse", async () => {
    const { user } = renderSection();
    await user.click(await within(await rowOf("Rodri")).findByRole("button", { name: "Más acciones de Rodri" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cerrar la cuenta abierta" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Cerrar la cuenta abierta de Rodri?" });
    expect(dialog).toHaveAccessibleDescription(/Sus deudas actuales se quedan como están \(de largo plazo\)/);
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Cerrar cuenta" })).not.toHaveFocus();
    expect(ledger.openAccounts.set).not.toHaveBeenCalled();
  });

  it("cerrarla la manda apagada, avisa y recarga", async () => {
    ledger.openAccounts.set.mockResolvedValue({ clubCustomerId: "cc1", openAccount: false, converted: 0 });
    const { user, invalidate } = renderSection();
    await user.click(await within(await rowOf("Rodri")).findByRole("button", { name: "Más acciones de Rodri" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cerrar la cuenta abierta" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cerrar cuenta" }));
    await waitFor(() => expect(ledger.openAccounts.set).toHaveBeenCalledWith("c1", "cc1", false));
    expect(toast.success).toHaveBeenCalledWith("Cuenta abierta apagada. Sus deudas actuales se quedan como están");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ledger", "c1", "open-accounts"] });
  });

  it("cancelar no la cierra", async () => {
    const { user } = renderSection();
    await user.click(await within(await rowOf("Rodri")).findByRole("button", { name: "Más acciones de Rodri" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cerrar la cuenta abierta" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(ledger.openAccounts.set).not.toHaveBeenCalled();
  });

  it("si cerrarla falla, dice el motivo", async () => {
    ledger.openAccounts.set.mockRejectedValueOnce(new Error("No se ha podido cerrar"));
    const { user } = renderSection();
    await user.click(await within(await rowOf("Rodri")).findByRole("button", { name: "Más acciones de Rodri" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cerrar la cuenta abierta" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cerrar cuenta" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido cerrar"));
  });

  it("abrir una cuenta elige un cliente y lo manda encendido, avisando de las deudas que pasan a largo plazo", async () => {
    ledger.openAccounts.list.mockResolvedValue([]);
    ledger.openAccounts.set.mockResolvedValue({ clubCustomerId: "cc9", openAccount: true, converted: 2 });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Abrir una cuenta" }));
    const dialog = await screen.findByRole("dialog", { name: "Abrir una cuenta" });
    // Sin cliente elegido no se puede abrir
    expect(within(dialog).getByRole("button", { name: "Abrir cuenta" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Elegir cliente" }));
    await user.click(within(dialog).getByRole("button", { name: "Abrir cuenta" }));
    await waitFor(() => expect(ledger.openAccounts.set).toHaveBeenCalledWith("c1", "cc9", true));
    expect(toast.success).toHaveBeenCalledWith("Cuenta abierta. 2 deudas pasan a largo plazo");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Abrir una cuenta" })).not.toBeInTheDocument());
  });

  it("una cuenta sin deudas que convertir dice solo «Cuenta abierta»", async () => {
    ledger.openAccounts.set.mockResolvedValue({ clubCustomerId: "cc9", openAccount: true, converted: 0 });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Abrir una cuenta" }));
    const dialog = await screen.findByRole("dialog", { name: "Abrir una cuenta" });
    await user.click(within(dialog).getByRole("button", { name: "Elegir cliente" }));
    await user.click(within(dialog).getByRole("button", { name: "Abrir cuenta" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuenta abierta"));
  });

  it("una sola deuda convertida se dice en singular", async () => {
    ledger.openAccounts.set.mockResolvedValue({ clubCustomerId: "cc9", openAccount: true, converted: 1 });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Abrir una cuenta" }));
    const dialog = await screen.findByRole("dialog", { name: "Abrir una cuenta" });
    await user.click(within(dialog).getByRole("button", { name: "Elegir cliente" }));
    await user.click(within(dialog).getByRole("button", { name: "Abrir cuenta" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuenta abierta. 1 deuda pasa a largo plazo"));
  });
});

describe("permisos", () => {
  it("sin el área accounts (solo la caja) se ve la lista y se cobra, pero no se abre ni se cierra", async () => {
    access.accounts = false;
    renderSection();
    const rodri = await rowOf("Rodri");
    expect(within(rodri).getByRole("button", { name: "Cobrar la cuenta de Rodri" })).toBeEnabled();
    expect(within(rodri).queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir una cuenta" })).not.toBeInTheDocument();
  });

  it("sin acceso a la caja no se cobra, y abrir y cerrar siguen", async () => {
    access.cash = false;
    renderSection();
    const rodri = await rowOf("Rodri");
    expect(within(rodri).queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
    expect(within(rodri).getByRole("button", { name: "Más acciones de Rodri" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir una cuenta" })).toBeInTheDocument();
  });

  it("sin ninguno de los dos, solo se lee: ni columna de acciones", async () => {
    access.cash = false;
    access.accounts = false;
    renderSection();
    await rowOf("Rodri");
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
