/**
 * Las listas de torneos, ligas y ruedas en A (R3 E4): los casos de
 * `ligas-page`, `ruedas-page` y de la lista de `torneos-roles-paginas` llevados
 * a la versión A, más lo nuevo. La misma pantalla para los tres tipos
 * (`it.each`):
 * - cada pantalla pide lo suyo (el back, sin tipo, solo devuelve torneos) y sus
 *   enlaces cuelgan de su raíz; el alta de una rueda es «nueva»;
 * - la rueda cuenta jugadores, sin columna de categorías ni nivel del circuito,
 *   y sus estados van en femenino;
 * - buscar por nombre, sede o ciudad, sin tildes, y filtrar por estado;
 * - por rol: leer (Recepción, Resultados) no crea, ni edita ni duplica;
 *   OWNER, MANAGER y TOURNAMENTS sí, con «⋯» siempre a la vista;
 * - «Eliminados» solo para AMT y solo en torneos.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/lib/use-me";
import type { TournamentKind } from "@/types";

vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ui-a/torneos",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const useRoleMock = vi.fn();
vi.mock("@/lib/use-role", async () => {
  const actual = await vi.importActual<typeof import("@/lib/use-role")>("@/lib/use-role");
  return { ...actual, useRole: (...args: unknown[]) => useRoleMock(...args) };
});

const admin = vi.hoisted(() => ({
  tournaments: {
    list: vi.fn(),
    listLeagues: vi.fn(),
    listRuedas: vi.fn(),
    duplicate: vi.fn(),
    deleted: vi.fn(),
    restore: vi.fn(),
  },
  courts: { list: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));

import { toast } from "@/lib/toast";
import TorneosAPage from "../../../../app/(a)/ui-a/torneos/page";
import LigasAPage from "../../../../app/(a)/ui-a/ligas/page";
import RuedasAPage from "../../../../app/(a)/ui-a/ruedas/page";

const base = {
  tier: "BRONZE",
  status: "DRAFT",
  club: { id: "c1", name: "Club Madrid", city: "Madrid" },
  timezone: "Europe/Madrid",
  startDate: "2099-12-01T00:00:00.000Z",
  endDate: "2100-03-01T00:00:00.000Z",
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 6, confirmedCount: 6, waitlistCount: 0 }],
};

const OPEN = { ...base, id: "t1", name: "Open de primavera", kind: "TOURNAMENT", spaTier: "gold" };
const CERRADO = {
  ...base,
  id: "t2",
  name: "Torneo Málaga",
  kind: "TOURNAMENT",
  status: "OPEN",
  club: { id: "c2", name: "Club Costa", city: "Málaga" },
  categories: [],
};
const LIGA = { ...base, id: "l1", name: "Liga de invierno", kind: "LEAGUE" };
// 18:00 a 20:00 en Madrid (invierno)
const RUEDA = {
  ...base,
  id: "r1",
  name: "Pozo de los viernes",
  kind: "RUEDA",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
};

const KINDS = [
  {
    kind: "TOURNAMENT" as TournamentKind,
    Page: TorneosAPage,
    list: () => admin.tournaments.list,
    title: "Torneos",
    row: OPEN,
    create: "Nuevo torneo",
    createHref: "/torneos/nuevo",
    editHref: "/torneos/t1/editar" as string | null,
    fichaHref: "/torneos/t1",
    word: "torneo",
  },
  {
    kind: "LEAGUE" as TournamentKind,
    Page: LigasAPage,
    list: () => admin.tournaments.listLeagues,
    title: "Ligas",
    row: LIGA,
    create: "Nueva liga",
    createHref: "/ligas/nuevo",
    editHref: "/ligas/l1/editar",
    fichaHref: "/ligas/l1",
    word: "liga",
  },
  {
    kind: "RUEDA" as TournamentKind,
    Page: RuedasAPage,
    list: () => admin.tournaments.listRuedas,
    title: "Ruedas",
    row: RUEDA,
    create: "Nueva rueda",
    createHref: "/ruedas/nueva",
    // Una rueda se edita en su ficha: no hay /ruedas/:id/editar
    editHref: null,
    fichaHref: "/ruedas/r1",
    word: "rueda",
  },
];

/** El equipo de un club con ese rol (lo que manda /auth/me). */
const staff = (role: string) => ({
  id: "staff",
  name: "Equipo",
  activeClubId: "club-1",
  clubs: [{ clubId: "club-1", clubName: "Club Centro", roles: [role] }],
});

/** El ancho de la pantalla para `useMediaQuery` (jsdom no trae matchMedia): el PC. */
function stubDesktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderPage(Page: () => React.ReactElement, { role = "admin", staffRole }: { role?: "admin" | "club"; staffRole?: string } = {}) {
  useRoleMock.mockReturnValue({ role, clubId: role === "club" ? "club-1" : null });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (staffRole) qc.setQueryData(ME_QUERY_KEY, staff(staffRole));
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <Page />
      </div>
    </QueryClientProvider>,
  );
  return { user, qc };
}

/** Los nombres de las filas de la tabla. */
const rowNames = (title: string) =>
  within(screen.getByRole("table", { name: title }))
    .getAllByRole("rowheader")
    .map((cell) => cell.querySelector("a")?.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  stubDesktop();
  admin.tournaments.list.mockResolvedValue([OPEN]);
  admin.tournaments.listLeagues.mockResolvedValue([LIGA]);
  admin.tournaments.listRuedas.mockResolvedValue([RUEDA]);
  admin.tournaments.deleted.mockResolvedValue([]);
  admin.tournaments.duplicate.mockResolvedValue({ id: "copia", kind: "TOURNAMENT" });
  admin.courts.list.mockResolvedValue([]);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each(KINDS)("Lista de $title (A)", ({ kind, Page, list, title, row, create, createHref, editHref, fichaHref, word }) => {
  it("pide solo lo suyo, con su título, su botón de crear y el nombre enlazado a su ficha", async () => {
    renderPage(Page);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    await screen.findByRole("table", { name: title });
    expect(list()).toHaveBeenCalledTimes(1);
    for (const other of KINDS.filter((k) => k.kind !== kind)) expect(other.list()).not.toHaveBeenCalled();

    expect(rowNames(title)).toEqual([row.name]);
    expect(screen.getByRole("link", { name: row.name })).toHaveAttribute("href", fichaHref);
    // El alta de una rueda es femenina: /ruedas/nueva, no /ruedas/nuevo
    expect(screen.getByRole("link", { name: create })).toHaveAttribute("href", createHref);
  });

  it("se busca por nombre, sede y ciudad, sin tildes", async () => {
    list().mockResolvedValue([row, { ...row, id: "otra", name: "Otra cosa", club: { id: "c9", name: "Club Costa", city: "Málaga" } }]);
    const { user } = renderPage(Page);
    await screen.findByRole("table", { name: title });
    expect(rowNames(title)).toEqual([row.name, "Otra cosa"]);

    const search = screen.getByRole("searchbox", { name: `Buscar ${word} o sede` });
    await user.type(search, "malaga");
    expect(rowNames(title)).toEqual(["Otra cosa"]);
    await user.clear(search);
    await user.type(search, "Club Madrid");
    expect(rowNames(title)).toEqual([row.name]);
  });

  it("sin coincidencias lo dice y «Quitar filtros» lo devuelve todo", async () => {
    const { user } = renderPage(Page);
    await screen.findByRole("table", { name: title });
    await user.type(screen.getByRole("searchbox", { name: `Buscar ${word} o sede` }), "zzz");

    expect(await screen.findByText(new RegExp(`No se encontraron ${title.toLowerCase()}`))).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: title })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(rowNames(title)).toEqual([row.name]);
  });

  it("sin ninguno todavía: lo dice, con su botón de crear", async () => {
    list().mockResolvedValue([]);
    renderPage(Page);
    expect(await screen.findByText(`Todavía no hay ${title.toLowerCase()}`)).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: create });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([createHref, createHref]);
  });

  it("si no carga, lo dice y se puede reintentar", async () => {
    list().mockRejectedValueOnce(new Error("sin red"));
    const { user } = renderPage(Page);
    expect(await screen.findByText(new RegExp(`No se pudieron cargar (los|las) ${title.toLowerCase()}`))).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("table", { name: title })).toBeInTheDocument();
    expect(list()).toHaveBeenCalledTimes(2);
  });

  it.each(["RECEPTION", "RESULTS"])(
    "%s (solo lee): ve la lista y entra a la ficha, sin crear, sin «⋯» y sin columna de acciones",
    async (staffRole) => {
      renderPage(Page, { role: "club", staffRole });
      expect(await screen.findByRole("link", { name: row.name })).toHaveAttribute("href", fichaHref);
      expect(screen.queryByRole("link", { name: create })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    },
  );

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"])(
    "%s: crea, y «⋯» (siempre a la vista) tiene Editar (la rueda, solo Duplicar) y Duplicar",
    async (staffRole) => {
      const { user } = renderPage(Page, { role: "club", staffRole });
      expect(await screen.findByRole("link", { name: create })).toHaveAttribute("href", createHref);
      const more = await screen.findByRole("button", { name: `Más acciones de ${row.name}` });
      expect(more.closest("[class*='group-hover']")).toBeNull();
      await user.click(more);
      const items = await screen.findAllByRole("menuitem");
      if (editHref) {
        expect(items.map((i) => i.textContent)).toEqual(["Editar", "Duplicar"]);
        expect(screen.getByRole("menuitem", { name: "Editar" })).toHaveAttribute("href", editHref);
      } else {
        expect(items.map((i) => i.textContent)).toEqual(["Duplicar"]);
      }
    },
  );

  it(`Duplicar abre el diálogo de ${word}, con el nombre de la copia`, async () => {
    const { user } = renderPage(Page, { role: "club", staffRole: "OWNER" });
    await user.click(await screen.findByRole("button", { name: `Más acciones de ${row.name}` }));
    await user.click(await screen.findByRole("menuitem", { name: "Duplicar" }));

    expect(await screen.findByRole("heading", { name: `Duplicar ${kind === "TOURNAMENT" ? "el" : "la"} ${word}` })).toBeInTheDocument();
    expect(screen.getByLabelText(new RegExp(`^Nombre de(l nuevo| la nueva) ${word}$`))).toHaveValue(`${row.name} (Copia)`);
  });
});

describe("Lista de torneos — lo suyo", () => {
  it("el nivel del circuito, las categorías y las plazas por parejas", async () => {
    renderPage(TorneosAPage);
    await screen.findByRole("table", { name: "Torneos" });
    expect(screen.getByRole("columnheader", { name: "Categorías" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Inscritos" })).toBeInTheDocument();
    expect(screen.getByText("Club Madrid · Nivel Gold")).toBeInTheDocument();
    expect(screen.getByText("6/16 parejas")).toBeInTheDocument();
    expect(screen.getByText("Borrador")).toBeInTheDocument();
  });

  it("el filtro de estado cuenta cada uno, deja solo los de ese estado y vuelve a pedir nada", async () => {
    admin.tournaments.list.mockResolvedValue([OPEN, CERRADO]);
    const { user } = renderPage(TorneosAPage);
    await screen.findByRole("table", { name: "Torneos" });
    const filter = screen.getByRole("combobox", { name: "Filtrar torneos por estado" });
    expect(within(filter).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Todos (2)",
      "Borrador (1)",
      "Abiertos (1)",
      "Sorteo (0)",
      "Programado (0)",
      "En curso (0)",
      "Finalizados (0)",
      "Cancelados (0)",
    ]);

    await user.selectOptions(filter, "OPEN");
    expect(rowNames("Torneos")).toEqual(["Torneo Málaga"]);
    await user.selectOptions(filter, "all");
    expect(rowNames("Torneos")).toEqual(["Open de primavera", "Torneo Málaga"]);
    expect(admin.tournaments.list).toHaveBeenCalledTimes(1);
  });

  it("un torneo sin categorías no cuenta plazas", async () => {
    admin.tournaments.list.mockResolvedValue([CERRADO]);
    renderPage(TorneosAPage);
    await screen.findByRole("table", { name: "Torneos" });
    expect(screen.getByText("0 parejas")).toBeInTheDocument();
  });
});

describe("Lista de ligas — lo suyo", () => {
  it("los estados de siempre, y sin «Eliminados»", async () => {
    renderPage(LigasAPage);
    await screen.findByRole("table", { name: "Ligas" });
    const filter = screen.getByRole("combobox", { name: "Filtrar ligas por estado" });
    expect(within(filter).getByRole("option", { name: "Sorteo (0)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminados" })).not.toBeInTheDocument();
  });
});

describe("Lista de ruedas — lo suyo", () => {
  it("un solo día, sin columna de categorías ni nivel del circuito, y las plazas son jugadores", async () => {
    renderPage(RuedasAPage);
    await screen.findByRole("table", { name: "Ruedas" });
    expect(screen.getByText("4 dic 2026")).toBeInTheDocument();
    expect(screen.queryByText(/4 dic – 4 dic/)).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Categorías" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Inscritos" })).toBeInTheDocument();
    expect(screen.getByText("6/16 jugadores")).toBeInTheDocument();
    expect(screen.queryByText(/parejas/)).not.toBeInTheDocument();
    // Una rueda no puntúa en el circuito: no enseña su nivel
    expect(screen.queryByText(/Nivel/)).not.toBeInTheDocument();
    expect(screen.getByText("Club Madrid")).toBeInTheDocument();
  });

  it("sus estados van en femenino: sin «Sorteo», con Empezadas y Terminadas, y la etiqueta de cada fila", async () => {
    admin.tournaments.listRuedas.mockResolvedValue([{ ...RUEDA, status: "SCHEDULED" }]);
    const { user } = renderPage(RuedasAPage);
    await screen.findByRole("table", { name: "Ruedas" });
    const filter = screen.getByRole("combobox", { name: "Filtrar ruedas por estado" });
    expect(within(filter).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Todas (1)",
      "Borrador (0)",
      "Abiertas (0)",
      "Empezadas (1)",
      "En juego (0)",
      "Terminadas (0)",
      "Canceladas (0)",
    ]);
    expect(screen.getByText("Empezada", { selector: "[data-slot='status-chip'] *" })).toBeInTheDocument();
    expect(screen.queryByText(/Programado|En curso|Finalizad/)).not.toBeInTheDocument();

    await user.selectOptions(filter, "FINISHED");
    expect(screen.queryByRole("table", { name: "Ruedas" })).not.toBeInTheDocument();
  });

  it("duplicar una rueda pide el día y conserva la hora de inicio y de fin", async () => {
    admin.tournaments.duplicate.mockResolvedValue({ id: "r2", kind: "RUEDA" });
    const { user } = renderPage(RuedasAPage);
    await user.click(await screen.findByRole("button", { name: "Más acciones de Pozo de los viernes" }));
    await user.click(await screen.findByRole("menuitem", { name: "Duplicar" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Día de la nueva rueda")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Fecha de fin (opcional)")).not.toBeInTheDocument();
    const day = within(dialog).getByLabelText("Día de la nueva rueda");
    await user.type(day, "2026-12-11");
    await user.click(within(dialog).getByRole("button", { name: "Duplicar" }));

    await waitFor(() =>
      expect(admin.tournaments.duplicate).toHaveBeenCalledWith("r1", {
        name: "Pozo de los viernes (Copia)",
        startDate: "2026-12-11T17:00:00.000Z",
        endDate: "2026-12-11T19:00:00.000Z",
      }),
    );
  });
});

describe("Eliminados (solo AMT, solo torneos)", () => {
  const BORRADO = {
    id: "t9",
    name: "Torneo de prueba",
    kind: "TOURNAMENT",
    status: "DRAFT",
    club: { id: "c1", name: "Club Madrid" },
    startDate: "2099-12-01T00:00:00.000Z",
    endDate: "2099-12-03T00:00:00.000Z",
    timezone: "Europe/Madrid",
    deletedAt: "2026-12-10T10:30:00.000Z",
  };

  it("AMT lo abre, ve los eliminados y restaura uno", async () => {
    admin.tournaments.deleted.mockResolvedValue([BORRADO]);
    admin.tournaments.restore.mockResolvedValue({ genderConflicts: [] });
    const { user } = renderPage(TorneosAPage);
    await screen.findByRole("table", { name: "Torneos" });
    // Cerrado: no pide nada hasta abrirlo
    expect(admin.tournaments.deleted).not.toHaveBeenCalled();
    const toggle = screen.getByRole("button", { name: "Eliminados" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const table = await screen.findByRole("table", { name: "Torneos eliminados" });
    expect(within(table).getByText("Torneo de prueba")).toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "Restaurar Torneo de prueba" }));
    await waitFor(() => expect(admin.tournaments.restore).toHaveBeenCalledWith("t9"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Torneo restaurado"));
  });

  it("sin eliminados, lo dice", async () => {
    const { user } = renderPage(TorneosAPage);
    await screen.findByRole("table", { name: "Torneos" });
    await user.click(screen.getByRole("button", { name: "Eliminados" }));
    expect(await screen.findByText("No hay torneos eliminados")).toBeInTheDocument();
  });

  it("un club no lo ve, aunque escriba torneos", async () => {
    renderPage(TorneosAPage, { role: "club", staffRole: "OWNER" });
    await screen.findByRole("table", { name: "Torneos" });
    expect(screen.queryByRole("button", { name: "Eliminados" })).not.toBeInTheDocument();
  });
});
