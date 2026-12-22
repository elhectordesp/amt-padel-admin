/**
 * Pasar lista en A (R4 E1, contrato §E1): todos «Presente» por defecto y el gestor
 * solo toca a los ausentes; Presente / Ausente / Justificada con 44 px; «Guardar
 * asistencia» en el pie fijo (lista entera de una vez); aviso al salir con cambios
 * sin guardar; «1 ausente» en el contador; y los estados vacío, cargando, error,
 * cancelada y «Aún no es el día». Los 409 del back se dicen en llano y recargan; los
 * avisos de bono (`voucherWarnings`) se enseñan al guardar. Porte de
 * `escuela-clase-page` y `escuela-clase-recuperaciones` (avisar ausencias, apuntar
 * recuperaciones, cambiar entrenador, cancelar).
 *
 * «Ahora»: miércoles 18/11/2026, 11:00 en Madrid. La clase es esa tarde, a las 18:00.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/mi-club/escuela/clases/ses1",
  useSearchParams: () => new URLSearchParams(),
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
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));

const school = vi.hoisted(() => ({
  sessions: { sheet: vi.fn(), setAttendance: vi.fn(), setCoach: vi.fn(), cancel: vi.fn() },
  coaches: { list: vi.fn() },
}));
vi.mock("@/lib/services/school", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/school")>("@/lib/services/school");
  return { ...actual, schoolService: { ...actual.schoolService, ...school } };
});
const recovery = vi.hoisted(() => ({
  config: { get: vi.fn() },
  absences: { register: vi.fn(), undo: vi.fn() },
  recoveries: { use: vi.fn(), giveBack: vi.fn() },
  credits: { list: vi.fn() },
}));
vi.mock("@/lib/services/school-recovery", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/school-recovery")>("@/lib/services/school-recovery");
  return { ...actual, schoolRecoveryService: { ...actual.schoolRecoveryService, ...recovery } };
});

import { AttendanceSheet } from "@/components/admin/escuela-a/attendance-sheet";
import type { ClubStaffRole } from "@/lib/club-permissions";

const NOW = new Date("2026-11-18T10:00:00.000Z");
const WAIT = { timeout: 5000 };
const CLUB = { id: "c1", name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: false, treasuryEnabled: false };

/** Un alumno de la hoja, sin aviso de ausencia ni recuperación. */
const student0 = (clubCustomerId: string, name: string, status: string | null, over: Record<string, unknown> = {}) => ({
  clubCustomerId, name, status, noticedAt: null, earnedCreditId: null, recovery: false, usedCreditId: null, ...over,
});

const sheet = (over: Record<string, unknown> = {}, sessionOver: Record<string, unknown> = {}) => ({
  session: {
    id: "ses1", groupId: "g1", slotId: "s1", startsAt: "2026-11-18T17:00:00.000Z", endsAt: "2026-11-18T18:00:00.000Z",
    status: "SCHEDULED", cancelReason: null, court: { id: "p1", name: "Pista 2" }, attendanceCount: 0, coachName: null, ...sessionOver,
  },
  group: { id: "g1", name: "Iniciación" },
  students: [student0("cc1", "Ana Prueba", null), student0("cc2", "Beto Prueba", "PRESENT"), student0("cc3", "Carla Prueba", null)],
  capacity: { maxStudents: 8, freeSpots: 5 },
  ...over,
});

function renderSheet({ role = "OWNER", volver = null }: { role?: ClubStaffRole; volver?: string | null } = {}) {
  me.data = { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }] };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", "c1"], CLUB);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <AttendanceSheet id="ses1" volver={volver} />
      </div>
    </QueryClientProvider>,
  );
  return { user, qc };
}

const group = (name: string) => screen.getByRole("group", { name: `Asistencia de ${name}` });
const pick = (name: string, option: "Presente" | "Ausente" | "Justificada") =>
  fireEvent.click(within(group(name)).getByRole("button", { name: option }));
const row = (name: string) => group(name).closest("li") as HTMLElement;
const save = () => screen.getByRole("button", { name: "Guardar asistencia" });
const ready = () => screen.findByRole("list", { name: "Alumnos de la clase" }, WAIT);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterAll(() => vi.useRealTimers());

beforeEach(() => {
  vi.clearAllMocks();
  admin.clubs.findOne.mockResolvedValue(CLUB);
  recovery.config.get.mockResolvedValue({ recoveryNoticeHours: 24, recoveryValidDays: 60 });
  recovery.credits.list.mockResolvedValue([]);
  school.sessions.sheet.mockResolvedValue(sheet());
});

describe("Pasar lista: presentes por defecto, y solo se toca a los ausentes", () => {
  it("enseña la clase, sus alumnos y el pie con el contador; todos empiezan «Presente»", async () => {
    renderSheet();
    await ready();
    expect(screen.getByRole("heading", { name: "Iniciación" })).toBeInTheDocument();
    expect(screen.getByText(/18:00–19:00 · Pista 2/)).toBeInTheDocument();
    for (const name of ["Ana Prueba", "Beto Prueba", "Carla Prueba"]) {
      expect(within(group(name)).getByRole("button", { name: "Presente" })).toHaveAttribute("aria-pressed", "true");
    }
    expect(screen.getByText("3 presentes")).toBeInTheDocument();
    expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument();
  });

  it("los tres botones de cada alumno miden 44 px de alto", async () => {
    renderSheet();
    await ready();
    const buttons = within(group("Ana Prueba")).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Presente", "Ausente", "Justificada"]);
    for (const b of buttons) expect(b).toHaveClass("min-h-11");
  });

  it("«Guardar asistencia» está en el pie fijo", async () => {
    renderSheet();
    await ready();
    expect(save().closest("[data-slot='action-bar']")).not.toBeNull();
  });

  it("sin tocar nada, guarda la lista entera con todos presentes (a los que nadie había pasado lista)", async () => {
    school.sessions.setAttendance.mockResolvedValue(
      sheet({ students: [student0("cc1", "Ana Prueba", "PRESENT"), student0("cc2", "Beto Prueba", "PRESENT"), student0("cc3", "Carla Prueba", "PRESENT")] }),
    );
    renderSheet();
    await ready();
    expect(save()).toBeEnabled();
    fireEvent.click(save());
    await waitFor(
      () =>
        expect(school.sessions.setAttendance).toHaveBeenCalledWith("c1", "ses1", [
          { clubCustomerId: "cc1", status: "PRESENT" },
          { clubCustomerId: "cc2", status: "PRESENT" },
          { clubCustomerId: "cc3", status: "PRESENT" },
        ]),
      WAIT,
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Asistencia guardada"), WAIT);
  });

  it("con todo ya guardado y nada tocado, no hay nada que guardar", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({ students: [student0("cc1", "Ana Prueba", "PRESENT"), student0("cc2", "Beto Prueba", "PRESENT")] }),
    );
    renderSheet();
    await ready();
    expect(save()).toBeDisabled();
  });

  it("marcar a uno ausente: el contador dice «1 ausente» y se guarda el lote con él ausente", async () => {
    const saved = sheet({
      students: [student0("cc1", "Ana Prueba", "ABSENT"), student0("cc2", "Beto Prueba", "PRESENT"), student0("cc3", "Carla Prueba", "PRESENT")],
    });
    school.sessions.setAttendance.mockResolvedValue(saved);
    // Tras guardar, la clase se vuelve a pedir y llega ya con lo guardado
    school.sessions.setAttendance.mockImplementation(async () => {
      school.sessions.sheet.mockResolvedValue(saved);
      return saved;
    });
    renderSheet();
    await ready();
    pick("Ana Prueba", "Ausente");
    expect(screen.getByText("2 presentes · 1 ausente")).toBeInTheDocument();
    expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument();
    fireEvent.click(save());
    await waitFor(
      () =>
        expect(school.sessions.setAttendance).toHaveBeenCalledWith("c1", "ses1", [
          { clubCustomerId: "cc1", status: "ABSENT" },
          { clubCustomerId: "cc2", status: "PRESENT" },
          { clubCustomerId: "cc3", status: "PRESENT" },
        ]),
      WAIT,
    );
    // Lo guardado pasa a ser lo de servidor: ya no hay cambios pendientes
    await waitFor(() => expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument(), WAIT);
    expect(within(group("Ana Prueba")).getByRole("button", { name: "Ausente" })).toHaveAttribute("aria-pressed", "true");
  });

  it("con varios ausentes y una justificada, el contador los cuenta en plural", async () => {
    renderSheet();
    await ready();
    pick("Ana Prueba", "Ausente");
    pick("Carla Prueba", "Justificada");
    expect(screen.getByText("1 presente · 1 ausente · 1 justificada")).toBeInTheDocument();
    pick("Beto Prueba", "Ausente");
    expect(screen.getByText("0 presentes · 2 ausentes · 1 justificada")).toBeInTheDocument();
  });

  it("volver a lo de antes no es un cambio, y «Descartar cambios» deja la lista como estaba", async () => {
    renderSheet();
    await ready();
    pick("Ana Prueba", "Ausente");
    pick("Ana Prueba", "Presente");
    expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument();

    pick("Ana Prueba", "Justificada");
    pick("Carla Prueba", "Ausente");
    expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar cambios" }));
    expect(within(group("Ana Prueba")).getByRole("button", { name: "Presente" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group("Carla Prueba")).getByRole("button", { name: "Presente" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument();
  });

  it("quien avisó de que faltaba viene «Justificada» y el lote conserva su aviso (no lo pasa a presente)", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({
        students: [
          student0("cc1", "Ana Prueba", null),
          student0("cc2", "Beto Prueba", "EXCUSED", { noticedAt: "2026-11-15T10:00:00.000Z", earnedCreditId: "cr1" }),
        ],
      }),
    );
    school.sessions.setAttendance.mockResolvedValue(sheet());
    renderSheet();
    await ready();
    expect(within(group("Beto Prueba")).getByRole("button", { name: "Justificada" })).toHaveAttribute("aria-pressed", "true");
    expect(within(row("Beto Prueba")).getByText(/Avisó de que falta el 15 nov, 11:00 · gana una recuperación/)).toBeInTheDocument();
    fireEvent.click(save());
    await waitFor(
      () =>
        expect(school.sessions.setAttendance).toHaveBeenCalledWith("c1", "ses1", [
          { clubCustomerId: "cc1", status: "PRESENT" },
          { clubCustomerId: "cc2", status: "EXCUSED" },
        ]),
      WAIT,
    );
  });

  it("junto al nombre salen «Sin app», «Menor» y «Socio» y, del menor, el tutor para avisarle", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({
        students: [
          student0("cc1", "Ana Prueba", null, { hasApp: true, isMember: false, isMinor: false }),
          student0("cc2", "Beto Prueba", null, {
            hasApp: false, isMember: true, isMinor: true, age: 12, guardianName: "Marta Tutora", guardianPhone: "600000001",
          }),
          student0("cc3", "Dani Prueba", null, { isMinor: true, guardianName: null, guardianPhone: null }),
          student0("cc4", "Eva Prueba", null, { recovery: true, usedCreditId: "cr1" }),
        ],
      }),
    );
    renderSheet();
    await ready();
    expect(within(row("Ana Prueba")).queryByText("Sin app")).not.toBeInTheDocument();
    expect(within(row("Ana Prueba")).queryByText("Menor")).not.toBeInTheDocument();
    const beto = within(row("Beto Prueba"));
    expect(beto.getByText("Sin app")).toBeInTheDocument();
    expect(beto.getByText("Menor")).toBeInTheDocument();
    expect(beto.getByText("Socio")).toBeInTheDocument();
    expect(beto.getByText(/Tutor: Marta Tutora/)).toBeInTheDocument();
    expect(beto.getByRole("link", { name: "600000001" })).toHaveAttribute("href", "tel:600000001");
    expect(within(row("Dani Prueba")).getByText(/Sin tutor apuntado/)).toBeInTheDocument();
    expect(within(row("Eva Prueba")).getByText("Recupera")).toBeInTheDocument();
  });

  it("quien paga con bono lo lleva marcado y el pie avisa de que se le descuenta una clase", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({ students: [student0("cc1", "Ana Prueba", null, { paysWithVoucher: true }), student0("cc2", "Beto Prueba", null)] }),
    );
    renderSheet();
    await ready();
    expect(screen.getAllByText("Paga con bono")).toHaveLength(1);
    expect(screen.getByText(/se le descuenta una clase de su bono/)).toBeInTheDocument();
  });
});

describe("Pasar lista: avisar al salir con cambios sin guardar", () => {
  it("sin cambios no pregunta; con cambios, un enlace de la página abre «¿Salir?» y «Seguir editando» se queda", async () => {
    renderSheet();
    await ready();
    const escuela = screen.getAllByRole("link", { name: "Escuela" })[0];
    fireEvent.click(escuela);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    pick("Ana Prueba", "Ausente");
    fireEvent.click(escuela);
    const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" });
    expect(dialog).toHaveTextContent("la asistencia que no hayas guardado se perderá");
    fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(within(group("Ana Prueba")).getByRole("button", { name: "Ausente" })).toHaveAttribute("aria-pressed", "true");
  });

  it("una vez guardada la lista, salir no pregunta", async () => {
    school.sessions.setAttendance.mockResolvedValue(sheet({ students: [student0("cc1", "Ana Prueba", "ABSENT")] }));
    renderSheet();
    await ready();
    pick("Ana Prueba", "Ausente");
    fireEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Asistencia guardada"), WAIT);
    fireEvent.click(screen.getAllByRole("link", { name: "Escuela" })[0]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("Pasar lista: cuando el back dice que no", () => {
  it("si el back lo rechaza (otro entrenador), enseña su mensaje y deja lo escrito", async () => {
    school.sessions.setAttendance.mockRejectedValue({
      response: { data: { code: "CLUB_ROLE_FORBIDDEN", message: "Solo el entrenador del grupo puede pasar lista de esta clase." } },
    });
    renderSheet();
    await ready();
    pick("Ana Prueba", "Ausente");
    fireEvent.click(save());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Solo el entrenador del grupo puede pasar lista de esta clase."), WAIT);
    expect(within(group("Ana Prueba")).getByRole("button", { name: "Ausente" })).toHaveAttribute("aria-pressed", "true");
    expect(school.sessions.sheet).toHaveBeenCalledTimes(1);
  });

  it("409 «Aún no es el día»: lo dice en llano y recarga la clase", async () => {
    school.sessions.setAttendance.mockRejectedValue({
      response: { status: 409, data: { code: "SCHOOL_SESSION_NOT_STARTED", message: "No se puede pasar lista de una clase de un día que aún no ha llegado" } },
    });
    renderSheet();
    await ready();
    fireEvent.click(save());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Aún no es el día de la clase: podrás pasar lista ese día."), WAIT);
    await waitFor(() => expect(school.sessions.sheet).toHaveBeenCalledTimes(2), WAIT);
  });

  it("409 «Clase cancelada»: lo dice en llano y recarga la clase", async () => {
    school.sessions.setAttendance.mockRejectedValue({
      response: { status: 409, data: { code: "SCHOOL_SESSION_CANCELLED", message: "La clase está cancelada: no se pasa lista" } },
    });
    renderSheet();
    await ready();
    fireEvent.click(save());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La clase está cancelada: no se pasa lista."), WAIT);
    await waitFor(() => expect(school.sessions.sheet).toHaveBeenCalledTimes(2), WAIT);
  });

  it("un fallo sin respuesta del back (la red) no enseña el texto técnico de axios", async () => {
    school.sessions.setAttendance.mockRejectedValue(Object.assign(new Error("Network Error"), { isAxiosError: true }));
    renderSheet();
    await ready();
    fireEvent.click(save());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido completar la acción. Inténtalo de nuevo."), WAIT);
  });

  it("al guardar, avisa de quien no tiene bono o lo tiene agotado: queda presente sin descontar clase", async () => {
    school.sessions.setAttendance.mockResolvedValue({
      ...sheet({
        students: [student0("cc1", "Ana Prueba", "PRESENT", { paysWithVoucher: true }), student0("cc2", "Beto Prueba", "PRESENT", { paysWithVoucher: true })],
      }),
      voucherWarnings: [
        { clubCustomerId: "cc1", name: "Ana Prueba", reason: "NO_VOUCHER" },
        { clubCustomerId: "cc2", name: "Beto Prueba", reason: "EXHAUSTED" },
      ],
    });
    renderSheet();
    await ready();
    fireEvent.click(save());
    expect(await screen.findByText(/Ana Prueba: sin bono/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/Beto Prueba: bono agotado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(screen.queryByText(/Ana Prueba: sin bono/)).not.toBeInTheDocument();
  });
});

describe("Pasar lista: estados de la clase", () => {
  it("de un día que no ha llegado no se pasa lista: «Aún no es el día», sin interruptores ni pie, y sí se avisa una ausencia", async () => {
    school.sessions.sheet.mockResolvedValue(sheet({}, { startsAt: "2026-11-25T17:00:00.000Z", endsAt: "2026-11-25T18:00:00.000Z" }));
    renderSheet();
    await ready();
    expect(screen.getAllByText("Aún no es el día").length).toBeGreaterThan(0);
    expect(screen.queryByRole("group", { name: /Asistencia de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar asistencia" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avisar de la ausencia de Ana Prueba" })).toBeInTheDocument();
    expect(screen.getByText(/Podrás pasar lista el día de la clase/)).toBeInTheDocument();
  });

  it("una clase cancelada dice «Clase cancelada» y no ofrece nada de pasar lista ni de avisar", async () => {
    school.sessions.sheet.mockResolvedValue(sheet({}, { status: "CANCELLED", cancelReason: "Lluvia", court: null }));
    renderSheet();
    await ready();
    expect(screen.getAllByText("Clase cancelada").length).toBeGreaterThan(0);
    expect(screen.getByText(/No se pasa lista de una clase cancelada: Lluvia/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Asistencia de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar asistencia" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Avisar de la ausencia/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/huecos libres/)).not.toBeInTheDocument();
  });

  it("sin alumnos en la lista, lo dice y no hay nada que guardar", async () => {
    school.sessions.sheet.mockResolvedValue(sheet({ students: [] }));
    renderSheet();
    expect(await screen.findByText("El grupo no tiene alumnos en la lista de esta clase", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar asistencia" })).not.toBeInTheDocument();
  });

  it("mientras carga, un esqueleto", async () => {
    let resolve!: (v: unknown) => void;
    school.sessions.sheet.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderSheet();
    expect(await screen.findByRole("status")).toHaveTextContent("Cargando…");
    resolve(sheet());
    await ready();
  });

  it("si la clase no se puede cargar, lo dice y ofrece reintentar", async () => {
    school.sessions.sheet.mockRejectedValueOnce(new Error("caída")).mockResolvedValue(sheet());
    renderSheet();
    expect(await screen.findByText("No se ha podido cargar la clase", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    await ready();
  });

  it("desde Hoy (`?volver=/dashboard`) la miga es «Hoy»; sin él, Escuela y el grupo", async () => {
    renderSheet({ volver: "/dashboard" });
    await ready();
    expect(screen.getAllByRole("link", { name: "Hoy" })[0]).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("link", { name: "Escuela" })).not.toBeInTheDocument();
  });

  it("sin `volver`, las migas llevan a Escuela y al grupo", async () => {
    renderSheet();
    await ready();
    expect(screen.getAllByRole("link", { name: "Escuela" })[0]).toHaveAttribute("href", "/mi-club/escuela");
    expect(screen.getAllByRole("link", { name: "Iniciación" })[0]).toHaveAttribute("href", "/mi-club/escuela/grupos/g1");
  });
});

describe("Pasar lista: avisos de ausencia y recuperaciones (porte)", () => {
  const withRecoveries = () =>
    sheet({
      students: [
        student0("cc1", "Ana Prueba", null),
        student0("cc2", "Beto Prueba", "EXCUSED", { noticedAt: "2026-11-15T10:00:00.000Z", earnedCreditId: "cr-earned" }),
        student0("cc3", "Carla Prueba", "EXCUSED", { noticedAt: "2026-11-18T08:00:00.000Z" }),
        student0("cc9", "Dani Prueba", null, { recovery: true, usedCreditId: "cr-used" }),
      ],
      capacity: { maxStudents: 8, freeSpots: 3 },
    });
  const credit = (id: string, clubCustomerId: string, customerName: string, over: Record<string, unknown> = {}) => ({
    id, clubCustomerId, customerName, origin: "ABSENCE", status: "available",
    expiresAt: "2027-01-22T22:59:59.999Z",
    sourceSession: { id: "ses0", startsAt: "2026-11-09T17:00:00.000Z", groupName: "Avanzado" },
    usedSession: null, usedAt: null, voidedAt: null, note: null, createdAt: "2026-11-08T10:00:00.000Z", ...over,
  });
  const HUECOS = /3 huecos libres de 8 plazas/;

  beforeEach(() => school.sessions.sheet.mockResolvedValue(withRecoveries()));

  it("enseña los huecos, el aviso de cada alumno con su recuperación y a quien recupera con su distintivo", async () => {
    renderSheet();
    expect(await screen.findByText(HUECOS, {}, WAIT)).toBeInTheDocument();
    expect(within(row("Beto Prueba")).getByText(/Avisó de que falta el 15 nov, 11:00 · gana una recuperación/)).toBeInTheDocument();
    expect(within(row("Carla Prueba")).getByText(/Avisó de que falta el 18 nov, 09:00 · avisó con poco margen: sin recuperación/)).toBeInTheDocument();
    expect(within(row("Dani Prueba")).getByText("Recupera")).toBeInTheDocument();
    expect(within(row("Dani Prueba")).getByText(/Viene a recuperar una clase de otro día/)).toBeInTheDocument();
    // A quien recupera se le pasa lista como a los demás
    expect(within(group("Dani Prueba")).getByRole("button", { name: "Presente" })).toBeEnabled();
  });

  it("Avisa ausencia: dice si el margen da recuperación y manda la hora del aviso", async () => {
    recovery.absences.register.mockResolvedValue({
      clubCustomerId: "cc1", noticedAt: "2026-11-16T09:00:00.000Z",
      credit: { id: "cr-new", expiresAt: "2027-01-22T22:59:59.999Z" },
    });
    renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "Avisar de la ausencia de Ana Prueba" }));
    const dialog = await screen.findByRole("dialog", { name: "Avisar de una ausencia" });
    // Avisa ahora, 7 h antes de la clase: no llega a las 24 h del club
    expect(await within(dialog).findByText(/Avisa con 7 h de margen y el club pide 24 h: no gana recuperación/, {}, WAIT)).toBeInTheDocument();
    // Avisó el lunes por la mañana: 2 días y 8 h antes
    fireEvent.change(within(dialog).getByLabelText("Cuándo avisó"), { target: { value: "2026-11-16T10:00" } });
    expect(within(dialog).getByText(/Avisa con 2 días y 8 h de margen: gana una recuperación/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Avisar ausencia" }));
    await waitFor(
      () =>
        expect(recovery.absences.register).toHaveBeenCalledWith("c1", "ses1", {
          clubCustomerId: "cc1",
          noticedAt: "2026-11-16T09:00:00.000Z",
        }),
      WAIT,
    );
    await waitFor(
      () => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("gana una recuperación (vale hasta el 22 ene 2027)")),
      WAIT,
    );
  });

  it("avisar la ausencia de quien se había marcado «Ausente» sin guardar descarta ese cambio: el aviso manda", async () => {
    recovery.absences.register.mockResolvedValue({ clubCustomerId: "cc1", noticedAt: NOW.toISOString(), credit: null });
    renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    pick("Ana Prueba", "Ausente");
    expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Avisar de la ausencia de Ana Prueba" }));
    await screen.findByRole("dialog", { name: "Avisar de una ausencia" });
    expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument();
  });

  it("deshacer un aviso pide confirmación y, si ya se gastó la recuperación, enseña el motivo del back", async () => {
    recovery.absences.undo.mockRejectedValue({
      response: { data: { message: "La recuperación de esa ausencia ya se ha gastado en otra clase" } },
    });
    renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer el aviso de Beto Prueba" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Deshacer el aviso de ausencia" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Deshacer aviso" }));
    await waitFor(() => expect(recovery.absences.undo).toHaveBeenCalledWith("c1", "ses1", "cc2"), WAIT);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La recuperación de esa ausencia ya se ha gastado en otra clase"), WAIT);
  });

  it("quitar la recuperación devuelve el crédito", async () => {
    recovery.recoveries.giveBack.mockResolvedValue({ creditId: "cr-used", clubCustomerId: "cc9" });
    renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "Quitar la recuperación de Dani Prueba" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Quitar la recuperación" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Quitar recuperación" }));
    await waitFor(() => expect(recovery.recoveries.giveBack).toHaveBeenCalledWith("c1", "ses1", "cr-used"), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("recupera su crédito")), WAIT);
  });

  it("empezada la clase, ya no se apunta ni se quita a nadie", async () => {
    const base = withRecoveries();
    school.sessions.sheet.mockResolvedValue({
      ...base,
      session: { ...base.session, startsAt: "2026-11-18T09:00:00.000Z", endsAt: "2026-11-18T10:30:00.000Z" },
    });
    renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    expect(screen.queryByRole("button", { name: /Apuntar recuperación/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar la recuperación de Dani Prueba" })).not.toBeInTheDocument();
  });

  it("Apuntar recuperación: busca entre quienes tienen crédito que valga, sin los que ya están en la lista", async () => {
    recovery.credits.list.mockResolvedValue([
      credit("cr-a", "cc7", "Eva Prueba"),
      credit("cr-b", "cc8", "Óscar Prueba", { expiresAt: "2026-12-05T22:59:59.999Z" }),
      credit("cr-c", "cc6", "Fran Caducado", { expiresAt: "2026-11-17T22:59:59.999Z" }),
      credit("cr-d", "cc1", "Ana Prueba"),
    ]);
    recovery.recoveries.use.mockResolvedValue({ creditId: "cr-b", clubCustomerId: "cc8", sessionId: "ses1", usedAt: NOW.toISOString() });
    renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    fireEvent.click(screen.getAllByRole("button", { name: /Apuntar recuperación/ })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Apuntar recuperación" });
    expect(await within(dialog).findByText("Eva Prueba", {}, WAIT)).toBeInTheDocument();
    // Sin el que caduca antes de la clase ni quien ya está en su lista; el que antes caduca, primero
    expect(within(dialog).queryByText("Fran Caducado")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Ana Prueba")).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Óscar Prueba"),
      expect.stringContaining("Eva Prueba"),
    ]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar a Óscar Prueba con esta recuperación" }));
    await waitFor(() => expect(recovery.recoveries.use).toHaveBeenCalledWith("c1", "ses1", "cr-b"), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Recuperación apuntada"), WAIT);
  });

  it("sin huecos, «Apuntar recuperación» está desactivado", async () => {
    school.sessions.sheet.mockResolvedValue({ ...withRecoveries(), capacity: { maxStudents: 8, freeSpots: 0 } });
    renderSheet();
    expect(await screen.findByText(/0 huecos libres de 8 plazas/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Apuntar recuperación/ })[0]).toBeDisabled();
  });

  it("Cancelar clase (del menú «⋯»): por defecto da recuperación a los alumnos", async () => {
    school.sessions.cancel.mockResolvedValue({ recoveries: { granted: 3, returned: 1 } });
    const { user } = renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Cancelar clase" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancelar la clase" });
    fireEvent.change(within(dialog).getByPlaceholderText(/Lluvia/), { target: { value: "Lluvia" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar clase" }));
    await waitFor(() => expect(school.sessions.cancel).toHaveBeenCalledWith("c1", "ses1", "Lluvia", true), WAIT);
    await waitFor(
      () =>
        expect(toast.success).toHaveBeenCalledWith(
          "Clase cancelada: su pista queda libre · 3 alumnos ganan una recuperación · 1 recuperación devuelta a quien se había apuntado",
        ),
      WAIT,
    );
  });

  it("una clase con asistencia apuntada no se puede cancelar", async () => {
    const base = withRecoveries();
    school.sessions.sheet.mockResolvedValue({ ...base, session: { ...base.session, attendanceCount: 2 } });
    const { user } = renderSheet();
    await screen.findByText(HUECOS, {}, WAIT);
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    expect(await screen.findByRole("menuitem", { name: /Cambiar entrenador/ })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Cancelar clase" })).not.toBeInTheDocument();
  });
});

describe("Pasar lista: lo que cada rol puede", () => {
  it("el entrenador pasa lista, pero no avisa ausencias, ni apunta recuperaciones, ni cancela, ni cambia al entrenador", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({
        students: [
          student0("cc1", "Ana Prueba", null),
          student0("cc2", "Beto Prueba", "EXCUSED", { noticedAt: "2026-11-15T10:00:00.000Z", earnedCreditId: "cr1" }),
          student0("cc9", "Dani Prueba", null, { recovery: true, usedCreditId: "cr-used" }),
        ],
      }),
    );
    renderSheet({ role: "COACH" });
    await ready();
    expect(within(row("Beto Prueba")).getByText(/gana una recuperación/)).toBeInTheDocument();
    expect(save()).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Avisar de la ausencia/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deshacer el aviso/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quitar la recuperación/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apuntar recuperación/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones" })).not.toBeInTheDocument();
    // Y no pide los ajustes del club, que son de quien gestiona
    expect(recovery.config.get).not.toHaveBeenCalled();
  });

  it("recepción no cambia al entrenador de una clase de un mes ya cerrado, y lo dice", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({}, { startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:00:00.000Z", coachName: "Marta Prueba" }),
    );
    const { user } = renderSheet({ role: "RECEPTION" });
    await ready();
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    expect(await screen.findByRole("menuitem", { name: /Cambiar entrenador/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Es de un mes anterior/)).toBeInTheDocument();
  });

  it("quien lleva las cuentas (propietario) sí cambia el entrenador de un mes anterior, y lo guarda para esa clase", async () => {
    school.sessions.sheet.mockResolvedValue(
      sheet({}, { startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:00:00.000Z", coachName: "Marta Prueba" }),
    );
    school.sessions.setCoach.mockResolvedValue({});
    school.coaches.list.mockResolvedValue([
      { staffId: "st1", userId: "u1", name: "Marta Prueba", coachBio: null, privateClassRateCents: null, groups: [] },
      { staffId: "st2", userId: "u2", name: "Pablo Suplente", coachBio: null, privateClassRateCents: null, groups: [] },
    ]);
    const { user } = renderSheet({ role: "OWNER" });
    await ready();
    expect(screen.getByText(/Entrenador de la clase: Marta Prueba/)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: /Cambiar entrenador/ }));
    const dialog = await screen.findByRole("dialog", { name: "Entrenador de la clase" });
    const select = within(dialog).getByLabelText("Entrenador");
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(3), WAIT);
    fireEvent.change(select, { target: { value: "st2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(school.sessions.setCoach).toHaveBeenCalledWith("c1", "ses1", "st2"), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Entrenador de la clase cambiado"), WAIT);
  });
});
