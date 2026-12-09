/**
 * La campana del tema A (spec R1 §3.3): botón con nombre («Avisos, 2 sin
 * leer»), panel de base-ui dentro del tema A, y al pulsar un aviso va a su
 * página y lo marca leído; «Marcar todas como leídas».
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/link", () => ({
  default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: () => void }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));
const svc = vi.hoisted(() => ({ list: vi.fn(), markRead: vi.fn() }));
vi.mock("@/lib/services/club-notices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-notices")>()),
  clubNoticesService: svc,
}));

import { NoticesBell } from "@/components/shell/notices-bell";

const NOTICES = {
  unread: 2,
  items: [
    { id: "n1", type: "club_booking_created", title: "Reserva nueva", body: "Pista 1, 18:00", read: false, createdAt: "2026-12-09T10:00:00Z", bookingId: "b1" },
    { id: "n2", type: "club_registration_created", title: "Inscripción nueva", body: "Open Navidad", read: false, createdAt: "2026-12-09T09:00:00Z", tournamentId: "t1" },
  ],
};

function renderBell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a" data-testid="tema-a">
        <NoticesBell clubId="c1" />
      </div>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  svc.list.mockResolvedValue(NOTICES);
  svc.markRead.mockResolvedValue(undefined);
});

describe("NoticesBell", () => {
  it("dice cuántos hay sin leer y abre el panel dentro del tema A", async () => {
    renderBell();
    const bell = await screen.findByRole("button", { name: "Avisos, 2 sin leer" });
    await userEvent.click(bell);
    const panel = await screen.findByRole("dialog", { name: "Avisos" });
    expect(screen.getByTestId("tema-a").contains(panel)).toBe(true);
    expect(within(panel).getByText("Reserva nueva")).toBeInTheDocument();
    expect(within(panel).getAllByText("Sin leer")).toHaveLength(2);
  });

  it("al pulsar un aviso lo marca leído y cierra el panel", async () => {
    renderBell();
    await userEvent.click(await screen.findByRole("button", { name: "Avisos, 2 sin leer" }));
    const panel = await screen.findByRole("dialog", { name: "Avisos" });
    await userEvent.click(within(panel).getByText("Reserva nueva"));
    expect(svc.markRead).toHaveBeenCalledWith("c1", ["n1"]);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Avisos" })).not.toBeInTheDocument());
  });

  it("«Marcar todas como leídas»", async () => {
    renderBell();
    await userEvent.click(await screen.findByRole("button", { name: "Avisos, 2 sin leer" }));
    const panel = await screen.findByRole("dialog", { name: "Avisos" });
    await userEvent.click(within(panel).getByRole("button", { name: "Marcar todas como leídas" }));
    expect(svc.markRead).toHaveBeenCalledWith("c1", undefined);
  });

  it("sin avisos sin leer, solo «Avisos»", async () => {
    svc.list.mockResolvedValue({ unread: 0, items: [] });
    renderBell();
    await waitFor(() => expect(svc.list).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Avisos" })).toBeInTheDocument();
  });
});
