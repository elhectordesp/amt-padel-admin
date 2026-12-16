/**
 * Historial (/historial) en el diseño nuevo (R5 E1): la auditoría de acciones. El equipo de un
 * club la ve dentro de Mi club (con la navegación de sección y «Historial» marcada); AMT, la de
 * toda la plataforma, en una sola columna. Filtros y paginación piden al servidor, y el detalle
 * de cada acción se abre en una ventana.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({
  usePathname: () => "/historial",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.role === "club" ? "c1" : null }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: ["OWNER"], can: () => true, known: true }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const adminMock = vi.hoisted(() => ({ auditLogs: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));

import HistorialPage from "../../../app/(a)/historial/page";

const ITEM = {
  id: "a1", adminId: "u1", adminName: "Marta Gómez", action: "TOURNAMENT_CREATE", actionLabel: "Creó el torneo",
  resource: "tournament", resourceId: "t1", entityName: "Open de Primavera", href: "/torneos/t1",
  details: { name: "Open de Primavera", price: 20, active: true }, createdAt: "2026-11-05T10:30:00.000Z",
};
const ITEM_SIN_DETALLE = {
  id: "a2", adminId: "u2", adminName: "Raúl Díaz", action: "COURT_BLOCK", actionLabel: "Bloqueó la pista",
  resource: "court_block", resourceId: null, entityName: null, href: null,
  details: null, createdAt: "2026-11-04T09:00:00.000Z",
};
const PAGE = (extra: Record<string, unknown> = {}) => ({
  items: [ITEM, ITEM_SIN_DETALLE], total: 2, page: 1, pageSize: 50,
  distinctActions: [{ value: "TOURNAMENT_CREATE", label: "Creó el torneo", count: 1 }], ...extra,
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HistorialPage />
    </QueryClientProvider>,
  );
}

describe("Historial", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    adminMock.auditLogs.mockResolvedValue(PAGE());
  });

  it("equipo de un club: las acciones con su admin, su acción y el recurso con su enlace; Mi club con «Historial» marcada", async () => {
    renderPage();
    expect(await screen.findByText("Marta Gómez")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Historial" })).toBeInTheDocument();
    expect(screen.getByText("Creó el torneo", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open de Primavera" })).toHaveAttribute("href", "/torneos/t1");
    // Sin enlace ni nombre: el recurso, en texto
    expect(screen.getByText("Bloqueo de pista")).toBeInTheDocument();
    // Los detalles, resumidos
    expect(screen.getByText("price=20 · active=true")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Secciones de Mi club" });
    expect(within(nav).getByRole("link", { name: "Historial" })).toHaveAttribute("aria-current", "page");
    expect(adminMock.auditLogs).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 50 }));
  });

  it("AMT: la misma tabla, sin navegación de sección", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Marta Gómez")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Secciones de/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open de Primavera" })).toBeInTheDocument();
  });

  it("filtrar por área, buscar y acción piden al servidor desde la primera página; «Limpiar filtros» los quita", async () => {
    renderPage();
    await screen.findByText("Marta Gómez");

    fireEvent.change(screen.getByLabelText("Área"), { target: { value: "bookings" } });
    await waitFor(() => expect(adminMock.auditLogs).toHaveBeenLastCalledWith(expect.objectContaining({ area: "bookings", page: 1 })));
    fireEvent.change(screen.getByLabelText("Buscar admin"), { target: { value: "  Marta " } });
    await waitFor(() => expect(adminMock.auditLogs).toHaveBeenLastCalledWith(expect.objectContaining({ area: "bookings", search: "Marta" })));
    fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "TOURNAMENT_CREATE" } });
    await waitFor(() => expect(adminMock.auditLogs).toHaveBeenLastCalledWith(expect.objectContaining({ action: "TOURNAMENT_CREATE" })));
    expect(await screen.findByText("2 resultados")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await waitFor(() =>
      expect(adminMock.auditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ area: undefined, search: undefined, action: undefined, page: 1 }),
      ),
    );
    expect(screen.queryByText("2 resultados")).not.toBeInTheDocument();
  });

  it("el rango de fechas se manda como el usuario lo escribe", async () => {
    renderPage();
    await screen.findByText("Marta Gómez");
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-11-30" } });
    await waitFor(() =>
      expect(adminMock.auditLogs).toHaveBeenLastCalledWith(expect.objectContaining({ from: "2026-11-01", to: "2026-11-30" })),
    );
  });

  it("sin registros con los filtros puestos, lo dice y deja limpiarlos; sin filtros, dice que aún no hay", async () => {
    adminMock.auditLogs.mockResolvedValue(PAGE({ items: [], total: 0 }));
    renderPage();
    expect(await screen.findByText("Aún no hay registros")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Área"), { target: { value: "cash" } });
    expect(await screen.findByText("No hay registros con estos filtros")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Limpiar filtros" }).at(-1)!);
    expect(await screen.findByText("Aún no hay registros")).toBeInTheDocument();
  });

  it("si el historial no carga, lo dice y se puede reintentar", async () => {
    adminMock.auditLogs.mockRejectedValueOnce(new Error("500")).mockResolvedValue(PAGE());
    renderPage();
    expect(await screen.findByText("Error al cargar el historial.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Marta Gómez")).toBeInTheDocument();
  });

  it("el detalle de una acción se abre en una ventana con sus datos completos; sin detalle, no hay botón", async () => {
    renderPage();
    await screen.findByText("Marta Gómez");
    expect(screen.getAllByRole("button", { name: /Ver el detalle de/ })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Ver el detalle de «Creó el torneo» de Marta Gómez" }));
    const dialog = await screen.findByRole("dialog", { name: "Detalle de la acción" });
    expect(within(dialog).getByText("Marta Gómez")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Datos completos de la acción")).toHaveTextContent('"price": 20');

    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("paginación: con más registros que una página se puede pasar a la siguiente", async () => {
    adminMock.auditLogs.mockResolvedValue(PAGE({ total: 120 }));
    renderPage();
    await screen.findByText("Marta Gómez");
    expect(screen.getByText(/Mostrando 1–50 de 120 registros/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(adminMock.auditLogs).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
  });
});
