/**
 * Las opciones de torneo del club en el diseño nuevo (R3 E4, `TournamentClubOptions`).
 * Los casos de `mi-club-torneos-page.test.tsx` y los de «opciones de torneo del
 * club» de `torneos-roles-paginas.test.tsx`, llevados a A: se cargan las del
 * club, se editan y guardar manda todas; lo que no vale se dice en su campo y
 * no se manda; sin poder cargarlas no se enseña un formulario con unas
 * supuestas; un admin de AMT no las usa. Además, lo propio de A:
 * - los permisos por rol con el hook real (`useClubAccess`): el back las lee con
 *   «tournaments» y las guarda con «settings». Propietario y gestor guardan;
 *   Torneos, Resultados y Recepción las ven con los campos deshabilitados y sin
 *   «Guardar» (el rol Torneos escribe «tournaments» pero no «settings», y
 *   Resultados y Recepción solo leen);
 * - la jerga de la spec §5.8 («Plazas (parejas)», franjas «no puedo»), sin «Tier»
 *   ni «bloqueables»;
 * - el pie de acciones con los cambios, «Descartar» y salir con cambios pregunta;
 * - el foco en el primer campo con fallo;
 * - el error del back en su sitio, sin perder lo escrito;
 * - lo escrito mientras guarda no se pierde;
 * - es una pestaña de Torneos («Opciones»), sin migas.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/lib/use-me";

const WAIT = { timeout: 5000 };

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => "/ui-a/mi-club/torneos",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const useRoleMock = vi.fn();
vi.mock("@/lib/use-role", async () => {
  const actual = await vi.importActual<typeof import("@/lib/use-role")>("@/lib/use-role");
  return { ...actual, useRole: (...args: unknown[]) => useRoleMock(...args) };
});

const config = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/services/admin", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/admin")>("@/lib/services/admin");
  return {
    ...actual,
    adminService: {
      clubTournamentConfig: config,
      // La cuenta no se pide (no hay sesión en las pruebas): la pone cada prueba en la caché
      me: vi.fn(),
      // El menú pregunta si el club tiene «Cuentas»
      clubs: { findOne: vi.fn(async () => ({ id: "c1", accountsEnabled: false })) },
    },
  };
});

import { toast } from "@/lib/toast";
import { TournamentClubOptions } from "@/components/admin/torneo-a/tournament-club-options";

const CONFIG = {
  id: "cfg-1",
  clubId: "c1",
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
  description: null,
  rules: "Puntualidad",
  participantsVisibility: "PUBLIC",
  showClubInsteadOfCourt: false,
  hideFromAppAfterDays: null,
};

/** El equipo de un club con ese rol (lo que manda /auth/me). */
const staff = (role: string) => ({
  id: "staff",
  name: "Equipo",
  activeClubId: "c1",
  clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }],
});

type Session = "club" | "admin" | "unknown";

function renderPage({ session = "club", staffRole = "OWNER" }: { session?: Session; staffRole?: string } = {}) {
  useRoleMock.mockReturnValue(
    session === "club"
      ? { role: "club", clubId: "c1" }
      : session === "admin"
        ? { role: "admin", clubId: null }
        : { role: null, clubId: null },
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (session === "club") qc.setQueryData(ME_QUERY_KEY, staff(staffRole));
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <TournamentClubOptions />
      </div>
    </QueryClientProvider>,
  );
  return { qc };
}

/** La pantalla con las del club ya cargadas. */
async function renderLoaded(options?: Parameters<typeof renderPage>[0]) {
  const view = renderPage(options);
  await screen.findByDisplayValue("Puntualidad", {}, WAIT);
  return view;
}

const saveButton = () => screen.getByRole("button", { name: "Guardar" });
const spots = () => screen.getByLabelText("Plazas (parejas)") as HTMLInputElement;
const dayStart = () => screen.getByLabelText("Inicio de cada jornada") as HTMLInputElement;
const dayEnd = () => screen.getByLabelText("Fin de cada jornada") as HTMLInputElement;
const hideCheckbox = () => screen.getByRole("checkbox", { name: /Quitarlo del listado de la app/ });
const hideDays = () => screen.getByLabelText("Días después del último día del torneo") as HTMLInputElement;

/** Pulsa una pestaña de Torneos: sin cambios sin guardar, el clic sigue su camino y no sale ninguna ventana. */
function expectLeaveWithoutAsking() {
  const link = screen.getByRole("link", { name: "Ligas" });
  // jsdom no navega: el clic se para aquí, después de que el aviso haya podido pararlo antes
  let reachedTheLink = false;
  link.addEventListener("click", (e) => {
    reachedTheLink = true;
    e.preventDefault();
  });
  fireEvent.click(link);
  expect(reachedTheLink).toBe(true);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
}

describe("Opciones de torneo del club en A", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.get.mockResolvedValue(CONFIG);
    config.update.mockImplementation(async (_clubId: string, data: object) => ({ ...CONFIG, ...data }));
    // jsdom no lo tiene: el aviso del back y el primer fallo se llevan a la vista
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

  describe("cargar y guardar", () => {
    it("carga las del club, y guardar manda todas con lo cambiado (textos sin espacios en los bordes, vacíos como null)", async () => {
      await renderLoaded();
      expect(config.get).toHaveBeenCalledWith("c1");
      // Sin cambios no hay pie con «Guardar»
      expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/^Sobre el torneo/), { target: { value: "  Open de otoño\nCon cena  " } });
      fireEvent.change(screen.getByLabelText(/^Normas/), { target: { value: "   " } });
      fireEvent.change(spots(), { target: { value: "16" } });
      // El formato de partido por defecto: con su duración típica a la vista
      const scoring = screen.getByRole("combobox", { name: "Formato de partido" });
      expect(screen.getByText(/Suele durar unos 75 min/)).toBeInTheDocument();
      fireEvent.change(scoring, { target: { value: "PRO_SET_9" } });
      expect(screen.getByText(/Suele durar unos 45 min/)).toBeInTheDocument();
      fireEvent.change(dayStart(), { target: { value: "09:00" } });
      fireEvent.click(screen.getByRole("radio", { name: /Solo los inscritos/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: /Mostrar el club en vez de la pista/ }));
      fireEvent.click(hideCheckbox());
      fireEvent.change(hideDays(), { target: { value: "7" } });
      fireEvent.click(saveButton());

      await waitFor(() => expect(config.update).toHaveBeenCalledTimes(1), WAIT);
      expect(config.update.mock.calls[0][0]).toBe("c1");
      expect(config.update.mock.calls[0][1]).toEqual({
        format: "eliminatoria",
        matchDuration: 60,
        scoringFormat: "PRO_SET_9",
        hasShirts: false,
        useSeeding: false,
        requirePaymentToConfirm: false,
        categoryPrice: 25,
        categorySpots: 16,
        dayStartTime: "09:00",
        dayEndTime: "21:00",
        maxUnavailableTotalHours: 0,
        description: "Open de otoño\nCon cena",
        rules: null,
        participantsVisibility: "REGISTERED_ONLY",
        showClubInsteadOfCourt: true,
        hideFromAppAfterDays: 7,
      });
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Opciones de torneo guardadas"), WAIT);
      // Guardado: el pie se va y los campos enseñan lo guardado (sin los espacios de los bordes)
      await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument(), WAIT);
      expect(screen.getByLabelText(/^Sobre el torneo/)).toHaveValue("Open de otoño\nCon cena");
      expect(screen.getByLabelText(/^Normas/)).toHaveValue("");
      expect(spots()).toHaveValue(16);
    });

    it("las opciones guardadas pasan a la caché que lee el asistente", async () => {
      const { qc } = await renderLoaded();
      fireEvent.change(spots(), { target: { value: "16" } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(toast.success).toHaveBeenCalled(), WAIT);
      expect(qc.getQueryData(["club-tournament-config", "c1"])).toMatchObject({ categorySpots: 16 });
    });

    it("las casillas de «Formato» y la visibilidad se marcan y se mandan", async () => {
      await renderLoaded();
      fireEvent.click(screen.getByRole("checkbox", { name: /^Usar cabezas de serie en el cuadro/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: /^Incluir camisetas/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: /^Exigir el pago para confirmar/ }));
      fireEvent.click(saveButton());

      await waitFor(() => expect(config.update).toHaveBeenCalledTimes(1), WAIT);
      expect(config.update.mock.calls[0][1]).toMatchObject({
        useSeeding: true,
        hasShirts: true,
        requirePaymentToConfirm: true,
      });
    });

    it("las del club que ya tienen días para ocultarse los enseñan y se pueden cambiar", async () => {
      config.get.mockResolvedValue({ ...CONFIG, hideFromAppAfterDays: 3, maxUnavailableTotalHours: 4 });
      await renderLoaded();
      expect(hideCheckbox()).toBeChecked();
      expect(hideDays()).toHaveValue(3);
      expect(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total')).toHaveValue(4);

      fireEvent.click(hideCheckbox());
      expect(screen.queryByLabelText("Días después del último día del torneo")).not.toBeInTheDocument();
      fireEvent.click(saveButton());
      await waitFor(() => expect(config.update).toHaveBeenCalledTimes(1), WAIT);
      expect(config.update.mock.calls[0][1]).toMatchObject({ hideFromAppAfterDays: null, maxUnavailableTotalHours: 4 });
    });

    it("una duración que no está entre las de siempre sale en el desplegable y no se pierde", async () => {
      config.get.mockResolvedValue({ ...CONFIG, matchDuration: 100 });
      await renderLoaded();
      expect(screen.getByRole("combobox", { name: "Duración por partido" })).toHaveValue("100");
      expect(screen.getByRole("option", { name: "100 minutos" })).toBeInTheDocument();
    });
  });

  describe("lo que no vale", () => {
    it("se dice en su campo, no se manda y el foco va al primero; al corregirlo, el aviso se va", async () => {
      await renderLoaded();
      fireEvent.change(dayEnd(), { target: { value: "15:00" } });
      fireEvent.change(spots(), { target: { value: "" } });
      fireEvent.click(hideCheckbox());
      fireEvent.change(hideDays(), { target: { value: "400" } });
      // Hasta pulsar «Guardar» no se avisa
      expect(screen.queryByText("Entre 4 y 128 plazas")).not.toBeInTheDocument();
      fireEvent.click(saveButton());

      expect(await screen.findByText("Entre 4 y 128 plazas", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("La hora de fin debe ser posterior a la de inicio")).toBeInTheDocument();
      expect(screen.getByText("Entre 0 y 365 días")).toBeInTheDocument();
      expect(spots()).toHaveAttribute("aria-invalid", "true");
      expect(dayEnd()).toHaveAttribute("aria-invalid", "true");
      expect(hideDays()).toHaveAttribute("aria-invalid", "true");
      // El primero de arriba abajo: las plazas
      await waitFor(() => expect(spots()).toHaveFocus(), WAIT);
      expect(config.update).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();

      fireEvent.change(spots(), { target: { value: "16" } });
      expect(screen.queryByText("Entre 4 y 128 plazas")).not.toBeInTheDocument();
      expect(spots()).not.toHaveAttribute("aria-invalid");
      expect(screen.getByText("Entre 0 y 365 días")).toBeInTheDocument();
    });

    it("las reglas del back: el precio sin céntimos, las plazas de 4 a 128, el texto sin pasarse del límite", async () => {
      await renderLoaded();
      fireEvent.change(screen.getByLabelText("Precio por pareja (€)"), { target: { value: "12.5" } });
      fireEvent.change(spots(), { target: { value: "129" } });
      fireEvent.change(screen.getByLabelText(/^Normas/), { target: { value: "x".repeat(10001) } });
      fireEvent.click(saveButton());

      expect(await screen.findByText("En euros, sin céntimos (0 si es gratis)", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("Entre 4 y 128 plazas")).toBeInTheDocument();
      expect(screen.getByText("Máximo 10.000 caracteres")).toBeInTheDocument();
      expect(config.update).not.toHaveBeenCalled();
    });

    it("vacío el máximo de franjas «no puedo» no vale (0 = sin límite)", async () => {
      await renderLoaded();
      const max = screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total');
      fireEvent.change(max, { target: { value: "" } });
      fireEvent.click(saveButton());
      expect(await screen.findByText("Un número entero (0 = sin límite)", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(max).toHaveFocus(), WAIT);
      expect(config.update).not.toHaveBeenCalled();
    });
  });

  describe("si no se pueden cargar o no es de un club", () => {
    it("lo dice con «Reintentar», sin formulario con valores supuestos", async () => {
      config.get.mockRejectedValueOnce(new Error("Network Error"));
      renderPage();
      expect(await screen.findByText("No se pudieron cargar las opciones de torneo del club.", {}, WAIT)).toBeInTheDocument();
      expect(screen.queryByLabelText("Inicio de cada jornada")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByDisplayValue("Puntualidad", {}, WAIT)).toBeInTheDocument();
    });

    it("un admin de AMT no las usa: no hay club que cargar", async () => {
      renderPage({ session: "admin" });
      expect(await screen.findByText("Las opciones de torneo son de cada club", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText("Entra con una cuenta de un club para ver y cambiar las suyas.")).toBeInTheDocument();
      expect(config.get).not.toHaveBeenCalled();
    });

    it("mientras no se sabe quién es, se ve el esqueleto y no se pide nada", () => {
      renderPage({ session: "unknown" });
      expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
      expect(config.get).not.toHaveBeenCalled();
    });
  });

  describe("permisos por rol (el back las lee con «tournaments» y las guarda con «settings»)", () => {
    it.each(["OWNER", "MANAGER"])("%s: edita y guarda", async (staffRole) => {
      await renderLoaded({ staffRole });
      expect(dayStart()).toBeEnabled();
      expect(screen.getByRole("checkbox", { name: /^Incluir camisetas/ })).toBeEnabled();
      expect(screen.getByRole("radio", { name: /Solo los inscritos/ })).toBeEnabled();
      expect(screen.queryByText(/tu rol en este club no permite cambiarlas/)).not.toBeInTheDocument();

      fireEvent.change(dayStart(), { target: { value: "10:00" } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(config.update).toHaveBeenCalledTimes(1), WAIT);
      expect(config.update.mock.calls[0][1]).toMatchObject({ dayStartTime: "10:00" });
    });

    it.each(["TOURNAMENTS", "RESULTS", "RECEPTION"])(
      "%s: ve los valores, con todos los campos deshabilitados y sin «Guardar»",
      async (staffRole) => {
        config.get.mockResolvedValue({ ...CONFIG, hideFromAppAfterDays: 3, description: "Torneo del club" });
        await renderLoaded({ staffRole });

        expect(screen.getByText("Puedes ver estas opciones, pero tu rol en este club no permite cambiarlas.")).toBeInTheDocument();
        // Los valores, a la vista
        expect(screen.getByLabelText(/^Sobre el torneo/)).toHaveValue("Torneo del club");
        expect(dayStart()).toHaveValue("16:00");
        expect(hideDays()).toHaveValue(3);
        // Y nada se puede tocar: ni los campos del navegador ni las casillas y las tarjetas
        for (const field of [
          screen.getByLabelText(/^Sobre el torneo/),
          spots(),
          dayStart(),
          dayEnd(),
          hideDays(),
          screen.getByRole("combobox", { name: "Formato" }),
          screen.getByRole("combobox", { name: "Formato de partido" }),
        ]) {
          expect(field).toBeDisabled();
        }
        // Las 3 casillas de «Formato» y las 2 de lo que ven los jugadores; las 3 tarjetas de quién ve la lista
        const boxes = screen.getAllByRole("checkbox");
        expect(boxes).toHaveLength(5);
        for (const box of boxes) expect(box).toHaveAttribute("aria-disabled", "true");
        const cards = screen.getAllByRole("radio");
        expect(cards).toHaveLength(3);
        for (const card of cards) expect(card).toHaveAttribute("aria-disabled", "true");

        // Ni pulsando ni escribiendo hay «Guardar» ni se pide nada al back
        fireEvent.click(screen.getByRole("checkbox", { name: /^Incluir camisetas/ }));
        expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Descartar" })).not.toBeInTheDocument();
        expect(screen.queryByText(/cambio.* sin guardar/)).not.toBeInTheDocument();
        expect(config.update).not.toHaveBeenCalled();
      },
    );
  });

  describe("jerga de la spec §5.8", () => {
    it("«Plazas (parejas)», «Precio por pareja» y franjas «no puedo»; sin «Tier» ni «bloqueables»", async () => {
      await renderLoaded();
      expect(screen.getByLabelText("Precio por pareja (€)")).toHaveValue(25);
      expect(spots()).toHaveValue(32);
      expect(screen.getByLabelText('Máximo de franjas "no puedo" por pareja, en total')).toHaveValue(0);
      expect(document.body.textContent).not.toMatch(/Tier|bloqueables/i);
    });
  });

  describe("cabecera", () => {
    it("es la pestaña «Opciones» de Torneos: con sus pestañas y sin migas", async () => {
      await renderLoaded();
      expect(screen.getByRole("heading", { level: 1, name: "Opciones de torneo" })).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Migas" })).not.toBeInTheDocument();
      const tabs = screen.getByRole("navigation", { name: "Secciones de Torneos" });
      expect(within(tabs).getAllByRole("link").map((l) => l.textContent)).toEqual([
        "Torneos",
        "Ligas",
        "Ruedas",
        "Patrocinadores",
        "Opciones",
      ]);
      expect(within(tabs).getByRole("link", { name: "Opciones" })).toHaveAttribute("aria-current", "page");
    });

    it("explica para qué sirve y que no toca los torneos que ya existen", async () => {
      await renderLoaded();
      expect(
        screen.getByText(/Con estos valores empieza cada torneo nuevo de tu club en «Nuevo torneo»/),
      ).toHaveTextContent("cambiarlos aquí no toca los torneos que ya existen");
    });
  });

  describe("pie de acciones y salir", () => {
    it("sin cambios no hay pie; con ellos, cuántos y «Descartar» lo deja como estaba", async () => {
      await renderLoaded();
      expect(screen.queryByRole("button", { name: "Descartar" })).not.toBeInTheDocument();

      fireEvent.change(spots(), { target: { value: "16" } });
      expect(await screen.findByText("1 cambio sin guardar", {}, WAIT)).toBeInTheDocument();
      fireEvent.change(dayStart(), { target: { value: "09:00" } });
      expect(await screen.findByText("2 cambios sin guardar", {}, WAIT)).toBeInTheDocument();
      // Volver a lo guardado a mano también deja de contar
      fireEvent.change(dayStart(), { target: { value: "16:00" } });
      expect(await screen.findByText("1 cambio sin guardar", {}, WAIT)).toBeInTheDocument();
      fireEvent.change(dayStart(), { target: { value: "09:00" } });
      fireEvent.change(screen.getByLabelText(/^Sobre el torneo/), { target: { value: "Algo" } });

      fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
      await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument(), WAIT);
      expect(spots()).toHaveValue(32);
      expect(dayStart()).toHaveValue("16:00");
      expect(screen.getByLabelText(/^Sobre el torneo/)).toHaveValue("");
      expect(config.update).not.toHaveBeenCalled();
    });

    it("«Descartar» también quita los fallos que se enseñaban", async () => {
      await renderLoaded();
      fireEvent.change(spots(), { target: { value: "" } });
      fireEvent.click(saveButton());
      await screen.findByText("Entre 4 y 128 plazas", {}, WAIT);

      fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
      await waitFor(() => expect(screen.queryByText("Entre 4 y 128 plazas")).not.toBeInTheDocument(), WAIT);
      expect(spots()).toHaveValue(32);
    });

    it("con cambios, salir por una pestaña pregunta: «Seguir editando» se queda y «Salir sin guardar» se va", async () => {
      await renderLoaded();
      fireEvent.change(spots(), { target: { value: "16" } });
      await screen.findByText("1 cambio sin guardar", {}, WAIT);

      fireEvent.click(screen.getByRole("link", { name: "Ligas" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
      fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(), WAIT);
      expect(spots()).toHaveValue(16);
      expect(nav.push).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("link", { name: "Ligas" }));
      const again = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" }, WAIT);
      fireEvent.click(within(again).getByRole("button", { name: "Salir sin guardar" }));
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ligas"), WAIT);
      expect(config.update).not.toHaveBeenCalled();
    });

    it("sin cambios, salir no pregunta", async () => {
      await renderLoaded();
      expectLeaveWithoutAsking();
    });

    it("tras guardar, salir ya no pregunta", async () => {
      await renderLoaded();
      fireEvent.change(spots(), { target: { value: "16" } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(toast.success).toHaveBeenCalled(), WAIT);
      await waitFor(() => expect(screen.queryByText("1 cambio sin guardar")).not.toBeInTheDocument(), WAIT);

      expectLeaveWithoutAsking();
    });
  });

  describe("el back", () => {
    it("si falla, el error sale en su sitio, se queda lo escrito y se puede volver a intentar", async () => {
      config.update.mockRejectedValueOnce(new Error("Tu rol en este club no permite esta acción"));
      await renderLoaded();
      fireEvent.change(spots(), { target: { value: "16" } });
      fireEvent.change(dayStart(), { target: { value: "09:00" } });
      fireEvent.click(saveButton());

      const alert = await screen.findByRole("alert", {}, WAIT);
      expect(alert).toHaveTextContent("Tu rol en este club no permite esta acción");
      // Ni toast de éxito ni de error: el aviso es el de la página
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      // Lo escrito sigue ahí, con su pie
      expect(spots()).toHaveValue(16);
      expect(dayStart()).toHaveValue("09:00");
      expect(screen.getByText("2 cambios sin guardar")).toBeInTheDocument();
      expect(saveButton()).toBeEnabled();

      fireEvent.click(saveButton());
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Opciones de torneo guardadas"), WAIT);
      expect(config.update).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("un error sin texto dice igualmente que no se han guardado", async () => {
      config.update.mockRejectedValueOnce(new Error(""));
      await renderLoaded();
      fireEvent.change(spots(), { target: { value: "16" } });
      fireEvent.click(saveButton());
      expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("No se han podido guardar las opciones de torneo.");
    });

    it("lo que se escribe mientras guarda no se pierde", async () => {
      let finish: () => void = () => {};
      config.update.mockImplementationOnce(
        (_clubId: string, data: object) =>
          new Promise((resolve) => {
            finish = () => resolve({ ...CONFIG, ...data });
          }),
      );
      await renderLoaded();
      fireEvent.change(spots(), { target: { value: "16" } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(config.update).toHaveBeenCalledTimes(1), WAIT);

      // Mientras el back responde, se sigue escribiendo
      fireEvent.change(dayStart(), { target: { value: "09:00" } });
      finish();
      await waitFor(() => expect(toast.success).toHaveBeenCalled(), WAIT);

      expect(dayStart()).toHaveValue("09:00");
      expect(spots()).toHaveValue(16);
      // Lo guardado ya son las plazas; lo pendiente, solo la hora
      expect(await screen.findByText("1 cambio sin guardar", {}, WAIT)).toBeInTheDocument();
    });
  });
});
