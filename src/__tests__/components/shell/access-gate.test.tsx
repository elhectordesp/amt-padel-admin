/**
 * La puerta de las pantallas del tema A con las rutas de Reservas (R2a E3-10,
 * spec §2.9): con los roles de verdad (useClubAccess y la tabla de permisos) y
 * la ruta leída con useAppPathname. Reservas se sirve en su ruta, sin /ui-a; con el
 * prefijo (lo que da usePathname en el servidor tras la reescritura de las rutas
 * que aún lo usan) lo cubre «Resultados entra en su sección».
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  pathname: "/mi-club/reservas/calendario",
  roles: ["RESULTS"] as string[],
  role: "club" as "club" | "admin",
}));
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
  useRole: () => ({ role: state.role, clubId: state.role === "club" ? "c1" : null }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    // AMT no es del equipo de ningún club: su cuenta no trae clubes ni roles
    data:
      state.role === "admin"
        ? { id: "u9", role: "admin" }
        : { id: "u1", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Helike Padel Club", roles: state.roles }] },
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
  state.role = "club";
});

describe("AccessGate (A) en Reservas", () => {
  it.each(RESERVAS)("Resultados en %s: «Sin acceso» en lugar de la pantalla", (path) => {
    renderAt(path, ["RESULTS"]);
    expect(screen.getByRole("heading", { level: 1, name: "Sin acceso" })).toBeInTheDocument();
    expect(screen.getByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
    expect(screen.queryByText(/^Pantalla ·/)).not.toBeInTheDocument();
  });

  it.each(RESERVAS)("el entrenador en %s entra, en solo lectura", (path) => {
    renderAt(path, ["COACH"]);
    expect(screen.getByText("Pantalla · reservas en solo lectura")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sin acceso" })).not.toBeInTheDocument();
  });

  it.each(RESERVAS)("Torneos en %s entra, en solo lectura", (path) => {
    renderAt(path, ["TOURNAMENTS"]);
    expect(screen.getByText("Pantalla · reservas en solo lectura")).toBeInTheDocument();
  });

  it.each(RESERVAS)("recepción en %s entra y puede cambiarlas", (path) => {
    renderAt(path, ["RECEPTION"]);
    expect(screen.getByText("Pantalla · puede cambiar reservas")).toBeInTheDocument();
  });

  it("con Resultados y otro rol que sí lee reservas, entra (basta un rol)", () => {
    renderAt("/mi-club/reservas/calendario", ["RESULTS", "COACH"]);
    expect(screen.getByText("Pantalla · reservas en solo lectura")).toBeInTheDocument();
  });

  it.each(["/resultados", "/ui-a/resultados"])("Resultados entra en su sección (%s)", (path) => {
    renderAt(path, ["RESULTS"]);
    expect(screen.getByText(/^Pantalla ·/)).toBeInTheDocument();
  });
});

/** Lo que AMT comparte con el club (mismas URL) y lo que solo es de AMT. */
const DE_AMT = [
  "/torneos",
  "/torneos/t1",
  "/ligas",
  "/ruedas/r1",
  "/inscripciones",
  "/resultados",
  "/patrocinadores",
  "/historial",
  "/jugadores",
  "/clubes",
  "/finanzas",
];

describe("AccessGate (A): rama de AMT", () => {
  it.each(DE_AMT)("AMT entra en %s: no tiene roles de equipo que le recorten una sección", (path) => {
    state.role = "admin";
    renderAt(path, []);
    expect(screen.getByText(/^Pantalla ·/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sin acceso" })).not.toBeInTheDocument();
  });

  it("en Reservas, AMT lo puede todo (como la puerta, que no le recorta nada)", () => {
    state.role = "admin";
    renderAt("/mi-club/reservas/calendario", []);
    expect(screen.getByText("Pantalla · puede cambiar reservas")).toBeInTheDocument();
  });

  it.each(["/historial", "/inscripciones", "/resultados"])(
    "la misma URL %s: un rol del club sin esa sección ve «Sin acceso» y AMT, la pantalla",
    (path) => {
      // Recepción no lee «staff» (Historial); Entrenador no lee torneos ni resultados
      const roles = path === "/historial" ? ["RECEPTION"] : ["COACH"];
      renderAt(path, roles);
      expect(screen.getByRole("heading", { level: 1, name: "Sin acceso" })).toBeInTheDocument();
      expect(screen.queryByText(/^Pantalla ·/)).not.toBeInTheDocument();
    },
  );
});
