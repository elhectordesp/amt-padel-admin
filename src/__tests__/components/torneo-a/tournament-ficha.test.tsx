/**
 * La ficha del torneo y de la liga en A (R3 E3, contrato §E3): la cabecera y
 * sus acciones por rol, las pestañas de un torneo y de una liga, el `?tab=` de
 * la URL, el borrador sin pedir los grupos (O3) y las preguntas del back
 * («Confirma para…») en un diálogo del panel, no en el `confirm()` del navegador.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { screen, waitFor, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  search: "",
  tournament: {} as Record<string, unknown>,
  registrations: [] as unknown[],
  matches: [] as unknown[],
  groups: vi.fn(async () => [] as unknown[]),
  update: vi.fn(async () => ({})),
  remove: vi.fn(async () => ({})),
  bulkStatus: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({})),
  csv: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  usePathname: () => "/torneos/t-1",
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
vi.mock("@/lib/utils/csv", async (orig) => ({
  ...(await orig<typeof import("@/lib/utils/csv")>()),
  downloadCsv: (...args: unknown[]) => state.csv(...args),
}));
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

const PREPARATION = {
  status: "OPEN",
  registrationDeadline: null,
  percent: 33,
  steps: [
    { key: "CATEGORIES", done: true },
    { key: "REGISTRATION_OPEN", done: true },
    { key: "REGISTRATION_CLOSED", done: false },
    { key: "DRAW", done: false },
    { key: "SCHEDULE", done: false },
    { key: "PUBLISH", done: false },
  ],
  nextStep: "REGISTRATION_CLOSED",
  categories: [],
};

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    tournaments: {
      adminDetail: async () => state.tournament,
      preparation: async () => PREPARATION,
      groups: (...args: never[]) => state.groups(...(args as [])),
      update: (...args: never[]) => state.update(...(args as [])),
      delete: (...args: never[]) => state.remove(...(args as [])),
      levelBands: async () => [],
      auditLog: async () => [],
    },
    registrations: {
      list: async () => state.registrations,
      bulkStatus: (...args: never[]) => state.bulkStatus(...args),
    },
    matches: { list: async () => state.matches },
    tournamentCourts: { list: async () => [] },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { TournamentFicha } from "@/components/admin/torneo-a/tournament-ficha";
import { ApiError } from "@/lib/api";
import { DEFAULT_SCORING_FORMAT } from "@/lib/scoring-format";
import { registrationFor } from "../../golden/registration-money-rows";
import { renderA } from "../inscripciones-a/render-a";

function tournamentOf(kind: "TOURNAMENT" | "LEAGUE", status = "OPEN") {
  return {
    id: "t-1",
    name: kind === "LEAGUE" ? "Liga de invierno" : "Open Castellón",
    kind,
    club: { id: "club-1", name: "Club Castellón", city: "Castellón" },
    startDate: "2026-12-20T00:00:00.000Z",
    endDate: "2026-12-22T00:00:00.000Z",
    timezone: "Europe/Madrid",
    status,
    tier: null,
    categories: [
      {
        id: "c-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 1, confirmedCount: 1, waitlistCount: 0,
        currentPhase: "REGISTRATION", scoringFormat: DEFAULT_SCORING_FORMAT,
      },
    ],
    schedule: [],
    courts: [],
  };
}

async function show(kind: "TOURNAMENT" | "LEAGUE" = "TOURNAMENT", status = "OPEN") {
  state.tournament = tournamentOf(kind, status);
  const view = renderA(<TournamentFicha id="t-1" />);
  await screen.findByRole("heading", { name: state.tournament.name as string }, WAIT);
  return view;
}

/** «⋯ Más acciones»: la cabecera lo pinta una vez para el PC y otra para el móvil (la primera es la del PC). */
const moreActions = () => screen.getAllByRole("button", { name: "Más acciones" })[0];

const tabNames = () =>
  within(screen.getByRole("tablist")).getAllByRole("tab").map((t) => (t.textContent ?? "").replace(/\s*·?\s*\d+$/, "").trim());

beforeEach(() => {
  state.role = "OWNER";
  state.search = "";
  state.registrations = [registrationFor({ status: "PENDING", paid: "none" })];
  state.matches = [];
  state.groups.mockClear();
  state.update.mockReset().mockResolvedValue({});
  state.remove.mockReset().mockResolvedValue({});
  state.bulkStatus.mockReset().mockResolvedValue({});
  state.csv.mockReset();
  state.push.mockClear();
  state.replace.mockClear();
});

describe("Cabecera de la ficha", () => {
  it("lleva el nombre, el estado, las fechas y el club", async () => {
    await show();
    expect(screen.getByRole("heading", { name: "Open Castellón" })).toBeInTheDocument();
    expect(screen.getByText("Abierto")).toBeInTheDocument();
    expect(screen.getByText(/Club Castellón/)).toBeInTheDocument();
  });

  it.each([
    { role: "OWNER", enroll: true, edit: true },
    { role: "MANAGER", enroll: true, edit: true },
    { role: "TOURNAMENTS", enroll: true, edit: true },
    { role: "RESULTS", enroll: false, edit: false },
    { role: "RECEPTION", enroll: false, edit: false },
    { role: "COACH", enroll: false, edit: false },
  ])("$role: inscribir pareja $enroll, editar $edit", async ({ role, enroll, edit }) => {
    state.role = role;
    await show();
    expect(!!screen.queryByRole("button", { name: "Inscribir pareja" })).toBe(enroll);
    expect(!!screen.queryByRole("link", { name: "Editar torneo" })).toBe(edit);
  });

  it("con el torneo en curso ya no ofrece inscribir pareja", async () => {
    await show("TOURNAMENT", "ONGOING");
    expect(screen.queryByRole("button", { name: "Inscribir pareja" })).not.toBeInTheDocument();
  });

  it("el menú «⋯» ofrece cancelar y eliminar solo a quien cambia el torneo", async () => {
    const { user, unmount } = await show();
    await user.click(moreActions());
    expect(screen.getByRole("menuitem", { name: "Cancelar torneo" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Eliminar torneo" })).toBeInTheDocument();
    unmount();

    state.role = "RESULTS";
    const second = await show();
    await second.user.click(moreActions());
    expect(screen.getByRole("menuitem", { name: "Compartir visor público" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Cancelar torneo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Eliminar torneo" })).not.toBeInTheDocument();
  });

  it("un borrador no se puede compartir y lo dice", async () => {
    const { user } = await show("TOURNAMENT", "DRAFT");
    expect(screen.getByText(/Publica el torneo para compartirlo/)).toBeInTheDocument();
    await user.click(moreActions());
    expect(screen.getByRole("menuitem", { name: "Compartir visor público" })).toHaveAttribute("aria-disabled", "true");
  });
});

describe("Pestañas de la ficha", () => {
  it.each([
    { kind: "TOURNAMENT" as const, tabs: ["Resumen", "Cuadro", "Inscripciones", "Horarios", "Más"] },
    {
      kind: "LEAGUE" as const,
      tabs: ["Resumen", "Grupos", "Jornadas", "Calendario", "Clasificación", "Inscripciones", "Disponibilidad", "Más"],
    },
  ])("$kind: $tabs", async ({ kind, tabs }) => {
    await show(kind);
    expect(tabNames()).toEqual(tabs);
  });

  it("Inscripciones lleva el número de parejas que cuentan", async () => {
    await show();
    expect(screen.getByRole("tab", { name: /^Inscripciones.*1$/ })).toBeInTheDocument();
  });

  it("abre en Resumen, con la lista de preparación", async () => {
    await show();
    expect(await screen.findByRole("heading", { name: "Preparación del torneo" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Resumen/ })).toHaveAttribute("aria-selected", "true");
  });

  it("?tab=inscripciones abre esa pestaña, con la lista de parejas", async () => {
    state.search = "tab=inscripciones";
    await show();
    expect(screen.getByRole("tab", { name: /^Inscripciones/ })).toHaveAttribute("aria-selected", "true");
    expect((await screen.findAllByText(/Ana López/, {}, WAIT)).length).toBeGreaterThan(0);
  });

  it("un ?tab= de liga en un torneo cae a Resumen", async () => {
    state.search = "tab=jornadas";
    await show("TOURNAMENT");
    expect(screen.getByRole("tab", { name: /^Resumen/ })).toHaveAttribute("aria-selected", "true");
  });

  it("al cambiar de pestaña se escribe en la URL sin navegar", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    const { user } = await show();
    await user.click(screen.getByRole("tab", { name: /^Cuadro/ }));
    expect(replaceState).toHaveBeenCalledWith(null, "", expect.stringContaining("?tab=cuadro"));
    expect(state.push).not.toHaveBeenCalled();
    replaceState.mockRestore();
  });
});

describe("La fase de la categoría, por su nombre", () => {
  it("«Inscripciones» en Resumen y en la cabecera del Cuadro, nunca «REGISTRATION»", async () => {
    const { user } = await show();

    const categories = within(await screen.findByRole("table", { name: "Categorías" }, WAIT));
    expect(categories.getByText("Inscripciones")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Cuadro/ }));
    const draw = within(await screen.findByRole("tabpanel", { name: /^Cuadro/ }, WAIT));
    expect(await draw.findByText("Inscripciones", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("REGISTRATION")).not.toBeInTheDocument();
  });
});

describe("O3: un borrador no pide los grupos", () => {
  it("con el torneo en borrador no se llama a los grupos de ninguna categoría", async () => {
    await show("TOURNAMENT", "DRAFT");
    await screen.findByRole("heading", { name: "Preparación del torneo" }, WAIT);
    expect(state.groups).not.toHaveBeenCalled();
  });

  it("con el torneo abierto sí se piden, de cada categoría", async () => {
    await show("TOURNAMENT", "OPEN");
    await waitFor(() => expect(state.groups).toHaveBeenCalledWith("t-1", "c-1"), WAIT);
  });
});

describe("«Confirma para…» en un diálogo del panel", () => {
  it("eliminar: si el back pide confirmar, se pregunta y se repite forzado", async () => {
    const confirm = vi.spyOn(window, "confirm");
    state.remove.mockRejectedValueOnce(new Error("Confirma para eliminar un torneo con inscripciones."));
    const { user } = await show();

    await user.click(moreActions());
    await user.click(screen.getByRole("menuitem", { name: "Eliminar torneo" }));
    await user.click(await screen.findByRole("button", { name: "Eliminar" }));

    const force = await screen.findByRole("alertdialog", { name: "¿Eliminar torneo igualmente?" }, WAIT);
    expect(within(force).getByText(/Confirma para eliminar un torneo con inscripciones/)).toBeInTheDocument();
    await user.click(within(force).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(state.remove).toHaveBeenLastCalledWith("t-1", true), WAIT);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("cancelar el torneo: pregunta, manda el estado y, si el back pide confirmar, lo repite forzado", async () => {
    state.update.mockRejectedValueOnce(new Error("Confirma para cancelar un torneo con parejas inscritas."));
    const { user } = await show();

    await user.click(moreActions());
    await user.click(screen.getByRole("menuitem", { name: "Cancelar torneo" }));
    const ask = await screen.findByRole("alertdialog", { name: "Cancelar torneo" }, WAIT);
    await user.click(within(ask).getByRole("button", { name: "Cancelar torneo" }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith("t-1", { status: "CANCELLED" }), WAIT);

    const force = await screen.findByRole("alertdialog", { name: "¿Cancelar torneo igualmente?" }, WAIT);
    await user.click(within(force).getByRole("button", { name: "Cancelar igualmente" }));
    await waitFor(() => expect(state.update).toHaveBeenLastCalledWith("t-1", { status: "CANCELLED", force: true }), WAIT);
  });
});

describe("Pestaña Inscripciones: textos de A", () => {
  it("categoría llena: el aviso ofrece «Cambiar igualmente», no «Forzar», y repite el cambio con la bandera", async () => {
    state.search = "tab=inscripciones";
    const reg = registrationFor({ status: "PENDING", paid: "both" });
    state.registrations = [reg];
    state.bulkStatus
      .mockRejectedValueOnce(new ApiError("La categoría está llena: no queda plaza.", 409, "CATEGORY_FULL"))
      .mockResolvedValueOnce({ count: 1 });
    const { user } = await show();

    await user.click(await screen.findByRole("button", { name: /^Confirmar la inscripción de/ }, WAIT));
    const ask = await screen.findByRole("alertdialog", { name: "La categoría está llena" }, WAIT);
    expect(within(ask).getByText("La categoría está llena: no queda plaza.")).toBeInTheDocument();
    expect(within(ask).queryByRole("button", { name: /forzar/i })).not.toBeInTheDocument();

    await user.click(within(ask).getByRole("button", { name: "Cambiar igualmente" }));
    await waitFor(() => expect(state.bulkStatus).toHaveBeenLastCalledWith([reg.id], "CONFIRMED", true), WAIT);
  });

  it("el CSV dice el estado como la tabla («Por confirmar»), no como la pantalla vieja («Pendiente»)", async () => {
    state.search = "tab=inscripciones";
    state.registrations = [
      registrationFor({ status: "PENDING", paid: "none" }),
      { ...registrationFor({ status: "CONFIRMED", paid: "both" }), id: "reg-2", userId: "u-2", user: { name: "Carla Pons", email: "c@x.es" }, partner: null, partnerId: null },
      { ...registrationFor({ status: "CANCELLED", paid: "none" }), id: "reg-3", userId: "u-3", user: { name: "Dani Vera", email: "d@x.es" }, partner: null, partnerId: null },
    ];
    const { user } = await show();

    await user.click(await screen.findByRole("button", { name: "Exportar CSV" }, WAIT));
    expect(state.csv).toHaveBeenCalledTimes(1);
    const rows = state.csv.mock.calls[0][1] as Array<Record<string, string>>;
    expect(Object.fromEntries(rows.map((r) => [r.Jugador1, r.Estado]))).toEqual({
      "Ana López": "Por confirmar",
      "Carla Pons": "Confirmada",
      "Dani Vera": "Cancelada",
    });
  });

  describe("el email de los jugadores en el CSV", () => {
    const exportedRows = async () => {
      state.search = "tab=inscripciones";
      state.registrations = [registrationFor({ status: "CONFIRMED", paid: "none" })];
      const { user } = await show();
      await user.click(await screen.findByRole("button", { name: "Exportar CSV" }, WAIT));
      expect(state.csv).toHaveBeenCalledTimes(1);
      return state.csv.mock.calls[0][1] as Array<Record<string, string>>;
    };

    it("sale para quien ve clientes", async () => {
      state.role = "TOURNAMENTS";
      const [row] = await exportedRows();
      expect(row).toMatchObject({ "Email J1": "ana@x.es", "Email J2": "bea@x.es" });
    });

    it("no sale para quien no los ve, y el resto de columnas se queda igual", async () => {
      state.role = "RESULTS";
      const [row] = await exportedRows();
      expect(Object.keys(row)).not.toContain("Email J1");
      expect(Object.keys(row)).not.toContain("Email J2");
      expect(Object.keys(row).slice(0, 7)).toEqual(["Jugador1", "Nivel J1", "SPA J1", "Jugador2", "Nivel J2", "SPA J2", "Categoría"]);
      expect(row).toMatchObject({ Jugador1: "Ana López", Jugador2: "Bea Ruiz", Estado: "Confirmada" });
    });
  });
});

describe("Pestaña Inscripciones: cancelar en bloque", () => {
  /** Una pareja distinta de la de los dorados (otros jugadores y otro id), para elegir varias a la vez. */
  const pairOf = (n: string, names: [string, string], status: "CONFIRMED" | "CANCELLED", paid: "none" | "titular" | "both") => ({
    ...registrationFor({ status, paid }),
    id: `reg-${n}`, userId: `u-${n}1`, partnerId: `u-${n}2`,
    user: { name: names[0], email: `${n}1@x.es` }, partner: { name: names[1], email: `${n}2@x.es` },
  });

  it("enseña el dinero a devolver de cada jugador cobrado de las parejas elegidas, como la cancelación de una sola", async () => {
    state.search = "tab=inscripciones";
    state.registrations = [
      pairOf("a", ["Ana López", "Bea Ruiz"], "CONFIRMED", "both"),
      pairOf("b", ["Carla Pons", "Dani Vera"], "CONFIRMED", "titular"),
      pairOf("c", ["Elena Gil", "Fran Mora"], "CONFIRMED", "none"),
      // Ya cancelada: su cobro no es de esta cancelación
      pairOf("d", ["Gema Sanz", "Hugo Rey"], "CANCELLED", "both"),
    ];
    const { user } = await show();

    for (const names of ["Ana López y Bea Ruiz", "Carla Pons y Dani Vera", "Elena Gil y Fran Mora", "Gema Sanz y Hugo Rey"]) {
      await user.click(await screen.findByRole("checkbox", { name: `Elegir a ${names}` }, WAIT));
    }
    await user.click(screen.getByRole("button", { name: "Cancelar inscripciones" }));

    const ask = await screen.findByRole("alertdialog", { name: "Cancelar 4 inscripciones" }, WAIT);
    expect(within(ask).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Había cobrado 15,00 € a Ana López: devuélveselo.",
      "Había cobrado 15,00 € a Bea Ruiz: devuélveselo.",
      "Había cobrado 15,00 € a Carla Pons: devuélveselo.",
      "El cobro no se devuelve solo: queda anotado en la inscripción cancelada.",
    ]);
    expect(within(ask).getByRole("checkbox", { name: "Avisar a los jugadores" })).toBeChecked();

    await user.click(within(ask).getByRole("button", { name: "Cancelar inscripciones" }));
    await waitFor(() => expect(state.bulkStatus).toHaveBeenCalledWith(["reg-a", "reg-b", "reg-c", "reg-d"], "CANCELLED", undefined, true), WAIT);
  });

  it("sin ninguna pareja cobrada no habla de devolver nada", async () => {
    state.search = "tab=inscripciones";
    state.registrations = [pairOf("c", ["Elena Gil", "Fran Mora"], "CONFIRMED", "none")];
    const { user } = await show();

    await user.click(await screen.findByRole("checkbox", { name: "Elegir a Elena Gil y Fran Mora" }, WAIT));
    await user.click(screen.getByRole("button", { name: "Cancelar inscripciones" }));

    const ask = await screen.findByRole("alertdialog", { name: "Cancelar 1 inscripción" }, WAIT);
    expect(within(ask).queryByRole("listitem")).not.toBeInTheDocument();
    expect(ask).not.toHaveTextContent(/devuélveselo/);
  });
});

describe("Sin window.confirm en el código de A", () => {
  /** Los ficheros `.ts` y `.tsx` de las carpetas de la ficha en A. */
  function sourcesIn(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return sourcesIn(full);
      return /\.tsx?$/.test(name) ? [full] : [];
    });
  }

  /** El fichero al que apunta un import local (`@/…` o relativo); los paquetes, no. */
  function resolveImport(from: string, spec: string): string | null {
    const base = spec.startsWith("@/") ? path.join(process.cwd(), spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
    if (!base) return null;
    return [`${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")].find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
  }

  /** Sin los comentarios: dicen «el `confirm()` del navegador» para explicar qué sustituyen. */
  const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const usesBrowserConfirm = (f: string) => /window\.confirm|(^|[^.\w])confirm\(/.test(code(f));

  it("ni la ficha ni sus piezas ni sus rutas llaman a confirm()", () => {
    const roots = ["components/admin/torneo-a", "app/(a)/ui-a/torneos", "app/(a)/ui-a/ligas"].map((p) => path.join(process.cwd(), p));
    const files = roots.flatMap(sourcesIn);
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter(usesBrowserConfirm)).toEqual([]);
  });

  it("tampoco lo que esas piezas importan: los diálogos y hooks compartidos con las pantallas de hoy que la ficha monta", () => {
    const roots = ["components/admin/torneo-a", "components/admin/inscripciones-a", "components/admin/rueda-a", "app/(a)/ui-a"].map((p) => path.join(process.cwd(), p));
    const reached = new Set(roots.flatMap(sourcesIn));
    const queue = [...reached];
    for (let file = queue.pop(); file; file = queue.pop()) {
      for (const [, spec] of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
        const next = resolveImport(file, spec);
        if (next && !reached.has(next)) {
          reached.add(next);
          queue.push(next);
        }
      }
    }
    // Se llega a bastante más que las carpetas de A: los diálogos compartidos están dentro
    expect(reached.has(path.join(process.cwd(), "components/admin/match-edit-pairs-dialog.tsx"))).toBe(true);
    // `use-tournament-lifecycle` conserva el `confirm()` solo para quien no pasa `onNeedsForce` (la pantalla de hoy);
    // la ficha de A lo pasa siempre («eliminar: si el back pide confirmar…», arriba)
    const allowed = [path.join(process.cwd(), "lib/use-tournament-lifecycle.ts")];
    expect([...reached].filter((f) => !allowed.includes(f) && usesBrowserConfirm(f)).map((f) => path.relative(process.cwd(), f))).toEqual([]);
  });
});
