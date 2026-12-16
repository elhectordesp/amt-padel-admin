/**
 * Patrocinadores en el diseño nuevo (R3 E4): los casos de
 * `patrocinadores-page.test.tsx` llevados a la versión A, más lo nuevo:
 * - el club ve «Mis patrocinadores» y solo Todos · Por torneo; AMT, las cuatro,
 *   cada una con su número;
 * - solo http(s) es un enlace;
 * - sin escritura (Recepción y Resultados) no hay «Nuevo patrocinador», ni asa,
 *   ni «⋯», ni forma de activar o desactivar;
 * - «⋯» siempre a la vista, con Editar, Desactivar y Eliminar; eliminar pasa
 *   por ConfirmModal, nunca por window.confirm;
 * - reordenar con el teclado (Espacio, flechas, Espacio) manda el orden nuevo,
 *   lo dice en castellano y, si el back falla, vuelve al de antes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/lib/use-me";
import type { Sponsor } from "@/types";

vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ui-a/patrocinadores",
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
  sponsors: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), reorder: vi.fn() },
  tournaments: { list: vi.fn() },
  clubs: { findOne: vi.fn() },
  upload: { sponsorImage: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));

import { toast } from "@/lib/toast";
import PatrocinadoresAPage from "../../../../app/(a)/ui-a/patrocinadores/page";

const sponsor = (id: string, patch: Partial<Sponsor> = {}): Sponsor => ({
  id,
  name: `Patrocinador ${id}`,
  scope: "CIRCUIT",
  displayOrder: 0,
  active: true,
  clickCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  ...patch,
});

const RAQUETAS = sponsor("s1", { name: "Raquetas García", scope: "TOURNAMENT", clickCount: 3, tournament: { id: "t1", name: "Open de Primavera" } });
const BEBIDAS = sponsor("s2", { name: "Bebidas Sol", scope: "TOURNAMENT", displayOrder: 1 });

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

function renderPage({ role = "admin", staffRole }: { role?: "admin" | "club"; staffRole?: string } = {}) {
  useRoleMock.mockReturnValue({ role, clubId: role === "club" ? "club-1" : null });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (staffRole) qc.setQueryData(ME_QUERY_KEY, staff(staffRole));
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <PatrocinadoresAPage />
      </div>
    </QueryClientProvider>,
  );
  return { user, qc };
}

/** El filtro de alcance: «Todos 3», «Por torneo 2»… */
const filterGroup = () => screen.getByRole("group", { name: "Qué patrocinadores" });

/** Las filas de la tabla, por el nombre del patrocinador. */
const rowNames = () =>
  within(screen.getByRole("table", { name: "Patrocinadores" }))
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  stubDesktop();
  admin.sponsors.list.mockResolvedValue([]);
  admin.tournaments.list.mockResolvedValue([{ id: "t1", name: "Open de Primavera" }]);
  admin.clubs.findOne.mockResolvedValue({ id: "club-1", accountsEnabled: false });
  admin.sponsors.update.mockResolvedValue({});
  admin.sponsors.delete.mockResolvedValue({});
  admin.sponsors.reorder.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Patrocinadores (A) — por rol", () => {
  it("club: «Mis patrocinadores» y solo Todos y Por torneo", async () => {
    renderPage({ role: "club" });
    expect(await screen.findByRole("heading", { level: 1, name: "Mis patrocinadores" })).toBeInTheDocument();
    await screen.findByText("Todavía no hay patrocinadores");
    const tabs = within(filterGroup()).getAllByRole("button").map((b) => b.textContent);
    expect(tabs).toEqual(["Todos 0", "Por torneo 0"]);
    expect(screen.queryByRole("button", { name: /Circuito/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Regional/ })).not.toBeInTheDocument();
  });

  it("AMT: «Patrocinadores» y las cuatro, cada una con su número; elegir una filtra la tabla", async () => {
    admin.sponsors.list.mockResolvedValue([
      sponsor("c1", { name: "Circuito Uno" }),
      RAQUETAS,
      sponsor("r1", { name: "Regional Uno", scope: "REGIONAL", autonomousCommunity: "Andalucía" }),
    ]);
    const { user } = renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Patrocinadores" })).toBeInTheDocument();
    await screen.findByRole("table", { name: "Patrocinadores" });
    const group = filterGroup();
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Todos 3",
      "Circuito 1",
      "Por torneo 1",
      "Regional 1",
    ]);
    expect(rowNames()).toEqual(["Circuito Uno", "Raquetas García", "Regional Uno"]);
    // El torneo o la comunidad, debajo del alcance
    expect(screen.getByText("Open de Primavera")).toBeInTheDocument();
    expect(screen.getByText("Andalucía")).toBeInTheDocument();

    await user.click(within(group).getByRole("button", { name: "Regional 1" }));
    expect(within(group).getByRole("button", { name: "Regional 1" })).toHaveAttribute("aria-pressed", "true");
    expect(rowNames()).toEqual(["Regional Uno"]);
  });

  it.each(["RECEPTION", "RESULTS"])(
    "%s (lee los torneos): ve el patrocinador y su estado, sin «Nuevo», asa, «⋯» ni activar o desactivar",
    async (role) => {
      admin.sponsors.list.mockResolvedValue([RAQUETAS]);
      renderPage({ role: "club", staffRole: role });
      expect(await screen.findByText("Raquetas García")).toBeInTheDocument();
      expect(screen.getByText("Activo")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Nuevo patrocinador/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Arrastrar para reordenar/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    },
  );

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"])("%s: todo, con «⋯» siempre a la vista", async (role) => {
    admin.sponsors.list.mockResolvedValue([RAQUETAS]);
    const { user } = renderPage({ role: "club", staffRole: role });
    expect(await screen.findByText("Raquetas García")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo patrocinador" })).toBeInTheDocument();
    const handle = screen.getByRole("button", { name: "Arrastrar para reordenar a Raquetas García" });
    // Ni oculto ni a la espera del ratón: la clase que lo escondía hoy no está
    expect(handle.className).not.toMatch(/opacity-0/);
    const more = screen.getByRole("button", { name: "Más acciones de Raquetas García" });
    expect(more.closest("[class*='group-hover']")).toBeNull();
    await user.click(more);
    expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(["Editar", "Desactivar", "Eliminar"]);
  });
});

describe("Patrocinadores (A) — enlace del banner", () => {
  it("solo http(s) es un enlace, que se abre en otra pestaña", async () => {
    admin.sponsors.list.mockResolvedValue([
      sponsor("bueno", { websiteUrl: "https://raquetas.example" }),
      sponsor("malo", { websiteUrl: "javascript:alert(document.cookie)" }),
    ]);
    renderPage();
    const good = await screen.findByText("raquetas.example");
    const link = good.closest("a");
    expect(link).toHaveAttribute("href", "https://raquetas.example");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAccessibleName("raquetas.example (se abre en otra pestaña)");
    const bad = screen.getByText("javascript:alert(document.cookie)");
    expect(bad.closest("a")).toBeNull();
    expect(screen.getByText("No es una dirección web: edítala")).toBeInTheDocument();
  });
});

describe("Patrocinadores (A) — acciones de la fila", () => {
  it("«⋯ Desactivar» lo apaga al momento; «Activar», al revés", async () => {
    admin.sponsors.list.mockResolvedValue([RAQUETAS, sponsor("s3", { name: "Apagado", active: false })]);
    const { user } = renderPage();
    await screen.findByText("Raquetas García");
    expect(screen.getByText("Inactivo")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Más acciones de Raquetas García" }));
    await user.click(await screen.findByRole("menuitem", { name: "Desactivar" }));
    await waitFor(() => expect(admin.sponsors.update).toHaveBeenCalledWith("s1", { active: false }));

    await user.click(screen.getByRole("button", { name: "Más acciones de Apagado" }));
    await user.click(await screen.findByRole("menuitem", { name: "Activar" }));
    await waitFor(() => expect(admin.sponsors.update).toHaveBeenCalledWith("s3", { active: true }));
  });

  it("«⋯ Eliminar» pregunta con ConfirmModal (no window.confirm) y «Volver» no borra nada", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    admin.sponsors.list.mockResolvedValue([RAQUETAS]);
    const { user } = renderPage();
    await screen.findByText("Raquetas García");

    await user.click(screen.getByRole("button", { name: "Más acciones de Raquetas García" }));
    await user.click(await screen.findByRole("menuitem", { name: "Eliminar" }));
    let dialog = await screen.findByRole("alertdialog", { name: "¿Eliminar el patrocinador?" });
    expect(dialog).toHaveTextContent("«Raquetas García» dejará de salir en la app.");
    expect(dialog).toHaveTextContent("No se puede deshacer.");
    await user.click(within(dialog).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(admin.sponsors.delete).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Más acciones de Raquetas García" }));
    await user.click(await screen.findByRole("menuitem", { name: "Eliminar" }));
    dialog = await screen.findByRole("alertdialog", { name: "¿Eliminar el patrocinador?" });
    await user.click(within(dialog).getByRole("button", { name: "Eliminar patrocinador" }));
    await waitFor(() => expect(admin.sponsors.delete).toHaveBeenCalledWith("s1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Patrocinador eliminado"));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("«⋯ Editar» abre la ventana con sus datos", async () => {
    admin.sponsors.list.mockResolvedValue([RAQUETAS]);
    const { user } = renderPage();
    await screen.findByText("Raquetas García");
    await user.click(screen.getByRole("button", { name: "Más acciones de Raquetas García" }));
    await user.click(await screen.findByRole("menuitem", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar patrocinador" });
    expect(within(dialog).getByRole("textbox", { name: "Nombre" })).toHaveValue("Raquetas García");
  });
});

describe("Patrocinadores (A) — vacío", () => {
  it("sin ninguno: para qué sirve y «Añadir el primero», que abre la ventana", async () => {
    const { user } = renderPage();
    expect(await screen.findByText("Todavía no hay patrocinadores")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Añadir el primero" }));
    expect(await screen.findByRole("dialog", { name: "Nuevo patrocinador" })).toBeInTheDocument();
  });

  it("un alcance sin ninguno: lo dice y «Ver todos» vuelve a la lista entera", async () => {
    admin.sponsors.list.mockResolvedValue([RAQUETAS]);
    const { user } = renderPage();
    await screen.findByText("Raquetas García");
    await user.click(within(filterGroup()).getByRole("button", { name: "Regional 0" }));
    expect(screen.getByText("Ningún patrocinador regional")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(rowNames()).toEqual(["Raquetas García"]);
  });

  it("sin escritura, sin «Añadir el primero»", async () => {
    renderPage({ role: "club", staffRole: "RECEPTION" });
    expect(await screen.findByText("Todavía no hay patrocinadores")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Añadir el primero" })).not.toBeInTheDocument();
  });
});

describe("Patrocinadores (A) — reordenar con el teclado", () => {
  /**
   * jsdom no maqueta: cada fila de la tabla mide 50 px de alto, una debajo de
   * otra, para que dnd-kit sepa cuál está debajo de cuál.
   */
  function stubRowLayout() {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const row = this.tagName === "TR" && this.parentElement?.tagName === "TBODY" ? this : null;
      const i = row ? [...row.parentElement!.children].indexOf(row) : 0;
      const top = row ? 100 + i * 50 : 0;
      const height = row ? 50 : 0;
      return { x: 0, y: top, top, left: 0, width: 800, height, right: 800, bottom: top + height, toJSON: () => ({}) } as DOMRect;
    });
    Element.prototype.scrollIntoView = vi.fn();
  }

  async function moveFirstDown(user: ReturnType<typeof userEvent.setup>) {
    const handle = screen.getByRole("button", { name: "Arrastrar para reordenar a Raquetas García" });
    act(() => handle.focus());
    await user.keyboard("[Space]");
    await screen.findByText("Moviendo a Raquetas García al puesto 1 de 2.");
    await user.keyboard("[ArrowDown]");
    expect(await screen.findByText("Moviendo a Raquetas García al puesto 2 de 2.")).toBeInTheDocument();
    await user.keyboard("[Space]");
  }

  it("el asa lleva las instrucciones en castellano", async () => {
    admin.sponsors.list.mockResolvedValue([RAQUETAS, BEBIDAS]);
    renderPage();
    await screen.findByText("Raquetas García");
    expect(screen.getByRole("button", { name: "Arrastrar para reordenar a Raquetas García" })).toHaveAccessibleDescription(
      "Para cambiar el orden, pulsa Espacio o Intro, muévelo con las flechas arriba y abajo y vuelve a pulsar Espacio o Intro para dejarlo. Escape lo deja donde estaba.",
    );
  });

  it("Espacio, ↓ y Espacio: manda el orden nuevo y lo anuncia", async () => {
    stubRowLayout();
    admin.sponsors.list.mockResolvedValueOnce([RAQUETAS, BEBIDAS]).mockResolvedValue([BEBIDAS, RAQUETAS]);
    const { user } = renderPage();
    await screen.findByText("Raquetas García");

    await moveFirstDown(user);

    await waitFor(() => expect(admin.sponsors.reorder).toHaveBeenCalledWith(["s2", "s1"]));
    expect(await screen.findByText("Raquetas García queda en el puesto 2 de 2.")).toBeInTheDocument();
    await waitFor(() => expect(rowNames()).toEqual(["Bebidas Sol", "Raquetas García"]));
  });

  it("si el back no lo guarda, vuelve al orden de antes y lo dice", async () => {
    stubRowLayout();
    admin.sponsors.list.mockResolvedValue([RAQUETAS, BEBIDAS]);
    admin.sponsors.reorder.mockRejectedValue(new Error("caído"));
    const { user } = renderPage();
    await screen.findByText("Raquetas García");

    await moveFirstDown(user);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido cambiar el orden"));
    expect(admin.sponsors.reorder).toHaveBeenCalledWith(["s2", "s1"]);
    await waitFor(() => expect(rowNames()).toEqual(["Raquetas García", "Bebidas Sol"]));
  });
});
