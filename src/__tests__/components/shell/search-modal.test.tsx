/**
 * La búsqueda del tema A (spec R1 §3.3): Ctrl K y «/» la abren, los resultados
 * van agrupados (Clientes, Torneos y ligas; Jugadores solo para AMT), las
 * flechas los recorren, Intro abre el elegido y Escape cierra.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  role: "club" as "club" | "admin",
  can: (() => true) as (area: string, level?: string) => boolean,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: state.role, clubId: state.role === "club" ? "c1" : null }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: state.can }) }));

const svc = vi.hoisted(() => ({
  listEveryKind: vi.fn(),
  players: vi.fn(),
  customers: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({
  adminService: { tournaments: { listEveryKind: svc.listEveryKind }, players: { list: svc.players } },
}));
vi.mock("@/lib/services/club-customers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: { list: svc.customers },
}));

import { ShellSearchModal } from "@/components/shell/search-modal";
import { SearchProvider } from "@/components/admin/search-context";

const TOURNAMENTS = [
  { id: "t1", name: "Open Navidad Ribera", startDate: "2026-12-12T00:00:00Z", endDate: "2026-12-13T00:00:00Z", club: { name: "Club Ribera" } },
  { id: "l1", kind: "LEAGUE", name: "Liga Navidad", startDate: "2026-12-01T00:00:00Z", endDate: "2027-03-01T00:00:00Z", club: { name: "Club Ribera" } },
];

function renderSearch() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SearchProvider>
        <input aria-label="Otro campo" />
        <ShellSearchModal />
      </SearchProvider>
    </QueryClientProvider>,
  );
}

async function openAndType(text: string) {
  const user = userEvent.setup();
  renderSearch();
  await user.keyboard("{Control>}k{/Control}");
  const dialog = await screen.findByRole("dialog", { name: "Buscar" });
  const input = within(dialog).getByRole("combobox", { name: "Buscar" });
  await waitFor(() => expect(input).toHaveFocus());
  await user.type(input, text);
  return { user, dialog, input };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "club";
  state.can = () => true;
  svc.listEveryKind.mockResolvedValue(TOURNAMENTS);
  svc.players.mockResolvedValue({ data: [{ id: "p1", name: "Navidad Pérez", gender: "M", level: "4a", points: 1200 }] });
  svc.customers.mockResolvedValue({
    items: [{ id: "k1", name: "Nati Navarro", phone: "612345678", email: null }],
    total: 1, page: 1, pageSize: 4,
  });
});

describe("ShellSearchModal", () => {
  it("club: clientes y torneos y ligas, agrupados; sin jugadores", async () => {
    const { dialog } = await openAndType("Na");
    const list = within(dialog).getByRole("listbox", { name: "Resultados" });
    await within(list).findByRole("option", { name: /Nati Navarro/ });
    expect(within(list).getByRole("group", { name: "Clientes" })).toBeInTheDocument();
    expect(within(list).getByRole("group", { name: "Torneos y ligas" })).toBeInTheDocument();
    expect(within(list).queryByRole("group", { name: "Jugadores" })).not.toBeInTheDocument();
    expect(within(list).getByRole("option", { name: /Nati Navarro/ })).toHaveTextContent("612 345 678");
    expect(svc.customers).toHaveBeenCalledWith("c1", { q: "Na", pageSize: 4 });
    expect(svc.players).not.toHaveBeenCalled();
  });

  it("sin el área de clientes no los pide; sin la de torneos, tampoco los torneos", async () => {
    state.can = (area) => area !== "customers" && area !== "tournaments";
    await openAndType("Navidad");
    await screen.findByText("Sin resultados para «Navidad»");
    expect(svc.customers).not.toHaveBeenCalled();
    expect(svc.listEveryKind).not.toHaveBeenCalled();
  });

  it("AMT: torneos y jugadores, sin clientes", async () => {
    state.role = "admin";
    const { dialog } = await openAndType("Navidad");
    await within(dialog).findByRole("option", { name: /Navidad Pérez/ });
    expect(within(dialog).getByRole("group", { name: "Jugadores" })).toBeInTheDocument();
    expect(svc.customers).not.toHaveBeenCalled();
  });

  it("las flechas recorren los resultados e Intro abre el elegido", async () => {
    // Solo torneos: así el orden no depende de cuándo llegan los clientes
    state.can = (area) => area !== "customers";
    const { user, dialog, input } = await openAndType("Navidad");
    const first = await within(dialog).findByRole("option", { name: /Open Navidad Ribera/ });
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    expect(first).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowDown}");
    const second = within(dialog).getByRole("option", { name: /Liga Navidad/ });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", second.id);

    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/ligas/l1");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
  });

  it("Escape cierra; Ctrl K la abre y la cierra", async () => {
    const { user } = await openAndType("x");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Buscar" })).toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
  });

  it("«/» la abre, salvo si se está escribiendo en un campo", async () => {
    const user = userEvent.setup();
    renderSearch();
    await user.click(screen.getByRole("textbox", { name: "Otro campo" }));
    await user.keyboard("/");
    expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Otro campo" })).toHaveValue("/");

    (document.activeElement as HTMLElement).blur();
    await user.keyboard("/");
    expect(await screen.findByRole("dialog", { name: "Buscar" })).toBeInTheDocument();
  });
});
