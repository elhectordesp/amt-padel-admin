/**
 * La ficha de un grupo de la escuela en A (R4 E1, porte de `escuela-grupo-page.test.tsx`):
 * sus datos, las clases de la temporada con su pista (generar, regenerar, cambiar,
 * cancelar y pasar lista), editar, archivar y restaurar, y lo que ve quien solo lee
 * (el entrenador). Los alumnos (alta, bajas, pagos) los prueba `escuela-a-alta-alumno`.
 *
 * «Ahora»: miércoles 18/11/2026.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/mi-club/escuela/grupos/g1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: { id: "u1", name: "Marta", clubs: [{ clubId: "c1", roles: session.roles }] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const tz = vi.hoisted(() => ({ value: "Europe/Madrid" as string | null, isError: false, refetch: vi.fn() }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: tz.value, isError: tz.isError, refetch: tz.refetch }),
}));

const school = vi.hoisted(() => ({
  groups: { get: vi.fn(), archive: vi.fn(), restore: vi.fn(), update: vi.fn() },
  members: { add: vi.fn(), leave: vi.fn() },
  sessions: { generate: vi.fn(), cancel: vi.fn(), update: vi.fn() },
  coaches: { list: vi.fn() },
}));
vi.mock("@/lib/services/school", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school")>();
  return { ...actual, schoolService: { ...actual.schoolService, ...school } };
});
const adminMock = vi.hoisted(() => ({ courts: { list: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));

import { GroupDetail } from "@/components/admin/escuela-a/group-detail";
import EscuelaGrupoPage from "../../../../app/(a)/mi-club/escuela/grupos/[id]/page";

const WAIT = { timeout: 5000 };

/** Una clase de las 18:00 de Madrid (17:00Z en noviembre) del día dado. */
const sess = (id: string, day: string, over: Record<string, unknown> = {}) => ({
  id, slotId: "s1", startsAt: `${day}T17:00:00.000Z`, endsAt: `${day}T18:00:00.000Z`,
  status: "SCHEDULED", cancelReason: null, court: { id: "p1", name: "Pista 1" }, attendanceCount: 0, ...over,
});
const member = (id: string, name: string, leftAt: string | null = null) => ({
  id, clubCustomerId: `cc-${id}`, name, joinedAt: "2026-09-14T08:00:00.000Z", leftAt, billing: "MONTHLY",
  discountCents: null, discountReason: null, pausedFrom: null, pausedUntil: null, pauseReason: null, voucherRemaining: null,
});

const GROUP = {
  id: "g1", clubId: "c1", name: "Iniciación", level: "Nivel 1", maxStudents: 3, monthlyFeeCents: 8000, activity: "ACADEMY",
  startDate: "2026-09-14", endDate: "2027-06-18", notes: "Traer palas", archivedAt: null, createdAt: "2026-09-01T00:00:00Z",
  coach: { staffId: "st1", userId: "u1", name: "Marta Prueba" },
  slots: [{ id: "s1", weekday: 1, startTime: "18:00", durationMinutes: 60, preferredCourtId: null }],
  activeStudents: 2,
  members: [member("m1", "Ana Prueba"), member("m2", "Beto Prueba"), member("m3", "Carla Baja", "2026-10-01T08:00:00.000Z")],
  sessions: [
    sess("past1", "2026-11-11", { attendanceCount: 2 }),
    sess("past2", "2026-11-04"),
    sess("next1", "2026-11-25"),
    sess("next2", "2026-12-02", { court: null }),
    sess("next3", "2026-12-09", { status: "CANCELLED", cancelReason: "Festivo", court: null }),
  ],
};

function renderGroup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <GroupDetail id="g1" />
      </div>
    </QueryClientProvider>,
  );
  return { user };
}

const sessionsRegion = () => screen.getByRole("region", { name: "Clases" });
/** Abre el «⋯» de la clase `index` (las que tienen acciones) y elige la opción. */
async function pickSessionAction(user: ReturnType<typeof userEvent.setup>, index: number, item: string) {
  await user.click(within(sessionsRegion()).getAllByRole("button", { name: /^Más acciones de la clase del/ })[index]);
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00.000Z"));
  // jsdom no trae matchMedia: el PC (el filtro de clases es segmentado y las ventanas, centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  session.roles = ["OWNER"];
  tz.value = "Europe/Madrid";
  tz.isError = false;
  school.groups.get.mockResolvedValue(GROUP);
  school.coaches.list.mockResolvedValue([{ staffId: "st1", userId: "u1", name: "Marta Prueba", coachBio: null, groups: [] }]);
  adminMock.courts.list.mockResolvedValue([
    { id: "p1", name: "Pista 1", active: true },
    { id: "p2", name: "Pista 2", active: true },
  ]);
});

describe("Escuela A: ficha del grupo", () => {
  it("la página de la ruta lee el id de la URL y enseña la ficha de ese grupo", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // `use(params)` suspende hasta que se resuelve la promesa: dentro de act
    await act(async () => {
      render(
        <QueryClientProvider client={qc}>
          <div data-ui="a">
            <EscuelaGrupoPage params={Promise.resolve({ id: "g1" })} />
          </div>
        </QueryClientProvider>,
      );
    });
    expect(await screen.findByRole("heading", { name: "Iniciación" }, WAIT)).toBeInTheDocument();
    expect(school.groups.get).toHaveBeenCalledWith("c1", "g1");
  });

  it("enseña los datos del grupo", async () => {
    renderGroup();
    const dl = await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    expect(within(dl).getByText("Marta Prueba")).toBeInTheDocument();
    expect(within(dl).getByText("2 de 3")).toBeInTheDocument();
    expect(within(dl).getByText("80,00 € por alumno")).toBeInTheDocument();
    expect(within(dl).getByText("Lunes 18:00–19:00")).toBeInTheDocument();
    expect(within(dl).getByText(/14 de septiembre de 2026 – 18 de junio de 2027/)).toBeInTheDocument();
    expect(screen.getByText("Traer palas")).toBeInTheDocument();
    expect(screen.getByText("Nivel 1")).toBeInTheDocument();
    expect(screen.queryByText("Archivado")).not.toBeInTheDocument();
    expect(school.groups.get).toHaveBeenCalledWith("c1", "g1");
  });

  it("un grupo sin cuota ni entrenador lo dice", async () => {
    school.groups.get.mockResolvedValue({ ...GROUP, monthlyFeeCents: null, coach: null });
    renderGroup();
    const dl = await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    expect(within(dl).getByText("Sin cuota")).toBeInTheDocument();
    expect(within(dl).getByText("Sin entrenador")).toBeInTheDocument();
  });

  it("las clases próximas salen con su hora de pared del club y su pista, y de un día que no ha llegado solo se abre la clase", async () => {
    renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    const sessions = sessionsRegion();
    // Tres por delante (una cancelada), una de ellas sin pista
    expect(within(sessions).getByText("3 próximas")).toBeInTheDocument();
    expect(within(sessions).getByText("1 sin pista")).toBeInTheDocument();
    // Las 17:00 UTC de noviembre son las 18:00 en Madrid
    expect(within(sessions).getByText(/25 nov · 18:00–19:00/)).toBeInTheDocument();
    expect(within(sessions).getByText("Pista 1")).toBeInTheDocument();
    expect(within(sessions).getAllByText("Sin pista")).toHaveLength(1);
    expect(within(sessions).getByText("Cancelada: Festivo")).toBeInTheDocument();
    // De días que no han llegado no se pasa lista, pero sí se abre su ficha: una por clase no cancelada
    expect(within(sessions).queryByText("Pasar lista")).not.toBeInTheDocument();
    const open = within(sessions).getAllByRole("link", { name: /^Abrir clase del/ });
    expect(open).toHaveLength(2);
    expect(open[0]).toHaveAttribute("href", "/mi-club/escuela/clases/next1");
  });

  it("las pasadas llevan a pasar lista, o a ver la ya pasada", async () => {
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await user.click(within(sessionsRegion()).getByRole("button", { name: /Pasadas/ }));
    const sessions = sessionsRegion();
    expect(await within(sessions).findByRole("link", { name: /^Ver lista del/ })).toHaveAttribute("href", "/mi-club/escuela/clases/past1");
    expect(within(sessions).getByRole("link", { name: /^Pasar lista del/ })).toHaveAttribute("href", "/mi-club/escuela/clases/past2");
    expect(within(sessions).getByText("2 apuntados")).toBeInTheDocument();
  });

  it("sin clases pasadas, o sin clases por delante, lo dice", async () => {
    school.groups.get.mockResolvedValue({ ...GROUP, sessions: [sess("past1", "2026-11-11")] });
    const { user } = renderGroup();
    expect(await screen.findByText("No quedan clases por dar", {}, WAIT)).toBeInTheDocument();
    await user.click(within(sessionsRegion()).getByRole("button", { name: /Pasadas/ }));
    expect(await within(sessionsRegion()).findByRole("link", { name: /^Pasar lista del/ })).toBeInTheDocument();
  });

  it("regenerar las clases pide confirmación, deja el foco en «Volver» y avisa también de las que se quedan sin pista", async () => {
    school.sessions.generate.mockResolvedValue({ created: 30, withoutCourt: 2, skippedClosedDays: 0, skippedOutsideHours: 0, removed: 28 });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await user.click(screen.getByRole("button", { name: "Regenerar clases" }));
    expect(school.sessions.generate).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("alertdialog", { name: "Regenerar las clases" }));
    expect(dialog.getByText(/las que hayas movido o cambiado de pista a mano/)).toBeInTheDocument();
    // Rehace las clases futuras y no se deshace: un Intro de más no debe regenerarlas
    expect(dialog.getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(dialog.getByRole("button", { name: "Regenerar clases" })).not.toHaveFocus();
    await user.click(dialog.getByRole("button", { name: "Regenerar clases" }));

    await waitFor(() => expect(school.sessions.generate).toHaveBeenCalledWith("c1", "g1"), WAIT);
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("2 sin pista libre")), WAIT);
  });

  it("si regenerar falla, enseña el motivo del back y cierra la confirmación", async () => {
    school.sessions.generate.mockRejectedValue({ response: { data: { message: "El horario no cabe en las horas del club" } } });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await user.click(screen.getByRole("button", { name: "Regenerar clases" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Regenerar clases" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El horario no cabe en las horas del club"), WAIT);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);
  });

  it("sin clases, se generan directamente", async () => {
    school.groups.get.mockResolvedValue({ ...GROUP, sessions: [] });
    school.sessions.generate.mockResolvedValue({ created: 38, withoutCourt: 0, skippedClosedDays: 0, skippedOutsideHours: 0, removed: 0 });
    const { user } = renderGroup();
    await user.click(await screen.findByRole("button", { name: "Generar clases de la temporada" }, WAIT));
    await waitFor(() => expect(school.sessions.generate).toHaveBeenCalledWith("c1", "g1"), WAIT);
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("38"));
    expect(screen.queryByRole("button", { name: "Regenerar clases" })).not.toBeInTheDocument();
  });

  it("cancelar una clase pide el motivo; por defecto los alumnos ganan una recuperación; la cancelada y la que tiene asistencia no ofrecen cancelar", async () => {
    school.sessions.cancel.mockResolvedValue({ recoveries: { granted: 0, returned: 0 } });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    // Las dos próximas que siguen programadas: la cancelada no ofrece nada
    expect(within(sessionsRegion()).getAllByRole("button", { name: /^Más acciones de la clase del/ })).toHaveLength(2);

    await pickSessionAction(user, 0, "Cancelar clase");
    const dialog = within(await screen.findByRole("alertdialog", { name: "Cancelar la clase" }));
    await user.type(dialog.getByPlaceholderText(/Lluvia/), " Obras ");
    await user.click(dialog.getByRole("button", { name: "Cancelar clase" }));
    await waitFor(() => expect(school.sessions.cancel).toHaveBeenCalledWith("c1", "next1", "Obras", true), WAIT);
  });

  it("cancelar sin marcar «Dar recuperación a los alumnos» lo manda desmarcado y cuenta lo devuelto", async () => {
    school.sessions.cancel.mockResolvedValue({ recoveries: { granted: 0, returned: 1 } });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await pickSessionAction(user, 0, "Cancelar clase");
    const dialog = within(await screen.findByRole("alertdialog", { name: "Cancelar la clase" }));
    const grant = dialog.getByRole("checkbox", { name: /Dar recuperación a los alumnos/ });
    expect(grant).toBeChecked();
    await user.click(grant);
    await user.click(dialog.getByRole("button", { name: "Cancelar clase" }));
    await waitFor(() => expect(school.sessions.cancel).toHaveBeenCalledWith("c1", "next1", undefined, false), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("1 recuperación devuelta")), WAIT);
  });

  it("una clase con asistencia no se puede cancelar", async () => {
    school.groups.get.mockResolvedValue({ ...GROUP, sessions: [sess("next1", "2026-11-25", { attendanceCount: 2 })] });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await user.click(within(sessionsRegion()).getByRole("button", { name: /^Más acciones de la clase del/ }));
    expect(await screen.findByRole("menuitem", { name: "Cambiar pista, día u hora" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Cancelar clase" })).not.toBeInTheDocument();
  });

  it("cambiar la pista de una clase manda solo lo que cambia; si el back dice que está ocupada, lo enseña y sigue abierto", async () => {
    school.sessions.update.mockRejectedValueOnce({
      response: { data: { message: "La pista ya está ocupada a esa hora (una reserva)" } },
    });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await pickSessionAction(user, 0, "Cambiar pista, día u hora");

    const dialog = await screen.findByRole("dialog", { name: "Cambiar la clase" });
    // Sin cambiar nada, no se manda
    await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No has cambiado nada"), WAIT);
    expect(school.sessions.update).not.toHaveBeenCalled();

    await waitFor(() => expect(within(dialog).getByRole("option", { name: "Pista 2" })).toBeInTheDocument(), WAIT);
    fireEvent.change(within(dialog).getByLabelText("Pista"), { target: { value: "p2" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(school.sessions.update).toHaveBeenCalledWith("c1", "next1", { courtId: "p2" }), WAIT);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La pista ya está ocupada a esa hora (una reserva)"), WAIT);
    expect(screen.getByRole("dialog", { name: "Cambiar la clase" })).toBeInTheDocument();
  });

  it("dejar una clase sin pista manda courtId null", async () => {
    school.sessions.update.mockResolvedValue({});
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await pickSessionAction(user, 0, "Cambiar pista, día u hora");
    const dialog = await screen.findByRole("dialog", { name: "Cambiar la clase" });
    fireEvent.change(within(dialog).getByLabelText("Pista"), { target: { value: "" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(school.sessions.update).toHaveBeenCalledWith("c1", "next1", { courtId: null }), WAIT);
  });
});

describe("Escuela A: editar, archivar y restaurar", () => {
  it("editar cambia los datos sin regenerar las clases si el horario y las fechas no cambian", async () => {
    school.groups.update.mockResolvedValue({ id: "g1" });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar grupo" });
    const name = within(dialog).getByLabelText("Nombre del grupo");
    expect(name).toHaveValue("Iniciación");
    await user.clear(name);
    await user.type(name, "Iniciación A");
    await user.click(within(dialog).getByRole("button", { name: "Guardar grupo" }));
    await waitFor(() => expect(school.groups.update).toHaveBeenCalledWith("c1", "g1", expect.objectContaining({ name: "Iniciación A", monthlyFeeCents: 8000 })), WAIT);
    expect(school.sessions.generate).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Grupo guardado"), WAIT);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar grupo" })).not.toBeInTheDocument(), WAIT);
  });

  it("editar el horario regenera las clases futuras", async () => {
    school.groups.update.mockResolvedValue({ id: "g1" });
    school.sessions.generate.mockResolvedValue({ created: 5, withoutCourt: 0, skippedClosedDays: 0, skippedOutsideHours: 0, removed: 5 });
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar grupo" });
    fireEvent.change(within(within(dialog).getByRole("group", { name: "Franja 1" })).getByLabelText("Día"), { target: { value: "3" } });
    await user.click(within(dialog).getByRole("button", { name: "Guardar grupo" }));
    await waitFor(() => expect(school.sessions.generate).toHaveBeenCalledWith("c1", "g1"), WAIT);
  });

  it("archivar pide confirmación y no archiva hasta confirmar", async () => {
    school.groups.archive.mockResolvedValue({});
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    // La cabecera lleva el «⋯» del PC y el del móvil; se abre el primero
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Archivar" }));
    expect(school.groups.archive).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("alertdialog", { name: "Archivar «Iniciación»" }));
    await user.click(dialog.getByRole("button", { name: "Archivar grupo" }));
    await waitFor(() => expect(school.groups.archive).toHaveBeenCalledWith("c1", "g1"), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Grupo archivado")), WAIT);
  });

  it("un grupo archivado se puede restaurar, pero no editar, ni apuntar, ni regenerar, ni cambiar sus clases", async () => {
    school.groups.get.mockResolvedValue({ ...GROUP, archivedAt: "2026-11-01T00:00:00Z" });
    school.groups.restore.mockResolvedValue({});
    const { user } = renderGroup();
    expect(await screen.findByText("Archivado", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apuntar alumno" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Regenerar clases" })).not.toBeInTheDocument();
    expect(within(sessionsRegion()).queryByRole("button", { name: /^Más acciones de la clase del/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Restaurar" }));
    await waitFor(() => expect(school.groups.restore).toHaveBeenCalledWith("c1", "g1"), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Grupo restaurado")), WAIT);
  });
});

describe("Escuela A: quien solo lee, y los fallos", () => {
  it("el entrenador ve el grupo y pasa lista, sin cambiar nada", async () => {
    session.roles = ["COACH"];
    const { user } = renderGroup();
    await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT);
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "Más acciones" })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Regenerar clases" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apuntar alumno" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pago y baja temporal/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Más acciones de/ })).not.toBeInTheDocument();

    await user.click(within(sessionsRegion()).getByRole("button", { name: /Pasadas/ }));
    expect(await within(sessionsRegion()).findByRole("link", { name: /^Ver lista del/ })).toBeInTheDocument();
  });

  it("si no carga el grupo, lo dice y deja reintentar", async () => {
    school.groups.get.mockRejectedValueOnce(new Error("404")).mockResolvedValue(GROUP);
    const { user } = renderGroup();
    expect(await screen.findByText("No se ha podido cargar el grupo", {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByLabelText("Datos del grupo", { selector: "dl" }, WAIT)).toBeInTheDocument();
  });

  it("sin la zona horaria del club no se enseñan horas supuestas: lo dice y deja reintentar", async () => {
    tz.value = null;
    tz.isError = true;
    const { user } = renderGroup();
    expect(await screen.findByText("No se ha podido cargar la zona horaria del club", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Clases" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(tz.refetch).toHaveBeenCalled();
  });
});
