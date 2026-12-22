/**
 * Jugadores en A (R5 E2), lo que la tabla nueva añade al port de `jugadores-page`: el orden y los
 * filtros se piden al back y vuelven a la primera página, la tabla pasa por sus estados (error,
 * vacía, sin resultados con «Quitar filtros») y «Invitar pendientes» sale con su cuenta.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { stubWidth } from "../inscripciones-a/render-a";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
vi.mock("@/lib/use-role", async () => {
  const actual = await vi.importActual<typeof import("@/lib/use-role")>("@/lib/use-role");
  return { ...actual, useRole: () => ({ role: "admin", clubId: null }) };
});
vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));
const playersMock = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), bulkInvite: vi.fn(), deleted: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { players: playersMock } }));

import JugadoresPage from "../../../../app/(a)/jugadores/page";

const player = (id: string, name: string) => ({
  id, name, gender: "F", hasGender: true, level: "3a", played: 10, wins: 6, points: 1200, trend: "up",
});
const pageOf = (data: unknown[], total = data.length) => ({ data, total, page: 1, pageSize: 50 });

/** La última petición de la lista (no la del recuento de pendientes). */
const lastListCall = () => {
  const calls = playersMock.list.mock.calls.map((c) => c[0]).filter((q) => q?.activationStatus !== "unactivated" || q?.pageSize !== 1);
  return calls[calls.length - 1];
};

function renderPage() {
  stubWidth(1280);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <JugadoresPage />
    </QueryClientProvider>,
  );
  return { user };
}

describe("JugadoresPage en A — orden y filtros", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    playersMock.list.mockImplementation(async (q: { activationStatus?: string; pageSize?: number }) =>
      q.activationStatus === "unactivated" && q.pageSize === 1 ? pageOf([], 0) : pageOf([player("p-1", "Ana López")]),
    );
  });

  it("empieza por puntos de mayor a menor y la cabecera de la columna lo dice", async () => {
    renderPage();
    await screen.findByRole("link", { name: "Ana López" });

    expect(lastListCall()).toMatchObject({ page: 1, sortBy: "points", sortDir: "desc" });
    expect(screen.getByRole("button", { name: "Puntos, de mayor a menor" })).toBeInTheDocument();
  });

  it("pulsar otra columna ordena por ella de menor a mayor; pulsarla otra vez, al revés", async () => {
    const { user } = renderPage();
    await screen.findByRole("link", { name: "Ana López" });

    await user.click(screen.getByRole("button", { name: "Jugador" }));
    await waitFor(() => expect(lastListCall()).toMatchObject({ sortBy: "name", sortDir: "asc" }));

    await user.click(screen.getByRole("button", { name: "Jugador, de menor a mayor" }));
    await waitFor(() => expect(lastListCall()).toMatchObject({ sortBy: "name", sortDir: "desc" }));
  });

  it("cada filtro llega al back, y «Quitar filtros» los deshace cuando no sale nadie", async () => {
    const { user } = renderPage();
    await screen.findByRole("link", { name: "Ana López" });

    playersMock.list.mockImplementation(async (q: { activationStatus?: string; pageSize?: number }) =>
      q.activationStatus === "unactivated" && q.pageSize === 1 ? pageOf([], 0) : pageOf([]),
    );
    await user.click(screen.getByRole("button", { name: "Fem." }));
    await user.selectOptions(screen.getByLabelText("Categoría"), "2a");
    await user.click(screen.getByRole("button", { name: "Caducadas" }));

    await waitFor(() =>
      expect(lastListCall()).toMatchObject({ gender: "F", level: "2a", activationStatus: "invite_expired", page: 1 }),
    );
    expect(await screen.findByText("Ningún jugador coincide con los filtros.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() => expect(lastListCall()).toMatchObject({ gender: undefined, level: undefined, activationStatus: undefined }));
  });
});

describe("JugadoresPage en A — estados y acciones", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sin jugadores ni filtros, lo dice y no ofrece quitar nada", async () => {
    playersMock.list.mockResolvedValue(pageOf([]));
    renderPage();

    expect(await screen.findByText("No se encontraron jugadores")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar filtros" })).not.toBeInTheDocument();
  });

  it("si falla la carga, dice el error y «Reintentar» vuelve a pedirla", async () => {
    playersMock.list.mockRejectedValueOnce(new Error("sin conexión")).mockRejectedValueOnce(new Error("sin conexión"));
    playersMock.list.mockResolvedValue(pageOf([player("p-1", "Ana López")]));
    const { user } = renderPage();

    expect(await screen.findByText("Error al cargar los jugadores")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("link", { name: "Ana López" })).toBeInTheDocument();
  });

  it("«Invitar pendientes» lleva su cuenta y los invita a todos", async () => {
    playersMock.list.mockImplementation(async (q: { activationStatus?: string; pageSize?: number }) =>
      q.activationStatus === "unactivated" && q.pageSize === 1 ? pageOf([], 3) : pageOf([player("p-1", "Ana López")]),
    );
    playersMock.bulkInvite.mockResolvedValue({ sent: 2, total: 3 });
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Invitar pendientes (3)" }));

    await waitFor(() => expect(playersMock.bulkInvite).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Invitaciones enviadas: 2 de 3"));
  });

  it("el aviso de acceso sale bajo el nombre de quien no puede entrar a la app", async () => {
    playersMock.list.mockResolvedValue(pageOf([
      { ...player("p-1", "Ana López"), activationStatus: "pending_invite" },
      { ...player("p-2", "Bea Ruiz"), activationStatus: "invite_expired" },
    ]));
    renderPage();

    const ana = (await screen.findByRole("link", { name: "Ana López" })).closest("th") as HTMLElement;
    expect(within(ana).getByText("Sin acceso a la app — añadir email")).toBeInTheDocument();
    const bea = screen.getByRole("link", { name: "Bea Ruiz" }).closest("th") as HTMLElement;
    expect(within(bea).getByText("Invitación caducada — reenviarla")).toBeInTheDocument();
  });
});
