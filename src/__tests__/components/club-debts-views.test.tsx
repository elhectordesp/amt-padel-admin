/**
 * Las deudas del club fuera de «Cuentas»: «Deudas que avisan hoy» de la portada
 * y la ficha del cliente. Las de «Sin cobrar» de la Caja están en
 * `components/caja-a/caja-pending.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const access = vi.hoisted(() => ({ enabled: true, cash: true }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => access.enabled }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: ["OWNER"], can: () => access.cash }),
}));
const debts = vi.hoisted(() => ({ list: vi.fn(), warnings: vi.fn(), pay: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners: { list: vi.fn().mockResolvedValue([]) } },
}));
vi.mock("@/lib/services/bookings", () => ({ bookingsService: { bookings: { markPaid: vi.fn() } } }));
vi.mock("@/lib/services/admin", () => ({ adminService: { registrations: { updatePayment: vi.fn() } } }));

import { CustomerDebtsSection } from "@/components/admin/customer-debts-section";
import { DebtWarningsNotice } from "@/components/admin/debt-warnings-notice";

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  );

describe("DebtWarningsNotice (portada)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.enabled = true;
    access.cash = true;
  });

  it("lista las deudas que avisan hoy, el último día resaltado", async () => {
    debts.warnings.mockResolvedValue([
      { id: "d1", name: "Ana", amountCents: 450, dayNumber: 9, lastDay: false, concept: "Bolas" },
      { id: "d2", name: "Pablo", amountCents: 900, dayNumber: 10, lastDay: true, concept: "Cañas" },
    ]);
    wrap(<DebtWarningsNotice clubId="c1" />);
    expect(await screen.findByText("Deudas que avisan hoy")).toBeInTheDocument();
    expect(screen.getByText("Día 9")).toBeInTheDocument();
    expect(screen.getByText("Último día")).toBeInTheDocument();
    expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/caja");
  });

  it("si la petición falla, enseña el error y no un vacío", async () => {
    debts.warnings.mockRejectedValue(new Error("caído"));
    wrap(<DebtWarningsNotice clubId="c1" />);
    expect(await screen.findByText("No se pudieron cargar los avisos de deudas")).toBeInTheDocument();
  });

  it("sin avisos no sale; sin el módulo o sin la caja no pide nada", async () => {
    debts.warnings.mockResolvedValue([]);
    wrap(<DebtWarningsNotice clubId="c1" />);
    await waitFor(() => expect(debts.warnings).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Deudas que avisan hoy")).not.toBeInTheDocument();
    access.enabled = false;
    wrap(<DebtWarningsNotice clubId="c1" />);
    access.enabled = true;
    access.cash = false;
    wrap(<DebtWarningsNotice clubId="c1" />);
    expect(debts.warnings).toHaveBeenCalledTimes(1);
  });
});

describe("CustomerDebtsSection (ficha del cliente)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.enabled = true;
    access.cash = true;
  });

  it("enseña sus deudas y lo que sigue abierto", async () => {
    debts.list.mockResolvedValue([{
      key: "customer:c1", name: "Ana", clubCustomerId: "c1", openCents: 450,
      debts: [
        { id: "d1", concept: "Bolas", amountCents: 450, debtDate: "2026-12-01", status: "OPEN", longTerm: false, dayNumber: 5, lastDay: false },
        { id: "d2", concept: "Cañas", amountCents: 900, debtDate: "2026-11-01", status: "PAID", longTerm: false, dayNumber: 40, lastDay: false },
      ],
    }]);
    wrap(<CustomerDebtsSection clubId="c1" customerId="cc1" />);
    expect(await screen.findByText("Bolas")).toBeInTheDocument();
    expect(debts.list).toHaveBeenCalledWith("c1", "ALL", "cc1");
    expect(screen.getByText("4,50 €", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("Cobrada")).toBeInTheDocument();
  });

  it("si la petición falla, enseña el error y no un «no debe nada»", async () => {
    debts.list.mockRejectedValue(new Error("caído"));
    wrap(<CustomerDebtsSection clubId="c1" customerId="cc1" />);
    expect(await screen.findByText("No se pudieron cargar las deudas del cliente")).toBeInTheDocument();
  });

  it("un cliente sin deudas no la enseña", async () => {
    debts.list.mockResolvedValue([]);
    wrap(<CustomerDebtsSection clubId="c1" customerId="cc1" />);
    await waitFor(() => expect(debts.list).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText("Deudas")).not.toBeInTheDocument());
  });
});
