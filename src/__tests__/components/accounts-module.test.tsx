/**
 * Módulo «Cuentas» (M1) fuera de la hoja de cobro: el interruptor de AMT y el
 * menú «Cuentas». El bono y los puntos de las partes del calendario se prueban
 * en `reservas-a/`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const accounts = vi.hoisted(() => ({ setEnabled: vi.fn(), setTreasuryEnabled: vi.fn() }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { ClubAccountsToggle, ClubTreasuryToggle } from "@/components/admin/amt-a/club-accounts-toggle";
import { navForRole } from "@/components/admin/sidebar";
import { toast } from "@/lib/toast";

function withQuery(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("interruptor del módulo (AMT)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("apagado, al pulsarlo lo enciende en ese club y lo avisa", async () => {
    accounts.setEnabled.mockResolvedValue({ accountsEnabled: true });
    withQuery(<ClubAccountsToggle clubId="club-9" enabled={false} />);
    const toggle = screen.getByRole("switch", { name: "Módulo Cuentas" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    await waitFor(() => expect(accounts.setEnabled).toHaveBeenCalledWith("club-9", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Módulo Cuentas activado"));
  });

  it("encendido, al pulsarlo lo apaga", async () => {
    accounts.setEnabled.mockResolvedValue({ accountsEnabled: false });
    withQuery(<ClubAccountsToggle clubId="club-9" enabled />);
    const toggle = screen.getByRole("switch", { name: "Módulo Cuentas" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    await waitFor(() => expect(accounts.setEnabled).toHaveBeenCalledWith("club-9", false));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Módulo Cuentas desactivado"));
  });

  it("si el back lo rechaza, enseña el error y no dice que está hecho", async () => {
    accounts.setEnabled.mockRejectedValue(new Error("Solo AMT"));
    withQuery(<ClubAccountsToggle clubId="club-9" enabled={false} />);
    fireEvent.click(screen.getByRole("switch", { name: "Módulo Cuentas" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Solo AMT"));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("interruptor de «Socios y tesorería» (AMT)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("apagado y con Cuentas encendido, al pulsarlo enciende la tesorería de ese club", async () => {
    accounts.setTreasuryEnabled.mockResolvedValue({ treasuryEnabled: true });
    withQuery(<ClubTreasuryToggle clubId="club-9" enabled={false} accountsEnabled />);
    const toggle = screen.getByRole("switch", { name: "Socios y tesorería" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    await waitFor(() => expect(accounts.setTreasuryEnabled).toHaveBeenCalledWith("club-9", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Socios y tesorería activados"));
  });

  it("sin Cuentas no se puede encender, pero encendida siempre se puede apagar", async () => {
    const { unmount } = withQuery(<ClubTreasuryToggle clubId="club-9" enabled={false} accountsEnabled={false} />);
    // El interruptor de A no es un <button>: se apaga con aria-disabled
    expect(screen.getByRole("switch", { name: "Socios y tesorería" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Necesita el módulo Cuentas encendido")).toBeInTheDocument();
    unmount();
    accounts.setTreasuryEnabled.mockResolvedValue({ treasuryEnabled: false });
    withQuery(<ClubTreasuryToggle clubId="club-9" enabled accountsEnabled={false} />);
    fireEvent.click(screen.getByRole("switch", { name: "Socios y tesorería" }));
    await waitFor(() => expect(accounts.setTreasuryEnabled).toHaveBeenCalledWith("club-9", false));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Socios y tesorería desactivados"));
  });

  it("si el back lo rechaza (Cuentas se apagó a la vez), enseña el texto del código", async () => {
    accounts.setTreasuryEnabled.mockRejectedValue(Object.assign(new Error("x"), { code: "TREASURY_NEEDS_ACCOUNTS" }));
    withQuery(<ClubTreasuryToggle clubId="club-9" enabled={false} accountsEnabled />);
    fireEvent.click(screen.getByRole("switch", { name: "Socios y tesorería" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("encender el módulo Cuentas")));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("menú «Cuentas»", () => {
  const labels = (accountsEnabled?: boolean) =>
    navForRole("club", { can: () => true }, accountsEnabled).map((i) => i.label);

  it("sale solo con el módulo encendido", () => {
    expect(labels(true)).toContain("Cuentas");
    expect(labels(false)).not.toContain("Cuentas");
    expect(labels()).not.toContain("Cuentas");
  });

  it("solo propietario y gestor lo ven", () => {
    const only = (areas: string[]) => ({ can: (area: string) => areas.includes(area) });
    // El área «accounts» la dan propietario y gestor (lib/club-permissions); recepción no
    expect(navForRole("club", only(["accounts"]), true).map((i) => i.label)).toContain("Cuentas");
    expect(navForRole("club", only(["cash", "bookings"]), true).map((i) => i.label)).not.toContain("Cuentas");
  });
});
