/**
 * Inscripciones en A (R3 E5), trasladado de `inscripciones-page.test.tsx` y
 * `inscripciones-resultados-roles.test.tsx` con sus mismos casos: el torneo o la
 * liga elegidos en la URL (`?torneo=`), la lista con sus cobros, los filtros, la
 * búsqueda por la categoría, el 400 del back sin «Cambiar igualmente» y lo que cada rol del
 * club ve y puede hacer (contrato §E2). Las filas y los diálogos de cada acción
 * tienen sus propios tests (`registration-*`); aquí se comprueba que la página los
 * monta con lo que recibe.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  search: "",
  tournaments: [] as Record<string, unknown>[],
  listError: false,
  detailError: false,
  registrations: [] as unknown[],
  list: vi.fn(),
  bulkStatus: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/inscripciones",
  useSearchParams: () => new URLSearchParams(state.search),
}));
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
      listAll: async () => {
        if (state.listError) throw new Error("sin conexión");
        return state.tournaments;
      },
      adminDetail: async (id: never) => {
        if (state.detailError) throw new Error("sin conexión");
        const t = state.tournaments.find((x) => x.id === (id as string));
        return { ...t, timezone: "Europe/Madrid", club: { id: "club-1", name: "Helike" }, schedule: [], categories: CATEGORIES };
      },
    },
    registrations: {
      list: (...args: never[]) => state.list(...(args as [])),
      bulkStatus: (...args: never[]) => state.bulkStatus(...(args as [])),
    },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { InscripcionesPage } from "@/components/admin/inscripciones-a/inscripciones-page";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { AdminRegistration } from "@/types";
import { registrationFor, withoutPrivateData } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

const CATEGORIES = [
  { id: "cat-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 3, confirmedCount: 2, waitlistCount: 0 },
  { id: "cat-2", gender: "MX", level: "4a", price: 20, totalSpots: 8, occupiedCount: 1, confirmedCount: 0, waitlistCount: 0 },
];
const tournamentOf = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, kind: "TOURNAMENT", status: "OPEN", categories: [], ...over,
});
const THREE = () => [
  tournamentOf("t1", "Open Valencia"),
  tournamentOf("t2", "Open Málaga"),
  tournamentOf("l1", "Liga de invierno", { kind: "LEAGUE", status: "ONGOING" }),
];

/** Una inscripción del torneo `t1`: titular, compañero (o sin él), estado y quién ha pagado. */
const reg = (id: string, name: string, over: Partial<AdminRegistration> & { partnerName?: string | null } = {}): AdminRegistration => {
  const { partnerName = null, ...rest } = over;
  return {
    ...registrationFor({ status: "CONFIRMED", paid: "none" }),
    id, userId: `u-${id}`, user: { name, email: `${id}@x.es` },
    partnerId: partnerName ? `p-${id}` : null,
    partner: partnerName ? { name: partnerName, email: `p-${id}@x.es` } : null,
    partnerPayment: partnerName ? { paid: false } : null,
    ...rest,
  } as AdminRegistration;
};

/** El selector del torneo (un `<select>` nativo). */
const selector = () => screen.getByRole("combobox", { name: "Torneo o liga" });
/** La lista cargada: sus filtros aparecen cuando el torneo y las inscripciones están. */
const loaded = () => screen.findByRole("group", { name: "Filtrar inscripciones" }, WAIT);
const moreOf = (names: string) => screen.getByRole("button", { name: `Más acciones de ${names}` });
const wrap = (qc: QueryClient) => (
  <QueryClientProvider client={qc}>
    <div data-ui="a">
      <InscripcionesPage />
    </div>
  </QueryClientProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "OWNER";
  state.search = "";
  state.tournaments = THREE();
  state.listError = false;
  state.detailError = false;
  state.registrations = [reg("ana", "Ana López", { partnerName: "Bea Ruiz", status: "PENDING" })];
  state.list.mockReset().mockImplementation(async () => state.registrations);
  state.bulkStatus.mockReset();
  vi.restoreAllMocks();
});

describe("Inscripciones en A: el torneo elegido en la URL", () => {
  it("con ?torneo= abre ese torneo, carga sus inscripciones y el selector lo muestra", async () => {
    state.search = "torneo=t1";
    renderA(<InscripcionesPage />);
    await loaded();

    expect(state.list).toHaveBeenCalledWith("t1");
    expect(selector()).toHaveValue("t1");
    expect(screen.queryByText(/Aquí gestionas sus inscripciones/)).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Más acciones de Ana López y Bea Ruiz" })).toBeInTheDocument();
  });

  it("las ligas salen en su grupo y se abren con ?torneo= como los torneos; «Ver …» lleva a su ficha", async () => {
    state.search = "torneo=l1";
    const first = renderA(<InscripcionesPage />);
    await loaded();

    expect(state.list).toHaveBeenCalledWith("l1");
    expect(selector()).toHaveValue("l1");
    expect(screen.getByRole("group", { name: "Ligas" })).toContainElement(screen.getByRole("option", { name: "Liga de invierno" }));
    expect(screen.getByRole("group", { name: "Torneos" })).toContainElement(screen.getByRole("option", { name: "Open Valencia" }));
    expect(screen.getAllByRole("link", { name: "Ver liga" })[0]).toHaveAttribute("href", "/ligas/l1");
    first.unmount();

    state.search = "torneo=t1";
    renderA(<InscripcionesPage />);
    await loaded();
    expect(screen.getAllByRole("link", { name: "Ver torneo" })[0]).toHaveAttribute("href", "/torneos/t1");
  });

  it("sin parámetro y con varios activos, pide elegir un torneo y no carga inscripciones", async () => {
    renderA(<InscripcionesPage />);

    expect(await screen.findByText(/Aquí gestionas sus inscripciones/, {}, WAIT)).toBeInTheDocument();
    expect(selector()).toHaveValue("");
    expect(state.list).not.toHaveBeenCalled();
    // Sin torneo no hay a quién inscribir ni ficha que ver
    expect(screen.queryByRole("button", { name: "Inscribir pareja" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Ver / })).not.toBeInTheDocument();
  });

  it("sin parámetro y con un solo torneo activo, abre ese", async () => {
    state.tournaments = [tournamentOf("t1", "Open Valencia"), tournamentOf("t2", "Open Málaga", { status: "DRAFT" })];
    renderA(<InscripcionesPage />);
    await loaded();

    expect(state.list).toHaveBeenCalledWith("t1");
    expect(selector()).toHaveValue("t1");
  });

  it("elegir otro lo deja en la URL sin ir al servidor (history.replaceState); volver a «Elige…» quita el parámetro", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    state.search = "torneo=t1";
    const { user } = renderA(<InscripcionesPage />);
    await loaded();

    await user.selectOptions(selector(), "t2");
    expect(replaceState).toHaveBeenCalledWith(null, "", "/inscripciones?torneo=t2");

    await user.selectOptions(selector(), "");
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/inscripciones");
  });

  it("un ?torneo= que no está en la lista cuenta como ninguno: no pide inscripciones y se quita de la URL", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    state.search = "torneo=borrado";
    renderA(<InscripcionesPage />);

    expect(await screen.findByText(/Aquí gestionas sus inscripciones/, {}, WAIT)).toBeInTheDocument();
    expect(state.list).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/inscripciones");
  });

  it("si el torneo cambia por la URL (historial, enlace), la búsqueda y los filtros empiezan de cero", async () => {
    state.search = "torneo=t1";
    const { user, qc, rerender } = renderA(<InscripcionesPage />);
    await loaded();
    const search = screen.getByLabelText("Buscar pareja o jugador");
    await user.type(search, "ana");
    expect(search).toHaveValue("ana");

    state.search = "torneo=t2";
    rerender(wrap(qc));

    await waitFor(() => expect(state.list).toHaveBeenCalledWith("t2"));
    await loaded();
    expect(selector()).toHaveValue("t2");
    expect(screen.getByLabelText("Buscar pareja o jugador")).toHaveValue("");
  });

  it("sin torneos ni ligas lo dice y no ofrece el selector", async () => {
    state.tournaments = [];
    renderA(<InscripcionesPage />);

    expect(await screen.findByText("Aún no hay torneos ni ligas", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("si la lista de torneos no carga lo dice y «Reintentar» la recupera", async () => {
    state.listError = true;
    state.search = "torneo=t1";
    const { user } = renderA(<InscripcionesPage />);

    expect(await screen.findByText("No se pudieron cargar los torneos y las ligas.", {}, WAIT)).toBeInTheDocument();
    expect(state.list).not.toHaveBeenCalled();

    state.listError = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await loaded();
    expect(selector()).toHaveValue("t1");
  });

  it("si el torneo elegido no carga lo dice y «Reintentar» lo recupera", async () => {
    state.detailError = true;
    state.search = "torneo=t1";
    const { user } = renderA(<InscripcionesPage />);

    expect(await screen.findByText("No se pudo cargar el torneo.", {}, WAIT)).toBeInTheDocument();
    // Sin su detalle no se inscribe: «Inscribir pareja» espera
    expect(screen.getByRole("button", { name: "Inscribir pareja" })).toBeDisabled();

    state.detailError = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await loaded();
    expect(screen.getByRole("button", { name: "Inscribir pareja" })).toBeEnabled();
  });
});

describe("Inscripciones en A: la lista, los cobros y la búsqueda", () => {
  const withPartner = (id: string, name: string, partner: string, partnerPaid: boolean, over: Partial<AdminRegistration> = {}) =>
    reg(id, name, { partnerName: partner, partnerPayment: { paid: partnerPaid }, ...over });
  const REGISTRATIONS = () => [
    // Pagada entera: 30 de 30
    withPartner("ana", "Ana López", "Bea Ruiz", true, { paid: true }),
    // Falta la compañera: 15 de 30
    withPartner("carla", "Carla Gil", "Dora Sanz", false, { status: "PENDING", paid: true }),
    // Sin pareja y sin pagar, en otra categoría más barata: 0 de 20
    reg("elena", "Elena Pons", { status: "WAITLIST", categoryId: "cat-2", category: { gender: "MX", level: "4a", price: 20 } }),
    // Cancelada: ni cuenta en «Sin cobrar» ni en los totales
    withPartner("fani", "Fani Martín", "Gema Vidal", false, { status: "CANCELLED" }),
    // Sin pareja y con el titular pagado: no le falta nadie por pagar
    reg("ines", "Inés Mora", { paid: true }),
  ];

  it("cada filtro con su número, y «Sin cobrar» deja solo las que tienen plaza y a las que les falta pagar a alguno", async () => {
    state.search = "torneo=t1";
    state.registrations = REGISTRATIONS();
    const { user } = renderA(<InscripcionesPage />);
    const group = await loaded();

    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Todas 5", "Confirmadas 2", "Por confirmar 1", "En espera 1", "Sin cobrar 1",
    ]);
    await user.click(within(group).getByRole("button", { name: "Sin cobrar 1" }));

    expect(await screen.findByRole("button", { name: "Más acciones de Carla Gil y Dora Sanz" })).toBeInTheDocument();
    for (const names of ["Ana López y Bea Ruiz", "Elena Pons", "Inés Mora"]) {
      expect(screen.queryByRole("button", { name: `Más acciones de ${names}` })).not.toBeInTheDocument();
    }
  });

  it("arriba van los cobros del torneo, sin las canceladas ni las de la espera", async () => {
    state.search = "torneo=t1";
    state.registrations = REGISTRATIONS();
    renderA(<InscripcionesPage />);
    await loaded();

    const totals = screen.getByRole("group", { name: "Cobros del torneo" });
    expect(totals).toHaveTextContent("Cobrado 60,00 €");
    expect(totals).toHaveTextContent("Sin cobrar 30,00 €");
    expect(totals).toHaveTextContent("Total 90,00 €");
  });

  it("la búsqueda no mira tildes y encuentra por la categoría como se ve («mixta») y por su nivel («4a»)", async () => {
    state.search = "torneo=t1";
    state.registrations = [
      reg("inigo", "Íñigo Pons", { categoryId: "cat-2", category: { gender: "MX", level: "4a", price: 20 } }),
      reg("gema", "Gema Ruiz", { category: { gender: "F", level: "3a", price: 30 } }),
    ];
    const { user } = renderA(<InscripcionesPage />);
    await loaded();
    const search = screen.getByLabelText("Buscar pareja o jugador");
    const visible = () => screen.queryAllByRole("button", { name: /^Más acciones de / }).map((b) => b.getAttribute("aria-label"));

    await user.type(search, "inigo");
    await waitFor(() => expect(visible()).toEqual(["Más acciones de Íñigo Pons"]));

    await user.clear(search);
    await user.type(search, "mixta");
    await waitFor(() => expect(visible()).toEqual(["Más acciones de Íñigo Pons"]));

    await user.clear(search);
    await user.type(search, "3a");
    await waitFor(() => expect(visible()).toEqual(["Más acciones de Gema Ruiz"]));
  });

  it("«En espera» va en el orden de la cola de la categoría, con su puesto", async () => {
    state.search = "torneo=t1";
    state.registrations = [
      reg("segunda", "Segunda en la cola", { status: "WAITLIST", createdAt: "2026-12-01T10:00:00Z", waitlistedAt: "2026-12-05T10:00:00Z" }),
      reg("primera", "Primera en la cola", { status: "WAITLIST", createdAt: "2026-12-03T10:00:00Z", waitlistedAt: "2026-12-03T10:00:00Z" }),
    ];
    const { user } = renderA(<InscripcionesPage />);
    const group = await loaded();

    await user.click(within(group).getByRole("button", { name: "En espera 2" }));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /^Más acciones de / }).map((b) => b.getAttribute("aria-label"))).toEqual([
        "Más acciones de Primera en la cola",
        "Más acciones de Segunda en la cola",
      ]),
    );
  });
});

describe("Inscripciones en A: el 400 del back, tal cual y sin «Cambiar igualmente»", () => {
  const rows = () => [
    reg("carla", "Carla Gil", { partnerName: "Dora Sanz", status: "PENDING", paid: true, partnerPayment: { paid: false } }),
    reg("elena", "Elena Pons", { status: "WAITLIST" }),
  ];

  it("confirmar una que no ha pagado en un torneo que lo exige: el mensaje del back, sin preguntar si se fuerza", async () => {
    const message = "El torneo exige el pago para confirmar. Falta por pagar: Dora Sanz.";
    state.bulkStatus.mockRejectedValueOnce(new ApiError(message, 400, "PAYMENT_REQUIRED_TO_CONFIRM"));
    state.search = "torneo=t1";
    state.registrations = rows();
    const { user } = renderA(<InscripcionesPage />);
    await loaded();

    await user.click(moreOf("Carla Gil y Dora Sanz"));
    await user.click(await screen.findByRole("menuitem", { name: "Confirmar" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(state.bulkStatus).toHaveBeenCalledWith(["carla"], "CONFIRMED", undefined);
    // El aforo se puede forzar; el pago no
    expect(state.bulkStatus).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Forzar|Cambiar (el estado )?igualmente/)).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("en lote: el 400 nombra a quién falta, no se confirma ninguna y no ofrece «Cambiar igualmente»", async () => {
    const message = "El torneo exige el pago para confirmar. Falta por pagar: Dora Sanz; Elena Pons. No se ha confirmado ninguna.";
    state.bulkStatus.mockRejectedValueOnce(new ApiError(message, 400, "PAYMENT_REQUIRED_TO_CONFIRM"));
    state.search = "torneo=t1";
    state.registrations = rows();
    const { user } = renderA(<InscripcionesPage />);
    await loaded();

    await user.click(screen.getByRole("checkbox", { name: "Elegir a Carla Gil y Dora Sanz" }));
    await user.click(screen.getByRole("checkbox", { name: "Elegir a Elena Pons" }));
    expect(screen.getByText("2 parejas elegidas")).toBeInTheDocument();
    // El «Confirmar» de la barra de las elegidas (el de cada fila se llama «Confirmar la inscripción de …»)
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await user.click(await screen.findByRole("button", { name: "Cambiar el estado" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(state.bulkStatus).toHaveBeenCalledWith(["carla", "elena"], "CONFIRMED", undefined);
    expect(state.bulkStatus).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Forzar|Cambiar (el estado )?igualmente/)).not.toBeInTheDocument();
  });
});

describe("Inscripciones en A: reactivar una cancelada que no encaja por género (D2)", () => {
  it("el 400 del back sale tal cual, sin «Cambiar igualmente», y la fila sigue cancelada y sin cargar", async () => {
    // El texto real del back (categoryGenderError, por su nombre)
    const message = '"Dani Sanz" no puede jugarla: la categoría femenina es solo de jugadoras.';
    state.bulkStatus.mockRejectedValueOnce(new ApiError(message, 400, "CATEGORY_GENDER_MISMATCH"));
    state.search = "torneo=t1";
    state.registrations = [reg("elena", "Elena Pons", { partnerName: "Dani Sanz", status: "CANCELLED" })];
    const { user, invalidate } = renderA(<InscripcionesPage />);
    await loaded();
    invalidate.mockClear();

    await user.click(moreOf("Elena Pons y Dani Sanz"));
    await user.click(await screen.findByRole("menuitem", { name: "Reactivar como confirmada" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(state.bulkStatus).toHaveBeenCalledWith(["elena"], "CONFIRMED", undefined);
    // No es de aforo: no pregunta si se fuerza
    expect(screen.queryByText(/Forzar|Cambiar (el estado )?igualmente/)).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    // El back no cambió nada: la fila sigue cancelada y se puede volver a intentar
    await user.click(moreOf("Elena Pons y Dani Sanz"));
    expect(await screen.findByRole("menuitem", { name: "Reactivar como confirmada" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Reactivar en espera" })).toBeEnabled();
  });
});

describe("Inscripciones en A: por rol (contrato §E2)", () => {
  const pending = () => [reg("ana", "Ana López", { partnerName: "Bea Ruiz", status: "PENDING" })];
  const NAMES = "Ana López y Bea Ruiz";

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"])("%s inscribe, elige filas, cobra y gestiona", async (role) => {
    state.role = role;
    state.search = "torneo=t1";
    state.registrations = pending();
    const { user } = renderA(<InscripcionesPage />);
    await loaded();

    await waitFor(() => expect(screen.getByRole("button", { name: "Inscribir pareja" })).toBeEnabled());
    expect(screen.getByRole("checkbox", { name: `Elegir a ${NAMES}` })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Elegir todas" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Cobrar pareja de ${NAMES}` })).toBeEnabled();
    await user.click(moreOf(NAMES));
    for (const name of ["Confirmar", "Mover a espera", "Cambiar pareja", "Cambiar categoría", "Cancelar inscripción"]) {
      expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    }
  });

  it("«Inscribir pareja» abre la hoja del torneo elegido", async () => {
    state.search = "torneo=t1";
    state.registrations = pending();
    const { user } = renderA(<InscripcionesPage />);
    await loaded();
    await waitFor(() => expect(screen.getByRole("button", { name: "Inscribir pareja" })).toBeEnabled());

    await user.click(screen.getByRole("button", { name: "Inscribir pareja" }));

    expect(await screen.findByRole("heading", { name: "Inscribir pareja" }, WAIT)).toBeInTheDocument();
  });

  // Como la cabecera de la ficha: solo mientras el torneo admite inscripciones a mano
  it.each([
    ["DRAFT", true], ["OPEN", true], ["SCHEDULED", true],
    ["DRAW", false], ["ONGOING", false], ["FINISHED", false], ["CANCELLED", false],
  ])("un torneo en %s: «Inscribir pareja» %s", async (status, offered) => {
    state.search = "torneo=t1";
    state.tournaments = [tournamentOf("t1", "Open Valencia", { status })];
    state.registrations = pending();
    renderA(<InscripcionesPage />);
    await loaded();

    expect(!!screen.queryByRole("button", { name: "Inscribir pareja" })).toBe(offered);
    // Cobrar y gestionar las que ya hay no depende del estado del torneo
    expect(screen.getByRole("button", { name: `Cobrar pareja de ${NAMES}` })).toBeEnabled();
  });

  it("RECEPTION cobra y corrige el cobro, pero no inscribe, ni elige filas ni gestiona", async () => {
    state.role = "RECEPTION";
    state.search = "torneo=t1";
    state.registrations = pending();
    const { user } = renderA(<InscripcionesPage />);
    await loaded();

    expect(screen.queryByRole("button", { name: "Inscribir pareja" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Cobrar pareja de ${NAMES}` })).toBeEnabled();
    await user.click(moreOf(NAMES));
    expect(await screen.findByRole("menuitem", { name: "Disponibilidad" })).toBeInTheDocument();
    for (const name of ["Confirmar", "Mover a espera", "Cambiar pareja", "Cambiar categoría", "Cancelar inscripción"]) {
      expect(screen.queryByRole("menuitem", { name })).not.toBeInTheDocument();
    }
  });

  it.each(["RESULTS", "COACH"])("%s solo mira: ni inscribe, ni cobra, ni gestiona", async (role) => {
    state.role = role;
    state.search = "torneo=t1";
    // Como las manda el back a quien no ve los cobros ni el contacto de los jugadores
    state.registrations = pending().map(withoutPrivateData);
    const { user } = renderA(<InscripcionesPage />);
    await loaded();

    expect(screen.queryByRole("button", { name: "Inscribir pareja" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Cobrar|Confirmar)/ })).not.toBeInTheDocument();
    // Sin cobros que ver: ni columna ni chips ni «Sin cobrar» (ni en el filtro ni en los totales); la ficha del torneo sí
    expect(screen.queryByRole("list", { name: `Cobro de ${NAMES}` })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Cobro" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Cobros del torneo" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Sin cobrar|Cobrado/)).not.toBeInTheDocument();
    await user.click(moreOf(NAMES));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Disponibilidad"]);
    expect(screen.getAllByRole("link", { name: "Ver torneo" })[0]).toHaveAttribute("href", "/torneos/t1");
  });
});
