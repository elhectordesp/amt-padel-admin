/**
 * Pistas + duraciones en el diseño nuevo (R5 E1, UX-19): una pista sin duraciones guardadas no ofrece
 * huecos. La pantalla pintaba ya marcados 60 y 90 min como si lo estuvieran;
 * ahora dice que no están guardados y ofrece guardarlos.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/pistas",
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
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: ["OWNER"], can: accessMock.can, known: true }) }));
const courtsMock = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { courts: courtsMock } }));

const svc = vi.hoisted(() => ({ courtDurations: { list: vi.fn(), replace: vi.fn() } }));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import PistasPage from "../../../app/(a)/mi-club/reservas/pistas/page";
import { toast } from "@/lib/toast";

const COURT_1 = { id: "p1", name: "Pista 1", isIndoor: false, isCentral: false, type: "DOUBLES", allowOpenMatches: true };
const COURT_2 = { id: "p2", name: "Pista 2", isIndoor: true, isCentral: false, type: "DOUBLES", allowOpenMatches: true };
const SAVED = [
  { id: "d1", courtId: "p1", minutes: 60, isDefault: false },
  { id: "d2", courtId: "p1", minutes: 90, isDefault: true },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PistasPage />
    </QueryClientProvider>,
  );
}

describe("Pistas + duraciones — pistas sin duraciones guardadas (UX-19)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    accessMock.can.mockReturnValue(true);
    courtsMock.list.mockResolvedValue([COURT_1, COURT_2]);
    // La 1 con sus duraciones; la 2, de las de antes del alta con duraciones, sin ninguna
    svc.courtDurations.list.mockImplementation((_clubId: string, courtId: string) =>
      Promise.resolve(courtId === "p1" ? SAVED : []),
    );
    svc.courtDurations.replace.mockResolvedValue([]);
  });

  it("la tarjeta de la pista sin duraciones lo avisa aunque esté cerrada; la que las tiene, no", async () => {
    renderPage();
    expect(await screen.findByText("Sin duraciones guardadas")).toBeInTheDocument();
    expect(screen.getAllByText("Sin duraciones guardadas")).toHaveLength(1);
    // El aviso es de la pista 2
    expect(screen.getByText("Pista 2").parentElement).toHaveTextContent("Sin duraciones guardadas");
    expect(screen.getByText("Pista 1").parentElement).not.toHaveTextContent("Sin duraciones guardadas");
  });

  it("al abrirla, dice que 60 y 90 son solo una sugerencia y que no valen hasta guardarlas", async () => {
    renderPage();
    await screen.findByText("Sin duraciones guardadas");
    fireEvent.click(screen.getByRole("button", { name: "Expandir Pista 2" }));

    expect(await screen.findByText("Esta pista no tiene duraciones guardadas")).toBeInTheDocument();
    expect(screen.getByText(/solo una sugerencia: no valen hasta que los guardes/)).toBeInTheDocument();
    // Las dos sugeridas se ven en la lista, pero no se han guardado
    expect(screen.getByRole("rowheader", { name: "60 min" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "90 min" })).toBeInTheDocument();
    expect(svc.courtDurations.replace).not.toHaveBeenCalled();
    // Y mirarlas no cuenta como un cambio: no sale el pie de «Guardar»
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("«Guardar ahora» guarda las sugeridas (60 y 90, la de 90 por defecto) y el aviso desaparece", async () => {
    renderPage();
    await screen.findByText("Sin duraciones guardadas");
    fireEvent.click(screen.getByRole("button", { name: "Expandir Pista 2" }));
    svc.courtDurations.list.mockImplementation((_clubId: string, courtId: string) =>
      Promise.resolve(courtId === "p1" ? SAVED : [{ ...SAVED[0], id: "n1", courtId: "p2" }, { ...SAVED[1], id: "n2", courtId: "p2" }]),
    );
    fireEvent.click(await screen.findByRole("button", { name: /Guardar ahora/ }));

    await waitFor(() =>
      expect(svc.courtDurations.replace).toHaveBeenCalledWith("c1", "p2", {
        durations: [
          { minutes: 60, isDefault: false },
          { minutes: 90, isDefault: true },
        ],
      }),
    );
    await waitFor(() => expect(screen.queryByText("Sin duraciones guardadas")).not.toBeInTheDocument());
    expect(screen.queryByText("Esta pista no tiene duraciones guardadas")).not.toBeInTheDocument();
  });

  it("una pista con duraciones guardadas se abre sin aviso y con las suyas", async () => {
    courtsMock.list.mockResolvedValue([COURT_1]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));

    expect(await screen.findByRole("rowheader", { name: "60 min" })).toBeInTheDocument();
    expect(screen.queryByText("Esta pista no tiene duraciones guardadas")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar ahora/ })).not.toBeInTheDocument();
  });

  it("mientras no sabe si las tiene (cargando o error), no avisa de nada", async () => {
    courtsMock.list.mockResolvedValue([COURT_2]);
    svc.courtDurations.list.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(await screen.findByText("Pista 2")).toBeInTheDocument();
    expect(screen.queryByText("Sin duraciones guardadas")).not.toBeInTheDocument();
  });
});

describe("Pistas + duraciones — un solo «Guardar» para todas las pistas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    accessMock.can.mockReturnValue(true);
    courtsMock.list.mockResolvedValue([COURT_1, COURT_2]);
    courtsMock.update.mockResolvedValue({});
    svc.courtDurations.list.mockResolvedValue(SAVED);
    svc.courtDurations.replace.mockResolvedValue([]);
  });

  async function openCourt(name: string) {
    fireEvent.click(await screen.findByRole("button", { name: `Expandir ${name}` }));
  }

  it("sin cambios no hay pie; al tocar un atributo y las duraciones de dos pistas, «2 cambios» y un solo «Guardar» que manda lo de cada una", async () => {
    renderPage();
    await openCourt("Pista 1");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.change(screen.getAllByRole("combobox")[2], { target: { value: "GLASS" } });
    expect(await screen.findByText("1 cambio sin guardar")).toBeInTheDocument();
    // La pista 1 lleva su marca de cambios aunque se pliegue
    fireEvent.click(screen.getByRole("button", { name: "60 min" }));
    expect(screen.getByText("2 cambios sin guardar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(courtsMock.update).toHaveBeenCalledTimes(1));
    expect(courtsMock.update).toHaveBeenCalledWith("c1", "p1", {
      type: "DOUBLES", wallType: "GLASS", allowOpenMatches: true, isIndoor: false,
    });
    expect(svc.courtDurations.replace).toHaveBeenCalledWith("c1", "p1", { durations: [{ minutes: 90, isDefault: true }] });
    // La pista 2 no se tocó: ni su atributo ni sus duraciones
    expect(courtsMock.update).not.toHaveBeenCalledWith("c1", "p2", expect.anything());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cambios guardados"));
  });

  it("la duración por defecto se cambia con el botón de la fila y se manda al guardar", async () => {
    renderPage();
    await openCourt("Pista 1");
    fireEvent.click(await screen.findByRole("radio", { name: "60 min por defecto" }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(svc.courtDurations.replace).toHaveBeenCalledWith("c1", "p1", {
        durations: [{ minutes: 60, isDefault: true }, { minutes: 90, isDefault: false }],
      }),
    );
  });

  it("otra duración: entre 30 y 240 min, y no repetida; si vale, entra en la lista ordenada", async () => {
    renderPage();
    await openCourt("Pista 1");
    const input = screen.getByLabelText("Otra duración (entre 30 y 240 min)");
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(toast.error).toHaveBeenCalledWith("Duración debe estar entre 30 y 240 minutos");
    fireEvent.change(input, { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(toast.info).toHaveBeenCalledWith("Ya está en la lista");

    fireEvent.change(input, { target: { value: "75" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));
    const rows = within(screen.getByRole("table", { name: "Duraciones de Pista 1" })).getAllByRole("rowheader");
    expect(rows.map((r) => r.textContent)).toEqual(["60 min", "75 min", "90 min"]);
  });

  it("«Descartar» deshace lo escrito y el pie desaparece", async () => {
    renderPage();
    await openCourt("Pista 1");
    fireEvent.click(screen.getByRole("button", { name: "60 min" }));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "60 min" })).toBeInTheDocument();
  });

  it("si una pista falla y otra no, lo dice con el nombre de la pista y solo se queda con lo que falló", async () => {
    courtsMock.update.mockImplementation((_club: string, courtId: string) =>
      courtId === "p1" ? Promise.reject(new Error("La pista está en uso")) : Promise.resolve({}),
    );
    renderPage();
    await openCourt("Pista 1");
    fireEvent.change(screen.getAllByRole("combobox")[2], { target: { value: "GLASS" } });
    fireEvent.click(screen.getByRole("button", { name: "60 min" }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("Pista 1: La pista está en uso")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    // Las duraciones se guardaron; el atributo, no: queda 1 cambio
    await waitFor(() => expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument());
  });

  it("AMT (rol admin) ve el aviso de que es del equipo del club, sin pedir nada", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(courtsMock.list).not.toHaveBeenCalled();
  });

  it("sin pistas: lo dice y lleva a Datos del club para crearlas", async () => {
    courtsMock.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Este club aún no tiene pistas.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crea pistas primero" })).toHaveAttribute("href", "/mi-club");
  });

  it("si no llegan las pistas, lo dice y deja reintentar", async () => {
    courtsMock.list.mockRejectedValueOnce(new Error("500")).mockResolvedValue([COURT_1]);
    renderPage();
    expect(await screen.findByText("No se pudieron cargar las pistas del club.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Pista 1")).toBeInTheDocument();
  });
});

/**
 * Quien solo lee la configuración (Recepción: `can("settings", "write")` es false) ve las pistas y
 * sus duraciones guardadas sin ningún control para cambiarlas. Estos casos vienen de la antigua
 * prueba conjunta de solo lectura de la configuración de reservas, que se borró con las pantallas viejas.
 */
describe("Pistas + duraciones — rol de solo lectura", () => {
  const READ_ONLY = (_area: string, level = "read") => level === "read";

  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    accessMock.can.mockReturnValue(true);
    courtsMock.list.mockResolvedValue([COURT_1]);
    svc.courtDurations.list.mockResolvedValue([SAVED[1]]);
  });

  it("con escritura: se cambian los atributos y las duraciones, y sale el «Guardar» del pie", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));
    expect(await screen.findByRole("button", { name: "60 min" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "90 min por defecto" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Añadir" })).toBeEnabled();
    expect(screen.queryByText(/tu rol no permite cambiarlas/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "SINGLES" } });
    expect(await screen.findByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("solo lectura: atributos fijos y duraciones guardadas en una lista, sin botones ni «Guardar»", async () => {
    accessMock.can.mockImplementation(READ_ONLY);
    renderPage();
    expect(await screen.findByText("Puedes ver las pistas y sus duraciones, pero tu rol no permite cambiarlas.")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));

    // Lo guardado (solo el de 90, el de por defecto), sin las sugeridas ni la lista de edición
    expect(await screen.findByRole("rowheader", { name: "90 min" })).toBeInTheDocument();
    expect(screen.getByText("Sí")).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: "60 min" })).not.toBeInTheDocument();
    const selects = screen.getAllByRole("combobox");
    expect(selects.length).toBeGreaterThan(0);
    for (const select of selects) expect(select).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Permitir partidos abiertos" })).toHaveAttribute("aria-disabled", "true");
    for (const name of ["Guardar", "Descartar", "Añadir", "60 min", "Quitar 90 min"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Otra duración (entre 30 y 240 min)")).not.toBeInTheDocument();
  });

  it("solo lectura y sin duraciones guardadas: lo avisa, sin la sugerencia ni «Guardar ahora»", async () => {
    accessMock.can.mockImplementation(READ_ONLY);
    svc.courtDurations.list.mockResolvedValue([]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));

    expect(await screen.findByText("Esta pista no tiene duraciones guardadas")).toBeInTheDocument();
    expect(screen.queryByText(/solo una sugerencia/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar ahora/ })).not.toBeInTheDocument();
    // La sugerencia de 60 y 90 no se pinta como si estuviera guardada
    expect(screen.queryByRole("rowheader")).not.toBeInTheDocument();
    expect(svc.courtDurations.replace).not.toHaveBeenCalled();
  });

  it("solo lectura y sin pistas: lo dice, sin el enlace para crearlas", async () => {
    accessMock.can.mockImplementation(READ_ONLY);
    courtsMock.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Este club aún no tiene pistas.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Crea pistas primero" })).not.toBeInTheDocument();
  });
});
