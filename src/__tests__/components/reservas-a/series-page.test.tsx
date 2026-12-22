/**
 * Las reservas fijas en el diseño nuevo (R2a E3, puntos 1 y 7):
 * - cabecera «Reservas» con la pestaña «Fijas» activa;
 * - Activas · Terminadas, con la misma petición que hoy;
 * - la tabla: titular, día y hora, pista, fechas y cuántas quedan;
 * - la fila abre «Ver» y «⋯» tiene «Ampliar» y «Terminar» (este, al final y sin
 *   color de peligro: acaba la serie, no borra nada), con las ventanas de hoy;
 * - sigue leyendo `?serie=`, y al cerrar lo quita;
 * - quien solo lee ve la lista y «Ver», sin «⋯».
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid.
 */
import { Suspense } from "react";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/fijas",
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const series = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/services/booking-series", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-series")>()),
  bookingSeriesService: series,
}));
// Las ventanas de las fijas se usan tal cual y tienen sus tests: aquí, cuál se abre y con qué
vi.mock("@/components/admin/booking-series-detail-dialog", () => ({
  SeriesDetailDialog: ({ seriesId, onClose }: { seriesId: string; onClose: () => void }) => (
    <div role="dialog" aria-label={`Ver ${seriesId}`}>
      <button type="button" onClick={onClose}>
        Cerrar
      </button>
    </div>
  ),
}));
vi.mock("@/components/admin/booking-series-extend-dialog", () => ({
  SeriesExtendDialog: ({ series: s }: { series: { id: string } }) => <div role="dialog" aria-label={`Ampliar ${s.id}`} />,
}));
vi.mock("@/components/admin/booking-series-end-dialog", () => ({
  SeriesEndDialog: ({ series: s }: { series: { id: string } }) => <div role="dialog" aria-label={`Terminar ${s.id}`} />,
}));

import SeriesAPage from "@/app/(a)/mi-club/reservas/fijas/page";
import type { SeriesView } from "@/lib/services/booking-series";

const HUGO: SeriesView = {
  id: "s1", courtId: "p3", courtName: "Pista 3", clubCustomerId: "k1", customerName: "Hugo", weekday: 2,
  startTime: "19:30", durationMinutes: 90, startDate: "2026-10-06", endDate: "2027-03-30", endedAt: null,
  upcomingCount: 22, nextStartsAt: "2026-11-03T18:30:00.000Z",
};

function stubDesktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <Suspense fallback={null}>
        <SeriesAPage />
      </Suspense>
    </QueryClientProvider>,
  );
  return { user };
}

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  stubDesktop();
  nav.search = "";
  state.roles = ["OWNER"];
  admin.clubs.findOne.mockResolvedValue({ id: "c1", timezone: "Europe/Madrid" });
  series.list.mockResolvedValue([HUGO]);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Reservas fijas (A)", () => {
  it("cabecera «Reservas» con «Fijas» activa y la tabla de las activas", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Reservas fijas activas" });
    expect(series.list).toHaveBeenCalledWith("c1", "active");
    const tabs = screen.getByRole("navigation", { name: "Secciones de Reservas" });
    expect(within(tabs).getByRole("link", { name: "Fijas" })).toHaveAttribute("aria-current", "page");
    const row = within(table).getAllByRole("row")[1];
    expect(within(row).getByRole("rowheader")).toHaveTextContent("Hugo");
    expect(within(row).getByText("Pista 3")).toBeInTheDocument();
    expect(within(row).getByText(/22/)).toBeInTheDocument();
  });

  it("lista cada reserva fija: titular, día y hora, pista, fechas y próximas con la siguiente", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Reservas fijas activas" });
    const row = within(table).getAllByRole("row")[1];
    expect(row).toHaveTextContent("Hugo");
    expect(row).toHaveTextContent("Martes 19:30 · 90 min");
    expect(row).toHaveTextContent("Pista 3");
    expect(row).toHaveTextContent("Desde el 6/10 hasta el 30/3");
    expect(row).toHaveTextContent("22 próximas");
    expect(row).toHaveTextContent("Siguiente: mar 3 nov");
  });

  it("«Terminadas» con su estado, y sin «Terminar» ni «Ampliar»: solo «Ver»", async () => {
    series.list.mockImplementation((_c: string, status: string) =>
      Promise.resolve(status === "ended" ? [{ ...HUGO, endedAt: "2026-10-20T10:00:00.000Z", upcomingCount: 0, nextStartsAt: null }] : [HUGO]),
    );
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas fijas activas" });
    await user.click(screen.getByRole("button", { name: "Terminadas" }));
    await waitFor(() => expect(series.list).toHaveBeenLastCalledWith("c1", "ended"));
    const row = (await screen.findByText("Sin próximas")).closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("Terminada");
    expect(within(row).getByRole("button", { name: "Ver la reserva fija de Hugo" })).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("si no llega la lista, lo dice y se puede reintentar", async () => {
    series.list.mockRejectedValueOnce(new Error("Sin conexión"));
    const { user } = renderPage();
    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("table", { name: "Reservas fijas activas" })).toBeInTheDocument();
  });

  it("«Terminadas» pide las terminadas; sin ninguna, lo dice", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas fijas activas" });
    series.list.mockResolvedValue([]);
    await user.click(screen.getByRole("button", { name: "Terminadas" }));
    await waitFor(() => expect(series.list).toHaveBeenLastCalledWith("c1", "ended"));
    expect(await screen.findByText("No hay reservas fijas terminadas")).toBeInTheDocument();
  });

  it("la fila abre «Ver» de esa fija", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas fijas activas" });
    await user.click(screen.getByRole("button", { name: "Ver la reserva fija de Hugo" }));
    expect(screen.getByRole("dialog", { name: "Ver s1" })).toBeInTheDocument();
  });

  it("«⋯» tiene «Ampliar» y, al final, «Terminar», cada uno con su ventana", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas fijas activas" });
    await user.click(screen.getByRole("button", { name: "Más acciones de la reserva fija de Hugo" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Ampliar", "Terminar"]);
    // Terminar no borra nada: va sin separador ni color de peligro
    expect(within(menu).queryByRole("separator")).not.toBeInTheDocument();
    await user.click(within(menu).getByRole("menuitem", { name: "Terminar" }));
    expect(await screen.findByRole("dialog", { name: "Terminar s1" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Más acciones de la reserva fija de Hugo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Ampliar" }));
    expect(await screen.findByRole("dialog", { name: "Ampliar s1" })).toBeInTheDocument();
  });

  it("sigue leyendo «?serie=» (el aviso de la ficha) y, al cerrar, lo quita de la URL", async () => {
    nav.search = "serie=s9";
    const replaceState = vi.spyOn(window.history, "replaceState");
    const { user } = renderPage();
    const dialog = await screen.findByRole("dialog", { name: "Ver s9" });
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog", { name: "Ver s9" })).not.toBeInTheDocument();
    // Limpia la URL sin recargar la pantalla (como el resto de la pila)
    expect(replaceState).toHaveBeenCalledWith(null, "", "/mi-club/reservas/fijas");
    expect(nav.replace).not.toHaveBeenCalled();
    replaceState.mockRestore();
  });

  it("quien solo lee (entrenador) ve la lista y «Ver», sin «⋯»", async () => {
    state.roles = ["COACH"];
    renderPage();
    await screen.findByRole("table", { name: "Reservas fijas activas" });
    expect(screen.getByRole("button", { name: "Ver la reserva fija de Hugo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("sin ninguna activa, explica de dónde salen y lleva a «Nueva reserva»", async () => {
    series.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Aún no hay reservas fijas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nueva reserva" })).toHaveAttribute("href", "/mi-club/reservas/calendario?nueva=1");
  });
});
