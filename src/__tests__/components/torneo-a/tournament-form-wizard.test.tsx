/**
 * «Nuevo torneo» y «Nueva liga» en el diseño nuevo (R3 E4, `TournamentFormWizard`).
 * Lo mismo que la pantalla de hoy (nuevo-torneo-page.test.tsx, nueva-liga-page.test.tsx,
 * nuevo-torneo-club.test.tsx, nuevo-torneo-rol-desconocido.test.tsx y los casos de
 * «nuevo» de torneos-roles-paginas.test.tsx): la zona del club y el cierre en ella,
 * el género de la categoría, los tramos, exigir el pago, las opciones de torneo del
 * club (también al volver atrás), reintentar sin respuesta clara, el fin de grupos y
 * los días de juego de una liga, el club que elige AMT y los permisos del rol.
 * Además, lo propio de A:
 * - la jerga de la spec §5.8 («Nivel en el circuito AMT», franjas «no puedo», «Plazas
 *   (parejas)», «Precio por pareja»; ni «Tier» ni «Franjas bloqueables»);
 * - el indicador de pasos («Paso 2 de 5 · Categorías») con el paso actual marcado;
 * - los errores en su campo, con el foco en el primero, y que se van al corregirlos;
 * - salir con datos escritos pregunta (`useLeaveGuard`);
 * - quitar una categoría con premios se confirma, y las categorías sobreviven a ir y volver.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Cada test recorre el asistente: con toda la suite a la vez y la máquina cargada puede tardar varios segundos
const WAIT = { timeout: 15000 };

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => "/ui-a/torneos/nuevo",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    // jsdom no navega: el clic no hace nada, salvo lo que haga el aviso de salir
    <a href={href} onClick={(e) => e.preventDefault()} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null, clubId: "club-1" as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.clubId }),
  isClub: (role: string | null) => role === "club",
}));
// Los roles del equipo en el club: con la tabla de permisos de verdad (null: AMT, sin roles, puede todo)
const access = vi.hoisted(() => ({ roles: null as string[] | null }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await vi.importActual<typeof import("@/lib/club-permissions")>("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: access.roles,
      can: (area: never, level: never = "read" as never) =>
        access.roles ? canAccess(access.roles as never, area, level) : true,
      known: true,
    }),
  };
});
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const MADRID = { id: "club-1", name: "Club Madrid", city: "Madrid", timezone: "Europe/Madrid" };
const PALMAS = { id: "club-1", name: "Club Las Palmas", city: "Las Palmas", timezone: "Atlantic/Canary" };
const CLUB_TEXT = "Club Las Palmas — Las Palmas";

// Las opciones de un club sin guardar: las de siempre (lo que da el back)
const DEFAULT_CONFIG = {
  id: "__pending__",
  clubId: "club-1",
  format: "eliminatoria",
  matchDuration: 60,
  scoringFormat: "BEST_OF_3",
  hasShirts: false,
  useSeeding: false,
  requirePaymentToConfirm: false,
  categoryPrice: 25,
  categorySpots: 32,
  dayStartTime: "16:00",
  dayEndTime: "21:00",
  maxUnavailableTotalHours: 0,
  description: null as string | null,
  rules: null as string | null,
  participantsVisibility: "PUBLIC",
  showClubInsteadOfCourt: false,
  hideFromAppAfterDays: null as number | null,
};

const create = vi.fn();
const getConfig = vi.fn();
const clubsList = vi.fn();
const findOne = vi.fn();
vi.mock("@/lib/services/admin", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/admin")>("@/lib/services/admin");
  return {
    ...actual,
    adminService: {
      tournaments: { create: (...args: unknown[]) => create(...args) },
      clubs: { list: () => clubsList(), findOne: (id: string) => findOne(id) },
      clubTournamentConfig: { get: (clubId: string) => getConfig(clubId) },
    },
  };
});

import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { TournamentFormWizard } from "@/components/admin/torneo-a/tournament-form-wizard";

type Kind = "TOURNAMENT" | "LEAGUE";

function renderWizard(kind: Kind = "TOURNAMENT") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <TournamentFormWizard kind={kind} />
      </div>
    </QueryClientProvider>,
  );
}

const clickNext = () =>
  fireEvent.click(screen.getByRole("button", { name: /^(Siguiente|Crear torneo|Crear liga)$/ }));
const step = (n: number, label: string) => screen.findByText(`Paso ${n} de 5 · ${label}`, {}, WAIT);
const nameInput = (league = false) => screen.getByLabelText(league ? "Nombre de la liga" : "Nombre del torneo") as HTMLInputElement;
const values = (label: string | RegExp) => screen.getAllByLabelText(label).map((i) => (i as HTMLInputElement).value);
const combo = (name: string | RegExp) => screen.getByRole("combobox", { name }) as HTMLSelectElement;

/** Lo que se escribe en el paso 1 (para una liga, con el fin de grupos). */
function fillInfo(over: { name?: string; start?: string; end?: string; groupsEnd?: string; league?: boolean } = {}) {
  const league = over.league ?? false;
  const { name = league ? "Liga de invierno" : "Open Gran Canaria" } = over;
  const { start = league ? "2099-12-01" : "2099-11-20", end = league ? "2100-03-01" : "2099-11-21" } = over;
  const groupsEnd = over.groupsEnd ?? (league ? "2100-02-01" : undefined);
  fireEvent.change(nameInput(league), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: start } });
  fireEvent.change(screen.getByLabelText(league ? "Fin de la liga" : "Fecha de fin"), { target: { value: end } });
  if (groupsEnd) fireEvent.change(screen.getByLabelText("Fin de la fase de grupos"), { target: { value: groupsEnd } });
}

/** Del paso 1 (de un club) al 2. */
async function toStep2(over: Parameters<typeof fillInfo>[0] = {}) {
  await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
  fillInfo(over);
  clickNext();
  await step(2, "Categorías");
}

async function toStep3() {
  clickNext();
  await step(3, "Configuración");
}

async function toStep4(league = false, deadline = "2099-11-10T20:00") {
  fireEvent.change(screen.getByLabelText("Cierre de inscripciones"), { target: { value: deadline } });
  clickNext();
  await step(4, league ? "Días de juego" : "Horarios");
}

async function toStep5() {
  clickNext();
  await step(5, "Confirmación");
}

/** Hasta la confirmación de un torneo con todo lo de partida (el lunes, en una liga). */
async function toSummary(league = false, over: Parameters<typeof fillInfo>[0] = {}) {
  await toStep2({ league, ...over });
  await toStep3();
  await toStep4(league);
  if (league) fireEvent.click(screen.getByRole("checkbox", { name: "Lunes" }));
  await toStep5();
}

/** La fila del resumen de esa etiqueta. */
const summary = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe("Nuevo torneo y nueva liga en A", { timeout: 60_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    session.clubId = "club-1";
    access.roles = null;
    create.mockResolvedValue({ id: "t-new" });
    getConfig.mockImplementation(async (clubId: string) => ({ ...DEFAULT_CONFIG, clubId }));
    clubsList.mockResolvedValue([MADRID]);
    findOne.mockResolvedValue(PALMAS);
    // jsdom no lo tiene: el asistente lleva a la vista el primer fallo y el principio de cada paso
    Element.prototype.scrollIntoView = vi.fn();
    // Con ratón y en pantalla ancha: las ventanas, centradas
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("zona del club y cierre en ella", () => {
    it("club de Canarias: zona Canarias por defecto y las 20:00 del cierre en noviembre son las 20:00 UTC", async () => {
      renderWizard();
      await toStep2();
      await toStep3();
      // La zona del club y la hora del cierre, dichas en ella
      expect(await screen.findByText("Hora del torneo (Canarias)", {}, WAIT)).toBeInTheDocument();
      expect(combo("Zona horaria")).toHaveValue("Atlantic/Canary");
      await toStep4();
      await toStep5();
      expect(summary("Zona horaria")).toHaveTextContent("Canarias");
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({
        clubId: "club-1",
        timezone: "Atlantic/Canary",
        registrationDeadline: "2099-11-10T20:00:00.000Z",
        // Sin tocarlo, el del club (3 sets si no ha guardado otro) va en la categoría
        categories: [{ scoringFormat: "BEST_OF_3" }],
      });
      // Creado, a la ficha (con la ruta real: el middleware la sirve en A)
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos/t-new"), WAIT);
      expect(toast.success).toHaveBeenCalledWith("Torneo creado correctamente");
    });
  });

  describe("indicador de pasos", () => {
    it("dice en qué paso va y marca el actual con aria-current; en una liga, el 4 son sus días de juego", async () => {
      renderWizard();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      const nav1 = screen.getByRole("navigation", { name: "Pasos del asistente" });
      expect(screen.getByText("Paso 1 de 5 · Información")).toBeInTheDocument();
      let items = within(nav1).getAllByRole("listitem");
      expect(items.map((i) => i.textContent)).toEqual(["1Información", "2Categorías", "3Configuración", "4Horarios", "5Confirmación"]);
      expect(items.map((i) => i.getAttribute("aria-current"))).toEqual(["step", null, null, null, null]);

      fillInfo();
      clickNext();
      await step(2, "Categorías");
      items = within(screen.getByRole("navigation", { name: "Pasos del asistente" })).getAllByRole("listitem");
      expect(items.map((i) => i.getAttribute("aria-current"))).toEqual([null, "step", null, null, null]);
      // Lo hecho lo dice también para los lectores de pantalla
      expect(items[0]).toHaveTextContent("Información (hecho)");
    });

    it("una liga llama al paso 4 «Días de juego»", async () => {
      renderWizard("LEAGUE");
      await toStep2({ league: true });
      await toStep3();
      await toStep4(true);
      const items = within(screen.getByRole("navigation", { name: "Pasos del asistente" })).getAllByRole("listitem");
      expect(items[3]).toHaveTextContent("Días de juego");
      expect(items[3]).toHaveAttribute("aria-current", "step");
    });
  });

  describe("género de la categoría (D2)", () => {
    it("ofrece los cinco y manda el elegido (antes solo masculina y femenina); el resumen la nombra como junior", async () => {
      renderWizard();
      await toStep2({ name: "Open Junior" });
      const gender = combo("Género");
      expect(within(gender).getAllByRole("option").map((o) => o.textContent)).toEqual([
        "Masculina", "Femenina", "Mixta", "General", "Junior",
      ]);
      expect(gender).toHaveValue("M");
      fireEvent.change(gender, { target: { value: "J" } });
      await toStep3();
      await toStep4();
      await toStep5();
      // El resumen la nombra como junior (antes, «Fem.»)
      expect(screen.getByText("Junior 4ª")).toBeInTheDocument();
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0].categories).toMatchObject([{ gender: "J", level: "4a" }]);
    });
  });

  describe("tramos del paso 4 (P2-10)", () => {
    /** Hasta el paso 4 de un torneo de un día, con su tramo de por defecto (16:00-21:00). */
    async function goToStep4OneDay() {
      renderWizard();
      await toStep2({ name: "Open de un día", end: "2099-11-20" });
      await toStep3();
      await toStep4();
    }
    const starts = () => screen.getAllByLabelText(/^Inicio del tramo/) as HTMLInputElement[];
    const ends = () => screen.getAllByLabelText(/^Fin del tramo/) as HTMLInputElement[];
    const OVERLAP = "Este bloque se solapa con otro de la misma jornada";

    it("un torneo que dura un día tiene una sola jornada", async () => {
      await goToStep4OneDay();
      expect(screen.getAllByRole("group", { name: /\d/ })).toHaveLength(1);
      expect(starts().map((i) => i.value)).toEqual(["16:00"]);
    });

    it("un tramo que pisa a otro que no es el de justo antes también se marca (09-14, 10-11 y 12-13)", async () => {
      await goToStep4OneDay();
      fireEvent.click(await screen.findByRole("button", { name: "Añadir tramo" }, WAIT));
      fireEvent.click(screen.getByRole("button", { name: "Añadir tramo" }));
      const set = (i: number, start: string, end: string) => {
        fireEvent.change(starts()[i], { target: { value: start } });
        fireEvent.change(ends()[i], { target: { value: end } });
      };
      set(0, "09:00", "14:00");
      set(1, "10:00", "11:00");
      set(2, "12:00", "13:00");
      clickNext();
      // Uno por tramo que pisa: el de 12-13 no salía (solo se comparaba con el de antes)
      await waitFor(() => expect(screen.getAllByText(OVERLAP)).toHaveLength(2), WAIT);
    });

    it("«Añadir tramo» no repite el de por defecto, y un solape se dice en el tramo y se va al corregirlo", async () => {
      await goToStep4OneDay();

      // Antes añadía otro 16:00-21:00 y «Siguiente» no hacía nada sin decir por qué
      fireEvent.click(await screen.findByRole("button", { name: "Añadir tramo" }, WAIT));
      expect(starts().map((i) => i.value)).toEqual(["16:00", "09:00"]);
      expect(ends().map((i) => i.value)).toEqual(["21:00", "14:00"]);

      // Lo movemos encima del de la tarde: el error sale en ese tramo
      fireEvent.change(starts()[1], { target: { value: "17:00" } });
      fireEvent.change(ends()[1], { target: { value: "19:00" } });
      clickNext();
      expect(await screen.findByText(OVERLAP, {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("Hay tramos que corregir: revisa el aviso de cada jornada.")).toBeInTheDocument();
      // El foco, en el tramo con el error
      await waitFor(() => expect(starts()[1]).toHaveFocus(), WAIT);
      expect(starts()[1]).toHaveAttribute("aria-invalid", "true");

      // Al corregirlo, el error se va y se avanza
      fireEvent.change(starts()[1], { target: { value: "10:00" } });
      fireEvent.change(ends()[1], { target: { value: "13:00" } });
      await waitFor(() => expect(screen.queryByText(OVERLAP)).not.toBeInTheDocument(), WAIT);
      clickNext();
      await step(5, "Confirmación");
      expect(screen.getByText("16:00-21:00, 10:00-13:00")).toBeInTheDocument();
    });

    it("quitar un tramo deja los demás con sus horas (y no se puede quitar el único)", async () => {
      await goToStep4OneDay();
      expect(screen.queryByRole("button", { name: /^Quitar el tramo/ })).not.toBeInTheDocument();
      fireEvent.click(await screen.findByRole("button", { name: "Añadir tramo" }, WAIT));
      fireEvent.click(screen.getByRole("button", { name: /^Quitar el tramo 1/ }));
      expect(starts().map((i) => i.value)).toEqual(["09:00"]);
      expect(ends().map((i) => i.value)).toEqual(["14:00"]);
    });

    it("el tipo de jornada, el día de finales y las franjas «no puedo» van a su jornada", async () => {
      renderWizard();
      await toStep2();
      await toStep3();
      await toStep4();
      // Dos jornadas (20 y 21)
      const types = screen.getAllByRole("combobox", { name: /^Tipo de jornada/ });
      expect(types).toHaveLength(2);
      expect(within(types[0]).getAllByRole("option").map((o) => o.textContent)).toEqual([
        "Grupos + Eliminatorias", "Solo grupos", "Solo eliminatorias",
      ]);
      fireEvent.change(types[0], { target: { value: "GRUPOS" } });

      // Un día de finales no tiene franjas «no puedo»
      expect(screen.getAllByLabelText(/^Franjas "no puedo" por pareja \(/)).toHaveLength(2);
      fireEvent.click(screen.getAllByRole("checkbox", { name: /^Día de finales/ })[0]);
      expect(screen.getAllByLabelText(/^Franjas "no puedo" por pareja \(/)).toHaveLength(1);
      fireEvent.change(screen.getByLabelText(/^Franjas "no puedo" por pareja \(/), { target: { value: "3" } });
      fireEvent.change(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total'), { target: { value: "6" } });
      await toStep5();
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({
        maxUnavailableTotalHours: 6,
        schedule: [
          { date: "2099-11-20", type: "GRUPOS", isFinal: true, maxUnavailableSlots: 0 },
          { date: "2099-11-21", type: "AMBOS", isFinal: false, maxUnavailableSlots: 3 },
        ],
      });
    });
  });

  describe("exigir el pago para confirmar (B4)", () => {
    it("sale apagado, con su línea de ayuda; activado, el resumen lo dice y se manda", async () => {
      renderWizard();
      await toStep2({ name: "Open con cobro" });
      await toStep3();
      // El interruptor, apagado por defecto y con su ayuda
      const toggle = screen.getByRole("checkbox", { name: /Exigir el pago para confirmar/ });
      expect(toggle).not.toBeChecked();
      expect(screen.getByText(/Ninguna pareja pasa a confirmada hasta que se cobre/)).toBeInTheDocument();
      fireEvent.click(toggle);
      await toStep4();
      await toStep5();
      // El resumen lo enseña
      expect(within(summary("Exigir el pago para confirmar")).getByText("Sí")).toBeInTheDocument();
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({ requirePaymentToConfirm: true });
    });
  });

  describe("con las opciones de torneo del club (B5-1)", () => {
    it("cada paso empieza con las del club, lo cambiado a mano se queda, y el resumen y el envío las llevan", async () => {
      getConfig.mockImplementation(async () => ({
        ...DEFAULT_CONFIG,
        format: "grupos+eliminatoria",
        matchDuration: 90,
        scoringFormat: "ONE_SET",
        hasShirts: true,
        categoryPrice: 30,
        categorySpots: 16,
        dayStartTime: "10:00",
        dayEndTime: "14:00",
        maxUnavailableTotalHours: 4,
        description: "Open de otoño del club",
        rules: "Normas del club",
        participantsVisibility: "HIDDEN_UNTIL_START",
        showClubInsteadOfCourt: true,
        hideFromAppAfterDays: 7,
      }));
      renderWizard();

      // Paso 1: descripción y normas del club; las normas se cambian a mano
      expect(await screen.findByDisplayValue("Open de otoño del club", {}, WAIT)).toBeInTheDocument();
      expect(getConfig).toHaveBeenCalledWith("club-1");
      fireEvent.change(screen.getByLabelText(/^Normas/), { target: { value: "Normas de este torneo" } });
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      fillInfo({ name: "Open del club" });
      clickNext();

      // Paso 2: precio y plazas del club, también en la categoría que se añade
      await step(2, "Categorías");
      await waitFor(() => expect(values("Plazas (parejas)")).toEqual(["16"]), WAIT);
      fireEvent.click(screen.getByRole("button", { name: "Añadir categoría" }));
      expect(values("Plazas (parejas)")).toEqual(["16", "16"]);
      expect(values("Precio por pareja (€)")).toEqual(["30", "30"]);
      await toStep3();

      // Paso 3: formato, duración, camisetas y lo que ven los jugadores
      await waitFor(() => expect(combo("Formato")).toHaveValue("grupos+eliminatoria"), WAIT);
      expect(combo("Duración por partido")).toHaveValue("90");
      // El formato de partido del club, con su duración típica como pista: la duración del partido sigue siendo la del club
      expect(combo("Formato de partido")).toHaveValue("ONE_SET");
      expect(screen.getByText(/Suele durar unos 30 min/)).toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: /incluye camisetas/ })).toBeChecked();
      expect(screen.getByRole("radio", { name: /Nadie hasta que empiece/ })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: /Mostrar el club en vez de la pista/ })).toBeChecked();
      expect(screen.getByLabelText("Días después del último día del torneo")).toHaveValue(7);
      await toStep4();

      // Paso 4: el tramo y el tope de franjas del club en las jornadas generadas
      await waitFor(() => expect(values(/^Inicio del tramo/)).toEqual(["10:00", "10:00"]), WAIT);
      expect(values(/^Fin del tramo/)).toEqual(["14:00", "14:00"]);
      expect(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total')).toHaveValue(4);
      await toStep5();

      // Paso 5: el resumen enseña lo nuevo
      expect(within(summary("Formato de partido")).getByText("1 set (tie-break a 6-6)")).toBeInTheDocument();
      expect(within(summary("Lista de inscritos")).getByText("Nadie hasta que empiece")).toBeInTheDocument();
      expect(within(summary("El club en vez de la pista")).getByText("Sí")).toBeInTheDocument();
      expect(within(summary("Quitarlo del listado de la app")).getByText("7 días después del último día")).toBeInTheDocument();
      expect(screen.getByText("Open de otoño del club")).toBeInTheDocument();
      expect(screen.getByText("Normas de este torneo")).toBeInTheDocument();
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({
        description: "Open de otoño del club",
        rules: "Normas de este torneo",
        format: "grupos+eliminatoria",
        matchDuration: 90,
        hasShirts: true,
        participantsVisibility: "HIDDEN_UNTIL_START",
        showClubInsteadOfCourt: true,
        hideFromAppAfterDays: 7,
        maxUnavailableTotalHours: 4,
        // El formato de partido va en todas las categorías
        categories: [
          { totalSpots: 16, price: 30, scoringFormat: "ONE_SET" },
          { totalSpots: 16, price: 30, scoringFormat: "ONE_SET" },
        ],
        schedule: [
          { date: "2099-11-20", blocks: [{ start: "10:00", end: "14:00" }] },
          { date: "2099-11-21", blocks: [{ start: "10:00", end: "14:00" }] },
        ],
      });
    });

    it("volver atrás no pisa lo cambiado a mano (la zona elegida volvía a la del club al volver del paso 4), ni el formato de partido", async () => {
      getConfig.mockImplementation(async () => ({ ...DEFAULT_CONFIG, format: "grupos+eliminatoria", scoringFormat: "ONE_SET" }));
      renderWizard();
      await toStep2();
      await toStep3();

      // Paso 3: el formato, el formato de partido y la zona, a mano
      await waitFor(() => expect(combo("Formato")).toHaveValue("grupos+eliminatoria"), WAIT);
      fireEvent.change(combo("Formato"), { target: { value: "round-robin" } });
      fireEvent.change(combo("Formato de partido"), { target: { value: "PRO_SET_9" } });
      // Solo la pista: la duración del partido no cambia sola con el formato
      expect(screen.getByText(/Suele durar unos 45 min/)).toBeInTheDocument();
      expect(combo("Duración por partido")).toHaveValue("60");
      expect(combo("Zona horaria")).toHaveValue("Atlantic/Canary");
      fireEvent.change(combo("Zona horaria"), { target: { value: "Europe/Madrid" } });
      await toStep4();

      // Y vuelta al paso 3: siguen los elegidos
      fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
      await step(3, "Configuración");
      expect(combo("Formato")).toHaveValue("round-robin");
      expect(combo("Formato de partido")).toHaveValue("PRO_SET_9");
      expect(combo("Zona horaria")).toHaveValue("Europe/Madrid");
      expect(screen.getByText("Hora del torneo (Península, Baleares, Ceuta y Melilla)")).toBeInTheDocument();
      expect(screen.getByLabelText("Cierre de inscripciones")).toHaveValue("2099-11-10T20:00");

      // Y es el que se manda, con la duración que tenía
      await toStep4();
      await toStep5();
      clickNext();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({
        format: "round-robin",
        matchDuration: 60,
        timezone: "Europe/Madrid",
        categories: [{ scoringFormat: "PRO_SET_9" }],
      });
    });

    it("sin poder cargar las opciones del club, lo dice (con «Reintentar») y empieza con los de siempre", async () => {
      getConfig.mockImplementation(async () => {
        throw new Error("Network Error");
      });
      renderWizard();
      expect(
        await screen.findByText("No se pudieron cargar las opciones de torneo del club: los valores de partida son los de siempre.", {}, WAIT),
      ).toBeInTheDocument();
      await toStep2();
      expect(values("Plazas (parejas)")).toEqual(["32"]);
      expect(values("Precio por pareja (€)")).toEqual(["25"]);

      // «Reintentar» lo vuelve a pedir y, si llega, el aviso se va
      getConfig.mockImplementation(async (clubId: string) => ({ ...DEFAULT_CONFIG, clubId }));
      const before = getConfig.mock.calls.length;
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      await waitFor(() => expect(getConfig.mock.calls.length).toBeGreaterThan(before), WAIT);
      await waitFor(() => expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument(), WAIT);
    });
  });

  describe("errores en su sitio", () => {
    it("un «Siguiente» con fallos los pone en su campo, lleva el foco al primero y se van al corregirlos", async () => {
      renderWizard();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      clickNext();

      expect(await screen.findByText("Nombre requerido", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("Fecha de inicio requerida")).toBeInTheDocument();
      expect(screen.getByText("Fecha de fin requerida")).toBeInTheDocument();
      expect(nameInput()).toHaveAttribute("aria-invalid", "true");
      await waitFor(() => expect(nameInput()).toHaveFocus(), WAIT);
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
      // Sigue en el paso 1
      expect(screen.getByText("Paso 1 de 5 · Información")).toBeInTheDocument();
      expect(getConfig).toHaveBeenCalled();

      // Al escribirlo, su error se va (sin volver a pulsar «Siguiente»)
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria" } });
      await waitFor(() => expect(screen.queryByText("Nombre requerido")).not.toBeInTheDocument(), WAIT);
      expect(screen.getByText("Fecha de inicio requerida")).toBeInTheDocument();
    });

    it("con un fin anterior al inicio, el error sale en el fin y el foco va ahí", async () => {
      renderWizard();
      await toStep2Failing();
      expect(await screen.findByText("La fecha de fin debe ser igual o posterior al inicio", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Fecha de fin")).toHaveFocus(), WAIT);
      expect(screen.getByLabelText("Fecha de fin")).toHaveAttribute("aria-invalid", "true");

      // Corrigiendo el inicio, el error del fin se va (depende de él)
      fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2099-11-10" } });
      await waitFor(
        () => expect(screen.queryByText("La fecha de fin debe ser igual o posterior al inicio")).not.toBeInTheDocument(),
        WAIT,
      );
    });

    async function toStep2Failing() {
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      fillInfo({ start: "2099-11-20", end: "2099-11-19" });
      clickNext();
    }

    it("una categoría con plazas fuera de rango o sin precio dice su error en su campo y no deja pasar", async () => {
      renderWizard();
      await toStep2();
      const spots = screen.getByLabelText("Plazas (parejas)");
      fireEvent.change(spots, { target: { value: "2" } });
      fireEvent.change(screen.getByLabelText("Precio por pareja (€)"), { target: { value: "" } });
      clickNext();

      expect(await screen.findByText("Mínimo 4 plazas", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("Pon el precio (0 si es gratis)")).toBeInTheDocument();
      await waitFor(() => expect(spots).toHaveFocus(), WAIT);
      expect(screen.getByText("Paso 2 de 5 · Categorías")).toBeInTheDocument();

      fireEvent.change(spots, { target: { value: "8" } });
      await waitFor(() => expect(screen.queryByText("Mínimo 4 plazas")).not.toBeInTheDocument(), WAIT);
    });

    it("sin cierre de inscripciones, el error sale en su campo", async () => {
      renderWizard();
      await toStep2();
      await toStep3();
      clickNext();
      expect(await screen.findByText("La fecha de cierre de inscripciones es obligatoria", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Cierre de inscripciones")).toHaveFocus(), WAIT);
    });

    it("un cierre que no es futuro dice por qué en su campo", async () => {
      renderWizard();
      await toStep2();
      await toStep3();
      fireEvent.change(screen.getByLabelText("Cierre de inscripciones"), { target: { value: "2020-01-01T10:00" } });
      clickNext();
      const field = screen.getByLabelText("Cierre de inscripciones");
      await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"), WAIT);
      expect(screen.getByText("Paso 3 de 5 · Configuración")).toBeInTheDocument();
    });

    it("la fecha de inicio anterior a hoy se avisa, sin impedir seguir", async () => {
      renderWizard();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2099-11-20" } });
      expect(screen.queryByText("La fecha de inicio es anterior a hoy.")).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2020-01-01" } });
      expect(screen.getByText("La fecha de inicio es anterior a hoy.")).toBeInTheDocument();
    });
  });

  describe("categorías", () => {
    it("quitar una sin premios es directo; con premios pide confirmar; la única no se puede quitar", async () => {
      renderWizard();
      await toStep2();
      expect(screen.getByRole("button", { name: "Quitar categoría 1" })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Añadir categoría" }));
      expect(screen.getAllByRole("group", { name: /^Categoría/ })).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "Quitar categoría 2" }));
      expect(screen.getAllByRole("group", { name: /^Categoría/ })).toHaveLength(1);

      // Con un premio escrito, se pregunta antes de perderlo
      fireEvent.click(screen.getByRole("button", { name: "Añadir categoría" }));
      fireEvent.change(screen.getAllByLabelText("Campeón")[1], { target: { value: "Pala Head" } });
      fireEvent.click(screen.getByRole("button", { name: "Quitar categoría 2" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Eliminar categoría" }, WAIT);
      expect(dialog).toHaveAccessibleDescription("Se perderán los premios configurados para esta categoría.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Volver" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);
      expect(screen.getAllByRole("group", { name: /^Categoría/ })).toHaveLength(2);

      fireEvent.click(screen.getByRole("button", { name: "Quitar categoría 2" }));
      fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Eliminar categoría" }, WAIT)).getByRole("button", { name: "Sí, eliminar" }));
      await waitFor(() => expect(screen.getAllByRole("group", { name: /^Categoría/ })).toHaveLength(1), WAIT);
    });

    it("al ir al paso siguiente y volver, las categorías siguen como se dejaron (con sus premios)", async () => {
      renderWizard();
      await toStep2();
      fireEvent.click(screen.getByRole("button", { name: "Añadir categoría" }));
      fireEvent.change(screen.getAllByLabelText("Plazas (parejas)")[1], { target: { value: "20" } });
      fireEvent.change(screen.getAllByLabelText("Campeón")[1], { target: { value: "Pala" } });
      fireEvent.click(screen.getAllByRole("checkbox", { name: "Hay premio de consolación" })[1]);
      fireEvent.change(screen.getByLabelText("Consolación"), { target: { value: "Material" } });
      await toStep3();

      fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
      await step(2, "Categorías");
      expect(values("Plazas (parejas)")).toEqual(["32", "20"]);
      expect(values("Campeón")).toEqual(["", "Pala"]);
      expect(screen.getByLabelText("Consolación")).toHaveValue("Material");
    });

    it("los premios van en el resumen (sin emojis) y se mandan; la consolación, solo si se marca", async () => {
      renderWizard();
      await toStep2();
      fireEvent.change(screen.getByLabelText("Campeón"), { target: { value: "Pala Head + 300€" } });
      fireEvent.change(screen.getByLabelText("Subcampeón"), { target: { value: "150€" } });
      await toStep3();
      await toStep4();
      await toStep5();
      expect(screen.getByText(/Campeón:/)).toHaveTextContent("Campeón: Pala Head + 300€");
      expect(screen.getByText(/Subcampeón:/)).toHaveTextContent("Subcampeón: 150€");
      expect(screen.queryByText(/Consolación:/)).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0].categories).toMatchObject([
        { prizeChampion: "Pala Head + 300€", prizeRunnerUp: "150€", prizeConsolation: undefined, hasConsolation: false },
      ]);
    });
  });

  describe("jerga de la spec §5.8", () => {
    it('el asistente de un torneo dice «Nivel en el circuito AMT», «Franjas "no puedo" por pareja», «Plazas (parejas)» y «Precio por pareja»; ni «Tier» ni «Franjas bloqueables»', async () => {
      const noOldJargon = () => {
        const text = document.body.textContent ?? "";
        expect(text).not.toMatch(/Tier/);
        expect(text).not.toMatch(/bloqueables/i);
        expect(text).not.toMatch(/no disponibles/i);
      };
      renderWizard();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      noOldJargon();

      await toStep2();
      expect(screen.getByLabelText("Plazas (parejas)")).toBeInTheDocument();
      expect(screen.getByLabelText("Precio por pareja (€)")).toBeInTheDocument();
      noOldJargon();

      await toStep3();
      expect(screen.getByRole("radiogroup", { name: "Nivel en el circuito AMT" })).toBeInTheDocument();
      noOldJargon();

      await toStep4();
      expect(screen.getAllByLabelText(/^Franjas "no puedo" por pareja/).length).toBeGreaterThan(0);
      expect(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total')).toBeInTheDocument();
      noOldJargon();

      await toStep5();
      expect(screen.getByText("Nivel en el circuito AMT")).toBeInTheDocument();
      noOldJargon();
    });

    it("el de una liga, igual: «Nivel en el circuito AMT» y las franjas «no puedo» de cada día", async () => {
      renderWizard("LEAGUE");
      await toStep2({ league: true });
      await toStep3();
      expect(screen.getByRole("radiogroup", { name: "Nivel en el circuito AMT" })).toBeInTheDocument();
      await toStep4(true);
      fireEvent.click(screen.getByRole("checkbox", { name: "Martes" }));
      expect(screen.getByLabelText('Franjas "no puedo" por pareja (martes)')).toBeInTheDocument();
      expect(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total')).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/Tier|bloqueables/i);
    });

    it("el nivel en el circuito se elige y se manda (Open es BRONZE)", async () => {
      renderWizard();
      await toStep2();
      await toStep3();
      const tiers = screen.getByRole("radiogroup", { name: "Nivel en el circuito AMT" });
      expect(within(tiers).getByRole("radio", { name: /^Open/ })).toBeChecked();
      fireEvent.click(within(tiers).getByRole("radio", { name: /^Gold/ }));
      await toStep4();
      await toStep5();
      expect(within(summary("Nivel en el circuito AMT")).getByText("Gold")).toBeInTheDocument();
      clickNext();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({ tier: "GOLD" });
    });
  });

  describe("crear: respuesta del back", () => {
    it("mientras crea, el botón dice «Creando…», no repite la petición y no se puede volver atrás", async () => {
      create.mockImplementation(() => new Promise(() => {}));
      renderWizard();
      await toSummary();
      clickNext();

      const busy = await screen.findByRole("button", { name: "Creando…" }, WAIT);
      expect(busy).toHaveAttribute("aria-busy", "true");
      fireEvent.click(busy);
      expect(create).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Atrás" })).toBeDisabled();
    });

    it("con un rechazo claro del back (4xx), lo dice, deja volver a intentarlo y no pregunta", async () => {
      create.mockRejectedValueOnce(new ApiError("Ya existe un torneo con ese nombre", 409));
      renderWizard();
      await toSummary();
      clickNext();

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya existe un torneo con ese nombre"), WAIT);
      await waitFor(() => expect(screen.getByRole("button", { name: "Crear torneo" })).toBeEnabled(), WAIT);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.queryByText(/No se sabe si el torneo se ha creado/)).not.toBeInTheDocument();

      // Se puede reintentar sin más: no se creó nada
      clickNext();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(2), WAIT);
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos/t-new"), WAIT);
    });

    // Revisión de C6: crearlo otra vez puede duplicarlo, así que un Intro de más no debe confirmarlo
    it("sin respuesta clara puede haberse creado: avisa, y el segundo intento pide confirmar con el foco en «Volver»", async () => {
      create.mockRejectedValueOnce(new ApiError("Error de conexión"));
      renderWizard();
      await toSummary();
      clickNext();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);

      expect(toast.error).toHaveBeenCalledWith(
        "No se sabe si el torneo se ha creado: revisa la lista de torneos antes de volver a intentarlo",
      );
      expect(await screen.findByText(/No se sabe si el torneo se ha creado: revisa la lista de torneos/, {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("button", { name: "Crear torneo" })).toBeEnabled(), WAIT);
      clickNext();
      const dialog = await screen.findByRole("alertdialog", { name: "¿Volver a intentarlo?" }, WAIT);
      expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus();
      expect(within(dialog).getByRole("button", { name: "Crear de todos modos" })).not.toHaveFocus();
      expect(create).toHaveBeenCalledTimes(1);

      // «Volver» no crea nada; «Crear de todos modos» sí
      fireEvent.click(within(dialog).getByRole("button", { name: "Volver" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);
      expect(create).toHaveBeenCalledTimes(1);
      clickNext();
      fireEvent.click(
        within(await screen.findByRole("alertdialog", { name: "¿Volver a intentarlo?" }, WAIT)).getByRole("button", {
          name: "Crear de todos modos",
        }),
      );
      await waitFor(() => expect(create).toHaveBeenCalledTimes(2), WAIT);
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos/t-new"), WAIT);
    });

    it("un 5xx también puede haberse creado: pide confirmar y lo dice con el texto del back", async () => {
      create.mockRejectedValueOnce(new ApiError("Error interno", 500));
      renderWizard();
      await toSummary();
      clickNext();
      await waitFor(() => expect(toast.error).toHaveBeenCalled(), WAIT);
      expect(toast.error).toHaveBeenCalledWith(
        "Error interno. No se sabe si el torneo se ha creado: revisa la lista de torneos antes de volver a intentarlo",
      );
      await waitFor(() => expect(screen.getByRole("button", { name: "Crear torneo" })).toBeEnabled(), WAIT);
      clickNext();
      expect(await screen.findByRole("alertdialog", { name: "¿Volver a intentarlo?" }, WAIT)).toBeInTheDocument();
    });
  });

  describe("liga", () => {
    it("pide el fin de la fase de grupos y no deja pasar sin él ni fuera de rango", async () => {
      renderWizard("LEAGUE");
      expect(await screen.findByRole("heading", { name: "Nueva liga", level: 1 }, WAIT)).toBeInTheDocument();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      fillInfo({ league: true, groupsEnd: "" });
      clickNext();
      expect(await screen.findByText("Indica el fin de la fase de grupos", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Fin de la fase de grupos")).toHaveFocus(), WAIT);

      fireEvent.change(screen.getByLabelText("Fin de la fase de grupos"), { target: { value: "2100-03-02" } });
      clickNext();
      expect(await screen.findByText(/posterior al inicio y no posterior al fin de la liga/, {}, WAIT)).toBeInTheDocument();
      expect(screen.queryByLabelText("Plazas (parejas)")).not.toBeInTheDocument();
    });

    it("crea la liga con su tipo y el fin de grupos, y va a su ficha en /ligas", async () => {
      create.mockResolvedValue({ id: "l-new" });
      renderWizard("LEAGUE");
      await toSummary(true);
      expect(summary("Fin de la fase de grupos")).toHaveTextContent("1 feb 2100");
      expect(summary("Formato")).toHaveTextContent("Grupos + Eliminatoria");
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({
        kind: "LEAGUE",
        groupsEndDate: "2100-02-01",
        startDate: "2099-12-01",
        endDate: "2100-03-01",
        // El formato del club (aquí, eliminatoria) no es el de una liga: grupos + fase final
        format: "grupos+eliminatoria",
      });
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ligas/l-new"), WAIT);
      expect(toast.success).toHaveBeenCalledWith("Liga creada correctamente");
    });

    it("el paso «Días de juego» pide días de la semana y franjas, no un día por fecha", async () => {
      renderWizard("LEAGUE");
      await toStep2({ league: true });
      await toStep3();
      // Una liga siempre es grupos + fase final: no hay formato que elegir
      expect(screen.queryByRole("combobox", { name: "Formato" })).not.toBeInTheDocument();
      await toStep4(true);

      // Ni «Horarios por jornada» ni una jornada por cada fecha de la liga
      expect(screen.getByRole("group", { name: "Días de la semana" })).toBeInTheDocument();
      expect(screen.queryByText("Horarios por jornada")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^Inicio del tramo/)).not.toBeInTheDocument();

      // Sin ningún día no se avanza, y el aviso lleva el foco
      clickNext();
      const alert = await screen.findByText("Elige al menos un día de juego.", { selector: "p[role=alert]" }, WAIT);
      await waitFor(() => expect(alert).toHaveFocus(), WAIT);

      // Lunes y jueves, con la franja del club por defecto; el jueves, otra franja
      fireEvent.click(screen.getByRole("checkbox", { name: "Lunes" }));
      await waitFor(() => expect(screen.queryByText("Elige al menos un día de juego.", { selector: "p[role=alert]" })).not.toBeInTheDocument(), WAIT);
      fireEvent.click(screen.getByRole("checkbox", { name: "Jueves" }));
      expect(screen.getByLabelText("Inicio de la franja 1 del lunes")).toHaveValue("16:00");
      expect(screen.getByLabelText("Fin de la franja 1 del lunes")).toHaveValue("21:00");
      fireEvent.change(screen.getByLabelText("Inicio de la franja 1 del jueves"), { target: { value: "18:00" } });
      fireEvent.change(screen.getByLabelText('Franjas "no puedo" por pareja (jueves)'), { target: { value: "2" } });
      fireEvent.change(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total'), { target: { value: "5" } });
      await toStep5();
      expect(summary("Lunes")).toHaveTextContent("16:00-21:00");
      expect(summary("Jueves")).toHaveTextContent("18:00-21:00");
      clickNext();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      const payload = create.mock.calls[0][0];
      expect(payload.schedule).toEqual([
        { weekday: 1, maxUnavailableSlots: 0, blocks: [{ start: "16:00", end: "21:00" }] },
        { weekday: 4, maxUnavailableSlots: 2, blocks: [{ start: "18:00", end: "21:00" }] },
      ]);
      expect(payload.schedule.every((d: { date?: string }) => !("date" in d))).toBe(true);
      expect(payload.maxUnavailableTotalHours).toBe(5);
    });

    it("una franja con la hora de fin antes que la de inicio no deja pasar", async () => {
      renderWizard("LEAGUE");
      await toStep2({ league: true });
      await toStep3();
      await toStep4(true);
      fireEvent.click(screen.getByRole("checkbox", { name: "Martes" }));
      fireEvent.change(screen.getByLabelText("Fin de la franja 1 del martes"), { target: { value: "15:00" } });
      clickNext();
      expect(
        await screen.findByText("El martes: en cada franja, la hora de inicio debe ser anterior a la de fin.", {}, WAIT),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Crear liga" })).not.toBeInTheDocument();
      expect(screen.getByText("Paso 4 de 5 · Días de juego")).toBeInTheDocument();

      // Al corregirla, el aviso se va y se avanza
      fireEvent.change(screen.getByLabelText("Fin de la franja 1 del martes"), { target: { value: "20:00" } });
      await waitFor(
        () => expect(screen.queryByText(/en cada franja, la hora de inicio debe ser anterior/)).not.toBeInTheDocument(),
        WAIT,
      );
      await toStep5();
      expect(screen.getByRole("button", { name: "Crear liga" })).toBeInTheDocument();
    });

    it("un torneo no pide el fin de grupos ni manda tipo", async () => {
      renderWizard("TOURNAMENT");
      expect(await screen.findByRole("heading", { name: "Nuevo torneo", level: 1 }, WAIT)).toBeInTheDocument();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      expect(screen.queryByLabelText("Fin de la fase de grupos")).not.toBeInTheDocument();
      await toSummary();
      clickNext();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0].kind).toBeUndefined();
      expect(create.mock.calls[0][0].groupsEndDate).toBeUndefined();
    });

    it("las migas y el botón de cancelar vuelven a Ligas (y a Torneos en un torneo)", async () => {
      renderWizard("LEAGUE");
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      expect(screen.getAllByRole("link", { name: /Ligas/ })[0]).toHaveAttribute("href", "/ligas");
      expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute("href", "/ligas");
    });
  });

  describe("club", () => {
    it("el del club ve el suyo en solo lectura y no pide el listado de clubes", async () => {
      renderWizard();
      const club = await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      expect(club).toHaveAttribute("readonly");
      expect(clubsList).not.toHaveBeenCalled();
      expect(findOne).toHaveBeenCalledWith("club-1");
    });

    it("antes de conocer el rol no pide el listado de clubes de AMT (un club recibía un 403) ni enseña el asistente", async () => {
      session.role = null;
      session.clubId = null;
      renderWizard();
      await new Promise((r) => setTimeout(r, 50));
      expect(clubsList).not.toHaveBeenCalled();
      expect(findOne).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Siguiente" })).not.toBeInTheDocument();
      expect(screen.getByText("Cargando…")).toBeInTheDocument();
    });

    it("AMT sin club elegido: «Club requerido», sin el mensaje en inglés, y el foco en el desplegable", async () => {
      session.role = "admin";
      session.clubId = null;
      renderWizard();
      await screen.findByRole("option", { name: "Club Madrid — Madrid" }, WAIT);
      fillInfo({ name: "Open de otoño" });
      clickNext();

      expect(await screen.findByText("Club requerido", {}, WAIT)).toBeInTheDocument();
      expect(screen.queryByText(/Invalid input/)).not.toBeInTheDocument();
      // Sigue en el paso 1
      expect(screen.getByText("Paso 1 de 5 · Información")).toBeInTheDocument();
      await waitFor(() => expect(combo("Club")).toHaveFocus(), WAIT);
      // Sin club no hay opciones que cargar
      expect(getConfig).not.toHaveBeenCalled();
    });

    it("AMT elige el club en un desplegable: al elegirlo carga sus opciones y la descripción sale ya escrita", async () => {
      session.role = "admin";
      session.clubId = null;
      getConfig.mockImplementation(async (clubId: string) => ({ ...DEFAULT_CONFIG, clubId, description: "Los torneos del Club Madrid" }));
      renderWizard();
      await screen.findByRole("option", { name: "Club Madrid — Madrid" }, WAIT);
      expect(clubsList).toHaveBeenCalledTimes(1);
      expect(combo("Club")).toHaveValue("");
      fireEvent.change(combo("Club"), { target: { value: "club-1" } });

      expect(await screen.findByDisplayValue("Los torneos del Club Madrid", {}, WAIT)).toBeInTheDocument();
      expect(getConfig).toHaveBeenCalledWith("club-1");
    });

    it("AMT crea para el club elegido, y el resumen lo nombra", async () => {
      session.role = "admin";
      session.clubId = null;
      renderWizard();
      await screen.findByRole("option", { name: "Club Madrid — Madrid" }, WAIT);
      fireEvent.change(combo("Club"), { target: { value: "club-1" } });
      fillInfo();
      clickNext();
      await step(2, "Categorías");
      await toStep3();
      // La zona es la del club elegido
      expect(combo("Zona horaria")).toHaveValue("Europe/Madrid");
      await toStep4();
      await toStep5();
      expect(summary("Club")).toHaveTextContent("Club Madrid");
      clickNext();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({ clubId: "club-1", timezone: "Europe/Madrid" });
    });

    it("si no llega la lista de clubes, lo dice con «Reintentar»", async () => {
      session.role = "admin";
      session.clubId = null;
      clubsList.mockRejectedValueOnce(new Error("Network Error"));
      renderWizard();
      expect(await screen.findByText("No se pudieron cargar los clubes.", {}, WAIT)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByRole("option", { name: "Club Madrid — Madrid" }, WAIT)).toBeInTheDocument();
    });
  });

  describe("permisos", () => {
    it.each(["RECEPTION", "RESULTS", "COACH"])(
      "con el rol %s (no escribe torneos) el asistente no se abre: dice que el rol no lo permite y vuelve a Torneos",
      async (role) => {
        access.roles = [role];
        renderWizard();
        expect(await screen.findByText("Tu rol en este club no permite esta acción", {}, WAIT)).toBeInTheDocument();
        // El enlace de la cabecera (móvil) y el del aviso llevan al mismo sitio
        const back = screen.getAllByRole("link", { name: "Volver a Torneos" });
        expect(back.length).toBeGreaterThan(0);
        back.forEach((link) => expect(link).toHaveAttribute("href", "/torneos"));
        expect(screen.queryByRole("button", { name: "Siguiente" })).not.toBeInTheDocument();
        expect(screen.queryByLabelText("Nombre del torneo")).not.toBeInTheDocument();
        expect(findOne).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
      },
    );

    it("en una liga, la vuelta es a Ligas", async () => {
      access.roles = ["RECEPTION"];
      renderWizard("LEAGUE");
      const back = await screen.findAllByRole("link", { name: "Volver a Ligas" }, WAIT);
      back.forEach((link) => expect(link).toHaveAttribute("href", "/ligas"));
      expect(screen.getByRole("heading", { name: "Nueva liga", level: 1 })).toBeInTheDocument();
    });

    it.each(["OWNER", "MANAGER", "TOURNAMENTS"])("con el rol %s el asistente se abre", async (role) => {
      access.roles = [role];
      renderWizard();
      expect(await screen.findByRole("button", { name: "Siguiente" }, WAIT)).toBeInTheDocument();
      expect(screen.queryByText("Tu rol en este club no permite esta acción")).not.toBeInTheDocument();
    });

    it("AMT (sin roles de club) puede crear", async () => {
      session.role = "admin";
      session.clubId = null;
      access.roles = null;
      renderWizard();
      expect(await screen.findByRole("button", { name: "Siguiente" }, WAIT)).toBeInTheDocument();
    });
  });

  describe("salir con datos escritos", () => {
    it("sin nada escrito, «Cancelar» sale sin preguntar", async () => {
      renderWizard();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      fireEvent.click(screen.getByRole("link", { name: "Cancelar" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("con datos escritos, «Cancelar» pregunta: «Seguir editando» se queda y «Salir sin guardar» se va a la lista", async () => {
      renderWizard();
      await screen.findByDisplayValue(CLUB_TEXT, {}, WAIT);
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria" } });

      fireEvent.click(screen.getByRole("link", { name: "Cancelar" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
      expect(dialog).toHaveAccessibleDescription("Perderás todos los datos introducidos en el formulario.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);
      expect(nameInput()).toHaveValue("Open Gran Canaria");
      expect(nav.push).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("link", { name: "Cancelar" }));
      const again = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
      fireEvent.click(within(again).getByRole("button", { name: "Salir sin guardar" }));
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos"), WAIT);
      expect(create).not.toHaveBeenCalled();
    });

    it("pasados los primeros pasos, salir por las migas pregunta aunque se haya vuelto al paso 1", async () => {
      renderWizard();
      await toStep2();
      fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
      await step(1, "Información");

      fireEvent.click(screen.getAllByRole("link", { name: /Torneos/ })[0]);
      expect(await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT)).toBeInTheDocument();
    });

    it("en los pasos siguientes, «Atrás» vuelve al anterior con lo escrito, y el primero tiene «Cancelar» en vez de «Atrás»", async () => {
      renderWizard();
      await toStep2({ name: "Open con nombre" });
      expect(screen.queryByRole("link", { name: "Cancelar" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
      await step(1, "Información");
      expect(nameInput()).toHaveValue("Open con nombre");
      expect(screen.getByLabelText("Fecha de inicio")).toHaveValue("2099-11-20");
      expect(screen.queryByRole("button", { name: "Atrás" })).not.toBeInTheDocument();
    });
  });
});
