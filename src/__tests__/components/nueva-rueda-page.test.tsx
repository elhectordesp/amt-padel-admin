/**
 * Nueva rueda (`/ruedas/nueva`): un formulario de una sola página. Las reglas
 * solo ofrecen lo que admite el formato, el precio se guarda por pareja (× 2),
 * las pistas van en orden y se enseña el mensaje del back si rechaza el alta.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn() }),
  usePathname: () => "/ruedas/nueva",
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin", clubId: "club-1" as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.clubId }),
  isClub: (role: string | null) => role === "club",
}));
const access = vi.hoisted(() => ({ write: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: null, can: () => access.write }),
}));
vi.mock("@/components/admin/header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const create = vi.fn<(...args: unknown[]) => Promise<{ id: string }>>(async () => ({ id: "r-new" }));
const courtsList = vi.fn(async (clubId: string) =>
  clubId === "club-2"
    ? [{ id: "z1", name: "Central" }, { id: "z2", name: "Pista exterior" }]
    : [{ id: "k1", name: "Pista 1" }, { id: "k2", name: "Pista 2" }, { id: "k3", name: "Pista 3" }],
);
const CLUB_1 = { id: "club-1", name: "Club Madrid", city: "Madrid", timezone: "Europe/Madrid" };
const CLUB_2 = { id: "club-2", name: "Club Canarias", city: "Las Palmas", timezone: "Atlantic/Canary" };
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { create: (...args: unknown[]) => create(...args) },
    clubs: {
      list: vi.fn(async () => [CLUB_1, CLUB_2]),
      findOne: vi.fn(async () => CLUB_1),
    },
    courts: { list: (clubId: string) => courtsList(clubId) },
  },
}));

import { ApiError } from "@/lib/api";
import NuevaRuedaPage from "../../../app/(admin)/ruedas/nueva/page";

const WAIT = { timeout: 5000 };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NuevaRuedaPage />
    </QueryClientProvider>,
  );
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const radio = (name: RegExp) => screen.getByRole("radio", { name });
const submit = () => fireEvent.click(screen.getByRole("button", { name: /Crear rueda|Creando/ }));
/** Los nombres de las pistas en el orden en que salen. */
const courtNames = () =>
  within(screen.getByRole("list", { name: "Pistas de la rueda, en orden" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector("span.truncate")?.textContent);

/** El formulario del gestor de un club, con lo mínimo escrito y las pistas ya cargadas. */
async function renderFilled() {
  renderPage();
  await screen.findByDisplayValue("Club Madrid — Madrid", {}, WAIT);
  await screen.findByRole("list", { name: "Pistas de la rueda, en orden" }, WAIT);
  type("Nombre", "Pozo de los viernes");
  type("Día", "2099-12-04");
  type("Precio por jugador (€)", "7,5");
}

describe("Nueva rueda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    session.clubId = "club-1";
    access.write = true;
    create.mockResolvedValue({ id: "r-new" });
  });

  it("sin permiso de escritura en torneos, no se abre el formulario", () => {
    access.write = false;
    renderPage();
    expect(screen.getByText("Tu rol en este club no permite esta acción")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear rueda" })).toBeNull();
  });

  describe("reglas según el formato", () => {
    it("la americana ofrece el empate y no la pista final", async () => {
      await renderFilled();
      expect(radio(/^Americana/)).toBeChecked();
      expect(screen.getByRole("checkbox", { name: /Se admiten empates/ })).toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: /Por la pista final/ })).toBeNull();
      expect(screen.getByRole("radio", { name: /Por juegos o puntos/ })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: /Por victorias/ })).toBeInTheDocument();
    });

    it("el pozo ofrece la pista final y no el empate", async () => {
      await renderFilled();
      fireEvent.click(radio(/^Pozo/));
      expect(screen.queryByRole("checkbox", { name: /Se admiten empates/ })).toBeNull();
      expect(screen.getByText(/En el pozo no hay empates/)).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: /Por la pista final/ })).toBeInTheDocument();
    });

    it("al volver a la americana se va la pista final elegida, y al pasar al pozo, el empate marcado", async () => {
      await renderFilled();
      fireEvent.click(screen.getByRole("checkbox", { name: /Se admiten empates/ }));
      fireEvent.click(radio(/^Pozo/));
      fireEvent.click(radio(/Por la pista final/));
      fireEvent.click(radio(/^Americana/));
      expect(screen.queryByRole("radio", { name: /Por la pista final/ })).toBeNull();
      expect(radio(/Por juegos o puntos/)).toBeChecked();
      // El empate marcado antes de pasar al pozo no vuelve solo
      expect(screen.getByRole("checkbox", { name: /Se admiten empates/ })).not.toBeChecked();
    });

    it("el objetivo del marcador solo se pide con «a N puntos» o «a N juegos»", async () => {
      await renderFilled();
      expect(radio(/Juegos en el tiempo de la ronda/)).toBeChecked();
      expect(screen.queryByLabelText("Puntos para ganar")).toBeNull();
      expect(screen.queryByLabelText("Juegos para ganar")).toBeNull();

      fireEvent.click(radio(/^A N puntos/));
      expect(screen.getByLabelText("Puntos para ganar")).toBeInTheDocument();
      fireEvent.click(radio(/^A N juegos/));
      expect(screen.getByLabelText("Juegos para ganar")).toBeInTheDocument();
      expect(screen.queryByLabelText("Puntos para ganar")).toBeNull();
      fireEvent.click(radio(/Juegos en el tiempo de la ronda/));
      expect(screen.queryByLabelText("Juegos para ganar")).toBeNull();
    });

    it("manda el pozo con la pista final, a puntos y con rondas a mano", async () => {
      await renderFilled();
      fireEvent.click(radio(/^Pozo/));
      fireEvent.click(radio(/Por la pista final/));
      fireEvent.click(radio(/^A N puntos/));
      type("Puntos para ganar", "21");
      fireEvent.click(radio(/^A mano/));
      submit();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toMatchObject({
        rueda: {
          format: "POZO",
          scoring: "POINTS_TO",
          scoringTarget: 21,
          allowDraw: false,
          ranking: "FINAL_COURT",
          roundsMode: "MANUAL",
        },
      });
    });
  });

  describe("rondas que caben", () => {
    it("«Minutos por ronda» va en su propia fila: junto a Inicio y Fin su etiqueta se partía en dos líneas y descuadraba el campo", async () => {
      await renderFilled();
      const ownRow = (label: string) => field(label).closest("div.sm\\:col-span-2");
      expect(ownRow("Minutos por ronda")).not.toBeNull();
      expect(ownRow("Inicio")).toBeNull();
      expect(ownRow("Fin")).toBeNull();
    });

    it("avisa de cuántas caben con el horario y los minutos por ronda", async () => {
      await renderFilled();
      // 18:00 a 20:00 con rondas de 20 minutos
      expect(screen.getByRole("status")).toHaveTextContent("Caben 6 rondas de 20 minutos");
      type("Minutos por ronda", "30");
      expect(screen.getByRole("status")).toHaveTextContent("Caben 4 rondas de 30 minutos");
      type("Minutos por ronda", "120");
      expect(screen.getByRole("status")).toHaveTextContent("Caben 1 ronda de 120 minutos");
      type("Fin", "21:00");
      type("Minutos por ronda", "60");
      expect(screen.getByRole("status")).toHaveTextContent("Caben 3 rondas de 60 minutos");
    });

    it("sin día todavía no se sabe cuántas caben", async () => {
      renderPage();
      await screen.findByDisplayValue("Club Madrid — Madrid", {}, WAIT);
      expect(screen.getByText(/se calcula cuántas rondas caben/)).toBeInTheDocument();
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("si no cabe ninguna, avisa y no deja crear", async () => {
      await renderFilled();
      type("Minutos por ronda", "150");
      expect(screen.getByRole("alert")).toHaveTextContent("No cabe ninguna ronda");
      submit();
      expect(create).not.toHaveBeenCalled();
    });

    it("un fin que no es posterior al inicio se avisa al escribirlo", async () => {
      await renderFilled();
      type("Fin", "17:00");
      expect(screen.getByText(/El fin tiene que ser posterior al inicio/)).toBeInTheDocument();
      expect(screen.getByText(/se calcula cuántas rondas caben/)).toBeInTheDocument();
    });
  });

  describe("pistas", () => {
    it("salen todas las del club en su orden, numeradas, y se reordenan con las flechas", async () => {
      await renderFilled();
      expect(courtNames()).toEqual(["Pista 1", "Pista 2", "Pista 3"]);
      const items = within(screen.getByRole("list", { name: "Pistas de la rueda, en orden" })).getAllByRole("listitem");
      expect(items.map((li) => li.querySelector("span[aria-hidden]")?.textContent)).toEqual(["1", "2", "3"]);

      // La primera no sube y la última no baja
      expect(screen.getByRole("button", { name: "Subir Pista 1" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Bajar Pista 3" })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Subir Pista 3" }));
      expect(courtNames()).toEqual(["Pista 1", "Pista 3", "Pista 2"]);
      fireEvent.click(screen.getByRole("button", { name: "Bajar Pista 1" }));
      expect(courtNames()).toEqual(["Pista 3", "Pista 1", "Pista 2"]);
    });

    it("se manda el orden elegido, sin las pistas que no se usan", async () => {
      await renderFilled();
      fireEvent.click(screen.getByRole("button", { name: "Subir Pista 3" }));
      fireEvent.click(screen.getByRole("button", { name: "Subir Pista 3" }));
      expect(courtNames()).toEqual(["Pista 3", "Pista 1", "Pista 2"]);
      fireEvent.click(screen.getByRole("checkbox", { name: "Usar Pista 1" }));
      submit();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect((create.mock.calls[0][0] as { rueda: { courtIds: string[] } }).rueda.courtIds).toEqual(["k3", "k2"]);
    });

    it("sin ninguna pista elegida no deja crear y lo dice", async () => {
      await renderFilled();
      for (const name of ["Pista 1", "Pista 2", "Pista 3"]) fireEvent.click(screen.getByRole("checkbox", { name: `Usar ${name}` }));
      submit();
      expect(await screen.findByText("Elige al menos una pista")).toBeInTheDocument();
      expect(create).not.toHaveBeenCalled();
    });
  });

  describe("al crear", () => {
    it("manda el alta de la rueda (precio por jugador × 2, fechas con hora) y va a su ficha", async () => {
      await renderFilled();
      expect(screen.getByText(/Cada pareja paga/)).toHaveTextContent("Cada pareja paga 15,00 €");
      fireEvent.click(screen.getByRole("radio", { name: /^Pozo/ }));
      submit();

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      expect(create.mock.calls[0][0]).toEqual({
        name: "Pozo de los viernes",
        clubId: "club-1",
        kind: "RUEDA",
        startDate: "2099-12-04T17:00:00.000Z",
        endDate: "2099-12-04T19:00:00.000Z",
        timezone: "Europe/Madrid",
        tier: "BRONZE",
        matchDuration: 20,
        description: undefined,
        rules: undefined,
        categories: [{ gender: "G", level: "4a", totalSpots: 16, price: 15 }],
        rueda: {
          format: "POZO",
          scoring: "TIMED_GAMES",
          allowDraw: false,
          ranking: "SCORE",
          roundsMode: "AUTO",
          courtIds: ["k1", "k2", "k3"],
        },
      });
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ruedas/r-new"), WAIT);
    });

    it("el precio por jugador que no es múltiplo de 0,50 € no deja crear", async () => {
      await renderFilled();
      type("Precio por jugador (€)", "7,25");
      expect(screen.queryByText(/Cada pareja paga/)).toBeNull();
      submit();
      expect(await screen.findByText(/de 0,50 € en 0,50 €/)).toBeInTheDocument();
      expect(create).not.toHaveBeenCalled();
      type("Precio por jugador (€)", "7,50");
      expect(screen.queryByText(/de 0,50 € en 0,50 €/)).toBeNull();
    });

    it("vacío, enseña lo que falta y no manda nada", async () => {
      renderPage();
      await screen.findByDisplayValue("Club Madrid — Madrid", {}, WAIT);
      submit();
      expect(await screen.findByText("Pon un nombre de al menos 3 letras")).toBeInTheDocument();
      expect(screen.getByText("Elige el día")).toBeInTheDocument();
      expect(screen.getByText(/Pon el precio por jugador/)).toBeInTheDocument();
      expect(create).not.toHaveBeenCalled();
    });

    it("si el back rechaza las reglas (400 RUEDA_CONFIG_INVALID), enseña su mensaje y deja corregir", async () => {
      create.mockRejectedValueOnce(new ApiError("Tiene que caber al menos una ronda: el horario es demasiado corto", 400, "RUEDA_CONFIG_INVALID"));
      await renderFilled();
      submit();
      const alert = await screen.findByText("Tiene que caber al menos una ronda: el horario es demasiado corto", {}, WAIT);
      expect(alert.closest("[role=alert]")).not.toBeNull();
      expect(nav.push).not.toHaveBeenCalled();
      // El botón vuelve a estar disponible y se puede reintentar sin confirmar nada
      await waitFor(() => expect(screen.getByRole("button", { name: "Crear rueda" })).toBeEnabled());
      submit();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(2), WAIT);
      await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/ruedas/r-new"), WAIT);
    });

    describe("si algo ya ocupa sus pistas (409 COURT_BLOCK_HAS_CONFLICTS)", () => {
      const MESSAGE = "En el horario de la rueda hay pistas ya ocupadas (1 reserva y 1 bloqueo). La rueda no anula nada: cambia la hora o las pistas de la rueda, o libera esas pistas";
      // 17:30 a 19:00 UTC son las 18:30 a 20:00 en Madrid (invierno)
      const DETAILS = {
        bookings: [{ id: "b1", shortCode: "AB12", courtId: "k2", startsAt: "2099-12-04T17:30:00.000Z", endsAt: "2099-12-04T19:00:00.000Z" }],
        blocks:   [{ id: "x1", courtId: "k1", label: "Mantenimiento", startsAt: "2099-12-04T17:00:00.000Z", endsAt: "2099-12-04T18:00:00.000Z" }],
        matches:  [],
      };

      it("enseña la lista en un diálogo: código, pista por nombre, hora del club y enlace al calendario de ese día", async () => {
        create.mockRejectedValueOnce(new ApiError(MESSAGE, 409, "COURT_BLOCK_HAS_CONFLICTS", DETAILS));
        await renderFilled();
        submit();

        const d = within(await screen.findByRole("dialog", {}, WAIT));
        expect(d.getByRole("alert")).toHaveTextContent(MESSAGE);
        const items = d.getAllByRole("listitem");
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveTextContent("Mantenimiento");
        expect(items[0]).toHaveTextContent(/Pista 1 · .*4 dic.* · 18:00–19:00/);
        expect(items[1]).toHaveTextContent("Reserva AB12");
        expect(items[1]).toHaveTextContent(/Pista 2 · .*4 dic.* · 18:30–20:00/);
        const link = within(items[1]).getByRole("link");
        expect(link).toHaveAttribute("href", "/mi-club/reservas/calendario?fecha=2099-12-04");
        // En otra pestaña: lo escrito en el formulario no se pierde
        expect(link).toHaveAttribute("target", "_blank");
        expect(nav.push).not.toHaveBeenCalled();
      });

      it("se cierra con «Cerrar» y el formulario sigue como estaba, para corregirlo", async () => {
        create.mockRejectedValueOnce(new ApiError(MESSAGE, 409, "COURT_BLOCK_HAS_CONFLICTS", DETAILS));
        await renderFilled();
        submit();

        const dialog = await screen.findByRole("dialog", {}, WAIT);
        fireEvent.click(within(dialog).getAllByRole("button", { name: "Cerrar" })[1]);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(field("Nombre")).toHaveValue("Pozo de los viernes");
        expect(screen.getByRole("button", { name: "Crear rueda" })).toBeEnabled();
      });

      it("otro 409 sin esa lista no abre ningún diálogo: solo el mensaje", async () => {
        create.mockRejectedValueOnce(new ApiError("Ya hay una rueda así", 409, "TOURNAMENT_DUPLICATE"));
        await renderFilled();
        submit();
        expect(await screen.findByText("Ya hay una rueda así", {}, WAIT)).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).toBeNull();
      });
    });

    it("sin respuesta clara puede haberse creado: avisa y reintentar pide confirmar", async () => {
      create.mockRejectedValueOnce(new ApiError("Error de conexión"));
      await renderFilled();
      submit();
      expect(await screen.findByText(/No se sabe si la rueda se ha creado/, {}, WAIT)).toBeInTheDocument();

      submit();
      expect(await screen.findByText("¿Volver a intentarlo?")).toBeInTheDocument();
      expect(create).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: "Crear de todos modos" }));
      await waitFor(() => expect(create).toHaveBeenCalledTimes(2), WAIT);
    });

    // Revisión de C6: crearla otra vez puede duplicarla, así que un Intro de más no debe confirmarlo
    it("al pedir confirmación para reintentar, el foco está en «Cancelar»", async () => {
      create.mockRejectedValueOnce(new ApiError("Error de conexión"));
      await renderFilled();
      submit();
      await screen.findByText(/No se sabe si la rueda se ha creado/, {}, WAIT);

      submit();
      const dialog = await screen.findByRole("alertdialog", { name: "¿Volver a intentarlo?" });
      expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
      expect(within(dialog).getByRole("button", { name: "Crear de todos modos" })).not.toHaveFocus();
    });
  });

  describe("AMT elige el club", () => {
    beforeEach(() => {
      session.role = "admin";
      session.clubId = null;
    });

    it("hasta elegir el club no hay pistas; al elegirlo salen las suyas, y el alta lleva su zona horaria", async () => {
      renderPage();
      expect(await screen.findByText("Elige primero el club para ver sus pistas.", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Crear rueda" })).toBeDisabled();

      fireEvent.click(await screen.findByRole("button", { name: /Selecciona un club/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Club Canarias — Las Palmas" }));
      await screen.findByRole("list", { name: "Pistas de la rueda, en orden" }, WAIT);
      expect(courtNames()).toEqual(["Central", "Pista exterior"]);
      expect(courtsList).toHaveBeenCalledWith("club-2");
      expect(screen.getByText("Las horas son las de Canarias.")).toBeInTheDocument();

      type("Nombre", "Americana de Canarias");
      type("Día", "2099-12-04");
      type("Precio por jugador (€)", "0");
      submit();
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1), WAIT);
      // 18:00 y 20:00 en Canarias en invierno (UTC+0)
      expect(create.mock.calls[0][0]).toMatchObject({
        clubId: "club-2",
        startDate: "2099-12-04T18:00:00.000Z",
        endDate: "2099-12-04T20:00:00.000Z",
        timezone: "Atlantic/Canary",
        categories: [{ price: 0 }],
        rueda: { courtIds: ["z1", "z2"] },
      });
    });
  });
});
