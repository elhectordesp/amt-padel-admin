/**
 * La cuenta abierta en la ficha del cliente (`CustomerOpenAccount`, F8 fase 2): el interruptor
 * y el aviso de las deudas que pasan a largo plazo, y que no aparece sin el permiso de cuentas o
 * con el módulo apagado. La lista de cuentas abiertas, los fijos y las categorías tienen sus
 * tests en `cuentas-a-open-accounts`, `cuentas-a-ledger-recurring` y `cuentas-a-ledger-categories`.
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

import { CustomerOpenAccount } from "@/components/admin/customer-open-account";
import { toast } from "@/lib/toast";

function wrap(ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  );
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
    fireEvent.click(screen.getByLabelText("Cuenta abierta"));
    await waitFor(() => expect(ledger.openAccounts.set).toHaveBeenCalledWith("c1", "cc1", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuenta abierta. 2 deudas pasan a largo plazo"));
  });

  it("sin el permiso de cuentas o con el módulo apagado, no aparece", () => {
    access.canAccounts = false;
    const { container, rerender } = wrap(<CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />);
    expect(container).toBeEmptyDOMElement();
    access.canAccounts = true;
    access.accountsOn = false;
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <CustomerOpenAccount clubId="c1" customerId="cc1" openAccount={false} />
      </QueryClientProvider>,
    );
    expect(screen.queryByLabelText("Cuenta abierta")).not.toBeInTheDocument();
  });
});
