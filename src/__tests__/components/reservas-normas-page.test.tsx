/**
 * Normas del club (/mi-club/reservas/normas) en el diseño nuevo (R5 E1): editor de markdown con
 * vista previa, un borrador con un solo «Guardar» en el pie; solo lectura enseña el reglamento
 * tal como lo leerán los jugadores.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/normas",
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
  useRole: () => ({ role: session.role, clubId: "c1" }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));
const svc = vi.hoisted(() => ({ rules: { get: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import NormasPage from "../../../app/(a)/mi-club/reservas/normas/page";
import { toast } from "@/lib/toast";

const SAVED = { rulesMarkdown: "# Normas\n\n- Calzado de pista\n- **Puntualidad**", version: "v1" };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NormasPage />
    </QueryClientProvider>,
  );
}

describe("Normas del club", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    accessMock.can.mockReturnValue(true);
    svc.rules.get.mockResolvedValue(SAVED);
    svc.rules.update.mockResolvedValue({});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("abre en el editor con el texto guardado, y mirarlo no es un cambio: sin «Guardar»", async () => {
    renderPage();
    expect(await screen.findByRole("textbox", { name: "Texto de las normas" })).toHaveValue(SAVED.rulesMarkdown);
    expect(screen.getByText("Normas publicadas y en vigor.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("el primer cambio saca el pie, y «Descartar» deja lo guardado", async () => {
    renderPage();
    const editor = await screen.findByRole("textbox");
    fireEvent.change(editor, { target: { value: "# Otras" } });
    expect(await screen.findByText("Hay cambios sin guardar en las normas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByRole("textbox")).toHaveValue(SAVED.rulesMarkdown);
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("solo espacios de más no es un cambio (se guardan sin ellos)", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: `${SAVED.rulesMarkdown}\n\n` } });
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("guarda el texto sin espacios en los extremos y suelta el borrador", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "  # Nuevas\n\n- Una  \n" } });
    svc.rules.get.mockResolvedValue({ rulesMarkdown: "# Nuevas\n\n- Una", version: "v2" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(svc.rules.update).toHaveBeenCalledWith("c1", { rulesMarkdown: "# Nuevas\n\n- Una" }));
    expect(toast.success).toHaveBeenCalledWith("Normas guardadas");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument());
  });

  it("dejarlo vacío guarda «sin normas» (null)", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(svc.rules.update).toHaveBeenCalledWith("c1", { rulesMarkdown: null }));
  });

  it("si el back rechaza el guardado, lo dice y lo escrito sigue ahí", async () => {
    svc.rules.update.mockRejectedValue({ response: { data: { message: "Texto demasiado largo" } } });
    renderPage();
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "# Otras" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Texto demasiado largo"));
    expect(screen.getByRole("textbox")).toHaveValue("# Otras");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("sin normas, ofrece la plantilla de ejemplo, que cuenta como cambio", async () => {
    svc.rules.get.mockResolvedValue({ rulesMarkdown: null, version: null });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Insertar plantilla de ejemplo" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toContain("# Normas del club");
    expect(screen.queryByRole("button", { name: "Insertar plantilla de ejemplo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("la vista previa pinta títulos, lista y negrita con lo escrito, sin HTML suelto", async () => {
    renderPage();
    await screen.findByRole("textbox");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "## Uso\n\n- <b>Hola</b> **fuerte**\n\nUn párrafo con *énfasis*" } });
    fireEvent.click(screen.getByRole("button", { name: "Vista previa" }));

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Uso" })).toBeInTheDocument();
    const item = screen.getByText(/Hola/, { selector: "li" });
    expect(item).toHaveTextContent("<b>Hola</b> fuerte");
    expect(item.querySelector("strong")).toHaveTextContent("fuerte");
    expect(item.querySelector("b")).toBeNull();
    expect(screen.getByText("énfasis").tagName).toBe("EM");
    // Volver al editor conserva lo escrito
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toContain("## Uso");
  });

  it("la vista previa sin texto lo dice", async () => {
    svc.rules.get.mockResolvedValue({ rulesMarkdown: null, version: null });
    renderPage();
    await screen.findByRole("textbox");
    fireEvent.click(screen.getByRole("button", { name: "Vista previa" }));
    expect(screen.getByText("Sin normas definidas.")).toBeInTheDocument();
  });

  it("si no llegan las normas, no enseña un editor vacío (un «Guardar» las borraría): error con «Reintentar»", async () => {
    svc.rules.get.mockRejectedValueOnce(new Error("caído"));
    renderPage();
    expect(await screen.findByText("No se pudieron cargar las normas del club.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("textbox")).toHaveValue(SAVED.rulesMarkdown);
  });

  it("quien no es de un club ve el aviso, sin pedir las normas", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(svc.rules.get).not.toHaveBeenCalled();
  });

  it("solo lectura: lee el reglamento con el aviso, sin editor, sin modos y sin «Guardar»", async () => {
    accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
    renderPage();
    expect(await screen.findByText("Calzado de pista")).toBeInTheDocument();
    expect(screen.getByText(/tu rol no permite cambiarlas/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    for (const name of [/Guardar/, /^Editar$/, /Vista previa/]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });
});
