/**
 * La cuenta abierta en la ficha del cliente (`CustomerOpenAccount`, F8 fase 2; R2b E8 en A).
 * Port de `customer-open-account.test.tsx` (2 casos): se enciende con el interruptor y avisa
 * de las deudas que pasan a largo plazo; sin el permiso de cuentas o con el módulo apagado,
 * no aparece. Cambia a propósito el control: un `Switch` (se aplica al momento, no es una
 * casilla del formulario), que se ve encendido mientras responde y no deja volver a cambiarlo.
 * La lista de cuentas abiertas, los fijos y las categorías tienen sus tests en
 * `cuentas-a-open-accounts`, `cuentas-a-ledger-recurring` y `cuentas-a-ledger-categories`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const access = vi.hoisted(() => ({ canAccounts: true, accountsOn: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: ["OWNER"], can: () => access.canAccounts }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => access.accountsOn,
}));
const ledger = vi.hoisted(() => ({ openAccounts: { set: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));

import { CustomerOpenAccount } from "@/components/admin/clientes-a/customer-open-account";
import { clubCustomersQK, type ClubCustomerDetail } from "@/lib/services/club-customers";
import { toast } from "@/lib/toast";

function wrap(ui: React.ReactNode, qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  return { qc, ...render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>) };
}

beforeEach(() => {
  vi.clearAllMocks();
  access.canAccounts = true;
  access.accountsOn = true;
});

describe("cuenta abierta en la ficha del cliente", () => {
  it("se enciende con el interruptor y avisa de las deudas que pasan a largo plazo", async () => {
    ledger.openAccounts.set.mockResolvedValue({ clubCustomerId: "cc1", openAccount: true, converted: 2 });
    wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    await waitFor(() => expect(ledger.openAccounts.set).toHaveBeenCalledWith("c1", "cc1", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuenta abierta. 2 deudas pasan a largo plazo"));
  });

  it("sin el permiso de cuentas o con el módulo apagado, no aparece", () => {
    access.canAccounts = false;
    const { container, rerender, qc } = wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    expect(container).toBeEmptyDOMElement();
    access.canAccounts = true;
    access.accountsOn = false;
    rerender(
      <QueryClientProvider client={qc}>
        <CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("switch", { name: "Cuenta abierta" })).not.toBeInTheDocument();
  });

  it("con una sola deuda el aviso va en singular", async () => {
    wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    ledger.openAccounts.set.mockResolvedValueOnce({ clubCustomerId: "cc1", openAccount: true, converted: 1 });
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith("Cuenta abierta. 1 deuda pasa a largo plazo"));
  });

  it("sin deudas que convertir, solo «Cuenta abierta»; y al apagarla, «Cuenta abierta apagada»", async () => {
    const { rerender, qc } = wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    ledger.openAccounts.set.mockResolvedValueOnce({ clubCustomerId: "cc1", openAccount: true, converted: 0 });
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith("Cuenta abierta"));

    rerender(
      <QueryClientProvider client={qc}>
        <CustomerOpenAccount clubId="c1" customerId="cc1" openAccount />
      </QueryClientProvider>,
    );
    ledger.openAccounts.set.mockResolvedValueOnce({ clubCustomerId: "cc1", openAccount: false, converted: 0 });
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    await waitFor(() => expect(ledger.openAccounts.set).toHaveBeenLastCalledWith("c1", "cc1", false));
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith("Cuenta abierta apagada"));
  });

  it("mientras responde se ve lo pedido y no se puede cambiar otra vez (un doble toque no manda dos)", async () => {
    ledger.openAccounts.set.mockReturnValue(new Promise(() => {}));
    wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    const toggle = screen.getByRole("switch", { name: "Cuenta abierta" });
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByRole("switch", { name: "Cuenta abierta" })).toBeChecked());
    expect(screen.getByRole("switch", { name: "Cuenta abierta" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    expect(ledger.openAccounts.set).toHaveBeenCalledTimes(1);
  });

  it("al responder, la ficha en caché ya trae el valor nuevo sin esperar a la recarga", async () => {
    ledger.openAccounts.set.mockResolvedValue({ clubCustomerId: "cc1", openAccount: true, converted: 0 });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(clubCustomersQK.detail("c1", "cc1"), { id: "cc1", name: "Ana", openAccount: false, bookings: [] });
    wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />, qc);
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    await waitFor(() =>
      expect(qc.getQueryData<ClubCustomerDetail>(clubCustomersQK.detail("c1", "cc1"))?.openAccount).toBe(true),
    );
  });

  it("si el back lo rechaza, dice su mensaje y no cambia nada", async () => {
    ledger.openAccounts.set.mockRejectedValue(new Error("No se pudo cambiar la cuenta abierta"));
    wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    fireEvent.click(screen.getByRole("switch", { name: "Cuenta abierta" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("switch", { name: "Cuenta abierta" })).not.toBeChecked());
  });
});
