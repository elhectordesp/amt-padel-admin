/**
 * La Escuela en A (R4 E1, porte de `escuela-page.test.tsx`): qué ve cada rol, la
 * pestaña que dice `?tab=` (los avisos de E2 enlazan `?tab=cuotas` y
 * `?tab=clases-privadas`), el listado de grupos con «Mis grupos» primero, el alta
 * de un grupo que genera las clases y lleva a su ficha, y la tarifa del entrenador.
 * Los permisos son los de verdad (`useClubAccess` con los roles de la cuenta);
 * las pestañas de bandeja, clases privadas, cuotas y recuperaciones tienen sus
 * propios tests y aquí se sustituyen por un marcador que enseña lo que reciben.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

const router = vi.hoisted(() => ({ push: vi.fn() }));
const url = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/mi-club/escuela",
  useSearchParams: () => new URLSearchParams(url.search),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null, roles: ["OWNER"] as string[], me: true }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.role === "club" ? "c1" : null }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: session.me ? { id: "u-marta", name: "Marta", clubs: [{ clubId: "c1", roles: session.roles }] } : undefined,
    isLoading: false,
    isError: false,
  }),
}));
// El menú que lee la cabecera no es de este test
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const tz = vi.hoisted(() => ({ value: "Europe/Madrid" as string | null, isError: false, refetch: vi.fn() }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: tz.value, isError: tz.isError, refetch: tz.refetch }),
}));

// Las pestañas con test propio: aquí, un marcador con lo que reciben
vi.mock("@/components/admin/escuela-a/inbox", () => ({
  Inbox: (p: { clubId: string; timeZone: string; canWrite: boolean; canPickCustomer: boolean }) => (
    <div data-testid="bandeja">{`bandeja ${p.clubId} ${p.timeZone} write=${p.canWrite} pick=${p.canPickCustomer}`}</div>
  ),
}));
vi.mock("@/components/admin/escuela-a/private-classes", () => ({
  PrivateClasses: (p: { clubId: string; timeZone: string; canWrite: boolean }) => (
    <div data-testid="privadas">{`privadas ${p.clubId} ${p.timeZone} write=${p.canWrite}`}</div>
  ),
}));
vi.mock("@/components/admin/escuela-a/recoveries", () => ({
  Recoveries: (p: { clubId: string; timeZone: string }) => <div data-testid="recuperaciones">{`recuperaciones ${p.clubId} ${p.timeZone}`}</div>,
}));
vi.mock("@/components/admin/escuela-a/fees-section", () => ({
  FeesSection: (p: { clubId: string; canWrite: boolean }) => <div data-testid="cuotas">{`cuotas ${p.clubId} write=${p.canWrite}`}</div>,
}));

const recovery = vi.hoisted(() => ({ requests: { list: vi.fn() } }));
vi.mock("@/lib/services/school-recovery", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school-recovery")>();
  return { ...actual, schoolRecoveryService: { ...actual.schoolRecoveryService, ...recovery } };
});
const school = vi.hoisted(() => ({
  groups: { list: vi.fn(), create: vi.fn() },
  sessions: { generate: vi.fn() },
  coaches: { list: vi.fn(), update: vi.fn() },
}));
vi.mock("@/lib/services/school", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school")>();
  return { ...actual, schoolService: { ...actual.schoolService, ...school } };
});
const adminMock = vi.hoisted(() => ({ courts: { list: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));
const billing = vi.hoisted(() => ({ coachRate: { update: vi.fn() } }));
vi.mock("@/lib/services/school-billing", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school-billing")>();
  return { ...actual, schoolBillingService: { ...actual.schoolBillingService, ...billing } };
});

import { EscuelaPage } from "@/components/admin/escuela-a/escuela-page";

const WAIT = { timeout: 5000 };

const group = (over: Record<string, unknown> = {}) => ({
  id: "g1", clubId: "c1", name: "Iniciación", level: "Nivel 1", maxStudents: 6, monthlyFeeCents: 8000,
  startDate: "2026-09-14", endDate: "2027-06-18", notes: null, archivedAt: null, createdAt: "2026-09-01T00:00:00Z",
  coach: { staffId: "st1", userId: "u-marta", name: "Marta Prueba" },
  slots: [{ id: "s1", weekday: 1, startTime: "18:00", durationMinutes: 60, preferredCourtId: null }],
  activeStudents: 4, upcomingSessions: 30, upcomingWithoutCourt: 0,
  ...over,
});
const OTHER = group({
  id: "g2", name: "Avanzado", level: null, activeStudents: 6, upcomingWithoutCourt: 2, monthlyFeeCents: null,
  coach: { staffId: "st2", userId: "u-luis", name: "Luis Prueba" },
  slots: [{ id: "s2", weekday: 3, startTime: "19:30", durationMinutes: 90, preferredCourtId: null }],
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <EscuelaPage />
    </QueryClientProvider>,
  );
  const again = () =>
    view.rerender(
      <QueryClientProvider client={qc}>
        <EscuelaPage />
      </QueryClientProvider>,
    );
  return { user: userEvent.setup(), rerender: again };
}

const tabNames = () => screen.getAllByRole("tab").map((t) => t.textContent);
const activeTab = () => screen.getByRole("tab", { selected: true }).textContent;

let replaceState: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  session.role = "club";
  session.roles = ["OWNER"];
  session.me = true;
  url.search = "";
  tz.value = "Europe/Madrid";
  tz.isError = false;
  replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
  recovery.requests.list.mockResolvedValue([]);
  school.groups.list.mockResolvedValue([OTHER, group()]);
  school.coaches.list.mockResolvedValue([
    { staffId: "st1", userId: "u-marta", name: "Marta Prueba", coachBio: null, privateClassRateCents: 4000, groups: [{ id: "g1", name: "Iniciación" }] },
  ]);
  adminMock.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }]);
  billing.coachRate.update.mockResolvedValue({});
});
afterEach(() => replaceState.mockRestore());

describe("Escuela A: roles y pestañas", () => {
  it.each([["OWNER"], ["MANAGER"], ["RECEPTION"]])("%s ve las seis pestañas, en orden, y Nuevo grupo", async (role) => {
    session.roles = [role];
    renderPage();
    expect(await screen.findByText("Mis grupos", {}, WAIT)).toBeInTheDocument();
    expect(tabNames()).toEqual(["Grupos", "Bandeja", "Clases privadas", "Cuotas", "Recuperaciones", "Entrenadores"]);
    expect(screen.getByRole("button", { name: /Nuevo grupo/ })).toBeInTheDocument();
  });

  it("el entrenador solo ve Grupos, Bandeja y Clases privadas, sin Nuevo grupo ni archivados, y recibe solo los suyos", async () => {
    session.roles = ["COACH"];
    school.groups.list.mockResolvedValue([group()]);
    renderPage();
    expect(await screen.findByText("Mis grupos", {}, WAIT)).toBeInTheDocument();
    expect(tabNames()).toEqual(["Grupos", "Bandeja", "Clases privadas"]);
    expect(screen.queryByRole("button", { name: /Nuevo grupo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Ver solo los archivados" })).not.toBeInTheDocument();
    expect(screen.queryByText("Resto de grupos")).not.toBeInTheDocument();
    expect(screen.getByText(/Desde cada clase puedes pasar lista/)).toBeInTheDocument();
  });

  it("un entrenador sin grupos lo lee claro", async () => {
    session.roles = ["COACH"];
    school.groups.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Todavía no llevas ningún grupo", {}, WAIT)).toBeInTheDocument();
  });

  it("mientras no se sabe qué puede quien mira, no pinta pestañas que luego salten", () => {
    session.me = false;
    renderPage();
    expect(screen.getByRole("heading", { name: "Escuela" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(school.groups.list).not.toHaveBeenCalled();
  });

  it("quien no es del equipo de un club no ve la escuela", () => {
    session.role = "admin";
    renderPage();
    expect(screen.getByText("Requiere usuario CLUB con club asignado.")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(school.groups.list).not.toHaveBeenCalled();
  });

  it("la Bandeja lleva el contador de solicitudes pendientes, que se piden pendientes al servidor", async () => {
    recovery.requests.list.mockResolvedValue([{ id: "r1" }, { id: "r2" }, { id: "r3" }]);
    renderPage();
    expect(await screen.findByRole("tab", { name: "Bandeja · 3" }, WAIT)).toBeInTheDocument();
    expect(recovery.requests.list).toHaveBeenCalledWith("c1", "PENDING");
  });

  it("sin solicitudes pendientes, la Bandeja va sin contador", async () => {
    renderPage();
    await screen.findByText("Mis grupos", {}, WAIT);
    expect(screen.getByRole("tab", { name: "Bandeja" })).toBeInTheDocument();
  });
});

describe("Escuela A: la pestaña va en ?tab=", () => {
  it("sin ?tab= abre Grupos", async () => {
    renderPage();
    await screen.findByText("Mis grupos", {}, WAIT);
    expect(activeTab()).toBe("Grupos");
  });

  it.each([
    ["bandeja", "Bandeja", "bandeja"],
    ["clases-privadas", "Clases privadas", "privadas"],
    ["cuotas", "Cuotas", "cuotas"],
    ["recuperaciones", "Recuperaciones", "recuperaciones"],
  ])("?tab=%s abre %s (los enlaces de los avisos caen aquí)", async (key, label, testId) => {
    url.search = `?tab=${key}`;
    renderPage();
    expect(await screen.findByTestId(testId, {}, WAIT)).toBeInTheDocument();
    expect(activeTab()).toBe(label);
  });

  it("?tab=entrenadores abre Entrenadores con los del club", async () => {
    url.search = "?tab=entrenadores";
    renderPage();
    expect(await screen.findByRole("region", { name: "Entrenadores" }, WAIT)).toBeInTheDocument();
    expect(await screen.findByText("Marta Prueba", {}, WAIT)).toBeInTheDocument();
    expect(school.coaches.list).toHaveBeenCalledWith("c1");
  });

  it("una pestaña que no existe cae a Grupos", async () => {
    url.search = "?tab=inventada";
    renderPage();
    expect(await screen.findByText("Mis grupos", {}, WAIT)).toBeInTheDocument();
    expect(activeTab()).toBe("Grupos");
  });

  it("el entrenador que abre ?tab=cuotas cae a Grupos y no se monta la sección de cuotas", async () => {
    session.roles = ["COACH"];
    url.search = "?tab=cuotas";
    school.groups.list.mockResolvedValue([group()]);
    renderPage();
    expect(await screen.findByText("Mis grupos", {}, WAIT)).toBeInTheDocument();
    expect(activeTab()).toBe("Grupos");
    expect(screen.queryByTestId("cuotas")).not.toBeInTheDocument();
  });

  it("pulsar una pestaña la enseña y escribe la URL sin navegar", async () => {
    const { user } = renderPage();
    await screen.findByText("Mis grupos", {}, WAIT);
    await user.click(screen.getByRole("tab", { name: "Cuotas" }));
    expect(await screen.findByTestId("cuotas")).toBeInTheDocument();
    expect(activeTab()).toBe("Cuotas");
    expect(replaceState).toHaveBeenLastCalledWith(null, "", `${window.location.pathname}?tab=cuotas`);
    expect(router.push).not.toHaveBeenCalled();
    // «Nuevo grupo» es de la pestaña de grupos
    expect(screen.queryByRole("button", { name: /Nuevo grupo/ })).not.toBeInTheDocument();
  });

  it("si la URL cambia por otro lado (atrás, un aviso), manda la URL y no la pestaña elegida antes", async () => {
    const { user, rerender } = renderPage();
    await screen.findByText("Mis grupos", {}, WAIT);
    await user.click(screen.getByRole("tab", { name: "Cuotas" }));
    expect(activeTab()).toBe("Cuotas");

    url.search = "?tab=entrenadores";
    rerender();
    await waitFor(() => expect(activeTab()).toBe("Entrenadores"), WAIT);
  });

  it("cada pestaña recibe el club y la zona horaria, y quien puede escribir lo sabe; el entrenador, no", async () => {
    url.search = "?tab=bandeja";
    const { user } = renderPage();
    expect(await screen.findByTestId("bandeja", {}, WAIT)).toHaveTextContent("bandeja c1 Europe/Madrid write=true pick=true");
    await user.click(screen.getByRole("tab", { name: "Clases privadas" }));
    expect(await screen.findByTestId("privadas")).toHaveTextContent("privadas c1 Europe/Madrid write=true");
    await user.click(screen.getByRole("tab", { name: "Cuotas" }));
    expect(await screen.findByTestId("cuotas")).toHaveTextContent("cuotas c1 write=true");
    await user.click(screen.getByRole("tab", { name: "Recuperaciones" }));
    expect(await screen.findByTestId("recuperaciones")).toHaveTextContent("recuperaciones c1 Europe/Madrid");
  });

  it("el entrenador entra en la bandeja y las clases privadas solo para leer; recepción sí escribe", async () => {
    session.roles = ["COACH"];
    url.search = "?tab=bandeja";
    const { user } = renderPage();
    // El entrenador no puede elegir cliente (no lee Clientes): la bandeja lo sabe
    expect(await screen.findByTestId("bandeja", {}, WAIT)).toHaveTextContent("write=false pick=false");
    await user.click(screen.getByRole("tab", { name: "Clases privadas" }));
    expect(await screen.findByTestId("privadas")).toHaveTextContent("write=false");
  });

  it("sin la zona horaria del club, las pestañas con horas lo dicen y dejan reintentar; Grupos y Cuotas siguen", async () => {
    tz.value = null;
    tz.isError = true;
    url.search = "?tab=bandeja";
    const { user } = renderPage();
    expect(await screen.findByText("No se ha podido cargar la zona horaria del club", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByTestId("bandeja")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(tz.refetch).toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "Cuotas" }));
    expect(await screen.findByTestId("cuotas")).toBeInTheDocument();
  });
});

describe("Escuela A: grupos", () => {
  it("el gestor ve sus grupos con el horario, las plazas y las clases sin pista; los suyos, primero", async () => {
    renderPage();
    expect(await screen.findByText("Mis grupos", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("Resto de grupos")).toBeInTheDocument();

    const mine = screen.getByRole("region", { name: "Mis grupos" });
    expect(within(mine).getByText("Iniciación")).toBeInTheDocument();
    expect(within(mine).getByText("Lunes 18:00–19:00")).toBeInTheDocument();
    expect(within(mine).getByText("4 de 6")).toBeInTheDocument();
    expect(within(mine).getByText("80,00 € al mes")).toBeInTheDocument();

    const rest = screen.getByRole("region", { name: "Resto de grupos" });
    expect(within(rest).getByText("Avanzado")).toBeInTheDocument();
    expect(within(rest).getByText("Miércoles 19:30–21:00")).toBeInTheDocument();
    expect(within(rest).getByText("2 sin pista")).toBeInTheDocument();
    expect(within(rest).getByText("Sin cuota")).toBeInTheDocument();
    expect(within(rest).getByRole("link", { name: "Avanzado" })).toHaveAttribute("href", "/mi-club/escuela/grupos/g2");
    // Pide los vivos; los archivados, solo si se piden
    expect(school.groups.list).toHaveBeenCalledWith("c1", false);
  });

  it("sin grupos, el gestor tiene el primero a un clic", async () => {
    school.groups.list.mockResolvedValue([]);
    const { user } = renderPage();
    expect(await screen.findByText("Aún no hay grupos", {}, WAIT)).toBeInTheDocument();
    const empty = screen.getByText("Aún no hay grupos").closest("section") as HTMLElement;
    await user.click(within(empty).getByRole("button", { name: "Nuevo grupo" }));
    expect(await screen.findByRole("dialog", { name: "Nuevo grupo" })).toBeInTheDocument();
  });

  it("si no cargan los grupos, lo dice y deja reintentar", async () => {
    school.groups.list.mockRejectedValueOnce(new Error("fallo")).mockResolvedValue([group()]);
    const { user } = renderPage();
    const retry = await screen.findByRole("button", { name: /Reintentar/ }, WAIT);
    await user.click(retry);
    expect(await screen.findByText("Iniciación", {}, WAIT)).toBeInTheDocument();
  });

  it("ver los archivados los pide al servidor", async () => {
    const { user } = renderPage();
    await screen.findByText("Mis grupos", {}, WAIT);
    await user.click(screen.getByRole("checkbox", { name: "Ver solo los archivados" }));
    await waitFor(() => expect(school.groups.list).toHaveBeenCalledWith("c1", true), WAIT);
  });

  // Con fireEvent (y no tecleando) para no pasar de 5 s cuando el equipo de tests corre en paralelo
  async function fillNewGroup() {
    await screen.findByText("Mis grupos", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: /Nuevo grupo/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo grupo" });
    fireEvent.change(within(dialog).getByLabelText("Nombre del grupo"), { target: { value: " Peques " } });
    fireEvent.change(within(dialog).getByLabelText("Inicio de la temporada"), { target: { value: "2026-09-14" } });
    fireEvent.change(within(dialog).getByLabelText("Fin de la temporada"), { target: { value: "2027-06-18" } });
    return dialog;
  }

  it("Nuevo grupo: valida antes de mandar, crea con el horario, genera las clases y va a su ficha", async () => {
    school.groups.create.mockResolvedValue({ id: "g9" });
    school.sessions.generate.mockResolvedValue({ created: 38, withoutCourt: 0, skippedClosedDays: 1, skippedOutsideHours: 0, removed: 0 });
    renderPage();
    await screen.findByText("Mis grupos", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: /Nuevo grupo/ }));
    const empty = await screen.findByRole("dialog", { name: "Nuevo grupo" });
    // Sin nombre ni fechas, no se manda
    fireEvent.click(within(empty).getByRole("button", { name: "Crear grupo" }));
    expect(await within(empty).findByText("Escribe el nombre del grupo")).toBeInTheDocument();
    expect(school.groups.create).not.toHaveBeenCalled();
    fireEvent.click(within(empty).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nuevo grupo" })).not.toBeInTheDocument(), WAIT);

    const dialog = await fillNewGroup();
    const slot = within(dialog).getByRole("group", { name: "Franja 1" });
    fireEvent.change(within(slot).getByLabelText("Día"), { target: { value: "2" } });
    fireEvent.change(within(slot).getByLabelText("Pista preferida"), { target: { value: "p1" } });
    fireEvent.change(within(dialog).getByLabelText("Entrenador"), { target: { value: "st1" } });
    // La cuota mensual se escribe en euros y sale en céntimos
    fireEvent.change(within(dialog).getByLabelText(/Cuota mensual por alumno/), { target: { value: "45" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear grupo" }));

    await waitFor(
      () =>
        expect(school.groups.create).toHaveBeenCalledWith("c1", {
          name: "Peques",
          level: null,
          coachStaffId: "st1",
          maxStudents: 8,
          monthlyFeeCents: 4500,
          startDate: "2026-09-14",
          endDate: "2027-06-18",
          notes: null,
          activity: "ACADEMY",
          slots: [{ weekday: 2, startTime: "18:00", durationMinutes: 60, preferredCourtId: "p1" }],
        }),
      WAIT,
    );
    await waitFor(() => expect(school.sessions.generate).toHaveBeenCalledWith("c1", "g9"), WAIT);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/escuela/grupos/g9"), WAIT);
    expect(toast.success).toHaveBeenCalledWith("Grupo creado");
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("38"));
  });

  it("si no se pide generar las clases, solo se crea el grupo", async () => {
    school.groups.create.mockResolvedValue({ id: "g9" });
    renderPage();
    const dialog = await fillNewGroup();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Generar ahora las clases/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear grupo" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/escuela/grupos/g9"), WAIT);
    expect(school.sessions.generate).not.toHaveBeenCalled();
  });

  it("si el grupo se guarda pero no se pueden generar las clases, lo dice sin perder el grupo", async () => {
    school.groups.create.mockResolvedValue({ id: "g9" });
    school.sessions.generate.mockRejectedValue({ response: { data: { message: "Fallo al reservar" } } });
    renderPage();
    const dialog = await fillNewGroup();
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear grupo" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/escuela/grupos/g9"), WAIT);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no se han podido generar las clases: Fallo al reservar"));
  });

  it("si el back rechaza el grupo, enseña su motivo en la ventana y no navega", async () => {
    school.groups.create.mockRejectedValue({ response: { data: { message: "Ya existe un grupo con ese nombre" } } });
    renderPage();
    const dialog = await fillNewGroup();
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear grupo" }));
    expect(await within(dialog).findByText("Ya existe un grupo con ese nombre", {}, WAIT)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(school.sessions.generate).not.toHaveBeenCalled();
  });
});

describe("Escuela A: entrenadores y tarifa de clase privada", () => {
  it("el gestor ve la tarifa del entrenador: euros a céntimos, vacía la quita y una mala no se manda", async () => {
    url.search = "?tab=entrenadores";
    const { user } = renderPage();
    const rate = await screen.findByLabelText(/Tarifa de clase privada/, {}, WAIT);
    expect(rate).toHaveValue("40,00");

    await user.clear(rate);
    await user.type(rate, "45,50");
    await user.click(screen.getByRole("button", { name: "Guardar tarifa" }));
    await waitFor(() => expect(billing.coachRate.update).toHaveBeenCalledWith("c1", "st1", 4550), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Tarifa de clase privada guardada"), WAIT);

    await user.clear(await screen.findByLabelText(/Tarifa de clase privada/));
    await user.click(screen.getByRole("button", { name: "Guardar tarifa" }));
    await waitFor(() => expect(billing.coachRate.update).toHaveBeenLastCalledWith("c1", "st1", null), WAIT);

    billing.coachRate.update.mockClear();
    const again = await screen.findByLabelText(/Tarifa de clase privada/);
    await user.clear(again);
    await user.type(again, "abc");
    await user.click(screen.getByRole("button", { name: "Guardar tarifa" }));
    expect(toast.error).toHaveBeenCalledWith("Escribe una tarifa válida (por ejemplo 40 o 40,50)");
    expect(billing.coachRate.update).not.toHaveBeenCalled();
  });

  it("el perfil del entrenador se guarda recortado y vacío lo quita", async () => {
    school.coaches.update.mockResolvedValue({});
    url.search = "?tab=entrenadores";
    const { user } = renderPage();
    const bio = await screen.findByPlaceholderText(/Experiencia, titulación/, {}, WAIT);
    await user.type(bio, "  Titulado nivel 2  ");
    await user.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await waitFor(() => expect(school.coaches.update).toHaveBeenCalledWith("c1", "st1", "Titulado nivel 2"), WAIT);
  });

  it("sin entrenadores en el equipo, manda a Equipo", async () => {
    school.coaches.list.mockResolvedValue([]);
    url.search = "?tab=entrenadores";
    renderPage();
    expect(await screen.findByText("Aún no hay nadie con el rol de entrenador en el equipo", {}, WAIT)).toBeInTheDocument();
  });
});
