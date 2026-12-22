/**
 * Horarios del club en el diseño nuevo (R5 E1): un club que cierra a medianoche lo marca con
 * «Medianoche» y se guarda «24:00» (un campo de hora no puede escribirlo, y
 * con 23:59 la última franja no se ofrecía).
 *
 * Zona del club (B1): las próximas excepciones son desde hoy en el club, y
 * su fecha (de calendario) se enseña sin zona.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/horarios",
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
const clubsMock = vi.hoisted(() => ({ findOne: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs: clubsMock } }));

const svc = vi.hoisted(() => ({
  operatingHours: { list: vi.fn(), replace: vi.fn() },
  exceptions: { list: vi.fn(), create: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import HorariosPage from "../../../app/(a)/mi-club/reservas/horarios/page";
import { ME_QUERY_KEY } from "@/lib/use-me";
import { toast } from "@/lib/toast";

const asRole = (role: string) => ({
  id: "staff", name: "Equipo", activeClubId: "c1",
  clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }],
});

// me: la cuenta del equipo con sus roles en el club (en la caché, como la deja el panel al entrar)
function renderPage(me?: object) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (me) qc.setQueryData(ME_QUERY_KEY, me);
  return render(
    <QueryClientProvider client={qc}>
      <HorariosPage />
    </QueryClientProvider>,
  );
}

describe("Horarios: cierre a medianoche", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    svc.operatingHours.list.mockResolvedValue([
      { id: "h1", clubId: "c1", dayOfWeek: 1, openTime: "09:00", closeTime: "23:00", active: true },
      { id: "h5", clubId: "c1", dayOfWeek: 5, openTime: "09:00", closeTime: "24:00", active: true },
    ]);
    svc.operatingHours.replace.mockResolvedValue([]);
    svc.exceptions.list.mockResolvedValue([]);
    svc.exceptions.create.mockResolvedValue({});
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
  });

  it("marcar «Medianoche» guarda el cierre como 24:00", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Medianoche (Lunes)" }));
    expect(screen.queryByLabelText("Cierre de Lunes")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.operatingHours.replace).toHaveBeenCalledWith("c1", {
        hours: [
          { dayOfWeek: 1, openTime: "09:00", closeTime: "24:00", active: true },
          { dayOfWeek: 5, openTime: "09:00", closeTime: "24:00", active: true },
        ],
      }),
    );
  });

  it("un día guardado a medianoche sale marcado; desmarcarlo vuelve a una hora", async () => {
    renderPage();
    const friday = await screen.findByRole("checkbox", { name: "Medianoche (Viernes)" });
    expect(friday).toBeChecked();
    fireEvent.click(friday);
    expect(screen.getByLabelText("Cierre de Viernes")).toHaveValue("23:00");
  });

  it("un club sin horario guardado empieza con todos los días abiertos", async () => {
    svc.operatingHours.list.mockResolvedValue([]);
    renderPage();
    const monday = await screen.findByRole("checkbox", { name: "Medianoche (Lunes)" });
    expect(monday).toBeEnabled();
    for (const day of ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"])
      expect(screen.getByLabelText(`Cierre de ${day}`)).toBeEnabled();
  });

  it("una excepción también puede cerrar a medianoche", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Medianoche (excepción)" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.exceptions.create).toHaveBeenCalledWith("c1", expect.objectContaining({ customClose: "24:00" })),
    );
  });

  it("un cierre enseña las clases de la escuela que quedan fuera del horario, sin cancelarlas", async () => {
    svc.exceptions.create.mockResolvedValue({
      id: "e1",
      affectedSchoolClasses: [
        {
          kind: "GROUP",
          id: "ses1",
          name: "Iniciación",
          startsAt: "2026-12-25T17:00:00.000Z",
          endsAt: "2026-12-25T18:00:00.000Z",
        },
        {
          kind: "PRIVATE",
          id: "pc1",
          name: "Clase privada",
          startsAt: "2026-12-25T09:00:00.000Z",
          endsAt: "2026-12-25T10:00:00.000Z",
        },
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("2 clases de la escuela quedan fuera del horario");
    expect(alert).toHaveTextContent("Iniciación");
    expect(alert).toHaveTextContent("Clase privada");
    expect(alert).toHaveTextContent("No se han cancelado ni movido");
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sin clases afectadas no hay aviso", async () => {
    svc.exceptions.create.mockResolvedValue({ id: "e1", affectedSchoolClasses: [] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(svc.exceptions.create).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("un festivo puede cobrarse como otro día de la semana", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    fireEvent.change(screen.getByLabelText(/Se cobra como/), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.exceptions.create).toHaveBeenCalledWith("c1", expect.objectContaining({ priceAsDayOfWeek: 7 })),
    );
  });

  it("sin elegir «se cobra como», no se manda", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(svc.exceptions.create).toHaveBeenCalled());
    expect(svc.exceptions.create.mock.calls[0][1].priceAsDayOfWeek).toBeUndefined();
  });
});

describe("Horarios — zona del club (B1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 del 28/10 en Canarias; en Madrid, las 00:30 del 29, y en UTC aún el 28
    vi.setSystemTime(new Date("2026-10-28T23:30:00.000Z"));
    svc.operatingHours.list.mockResolvedValue([]);
    svc.exceptions.list.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("las próximas excepciones son desde hoy en el club (Canarias), y la nueva abre en ese día", async () => {
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Atlántico", timezone: "Atlantic/Canary" });
    renderPage();
    await waitFor(() => expect(svc.exceptions.list).toHaveBeenCalledWith("c1", { fromDate: "2026-10-28" }));

    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    expect(screen.getByDisplayValue("2026-10-28")).toHaveAttribute("type", "date");
  });

  it("en un club de Madrid, ya es el 29 (antes salía el día UTC)", async () => {
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
    renderPage();
    await waitFor(() => expect(svc.exceptions.list).toHaveBeenCalledWith("c1", { fromDate: "2026-10-29" }));
  });

  it("cada excepción sale en su día, también con el navegador al oeste de UTC (antes, el día anterior)", async () => {
    const browserTz = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
      // Como «YYYY-MM-DD» y como la medianoche UTC de ese día
      svc.exceptions.list.mockResolvedValue([
        { id: "e1", clubId: "c1", date: "2026-11-20", isClosed: true, customOpen: null, customClose: null, reason: null },
        { id: "e2", clubId: "c1", date: "2026-12-08T00:00:00.000Z", isClosed: true, customOpen: null, customClose: null, reason: null },
      ]);
      renderPage();
      expect(await screen.findByText("vie, 20 nov 2026")).toBeInTheDocument();
      expect(screen.getByText("mar, 8 dic 2026")).toBeInTheDocument();
      expect(screen.queryByText(/19 nov|7 dic/)).not.toBeInTheDocument();
    } finally {
      process.env.TZ = browserTz;
    }
  });

  describe("con un rol de solo lectura (Recepción lee la configuración)", () => {
    beforeEach(() => {
      svc.exceptions.list.mockResolvedValue([
        { id: "e1", clubId: "c1", date: "2026-11-20", isClosed: true, customOpen: null, customClose: null, reason: "Festivo" },
      ]);
    });

    it("ve el horario y las excepciones, sin «Guardar», «Aplicar a todos», «Añadir» ni borrar, y con el aviso de solo lectura", async () => {
      renderPage(asRole("RECEPTION"));
      expect(await screen.findByText("vie, 20 nov 2026")).toBeInTheDocument();
      expect(screen.getByText("Lunes")).toBeInTheDocument();
      for (const name of [/Guardar/, /Aplicar a todos/, /Añadir/, /Eliminar excepción/]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
      // El horario se lee, no se cambia (ni siquiera «Guardar ahora» del horario sin guardar)
      expect(screen.getByLabelText("Cierre de Lunes")).toBeDisabled();
      expect(screen.getByRole("checkbox", { name: "Abierto (Lunes)" })).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByText(/tu rol no permite cambiarlos/)).toBeInTheDocument();
    });

    it("con escritura (Propietario) están todos esos botones (el «Guardar» del horario sin guardar es «Guardar ahora»)", async () => {
      renderPage(asRole("OWNER"));
      expect(await screen.findByText("vie, 20 nov 2026")).toBeInTheDocument();
      for (const name of [/Guardar ahora/, /Aplicar a todos/, /Añadir excepción/, /Eliminar excepción/]) {
        expect(screen.getByRole("button", { name })).toBeInTheDocument();
      }
      expect(screen.queryByText(/tu rol no permite cambiarlos/)).not.toBeInTheDocument();
    });
  });
});


describe("Horarios — el horario semanal como borrador", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    svc.operatingHours.list.mockResolvedValue([
      { id: "h1", clubId: "c1", dayOfWeek: 1, openTime: "09:00", closeTime: "23:00", active: true },
      { id: "h2", clubId: "c1", dayOfWeek: 2, openTime: "10:00", closeTime: "22:00", active: true },
    ]);
    svc.operatingHours.replace.mockResolvedValue([]);
    svc.exceptions.list.mockResolvedValue([]);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
  });

  it("mirarlo no es un cambio: sin «Guardar» hasta que se toca algo, y «Descartar» lo deja como estaba", async () => {
    renderPage();
    const closeMonday = await screen.findByLabelText("Cierre de Lunes");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.change(closeMonday, { target: { value: "21:00" } });
    expect(await screen.findByText("1 cambio sin guardar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByLabelText("Cierre de Lunes")).toHaveValue("23:00");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("guarda solo los días abiertos, con sus horas, y suelta el borrador al guardar", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Apertura de Martes"), { target: { value: "11:00" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Abierto (Lunes)" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.operatingHours.replace).toHaveBeenCalledWith("c1", {
        hours: [{ dayOfWeek: 2, openTime: "11:00", closeTime: "22:00", active: true }],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Horarios guardados");
  });

  it("una apertura posterior al cierre no se guarda y dice qué día es", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Apertura de Lunes"), { target: { value: "23:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(toast.error).toHaveBeenCalledWith("Lunes: la apertura debe ser anterior al cierre");
    expect(svc.operatingHours.replace).not.toHaveBeenCalled();
  });

  it("si el back rechaza el guardado, lo dice y el borrador sigue ahí", async () => {
    svc.operatingHours.replace.mockRejectedValue({ response: { data: { message: "Horario no válido" } } });
    renderPage();
    fireEvent.change(await screen.findByLabelText("Cierre de Lunes"), { target: { value: "20:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Horario no válido"));
    expect(screen.getByLabelText("Cierre de Lunes")).toHaveValue("20:00");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("«Aplicar a todos» copia las horas del primer día abierto a la semana entera", async () => {
    renderPage();
    await screen.findByLabelText("Cierre de Lunes");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar a todos" }));
    for (const day of ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]) {
      expect(screen.getByLabelText(`Apertura de ${day}`)).toHaveValue("09:00");
      expect(screen.getByLabelText(`Cierre de ${day}`)).toHaveValue("23:00");
    }
    // Cambian el martes (sus horas) y los cinco días que estaban cerrados
    expect(screen.getByText("6 cambios sin guardar")).toBeInTheDocument();
  });

  it("un club sin horario guardado lo avisa y «Guardar ahora» guarda la propuesta de los siete días", async () => {
    svc.operatingHours.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/aún no tiene horario guardado/)).toBeInTheDocument();
    // Mirar la propuesta no cuenta como un cambio: no sale el pie de «Guardar»
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Guardar ahora" }));
    await waitFor(() =>
      expect(svc.operatingHours.replace).toHaveBeenCalledWith("c1", {
        hours: [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({ dayOfWeek, openTime: "09:00", closeTime: "23:00", active: true })),
      }),
    );
  });

  it("con horario guardado no sale el aviso de «sin guardar»", async () => {
    renderPage();
    await screen.findByLabelText("Cierre de Lunes");
    expect(screen.queryByText(/aún no tiene horario guardado/)).not.toBeInTheDocument();
  });

  it("si no llega el horario guardado, no enseña uno inventado (se guardaría encima): error con «Reintentar»", async () => {
    svc.operatingHours.list.mockRejectedValueOnce(new Error("caído"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar el horario del club.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cierre de Lunes")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByLabelText("Cierre de Lunes")).toBeInTheDocument();
  });

  it("quien no es de un club ve el aviso, sin pedir el horario", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(svc.operatingHours.list).not.toHaveBeenCalled();
  });
});

describe("Horarios — excepciones por fecha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    svc.operatingHours.list.mockResolvedValue([
      { id: "h1", clubId: "c1", dayOfWeek: 1, openTime: "09:00", closeTime: "23:00", active: true },
    ]);
    svc.exceptions.list.mockResolvedValue([
      { id: "e1", clubId: "c1", date: "2026-11-20", isClosed: true, customOpen: null, customClose: null, reason: "Festivo" },
      { id: "e2", clubId: "c1", date: "2026-12-24", isClosed: false, customOpen: "10:00", customClose: "14:00", reason: null, priceAsDayOfWeek: 7 },
    ]);
    svc.exceptions.remove.mockResolvedValue(undefined);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
  });

  it("enseña el estado de cada una: «Cerrado», o las horas y como qué día se cobra", async () => {
    renderPage();
    expect(await screen.findByText("Cerrado")).toBeInTheDocument();
    expect(screen.getByText("Festivo")).toBeInTheDocument();
    expect(screen.getByText("10:00 – 14:00")).toBeInTheDocument();
    expect(screen.getByText("Se cobra como domingo")).toBeInTheDocument();
  });

  it("eliminar una excepción pide borrar esa y no otra", async () => {
    renderPage();
    const buttons = await screen.findAllByRole("button", { name: "Eliminar excepción" });
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(svc.exceptions.remove).toHaveBeenCalledWith("c1", "e2"));
  });

  it("si no se puede eliminar, lo dice", async () => {
    svc.exceptions.remove.mockRejectedValue({ response: { data: { message: "No se puede borrar" } } });
    renderPage();
    fireEvent.click((await screen.findAllByRole("button", { name: "Eliminar excepción" }))[0]);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se puede borrar"));
  });

  it("sin excepciones próximas lo dice y el horario semanal sigue aplicando", async () => {
    svc.exceptions.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No hay excepciones próximas")).toBeInTheDocument();
    expect(screen.getByText("El horario semanal aplica todos los días.")).toBeInTheDocument();
  });

  it("cancelar el alta cierra el formulario sin crear nada", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    expect(screen.getByText("Nueva excepción")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Nueva excepción")).not.toBeInTheDocument();
    expect(svc.exceptions.create).not.toHaveBeenCalled();
  });

  it("un cierre de todo el día no pide horas ni «se cobra como»", async () => {
    svc.exceptions.create.mockResolvedValue({ id: "e3" });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir excepción/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Club cerrado todo el día" }));
    expect(screen.queryByLabelText(/Se cobra como/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Apertura")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Torneo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.exceptions.create).toHaveBeenCalledWith("c1", {
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        isClosed: true,
        customOpen: undefined,
        customClose: undefined,
        reason: "Torneo",
        priceAsDayOfWeek: undefined,
      }),
    );
  });
});
