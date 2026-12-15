/**
 * La puerta de las pantallas del tema A con las rutas de Reservas (R2a E3-10,
 * spec §2.9): con los roles de verdad (useClubAccess y la tabla de permisos) y
 * la ruta leída con useAppPathname, igual con el prefijo /ui-a (lo que da
 * usePathname en el servidor tras la reescritura) que sin él (en el navegador).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({ pathname: "/mi-club/reservas/calendario", roles: ["RESULTS"] as string[] }));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: { id: "u1", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Helike Padel Club", roles: state.roles }] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));

import { AccessGate } from "@/components/shell/access-gate";
import { useClubAccess } from "@/lib/use-club-access";

/** La pantalla de detrás: dice si puede cambiar reservas, como harían sus botones. */
function Screen() {
  const { can } = useClubAccess();
  return <p>Pantalla · {can("bookings", "write") ? "puede cambiar reservas" : "reservas en solo lectura"}</p>;
}

const RESERVAS = [
  "/mi-club/reservas/calendario",
  "/mi-club/reservas/bookings",
  "/mi-club/reservas/bookings/abc",
  "/mi-club/reservas/fijas",
];
/** Cada ruta, sin el prefijo y con él. */
const PATHS = RESERVAS.flatMap((path) => [path, `/ui-a${path}`]);

function renderAt(pathname: string, roles: string[]) {
  state.pathname = pathname;
  state.roles = roles;
  render(
    <AccessGate>
      <Screen />
    </AccessGate>,
  );
}

beforeEach(() => {
  state.pathname = "/mi-club/reservas/calendario";
  state.roles = ["RESULTS"];
});

describe("AccessGate (A) en Reservas", () => {
  it.each(PATHS)("Resultados en %s: «Sin acceso» en lugar de la pantalla", (path) => {
    renderAt(path, ["RESULTS"]);
    expect(screen.getByRole("heading", { level: 1, name: "Sin acceso" })).toBeInTheDocument();
    expect(screen.getByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
    expect(screen.queryByText(/^Pantalla ·/)).not.toBeInTheDocument();
  });

  it.each(PATHS)("el entrenador en %s entra, en solo lectura", (path) => {
    renderAt(path, ["COACH"]);
    expect(screen.getByText("Pantalla · reservas en solo lectura")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sin acceso" })).not.toBeInTheDocument();
  });

  it.each(PATHS)("Torneos en %s entra, en solo lectura", (path) => {
    renderAt(path, ["TOURNAMENTS"]);
    expect(screen.getByText("Pantalla · reservas en solo lectura")).toBeInTheDocument();
  });

  it.each(PATHS)("recepción en %s entra y puede cambiarlas", (path) => {
    renderAt(path, ["RECEPTION"]);
    expect(screen.getByText("Pantalla · puede cambiar reservas")).toBeInTheDocument();
  });

  it("con Resultados y otro rol que sí lee reservas, entra (basta un rol)", () => {
    renderAt("/ui-a/mi-club/reservas/calendario", ["RESULTS", "COACH"]);
    expect(screen.getByText("Pantalla · reservas en solo lectura")).toBeInTheDocument();
  });

  it.each(["/resultados", "/ui-a/resultados"])("Resultados entra en su sección (%s)", (path) => {
    renderAt(path, ["RESULTS"]);
    expect(screen.getByText(/^Pantalla ·/)).toBeInTheDocument();
  });
});
