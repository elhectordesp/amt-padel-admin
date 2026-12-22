/**
 * La ficha de una rueda en A (R3 E5), trasladado de `rueda-ficha-page.test.tsx`
 * con sus mismos casos: una página propia con su cabecera (estado y publicar,
 * cancelar, duplicar y eliminar en «⋯»), sus pestañas y los tres datos que la
 * alimentan (el torneo, la rueda y las inscripciones). Un torneo abierto por
 * esta ruta pasa a su ficha. Las pestañas son las de verdad: cada una tiene sus
 * propios tests, aquí se comprueba que la ficha las monta con lo que recibe.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { AdminRegistration, RuedaView, Tournament } from "@/types";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  search: "",
  tournament: {} as Tournament,
  view: {} as RuedaView,
  viewError: null as Error | null,
  registrations: [] as AdminRegistration[],
  adminDetail: vi.fn(),
  publish: vi.fn(async () => ({})),
  update: vi.fn(async () => ({})),
  remove: vi.fn(async () => ({})),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  usePathname: () => "/ruedas/t1",
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@/lib/use-role", async (orig) => ({ ...(await orig<typeof import("@/lib/use-role")>()), useRole: () => ({ role: "admin", clubId: "club-1" }) }));
vi.mock("@/lib/use-restore-tournament", () => ({ useRestoreTournament: () => ({ mutate: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: vi.fn(async () => []) }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        canAccess([state.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: true,
    }),
  };
});

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    tournaments: {
      adminDetail: (...args: never[]) => state.adminDetail(...(args as [])),
      publish: (...args: never[]) => state.publish(...(args as [])),
      update: (...args: never[]) => state.update(...(args as [])),
      delete: (...args: never[]) => state.remove(...(args as [])),
    },
    rueda: {
      view: async () => {
        if (state.viewError) throw state.viewError;
        return state.view;
      },
    },
    registrations: { list: async () => state.registrations },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { RuedaFicha } from "@/components/admin/rueda-a/rueda-ficha";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";

const tournamentOf = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  name: "Pozo de los viernes",
  kind: "RUEDA",
  status: "OPEN",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
  timezone: "Europe/Madrid",
  club: { id: "club-1", name: "Helike" },
  ruedaConfig: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO", courtIds: ["c1", "c2"] },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 6, confirmedCount: 3, waitlistCount: 0, price: 15 }],
  ...over,
}) as Tournament;
const viewOf = (over: Record<string, unknown> = {}) => ({
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" },
  phase: "REGISTRATION", roundMinutes: 20, maxRounds: 6, courts: [], pairs: [], rounds: [], queue: [], standings: [],
  start: { canStart: false, blockers: [] },
  ...over,
}) as RuedaView;
const regOf = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, tournamentId: "t1", categoryId: "k1", userId: `u-${id}`, partnerId: null,
  user: { name, email: `${id}@x.es`, gender: null }, partner: null,
  category: { gender: "G", level: "4a", price: 15 }, status: "CONFIRMED", paid: false, partnerPayment: null,
  createdAt: "2026-12-01T10:00:00Z", ...over,
}) as AdminRegistration;

async function show() {
  const view = renderA(<RuedaFicha id="t1" />);
  await screen.findByRole("heading", { name: state.tournament.name, level: 1 }, WAIT);
  return view;
}
/** «⋯ Más acciones»: la cabecera lo pinta una vez para el PC y otra para el móvil (la primera es la del PC). */
const moreActions = () => screen.getAllByRole("button", { name: "Más acciones" })[0];
const tabNames = () => within(screen.getByRole("tablist")).getAllByRole("tab").map((t) => t.textContent);
const tab = (name: string | RegExp) => screen.getByRole("tab", { name });

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "OWNER";
  state.search = "";
  state.viewError = null;
  state.tournament = tournamentOf();
  state.view = viewOf();
  state.adminDetail.mockReset().mockImplementation(async () => state.tournament);
  state.publish.mockReset().mockResolvedValue({});
  state.update.mockReset().mockResolvedValue({});
  state.remove.mockReset().mockResolvedValue({});
  state.registrations = [regOf("r1", "Carlos Gil"), regOf("r2", "Fran Pérez", { status: "WAITLIST" }), regOf("r3", "Diana Soto", { status: "PENDING" })];
  window.history.replaceState(null, "", "/ruedas/t1");
});

describe("Ficha de la rueda", () => {
  it("la cabecera: nombre, tipo, estado, cuándo, reglas y cifras (el precio, por jugador)", async () => {
    await show();
    expect(screen.getByText("Rueda")).toBeInTheDocument();
    expect(screen.getByText("Abierta")).toBeInTheDocument();
    expect(screen.getByText(/Viernes, 4 de diciembre · 18:00 – 20:00 · Helike/)).toBeInTheDocument();
    expect(screen.getByText(/Pozo · A 6 juegos · Rondas automáticas/)).toBeInTheDocument();
    expect(screen.getByText("6 de 16")).toBeInTheDocument();
    expect(screen.getByText("7,50 € por jugador")).toBeInTheDocument();
    expect(screen.getByText("Caben 6")).toBeInTheDocument();
  });

  it("las pestañas son las secciones de la rueda; empieza en los inscritos, que cuenta jugadores con plaza, como la cabecera", async () => {
    const { user } = await show();
    // La cabecera dice «6 de 16»: la pestaña cuenta esos mismos 6 jugadores, no las inscripciones con plaza
    expect(screen.getByText("6 de 16")).toBeInTheDocument();
    expect(tabNames()).toEqual(["Inscritos (6 jugadores)", "Pistas", "Rondas", "Clasificación", "Ajustes"]);
    expect(await screen.findByText("Carlos Gil", { selector: "span" }, WAIT)).toBeInTheDocument();
    expect(tab(/^Inscritos/)).toHaveAttribute("aria-selected", "true");

    await user.click(tab("Pistas"));
    expect(screen.getByRole("heading", { name: "Orden de las pistas" })).toBeInTheDocument();
    await user.click(tab("Rondas"));
    expect(screen.getByRole("heading", { name: "Aún no hay rondas" })).toBeInTheDocument();
    await user.click(tab("Clasificación"));
    expect(screen.getByText("Aún no hay clasificación")).toBeInTheDocument();
    await user.click(tab("Ajustes"));
    expect(await screen.findByLabelText("Nombre", {}, WAIT)).toHaveValue("Pozo de los viernes");
  });

  it("la pestaña va en la URL (`?tab=`) sin navegar", async () => {
    const { user } = await show();
    await user.click(tab("Ajustes"));
    expect(window.location.search).toBe("?tab=ajustes");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("`?tab=` abre esa pestaña; una que no existe cae en la que toca según la fase", async () => {
    state.search = "tab=clasificacion";
    const first = await show();
    expect(tab("Clasificación")).toHaveAttribute("aria-selected", "true");
    first.unmount();

    state.search = "tab=nada";
    await show();
    expect(tab(/^Inscritos/)).toHaveAttribute("aria-selected", "true");
  });

  it("sin elegir pestaña, abre en la que toca según la fase: antes de empezar, los inscritos; en juego, las rondas", async () => {
    state.view = viewOf({ phase: "RUEDA" });
    const { user } = await show();
    await waitFor(() => expect(tab("Rondas")).toHaveAttribute("aria-selected", "true"));
    expect(screen.queryByText("Carlos Gil")).toBeNull();
    // Elegir una pestaña la mantiene, aunque la fase cambie
    await user.click(tab(/^Inscritos/));
    expect(await screen.findByText("Carlos Gil", { selector: "span" }, WAIT)).toBeInTheDocument();
  });

  it("la cabecera lleva la acción de fase (empezar), con el permiso y la vista", async () => {
    await show();
    expect(screen.getByRole("button", { name: "Empezar" })).toBeInTheDocument();
  });

  it("en juego, la acción de fase es terminar; terminada, reabrir", async () => {
    state.view = viewOf({ phase: "RUEDA" });
    const first = await show();
    expect(screen.getByRole("button", { name: "Terminar" })).toBeInTheDocument();
    first.unmount();
    state.view = viewOf({ phase: "FINISHED" });
    await show();
    expect(screen.getByRole("button", { name: "Reabrir" })).toBeInTheDocument();
  });

  describe("lo que impide empezar", () => {
    const blocked = () => viewOf({
      start: { canStart: false, blockers: [{ code: "SOLOS", message: "Hay sueltos sin pareja", registrationIds: ["r1"] }] },
    });

    it("lleva a los inscritos con esas inscripciones señaladas, desde las rondas", async () => {
      state.view = blocked();
      const { user } = await show();
      await user.click(tab("Rondas"));
      await user.click(screen.getByRole("button", { name: "Ver en Inscritos" }));
      expect(tab(/^Inscritos/)).toHaveAttribute("aria-selected", "true");
      expect(await screen.findByText("Las inscripciones que impiden empezar")).toBeInTheDocument();
      expect(screen.getByText("Carlos Gil", { selector: "span" })).toBeInTheDocument();
      expect(screen.queryByText("Diana Soto")).toBeNull();
    });

    it("también desde «Empezar» en la cabecera", async () => {
      state.view = blocked();
      const { user } = await show();
      await user.click(screen.getByRole("button", { name: "Empezar" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Todavía no se puede empezar" }));
      await user.click(dialog.getByRole("button", { name: "Ver en Inscritos" }));
      expect(await screen.findByText("Las inscripciones que impiden empezar")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("«Ver todas» quita la señal; al cambiar de pestaña también", async () => {
      state.view = blocked();
      const { user } = await show();
      await user.click(tab("Rondas"));
      await user.click(screen.getByRole("button", { name: "Ver en Inscritos" }));
      await user.click(await screen.findByRole("button", { name: "Ver todas" }));
      expect(screen.queryByText("Las inscripciones que impiden empezar")).toBeNull();
      expect(await screen.findByText("Diana Soto", { selector: "span" })).toBeInTheDocument();

      await user.click(tab("Rondas"));
      await user.click(screen.getByRole("button", { name: "Ver en Inscritos" }));
      await screen.findByText("Las inscripciones que impiden empezar");
      await user.click(tab("Pistas"));
      await user.click(tab(/^Inscritos/));
      expect(screen.queryByText("Las inscripciones que impiden empezar")).toBeNull();
    });
  });

  describe("las pistas", () => {
    const courts = [
      { courtId: "c1", name: "Central", position: 1, active: true },
      { courtId: "c2", name: "Lateral", position: 2, active: true },
    ];

    it("antes de empezar se ordenan", async () => {
      state.view = viewOf({ courts });
      const { user } = await show();
      await user.click(tab("Pistas"));
      expect(screen.getByRole("button", { name: "Bajar Central" })).toBeInTheDocument();
    });

    it("empezada la rueda, las pistas ya no se ordenan", async () => {
      state.view = viewOf({ phase: "RUEDA", courts });
      const { user } = await show();
      await user.click(tab("Pistas"));
      expect(screen.getByText("Central")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Bajar Central" })).toBeNull();
    });

    it("sin permiso de escritura tampoco", async () => {
      state.role = "RESULTS";
      state.view = viewOf({ courts });
      const { user } = await show();
      await user.click(tab("Pistas"));
      expect(screen.queryByRole("button", { name: "Bajar Central" })).toBeNull();
    });
  });

  it("empezada la rueda, los inscritos solo se cobran: sin «Inscribir» y con el aviso", async () => {
    state.view = viewOf({ phase: "RUEDA" });
    const { user } = await show();
    await user.click(tab(/^Inscritos/));
    expect(await screen.findByText(/La rueda ya ha empezado: las inscripciones no cambian/, undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inscribir" })).toBeNull();
  });

  it("un borrador se publica con confirmación y repinta", async () => {
    state.tournament = tournamentOf({ status: "DRAFT" });
    const { user } = await show();
    await user.click(screen.getByRole("button", { name: "Publicar" }));
    expect(state.publish).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(state.publish).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Rueda publicada: inscripciones abiertas"));
  });

  it("una rueda ya publicada no se vuelve a publicar", async () => {
    await show();
    expect(screen.queryByRole("button", { name: "Publicar" })).toBeNull();
  });

  describe("cancelar la rueda", () => {
    const open = async (user: ReturnType<typeof renderA>["user"]) => {
      await user.click(moreActions());
      await user.click(await screen.findByRole("menuitem", { name: "Cancelar rueda" }));
      return within(await screen.findByRole("alertdialog"));
    };

    it("pide confirmar, dice qué pasa con los partidos y los cobros, y cancela con PATCH status CANCELLED", async () => {
      const { user } = await show();
      const dialog = await open(user);
      expect(state.update).not.toHaveBeenCalled();
      expect(dialog.getByText(/No se puede deshacer/)).toBeInTheDocument();
      expect(dialog.getByText(/los partidos que no tengan resultado se quedan sin jugar/i)).toBeInTheDocument();
      expect(dialog.getByText(/los cobros no se tocan/)).toBeInTheDocument();
      const loads = state.adminDetail.mock.calls.length;
      await user.click(dialog.getByRole("button", { name: "Cancelar rueda" }));

      await waitFor(() => expect(state.update).toHaveBeenCalledWith("t1", { status: "CANCELLED" }));
      expect(state.update).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Rueda cancelada"));
      // La ficha vuelve a pedir el torneo: ya sale cancelado
      await waitFor(() => expect(state.adminDetail.mock.calls.length).toBeGreaterThan(loads));
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("«No cancelar» cierra sin hacer nada", async () => {
      const { user } = await show();
      const dialog = await open(user);
      await user.click(dialog.getByRole("button", { name: "No cancelar" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(state.update).not.toHaveBeenCalled();
    });

    it("si el back lo rechaza, enseña su mensaje y cierra la confirmación", async () => {
      state.update.mockRejectedValue(new Error("La rueda ya está terminada"));
      const { user } = await show();
      const dialog = await open(user);
      await user.click(dialog.getByRole("button", { name: "Cancelar rueda" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La rueda ya está terminada"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("también con la rueda empezada (es el único sitio donde se cancela)", async () => {
      state.tournament = tournamentOf({ status: "ONGOING" });
      state.view = viewOf({ phase: "RUEDA" });
      const { user } = await show();
      await user.click(moreActions());
      expect(await screen.findByRole("menuitem", { name: "Cancelar rueda" })).toBeInTheDocument();
    });

    it("un borrador también se puede cancelar", async () => {
      state.tournament = tournamentOf({ status: "DRAFT" });
      const { user } = await show();
      await user.click(moreActions());
      expect(await screen.findByRole("menuitem", { name: "Cancelar rueda" })).toBeInTheDocument();
    });

    it.each(["CANCELLED", "FINISHED"])("con la rueda %s no se ofrece", async (status) => {
      state.tournament = tournamentOf({ status });
      const { user } = await show();
      await user.click(moreActions());
      expect(await screen.findByRole("menuitem", { name: "Duplicar la rueda" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Cancelar rueda" })).toBeNull();
    });

    it("no hay «Cerrar inscripciones»: la rueda no lo tiene", async () => {
      const { user } = await show();
      await user.click(moreActions());
      await screen.findByRole("menuitem", { name: "Cancelar rueda" });
      expect(screen.queryByRole("menuitem", { name: /Cerrar inscripciones/ })).toBeNull();
    });
  });

  describe("por rol", () => {
    it.each(["OWNER", "MANAGER", "TOURNAMENTS"])("%s duplica, cancela y elimina", async (role) => {
      state.role = role;
      const { user } = await show();
      await user.click(moreActions());
      for (const name of ["Duplicar la rueda", "Cancelar rueda", "Eliminar la rueda"]) {
        expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
      }
    });

    it.each(["RECEPTION", "RESULTS", "COACH"])("%s ve la rueda sin ninguna acción que la cambie", async (role) => {
      state.role = role;
      await show();
      expect(screen.queryByRole("button", { name: "Más acciones" })).toBeNull();
      expect(screen.queryByRole("button", { name: /^(Publicar|Empezar|Terminar|Reabrir)$/ })).toBeNull();
    });
  });

  it("duplicar abre el diálogo de la copia", async () => {
    const { user } = await show();
    await user.click(moreActions());
    await user.click(await screen.findByRole("menuitem", { name: "Duplicar la rueda" }));
    expect(await screen.findByRole("dialog", { name: "Duplicar la rueda" })).toBeInTheDocument();
  });

  describe("eliminar la rueda", () => {
    const open = async (user: ReturnType<typeof renderA>["user"]) => {
      await user.click(moreActions());
      await user.click(await screen.findByRole("menuitem", { name: "Eliminar la rueda" }));
      return within(await screen.findByRole("alertdialog"));
    };

    it("pide confirmar y vuelve al listado de ruedas", async () => {
      const { user } = await show();
      const dialog = await open(user);
      expect(state.remove).not.toHaveBeenCalled();
      await user.click(dialog.getByRole("button", { name: "Eliminar" }));
      await waitFor(() => expect(state.remove).toHaveBeenCalledWith("t1", undefined));
      await waitFor(() => expect(state.push).toHaveBeenCalledWith("/ruedas"));
      expect(toast.success).toHaveBeenCalledWith("Rueda eliminada", expect.anything());
    });

    it("con inscripciones o en curso, el back pide confirmar y se repite con «force»", async () => {
      state.remove
        .mockRejectedValueOnce(new Error("La rueda tiene inscripciones. Confirma para eliminarla igualmente."))
        .mockResolvedValueOnce({});
      const { user } = await show();
      const dialog = await open(user);
      await user.click(dialog.getByRole("button", { name: "Eliminar" }));
      expect(await screen.findByText(/Confirma para eliminarla igualmente/)).toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Eliminar igualmente" }));
      await waitFor(() => expect(state.remove).toHaveBeenLastCalledWith("t1", true));
    });

    it("con cobros no se elimina, ni forzándolo: se dice qué hacer, sin «Eliminar igualmente»", async () => {
      state.remove.mockRejectedValue(new ApiError("La rueda tiene 2 cobros (15,00 €): devuélvelos antes de eliminarla.", 409, "TOURNAMENT_HAS_PAYMENTS"));
      const { user } = await show();
      const dialog = await open(user);
      await user.click(dialog.getByRole("button", { name: "Eliminar" }));
      const blocked = within(await screen.findByRole("alertdialog", { name: "No se puede eliminar" }));
      expect(blocked.getByText(/devuélvelos antes de eliminarla/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Eliminar igualmente" })).toBeNull();
      expect(state.remove).toHaveBeenCalledTimes(1);
    });
  });

  it("un torneo abierto por esta ruta pasa a su ficha", async () => {
    state.tournament = tournamentOf({ kind: "TOURNAMENT" });
    renderA(<RuedaFicha id="t1" />);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/torneos/t1"));
  });

  it("si la rueda no carga, se dice y se puede reintentar", async () => {
    state.viewError = new Error("boom");
    const { user } = renderA(<RuedaFicha id="t1" />);
    expect(await screen.findByText("No se pudo cargar la rueda.", undefined, WAIT)).toBeInTheDocument();
    state.viewError = null;
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("heading", { name: "Pozo de los viernes", level: 1 }, WAIT)).toBeInTheDocument();
  });

  it("si el torneo no carga, se dice y se puede reintentar", async () => {
    state.adminDetail.mockRejectedValueOnce(new Error("boom"));
    const { user } = renderA(<RuedaFicha id="t1" />);
    expect(await screen.findByText("No se pudo cargar la rueda.", undefined, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("heading", { name: "Pozo de los viernes", level: 1 }, WAIT)).toBeInTheDocument();
  });
});
