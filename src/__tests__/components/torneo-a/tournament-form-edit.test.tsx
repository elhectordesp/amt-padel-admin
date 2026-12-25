/**
 * «Editar torneo» y «Editar liga» en el diseño nuevo (R3 E4, `TournamentFormEdit`).
 * Lo mismo que la pantalla de hoy (editar-torneo-page.test.tsx y
 * editar-liga-page.test.tsx, con todos sus casos): el cierre se escribe y se
 * manda en la hora del torneo (uno de Canarias; los tests corren en
 * Europe/Madrid), cambiar la zona con partidos con hora pide confirmación, el
 * estado a mano dice qué pasos son los habituales, «Exigir el pago», la
 * descripción, las normas y lo que ven los jugadores, una rueda pasa a su
 * ficha y una liga edita sus días de juego. Además, lo propio de A:
 * - la jerga de la spec §5.8 («Nivel en el circuito AMT», franjas «no puedo»);
 * - lo que el back pide confirmar («Confirma para…») se pregunta en una
 *   ventana, sin `window.confirm`, y se reenvía forzando;
 * - un estado delicado se confirma antes de guardar;
 * - sin permiso de escritura, el aviso y no el formulario;
 * - los errores en su campo y el foco en el primero;
 * - el pie de acciones con los cambios, «Descartar» y salir con cambios pregunta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// La pantalla es grande: con toda la suite a la vez puede tardar más del segundo por defecto de findBy
const WAIT = { timeout: 5000 };

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => "/torneos/t-1/editar",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "admin" as "club" | "admin", clubId: null as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.clubId }),
  isClub: (role: string | null) => role === "club",
}));
const access = vi.hoisted(() => ({ write: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: null, can: () => access.write, known: true }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CANARY_TOURNAMENT = {
  id: "t-1",
  name: "Open Gran Canaria",
  club: { id: "club-1", name: "Club Las Palmas", city: "Las Palmas", timezone: "Atlantic/Canary" },
  startDate: "2026-11-20T00:00:00.000Z",
  endDate: "2026-11-22T00:00:00.000Z",
  // 20:00 de Canarias del 10-nov (+0)
  registrationDeadline: "2026-11-10T20:00:00.000Z",
  timezone: "Atlantic/Canary",
  status: "OPEN",
  tier: "BRONZE",
  categories: [] as { occupiedCount: number; waitlistCount: number }[],
  schedule: [] as unknown[],
};

const LEAGUE = {
  ...CANARY_TOURNAMENT,
  id: "l-1",
  name: "Liga de invierno",
  kind: "LEAGUE",
  groupsEndDate: "2027-02-01T00:00:00.000Z",
  club: { id: "club-1", name: "Club Madrid", city: "Madrid", timezone: "Europe/Madrid" },
  startDate: "2026-12-07T00:00:00.000Z",
  endDate: "2027-03-01T00:00:00.000Z",
  registrationDeadline: "2026-11-30T20:00:00.000Z",
  timezone: "Europe/Madrid",
  status: "DRAFT",
  schedule: [{ id: "d1", label: "Lunes", date: null, weekday: 1, slots: ["18:00", "18:30"], maxUnavailableHours: 1 }],
};

const update = vi.fn();
const updateSchedule = vi.fn();
let matches: unknown[] = [];
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: {
      adminDetail: vi.fn(async () => CANARY_TOURNAMENT),
      update: (...args: unknown[]) => update(...args),
      updateSchedule: (...args: unknown[]) => updateSchedule(...args),
    },
    clubs: {
      list: vi.fn(async () => [CANARY_TOURNAMENT.club]),
      findOne: vi.fn(async () => CANARY_TOURNAMENT.club),
    },
    matches: { list: vi.fn(async () => matches) },
  },
}));

import { ApiError } from "@/lib/api";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { TournamentFormEdit } from "@/components/admin/torneo-a/tournament-form-edit";

const detail = vi.mocked(adminService.tournaments.adminDetail);

function renderPage(id = "t-1") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <TournamentFormEdit id={id} />
      </div>
    </QueryClientProvider>,
  );
}

/** El formulario de un torneo cargado. */
async function renderLoaded() {
  renderPage();
  await screen.findByDisplayValue("2026-11-10T20:00", {}, WAIT);
}

const deadlineInput = () => screen.getByLabelText("Cierre de inscripciones") as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: "Guardar cambios" });
const zoneSelect = () => screen.getByRole("combobox", { name: "Zona horaria" });
const statusSelect = () => screen.getByRole("combobox", { name: "Estado" });
const nameInput = () => screen.getByLabelText("Nombre del torneo") as HTMLInputElement;

describe("Editar torneo en A", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "admin";
    session.clubId = null;
    access.write = true;
    matches = [];
    update.mockResolvedValue({ id: "t-1" });
    detail.mockImplementation(async () => CANARY_TOURNAMENT as never);
    // jsdom no lo tiene: la pantalla lleva a la vista «Avanzado» y el primer fallo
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

  describe("zona del torneo", () => {
    it("el cierre se enseña en la hora de Canarias y se manda en ella: las 18:00 de noviembre son las 18:00 UTC", async () => {
      await renderLoaded();
      fireEvent.change(deadlineInput(), { target: { value: "2026-11-10T18:00" } });
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][0]).toBe("t-1");
      expect(update.mock.calls[0][1]).toMatchObject({
        registrationDeadline: "2026-11-10T18:00:00.000Z",
        timezone: undefined,
      });
      // Guardado, a la ficha
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos/t-1"), WAIT);
      expect(toast.success).toHaveBeenCalledWith("Torneo actualizado correctamente");
    });

    it("cambiar la zona con partidos con hora pide confirmación; el cierre no se manda (el back le conserva la hora del reloj)", async () => {
      matches = [{ id: "m-1", date: "2026-11-20T10:00:00.000Z", team1: [], team2: [] }];
      await renderLoaded();
      await waitFor(() => expect(adminService.matches.list).toHaveBeenCalled(), WAIT);

      fireEvent.change(zoneSelect(), { target: { value: "Europe/Madrid" } });
      // El cierre se queda como estaba: la misma hora del reloj
      expect(deadlineInput()).toHaveValue("2026-11-10T20:00");
      fireEvent.click(saveButton());

      const dialog = await screen.findByRole("alertdialog", { name: "Cambio de zona horaria" }, WAIT);
      expect(update).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Sí, cambiar la zona" }));

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({
        timezone: "Europe/Madrid",
        registrationDeadline: undefined,
      });
    });

    it("sin partidos con hora, cambia la zona sin preguntar", async () => {
      await renderLoaded();
      fireEvent.change(zoneSelect(), { target: { value: "Europe/Madrid" } });
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(screen.queryByRole("alertdialog", { name: "Cambio de zona horaria" })).toBeNull();
      expect(update.mock.calls[0][1]).toMatchObject({ timezone: "Europe/Madrid" });
    });

    it("el cierre que había no se puede quitar: lo dice en su campo, con el foco ahí, y no guarda", async () => {
      await renderLoaded();
      fireEvent.change(deadlineInput(), { target: { value: "" } });
      fireEvent.click(saveButton());

      expect(
        await screen.findByText("No se puede quitar el cierre de inscripciones: pon una fecha", {}, WAIT),
      ).toBeInTheDocument();
      expect(deadlineInput()).toHaveAttribute("aria-invalid", "true");
      await waitFor(() => expect(deadlineInput()).toHaveFocus(), WAIT);
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("regla del cierre de inscripciones", () => {
    // Un cierre guardado con la regla de antes: las 10:00 de Canarias del día de inicio, que pasa de las 00:00
    const LATE_DEADLINE = "2026-11-20T10:00:00.000Z";
    const openWithLateDeadline = async () => {
      detail.mockImplementation(async () => ({ ...CANARY_TOURNAMENT, registrationDeadline: LATE_DEADLINE }) as never);
      renderPage();
      await screen.findByDisplayValue("2026-11-20T10:00", {}, WAIT);
    };

    it("un cierre guardado con la regla de antes no impide guardar lo demás", async () => {
      await openWithLateDeadline();
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria II" } });
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(screen.queryByText("El cierre de inscripciones debe ser antes del inicio del torneo")).toBeNull();
      expect(update.mock.calls[0][1]).toMatchObject({ name: "Open Gran Canaria II" });
    });

    it("si se toca el cierre, la regla vuelve a valer y no guarda", async () => {
      await openWithLateDeadline();
      fireEvent.change(deadlineInput(), { target: { value: "2026-11-21T10:00" } });
      fireEvent.click(saveButton());

      expect(
        await screen.findByText("El cierre de inscripciones debe ser antes del inicio del torneo", {}, WAIT),
      ).toBeInTheDocument();
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("Avanzado: el estado", () => {
    it("dice qué cambios son los habituales desde el estado guardado y marca, sin emojis, los que piden confirmar", async () => {
      renderPage();
      // Abierto: lo habitual es Sorteo o Cancelado
      expect(
        await screen.findByText(
          "Desde «Abierto», lo habitual es pasar a «Sorteo», «Cancelado». Los demás cambios piden confirmar al guardar.",
          {},
          WAIT,
        ),
      ).toBeInTheDocument();
      const options = within(statusSelect()).getAllByRole("option", { hidden: true });
      expect(options.map((o) => o.textContent)).toEqual([
        "Borrador · pide confirmar",
        "Abierto (inscripciones)",
        "Sorteo (generando cuadro)",
        "Programado (cuadro listo) · pide confirmar",
        "En curso · pide confirmar",
        "Finalizado · pide confirmar",
        "Cancelado",
      ]);
      expect(options.some((o) => /\p{Extended_Pictographic}/u.test(o.textContent ?? ""))).toBe(false);
    });

    it("pasar a un estado delicado pide confirmarlo antes de guardar", async () => {
      await renderLoaded();
      fireEvent.change(statusSelect(), { target: { value: "DRAW" } });
      fireEvent.click(saveButton());

      const dialog = await screen.findByRole("alertdialog", { name: "Cambio de estado" }, WAIT);
      expect(dialog).toHaveAccessibleDescription(
        "¿Confirmas cambiar el estado a «Sorteo»? Esta acción puede afectar a inscripciones y partidos en curso.",
      );
      expect(update).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Sí, cambiar estado" }));

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({ status: "DRAW" });
    });

    it("sin tocar el estado no se manda (guardar con el torneo de antes en caché no lo devuelve atrás)", async () => {
      await renderLoaded();
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria 2026" } });
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({ name: "Open Gran Canaria 2026", status: undefined });
    });

    it("llegando con #avanzado, el bloque sale abierto y a la vista", async () => {
      window.history.replaceState(null, "", "#avanzado");
      try {
        await renderLoaded();
        await waitFor(() => expect(document.getElementById("avanzado")).toHaveAttribute("open"), WAIT);
        expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
      } finally {
        window.history.replaceState(null, "", "/");
      }
    });

    it("sin #avanzado, el bloque sale cerrado", async () => {
      await renderLoaded();
      expect(document.getElementById("avanzado")).not.toHaveAttribute("open");
    });
  });

  describe("lo que el back pide confirmar («Confirma para…»)", () => {
    const MESSAGE = "Saltarse un paso deja el torneo a medio preparar. Confirma para forzar el cambio.";

    it("se pregunta en una ventana (no con window.confirm) y, al aceptar, se reenvía forzando", async () => {
      const confirmSpy = vi.spyOn(window, "confirm");
      update.mockRejectedValueOnce(new ApiError(MESSAGE, 400));
      await renderLoaded();
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria 2026" } });
      fireEvent.click(saveButton());

      const dialog = await screen.findByRole("alertdialog", { name: "¿Continuar de todas formas?" }, WAIT);
      expect(dialog).toHaveAccessibleDescription(MESSAGE);
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(update.mock.calls[0][1].force).toBeUndefined();

      fireEvent.click(within(dialog).getByRole("button", { name: "Sí, continuar" }));
      await waitFor(() => expect(update).toHaveBeenCalledTimes(2), WAIT);
      expect(update.mock.calls[1][1]).toMatchObject({ name: "Open Gran Canaria 2026", force: true });
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos/t-1"), WAIT);
      expect(confirmSpy).not.toHaveBeenCalled();
      confirmSpy.mockRestore();
    });

    it("«Volver» no reenvía nada y deja el formulario como estaba", async () => {
      update.mockRejectedValueOnce(new ApiError(MESSAGE, 400));
      await renderLoaded();
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria 2026" } });
      fireEvent.click(saveButton());

      const dialog = await screen.findByRole("alertdialog", { name: "¿Continuar de todas formas?" }, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Volver" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull(), WAIT);
      expect(update).toHaveBeenCalledTimes(1);
      expect(nameInput()).toHaveValue("Open Gran Canaria 2026");
      expect(nav.push).not.toHaveBeenCalled();
    });

    it("cualquier otro error se dice con su mensaje, sin preguntar", async () => {
      update.mockRejectedValueOnce(new ApiError("El club no existe", 400));
      await renderLoaded();
      fireEvent.change(nameInput(), { target: { value: "Open Gran Canaria 2026" } });
      fireEvent.click(saveButton());

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El club no existe"), WAIT);
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(update).toHaveBeenCalledTimes(1);
    });
  });

  describe("exigir el pago para confirmar (B4)", () => {
    const toggle = () => screen.getByRole("checkbox", { name: /^Exigir el pago para confirmar/ });

    it("lo trae activado del torneo, con su explicación, y apagarlo manda false", async () => {
      detail.mockImplementation(async () => ({ ...CANARY_TOURNAMENT, requirePaymentToConfirm: true }) as never);
      await renderLoaded();

      expect(toggle()).toBeChecked();
      expect(toggle()).toHaveAccessibleName(/Activarlo no cambia las ya confirmadas/);
      fireEvent.click(toggle());
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({ requirePaymentToConfirm: false });
    });

    it("un torneo sin la opción la enseña apagada y activarla manda true", async () => {
      await renderLoaded();

      expect(toggle()).not.toBeChecked();
      fireEvent.click(toggle());
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({ requirePaymentToConfirm: true });
    });
  });

  describe("descripción, normas y lo que ven los jugadores (B5-1)", () => {
    it("los trae del torneo y guarda lo cambiado: vaciar la descripción la quita (null), las normas sin los espacios de los bordes", async () => {
      detail.mockImplementation(async () => ({
        ...CANARY_TOURNAMENT,
        description: "Open de otoño",
        rules: "Puntualidad",
        participantsVisibility: "REGISTERED_ONLY",
        showClubInsteadOfCourt: true,
        hideFromAppAfterDays: 3,
      }) as never);
      await renderLoaded();

      expect(screen.getByLabelText(/^Sobre el torneo/)).toHaveValue("Open de otoño");
      expect(screen.getByLabelText(/^Normas/)).toHaveValue("Puntualidad");
      expect(screen.getByRole("radio", { name: /Solo los inscritos/ })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: /Mostrar el club en vez de la pista/ })).toBeChecked();
      expect(screen.getByLabelText("Días después del último día del torneo")).toHaveValue(3);

      fireEvent.change(screen.getByLabelText(/^Sobre el torneo/), { target: { value: "  " } });
      fireEvent.change(screen.getByLabelText(/^Normas/), { target: { value: " Puntualidad\nBolas nuevas " } });
      fireEvent.click(screen.getByRole("radio", { name: /Nadie hasta que empiece/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: /Quitarlo del listado de la app/ }));
      fireEvent.click(saveButton());

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({
        description: null,
        rules: "Puntualidad\nBolas nuevas",
        participantsVisibility: "HIDDEN_UNTIL_START",
        showClubInsteadOfCourt: true,
        hideFromAppAfterDays: null,
      });
    });

    it("un torneo sin ellos sale como uno sin tocar (todos ven la lista, la pista, nunca se quita), y sin los días no se guarda", async () => {
      await renderLoaded();

      expect(screen.getByLabelText(/^Sobre el torneo/)).toHaveValue("");
      expect(screen.getByRole("radio", { name: /^Todos/ })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: /Mostrar el club en vez de la pista/ })).not.toBeChecked();
      const hide = screen.getByRole("checkbox", { name: /Quitarlo del listado de la app/ });
      expect(hide).not.toBeChecked();

      // Marcado y con el campo vacío: el error, en el campo y con el foco
      fireEvent.click(hide);
      const days = () => screen.getByLabelText("Días después del último día del torneo");
      fireEvent.change(days(), { target: { value: "" } });
      fireEvent.click(saveButton());
      expect(await screen.findByText("Entre 0 y 365 días", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(days()).toHaveFocus(), WAIT);
      expect(update).not.toHaveBeenCalled();

      // Fuera de 0-365 también lo dice el formulario (no lo para el navegador)
      fireEvent.change(days(), { target: { value: "400" } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(days()).toHaveAttribute("aria-invalid", "true"), WAIT);
      expect(update).not.toHaveBeenCalled();

      // Corregido, el error se va al momento y se guarda
      fireEvent.change(days(), { target: { value: "0" } });
      await waitFor(() => expect(screen.queryByText("Entre 0 y 365 días")).toBeNull(), WAIT);
      fireEvent.click(saveButton());
      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({ hideFromAppAfterDays: 0, description: null, rules: null });
    });
  });

  describe("con una rueda", () => {
    it("una rueda no se edita aquí: pasa a su ficha y no enseña el formulario", async () => {
      detail.mockResolvedValueOnce({ ...CANARY_TOURNAMENT, kind: "RUEDA" } as never);
      renderPage();
      await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/ruedas/t-1"), WAIT);
      expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
      expect(screen.queryByLabelText("Nombre del torneo")).toBeNull();
      expect(update).not.toHaveBeenCalled();
    });

    it("un torneo se queda en el formulario", async () => {
      await renderLoaded();
      expect(nav.replace).not.toHaveBeenCalled();
    });
  });

  describe("jornadas y días de juego", () => {
    it("una liga edita sus días de la semana, no jornadas por fecha", async () => {
      detail.mockImplementation(async () => LEAGUE as never);
      renderPage("l-1");
      fireEvent.click(await screen.findByRole("button", { name: "Editar días de juego" }, WAIT));

      const dialog = await screen.findByRole("dialog", { name: "Días de juego de la liga" }, WAIT);
      expect(within(dialog).getByRole("checkbox", { name: "Lunes" })).toBeChecked();
      expect(within(dialog).getByLabelText(/^Inicio de(l| la) franja 1 del lunes$/)).toHaveValue("18:00");
      expect(screen.queryByRole("button", { name: "Editar jornadas" })).toBeNull();
    });

    it("un torneo sigue con «Editar jornadas», que abre sus jornadas por fecha", async () => {
      detail.mockImplementation(async () => ({
        ...CANARY_TOURNAMENT,
        schedule: [{ id: "d1", label: "Vie 20", date: "2026-11-20T00:00:00.000Z", slots: ["18:00", "18:30"], maxUnavailableHours: 1 }],
      }) as never);
      await renderLoaded();
      expect(screen.queryByRole("button", { name: "Editar días de juego" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Editar jornadas" }));

      const dialog = await screen.findByRole("dialog", { name: "Jornadas y horarios" }, WAIT);
      expect(within(dialog).getByLabelText("Fecha de la jornada 1")).toHaveValue("2026-11-20");
    });

    it("guardar las jornadas (van aparte) no borra lo que se está editando: solo pone al día lo demás", async () => {
      updateSchedule.mockResolvedValue([]);
      await renderLoaded();
      fireEvent.change(nameInput(), { target: { value: "Otro nombre" } });
      await screen.findByText("1 cambio sin guardar", {}, WAIT);

      // Al volver a pedirlo, el torneo llega con las jornadas nuevas y otro premio
      detail.mockImplementation(async () => ({
        ...CANARY_TOURNAMENT,
        prize: "Trofeo",
        schedule: [{ id: "d1", label: "Vie 20", date: "2026-11-20T00:00:00.000Z", slots: ["09:00", "09:30"], maxUnavailableHours: 0 }],
      }) as never);
      fireEvent.click(screen.getByRole("button", { name: "Editar jornadas" }));
      const dialog = await screen.findByRole("dialog", { name: "Jornadas y horarios" }, WAIT);
      fireEvent.change(within(dialog).getByLabelText("Fecha de la jornada 1"), { target: { value: "2026-11-20" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Guardar jornadas" }));

      await waitFor(() => expect(updateSchedule).toHaveBeenCalledTimes(1), WAIT);
      await waitFor(() => expect(screen.getByLabelText("Premio (opcional)")).toHaveValue("Trofeo"), WAIT);
      expect(nameInput()).toHaveValue("Otro nombre");
      expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
    });

    it("con el torneo empezado, las jornadas no se pueden editar", async () => {
      detail.mockImplementation(async () => ({ ...CANARY_TOURNAMENT, status: "ONGOING" }) as never);
      await renderLoaded();
      expect(screen.getByText("El torneo ya ha empezado: las jornadas no se pueden editar.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Editar jornadas" })).toBeDisabled();
    });
  });

  describe("la liga", () => {
    it("lleva su fin de la fase de grupos, sus textos y vuelve a Ligas", async () => {
      detail.mockImplementation(async () => LEAGUE as never);
      renderPage("l-1");
      await screen.findByLabelText("Fin de la fase de grupos", {}, WAIT);

      expect(screen.getByRole("heading", { level: 1, name: "Editar liga" })).toBeInTheDocument();
      expect(screen.getByLabelText("Fin de la fase de grupos")).toHaveValue("2027-02-01");
      expect(screen.getByLabelText("Nombre de la liga")).toHaveValue("Liga de invierno");
      expect(screen.getByRole("link", { name: "Ligas" })).toHaveAttribute("href", "/ligas");

      // Fin de grupos posterior al fin de la liga: en su campo, con el foco
      fireEvent.change(screen.getByLabelText("Fin de la fase de grupos"), { target: { value: "2027-04-01" } });
      fireEvent.click(saveButton());
      expect(
        await screen.findByText("Debe ser posterior al inicio y no posterior al fin de la liga", {}, WAIT),
      ).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Fin de la fase de grupos")).toHaveFocus(), WAIT);
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("jerga de la spec §5.8", () => {
    it("«Nivel en el circuito AMT» y las franjas «no puedo», sin «Tier», «bloqueables» ni «horas no disponibles»", async () => {
      await renderLoaded();
      expect(screen.getByRole("radiogroup", { name: "Nivel en el circuito AMT" })).toBeInTheDocument();
      expect(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total')).toHaveValue(0);
      expect(screen.queryByText(/Tier/)).toBeNull();
      expect(screen.queryByText(/bloqueables/i)).toBeNull();
      expect(screen.queryByText(/no disponibles/i)).toBeNull();
    });

    it("camisetas y cabezas de serie son casillas con su explicación", async () => {
      await renderLoaded();
      expect(screen.getByRole("checkbox", { name: /^El torneo incluye camisetas/ })).toHaveAccessibleName(
        /indican su talla al inscribirse/,
      );
      expect(screen.getByRole("checkbox", { name: /^Usar cabezas de serie en el cuadro/ })).toHaveAccessibleName(
        /según su ranking SPA/,
      );
      fireEvent.click(screen.getByRole("checkbox", { name: /^El torneo incluye camisetas/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: /^Usar cabezas de serie/ }));
      fireEvent.click(saveButton());
      await waitFor(() => expect(update).toHaveBeenCalledTimes(1), WAIT);
      expect(update.mock.calls[0][1]).toMatchObject({ hasShirts: true, useSeeding: true });
    });
  });

  describe("permiso", () => {
    it("sin permiso de escritura en torneos, el aviso y la vuelta a Torneos, sin formulario", async () => {
      access.write = false;
      renderPage();
      expect(await screen.findByText("Tu rol en este club no permite esta acción", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Volver a Torneos" })).toHaveAttribute("href", "/torneos");
      expect(screen.queryByLabelText("Nombre del torneo")).toBeNull();
      expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
      expect(update).not.toHaveBeenCalled();
    });

    it("en una liga, la vuelta es a Ligas", async () => {
      access.write = false;
      detail.mockImplementation(async () => LEAGUE as never);
      renderPage("l-1");
      expect(await screen.findByRole("link", { name: "Volver a Ligas" }, WAIT)).toHaveAttribute("href", "/ligas");
    });

    it("el del club ve su club en solo lectura y no pide el listado de clubes", async () => {
      session.role = "club";
      session.clubId = "club-1";
      renderPage();
      const club = await screen.findByDisplayValue("Club Las Palmas — Las Palmas", {}, WAIT);
      expect(club).toHaveAttribute("readonly");
      expect(adminService.clubs.list).not.toHaveBeenCalled();
    });

    it("AMT elige el club en un desplegable", async () => {
      await renderLoaded();
      await waitFor(() => expect(screen.getByRole("combobox", { name: "Club" })).toHaveValue("club-1"), WAIT);
      expect(screen.getByRole("option", { name: "Club Las Palmas — Las Palmas" })).toBeInTheDocument();
    });
  });

  describe("errores en su sitio", () => {
    it("tras guardar con fallos, cada uno sale en su campo y el foco va al primero", async () => {
      await renderLoaded();
      fireEvent.change(screen.getByLabelText("Fecha de fin"), { target: { value: "2026-11-01" } });
      fireEvent.change(nameInput(), { target: { value: "" } });
      fireEvent.click(saveButton());

      expect(await screen.findByText("Nombre requerido", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("La fecha de fin no puede ser anterior a la de inicio")).toBeInTheDocument();
      expect(screen.getByLabelText("Fecha de fin")).toHaveAttribute("aria-invalid", "true");
      await waitFor(() => expect(nameInput()).toHaveFocus(), WAIT);
      expect(update).not.toHaveBeenCalled();
    });

    it("con un solo fallo en una fecha, el foco va a esa fecha", async () => {
      await renderLoaded();
      fireEvent.change(screen.getByLabelText("Fecha de fin"), { target: { value: "2026-11-01" } });
      fireEvent.click(saveButton());

      await screen.findByText("La fecha de fin no puede ser anterior a la de inicio", {}, WAIT);
      await waitFor(() => expect(screen.getByLabelText("Fecha de fin")).toHaveFocus(), WAIT);
    });
  });

  describe("pie de acciones y salir", () => {
    it("sin cambios no hay pie; con ellos, cuántos y «Descartar» lo deja como estaba", async () => {
      await renderLoaded();
      expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();

      fireEvent.change(nameInput(), { target: { value: "Otro nombre" } });
      expect(await screen.findByText("1 cambio sin guardar", {}, WAIT)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Premio (opcional)"), { target: { value: "Trofeo" } });
      expect(await screen.findByText("2 cambios sin guardar", {}, WAIT)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
      await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull(), WAIT);
      expect(nameInput()).toHaveValue("Open Gran Canaria");
      expect(update).not.toHaveBeenCalled();
    });

    it("con cambios, salir por las migas pregunta: «Seguir editando» se queda y «Salir sin guardar» se va", async () => {
      await renderLoaded();
      fireEvent.change(nameInput(), { target: { value: "Otro nombre" } });
      await screen.findByText("1 cambio sin guardar", {}, WAIT);

      fireEvent.click(screen.getByRole("link", { name: "Torneos" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull(), WAIT);
      expect(nameInput()).toHaveValue("Otro nombre");
      expect(nav.push).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("link", { name: "Torneos" }));
      const again = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
      fireEvent.click(within(again).getByRole("button", { name: "Salir sin guardar" }));
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/torneos"), WAIT);
      expect(update).not.toHaveBeenCalled();
    });

    it("con parejas inscritas, avisa de que los cambios pueden afectarles", async () => {
      detail.mockImplementation(async () => ({
        ...CANARY_TOURNAMENT,
        categories: [
          { occupiedCount: 2, waitlistCount: 1 },
          { occupiedCount: 0, waitlistCount: 0 },
        ],
      }) as never);
      await renderLoaded();
      expect(screen.getByText("3 parejas inscritas")).toBeInTheDocument();
    });
  });
});
