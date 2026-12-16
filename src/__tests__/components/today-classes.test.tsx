/**
 * «Clases de hoy» en Hoy (R4 E4): las clases del día del club con «Pasar lista»
 * (primario) o, con la lista ya pasada, «Lista pasada · 4 presentes, 1 ausente» y
 * «Ver lista»; la cancelada, tachada y sin botón. Es de quien lee la escuela
 * (también recepción y el entrenador); sin el área no existe ni pide nada; sin
 * clases no ocupa sitio; si el listado falla, un aviso discreto y no se vuelve a
 * pedir solo al montarse. Los permisos son los de verdad (`canAccess`).
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid; el club está en Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[], known: true }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: state.known,
  }),
}));
const zone = vi.hoisted(() => ({ value: "Europe/Madrid" as string | null, isError: false, refetch: vi.fn() }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: (_clubId: string | null, enabled = true) => ({
    timeZone: enabled ? zone.value : null,
    isError: enabled && zone.isError,
    refetch: zone.refetch,
  }),
}));
const school = vi.hoisted(() => ({ sessions: { list: vi.fn() } }));
vi.mock("@/lib/services/school", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/school")>()),
  schoolService: school,
}));

import { TodayClasses, attendanceText, classHref } from "../../../app/(a)/ui-a/dashboard/today-classes";
import { buttonVariants } from "@/components/ui/button";
import type { SchoolSessionListItem } from "@/types/school";

const SESSION: SchoolSessionListItem = {
  id: "s1",
  groupId: "g1",
  groupName: "Iniciación",
  startsAt: "2026-10-28T17:00:00.000Z",
  endsAt: "2026-10-28T18:00:00.000Z",
  status: "SCHEDULED",
  coach: { staffId: "st1", name: "Rodri Mora" },
  courtName: "Pista 2",
  activeStudents: 6,
  attendanceCount: 0,
  presentCount: 0,
};
const session = (over: Partial<SchoolSessionListItem> = {}): SchoolSessionListItem => ({ ...SESSION, ...over });

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderBlock(qc: QueryClient = newClient()) {
  const tree = (
    <QueryClientProvider client={qc}>
      <TodayClasses clubId="c1" />
    </QueryClientProvider>
  );
  return { qc, tree, ...render(tree) };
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
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
  state.roles = ["OWNER"];
  state.known = true;
  zone.value = "Europe/Madrid";
  zone.isError = false;
  school.sessions.list.mockResolvedValue([session()]);
});

describe("Clases de hoy", () => {
  it("una sola petición con el día de hoy en la zona del club: hora, grupo, entrenador, pista y alumnos", async () => {
    school.sessions.list.mockResolvedValue([
      session(),
      session({ id: "s2", groupName: "Competición", startsAt: "2026-10-28T18:30:00.000Z", endsAt: "2026-10-28T20:00:00.000Z", activeStudents: 1, courtName: "Pista 4" }),
    ]);
    renderBlock();
    const table = await screen.findByRole("table", { name: "Clases de hoy" });
    expect(screen.getByRole("heading", { level: 2, name: "Clases de hoy" })).toBeInTheDocument();
    // Una petición para todas las clases, no una por grupo
    expect(school.sessions.list).toHaveBeenCalledTimes(1);
    expect(school.sessions.list).toHaveBeenCalledWith("c1", "2026-10-28", "2026-10-28");

    const first = within(table).getByRole("row", { name: /Iniciación/ });
    expect(within(first).getByText("18:00–19:00")).toBeInTheDocument();
    expect(within(first).getByText("Rodri Mora")).toBeInTheDocument();
    expect(within(first).getByText("Pista 2")).toBeInTheDocument();
    expect(within(first).getByText("6 alumnos")).toBeInTheDocument();
    const second = within(table).getByRole("row", { name: /Competición/ });
    expect(within(second).getByText("19:30–21:00")).toBeInTheDocument();
    expect(within(second).getByText("1 alumno")).toBeInTheDocument();
  });

  it("el día es el del club, no el del navegador: a las 00:30 de Madrid, ya es el siguiente", async () => {
    vi.setSystemTime(new Date("2026-10-28T23:30:00.000Z"));
    renderBlock();
    await screen.findByRole("table", { name: "Clases de hoy" });
    expect(school.sessions.list).toHaveBeenCalledWith("c1", "2026-10-29", "2026-10-29");
  });

  it("sin entrenador ni pista lo dice, no deja la celda en blanco", async () => {
    school.sessions.list.mockResolvedValue([session({ coach: null, courtName: null })]);
    renderBlock();
    const row = within(await screen.findByRole("table", { name: "Clases de hoy" })).getByRole("row", { name: /Iniciación/ });
    expect(within(row).getByText("Sin entrenador")).toBeInTheDocument();
    expect(within(row).getByText("Sin pista")).toBeInTheDocument();
  });

  describe("lista sin pasar", () => {
    it("«Pasar lista» es el botón primario y abre la clase con `?volver=/dashboard`", async () => {
      renderBlock();
      const link = await screen.findByRole("link", { name: "Pasar lista" });
      expect(link).toHaveAttribute("href", "/mi-club/escuela/clases/s1?volver=/dashboard");
      expect(link).toHaveAttribute("href", classHref("s1"));
      expect(link).toHaveAttribute("data-slot", "button");
      expect(link.className).toBe(buttonVariants({ variant: "primary", size: "sm", className: "max-sm:flex-1" }));
      expect(screen.queryByText(/Lista pasada/)).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Ver lista" })).not.toBeInTheDocument();
    });

    it("las ausencias avisadas por adelantado no cuentan (`attendanceCount` 0): la lista sigue sin pasar", async () => {
      school.sessions.list.mockResolvedValue([session({ attendanceCount: 0, presentCount: 0, activeStudents: 5 })]);
      renderBlock();
      expect(await screen.findByRole("link", { name: "Pasar lista" })).toBeInTheDocument();
    });
  });

  describe("lista ya pasada", () => {
    it("«Lista pasada · 4 presentes, 1 ausente» y el botón pasa a «Ver lista», sin ser el primario", async () => {
      school.sessions.list.mockResolvedValue([session({ attendanceCount: 5, presentCount: 4 })]);
      renderBlock();
      const row = within(await screen.findByRole("table", { name: "Clases de hoy" })).getByRole("row", { name: /Iniciación/ });
      expect(within(row).getByText("Lista pasada · 4 presentes, 1 ausente")).toBeInTheDocument();
      expect(within(row).queryByRole("link", { name: "Pasar lista" })).not.toBeInTheDocument();
      const link = within(row).getByRole("link", { name: "Ver lista" });
      expect(link).toHaveAttribute("href", "/mi-club/escuela/clases/s1?volver=/dashboard");
      expect(link.className).toBe(buttonVariants({ variant: "secondary", size: "sm", className: "max-sm:flex-1" }));
    });

    it("singular y plural: «1 presente», «2 ausentes», sin «0 ausentes»", () => {
      expect(attendanceText({ attendanceCount: 5, presentCount: 4 })).toBe("Lista pasada · 4 presentes, 1 ausente");
      expect(attendanceText({ attendanceCount: 3, presentCount: 1 })).toBe("Lista pasada · 1 presente, 2 ausentes");
      expect(attendanceText({ attendanceCount: 6, presentCount: 6 })).toBe("Lista pasada · 6 presentes");
      expect(attendanceText({ attendanceCount: 2, presentCount: 0 })).toBe("Lista pasada · 0 presentes, 2 ausentes");
      expect(attendanceText({ attendanceCount: 0, presentCount: 0 })).toBeNull();
    });
  });

  it("clase cancelada: tachada, con su chip y sin botón; las demás siguen con el suyo", async () => {
    school.sessions.list.mockResolvedValue([
      session({ status: "CANCELLED" }),
      session({ id: "s2", groupName: "Competición", startsAt: "2026-10-28T18:30:00.000Z", endsAt: "2026-10-28T20:00:00.000Z" }),
    ]);
    renderBlock();
    const table = await screen.findByRole("table", { name: "Clases de hoy" });
    const cancelled = within(table).getByRole("row", { name: /Iniciación/ });
    expect(within(cancelled).getByText("Iniciación")).toHaveClass("line-through");
    expect(within(cancelled).getByText("18:00–19:00")).toHaveClass("line-through");
    expect(within(cancelled).getByText("Cancelada")).toBeInTheDocument();
    expect(within(cancelled).queryByRole("link")).not.toBeInTheDocument();
    // Sin botón, pero con su celda: la fila tiene tantas celdas como columnas tiene la cabecera
    const columns = within(table).getAllByRole("columnheader").length;
    const cellsOf = (row: HTMLElement) => row.querySelectorAll('[role="cell"], [role="rowheader"]').length;
    expect(cellsOf(cancelled)).toBe(columns);

    const live = within(table).getByRole("row", { name: /Competición/ });
    expect(within(live).getByText("Competición")).not.toHaveClass("line-through");
    expect(within(live).getByRole("link", { name: "Pasar lista" })).toHaveAttribute("href", "/mi-club/escuela/clases/s2?volver=/dashboard");
    expect(cellsOf(live)).toBe(columns);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  describe("quién lo ve", () => {
    it.each([["OWNER"], ["MANAGER"], ["RECEPTION"], ["COACH"]])("%s lo ve, con su petición", async (role) => {
      state.roles = [role];
      renderBlock();
      expect(await screen.findByRole("table", { name: "Clases de hoy" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Pasar lista" })).toBeInTheDocument();
      expect(school.sessions.list).toHaveBeenCalledTimes(1);
    });

    it.each([["TOURNAMENTS"], ["RESULTS"]])("%s no tiene la escuela: ni bloque, ni aviso, ni petición", async (role) => {
      state.roles = [role];
      const { container } = renderBlock();
      await new Promise((r) => setTimeout(r, 30));
      expect(school.sessions.list).not.toHaveBeenCalled();
      expect(container).toBeEmptyDOMElement();
    });

    it("sin saber aún qué puede, no pide nada", async () => {
      state.known = false;
      const { container } = renderBlock();
      await new Promise((r) => setTimeout(r, 30));
      expect(school.sessions.list).not.toHaveBeenCalled();
      expect(container).toBeEmptyDOMElement();
    });
  });

  describe("estados", () => {
    it("sin clases hoy, el bloque no ocupa sitio: ni tabla, ni título, ni aviso", async () => {
      school.sessions.list.mockResolvedValue([]);
      const { container } = renderBlock();
      await waitFor(() => expect(school.sessions.list).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r, 30));
      expect(container).toBeEmptyDOMElement();
    });

    it("mientras carga, tampoco deja hueco (un club sin escuela no parpadea)", () => {
      school.sessions.list.mockReturnValue(new Promise(() => {}));
      const { container } = renderBlock();
      expect(container).toBeEmptyDOMElement();
    });

    it("sin la zona del club aún, no pide nada: no hay día que pedir", async () => {
      zone.value = null;
      const { container } = renderBlock();
      await new Promise((r) => setTimeout(r, 30));
      expect(school.sessions.list).not.toHaveBeenCalled();
      expect(container).toBeEmptyDOMElement();
    });

    it("si el listado falla: un aviso discreto (no un error a pantalla) con «Reintentar», que vuelve a pedirlo", async () => {
      school.sessions.list.mockRejectedValueOnce(new Error("caída"));
      renderBlock();
      const notice = await screen.findByText("No se pudieron cargar las clases de hoy");
      const banner = notice.closest('[data-slot="banner"]') as HTMLElement;
      expect(banner).toHaveAttribute("data-tone", "neutral");
      expect(banner).toHaveAttribute("role", "status");
      expect(screen.queryByRole("table", { name: "Clases de hoy" })).not.toBeInTheDocument();

      await userEvent.click(within(banner).getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByRole("table", { name: "Clases de hoy" })).toBeInTheDocument();
      expect(school.sessions.list).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("No se pudieron cargar las clases de hoy")).not.toBeInTheDocument();
    });

    it("tras un fallo no entra en bucle: al volver a montarse no lo pide otra vez (`retryOnMount: false`)", async () => {
      school.sessions.list.mockRejectedValue(new Error("caída"));
      const first = renderBlock();
      await screen.findByText("No se pudieron cargar las clases de hoy");
      expect(school.sessions.list).toHaveBeenCalledTimes(1);

      first.unmount();
      renderBlock(first.qc);
      expect(await screen.findByText("No se pudieron cargar las clases de hoy")).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 30));
      expect(school.sessions.list).toHaveBeenCalledTimes(1);
    });

    it("si no llega la zona del club, lo dice igual y «Reintentar» vuelve a pedir la zona (no hay día que pedir)", async () => {
      zone.value = null;
      zone.isError = true;
      renderBlock();
      expect(await screen.findByText("No se pudieron cargar las clases de hoy")).toBeInTheDocument();
      expect(school.sessions.list).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(zone.refetch).toHaveBeenCalledTimes(1);
    });
  });
});
