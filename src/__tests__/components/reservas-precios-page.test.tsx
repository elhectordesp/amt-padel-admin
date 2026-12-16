/**
 * Precios de las pistas en el diseño nuevo (R5 E1; antes R1-8, R2-12): el precio se teclea tal cual (antes,
 * al escribir «25» quedaba «2.01»), se guarda en céntimos, un precio mal
 * escrito no se manda, y en el móvil la tabla se desplaza de lado. Con
 * temporadas: el selector «Precios base / temporada» decide qué franjas se
 * cargan y se guardan; borrar una temporada avisa de que se borran sus precios.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/precios",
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
vi.mock("@/lib/services/admin", () => ({
  adminService: { courts: { list: vi.fn().mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }]) } },
}));

const svc = vi.hoisted(() => ({
  courtPricing: { list: vi.fn(), replace: vi.fn(), replaceMany: vi.fn() },
  courtDurations: { list: vi.fn() },
  operatingHours: { list: vi.fn() },
  seasons: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  priceOffers: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  config: { get: vi.fn(), update: vi.fn() },
}));
const pricing = svc.courtPricing;
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});
// La pestaña «Bonos»: su catálogo y el acceso del rol (aquí, todo)
const voucherSvc = vi.hoisted(() => ({ types: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-vouchers")>("@/lib/services/club-vouchers");
  return { ...actual, clubVouchersService: voucherSvc };
});
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));

import { adminService } from "@/lib/services/admin";
import PreciosPage from "../../../app/(a)/mi-club/reservas/precios/page";

const SLOT = { id: "s1", courtId: "p1", dayOfWeek: 1, startTime: "09:00", endTime: "23:00", durationMinutes: 90 };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PreciosPage />
    </QueryClientProvider>,
  );
}

describe("Precios de las pistas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    // Segmented mide la pantalla (jsdom no trae matchMedia): en el PC, los segmentos
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.mocked(adminService.courts.list).mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }] as never);
    accessMock.can.mockReturnValue(true);
    pricing.list.mockResolvedValue([{ ...SLOT, priceCents: 1250 }]);
    pricing.replace.mockResolvedValue([]);
    svc.courtDurations.list.mockResolvedValue([{ id: "d1", courtId: "p1", minutes: 90, isDefault: true }]);
    svc.operatingHours.list.mockResolvedValue([]);
    svc.seasons.list.mockResolvedValue([]);
    svc.seasons.remove.mockResolvedValue(undefined);
    svc.priceOffers.list.mockResolvedValue([]);
    svc.config.get.mockResolvedValue({ memberDiscountPercent: 10 });
    svc.config.update.mockResolvedValue({ memberDiscountPercent: 15 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("se teclea «25» y se guarda 2500 céntimos", async () => {
    renderPage();
    const input = await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    expect(input).toHaveValue("12.5");

    // Tecla a tecla, como en el navegador: cada cambio se queda como está
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: "2" } });
    expect(input).toHaveValue("2");
    fireEvent.change(input, { target: { value: "25" } });
    expect(input).toHaveValue("25");

    fireEvent.click(screen.getByRole("button", { name: /Guardar/ }));
    await waitFor(() =>
      expect(pricing.replace).toHaveBeenCalledWith("c1", "p1", {
        slots: [{ dayOfWeek: 1, startTime: "09:00", endTime: "23:00", durationMinutes: 90, priceCents: 2500 }],
      }),
    );
  });

  it("con coma también vale; un precio mal escrito no se manda", async () => {
    renderPage();
    const input = await screen.findByLabelText("Precio 90 min, franja 1 (€)");

    fireEvent.change(input, { target: { value: "abc" } });
    expect(input).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(screen.getByRole("button", { name: /Guardar/ }));
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringContaining("Franja 1"));
    expect(pricing.replace).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "12,50" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar/ }));
    await waitFor(() =>
      expect(pricing.replace).toHaveBeenCalledWith("c1", "p1", {
        slots: [expect.objectContaining({ priceCents: 1250 })],
      }),
    );
  });

  it("la tabla se desplaza de lado si no cabe (móvil)", async () => {
    renderPage();
    await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    const wrapper = screen.getByRole("table", { name: "Precios de la pista" }).parentElement!;
    expect(wrapper).toHaveClass("overflow-x-auto");
    expect(wrapper).not.toHaveClass("overflow-hidden");
  });

  it("sin temporada elegida, carga y guarda los precios base (sin seasonId)", async () => {
    renderPage();
    await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    expect(pricing.list).toHaveBeenCalledWith("c1", "p1", null);
    // Mirarlos no es un cambio: «Guardar» sale al tocar algo
    expect(screen.queryByRole("button", { name: /Guardar$/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Precio 90 min, franja 1 (€)"), { target: { value: "13" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar$/ }));
    await waitFor(() => expect(pricing.replace).toHaveBeenCalled());
    expect(pricing.replace.mock.calls[0][2]).not.toHaveProperty("seasonId");
  });

  it("al elegir una temporada, carga y guarda solo las franjas de esa temporada", async () => {
    svc.seasons.list.mockResolvedValue([
      { id: "s1", clubId: "c1", name: "Verano", startDate: "2027-06-21T00:00:00.000Z", endDate: "2027-09-20T00:00:00.000Z" },
    ]);
    pricing.list.mockImplementation((_c: string, _p: string, seasonId: string | null) =>
      Promise.resolve(seasonId ? [{ ...SLOT, id: "s2", seasonId, priceCents: 3000 }] : [{ ...SLOT, priceCents: 1250 }]),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Verano" }));
    const input = await screen.findByDisplayValue("30");
    expect(pricing.list).toHaveBeenCalledWith("c1", "p1", "s1");

    fireEvent.change(input, { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar$/ }));
    await waitFor(() =>
      expect(pricing.replace).toHaveBeenCalledWith("c1", "p1", {
        seasonId: "s1",
        slots: [expect.objectContaining({ priceCents: 3200 })],
      }),
    );
  });

  it("borrar una temporada pide confirmar y avisa de que se borran sus precios", async () => {
    svc.seasons.list.mockResolvedValue([
      { id: "s1", clubId: "c1", name: "Verano", startDate: "2027-06-21T00:00:00.000Z", endDate: "2027-09-20T00:00:00.000Z" },
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Borrar Verano" }));
    expect(svc.seasons.remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/se borrarán también todos los precios de esa temporada/i);
    fireEvent.click(screen.getByRole("button", { name: "Borrar temporada" }));
    await waitFor(() => expect(svc.seasons.remove).toHaveBeenCalledWith("c1", "s1"));
  });

  it("crea una oferta con los datos del diálogo", async () => {
    svc.priceOffers.create.mockResolvedValue({});
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nueva oferta/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nueva oferta" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Mañanas de agosto" } });
    fireEvent.change(dialog.getByLabelText("Desde"), { target: { value: "2027-08-01" } });
    fireEvent.change(dialog.getByLabelText("Hasta (incluido)"), { target: { value: "2027-08-31" } });
    fireEvent.change(dialog.getByLabelText("Descuento (%)"), { target: { value: "20" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar oferta" }));
    await waitFor(() =>
      expect(svc.priceOffers.create).toHaveBeenCalledWith("c1", {
        name: "Mañanas de agosto",
        startDate: "2027-08-01",
        endDate: "2027-08-31",
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
        startTime: "09:00",
        endTime: "14:00",
        courtIds: [],
        discountPercent: 20,
        membersOnly: false,
      }),
    );
  });

  it("la pestaña «Bonos» enseña el catálogo de bonos y «Precios» vuelve a las cuadrículas", async () => {
    voucherSvc.types.list.mockResolvedValue([
      { id: "t1", clubId: "c1", name: "Bono 10", sessions: 10, priceCents: 12000, validDays: 90, active: true },
    ]);
    renderPage();
    // Por defecto, los precios de siempre
    expect(await screen.findByLabelText("Precio 90 min, franja 1 (€)")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Precios" })).toHaveAttribute("aria-selected", "true");
    expect(voucherSvc.types.list).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: "Bonos" }));
    expect(await screen.findByText("Bono 10")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Bonos" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByLabelText("Precio 90 min, franja 1 (€)")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Precios" }));
    expect(await screen.findByLabelText("Precio 90 min, franja 1 (€)")).toBeInTheDocument();
  });

  it("«Aplicar a todas las pistas» confirma con un diálogo del panel (no con confirm()) y aplica", async () => {
    vi.mocked(adminService.courts.list).mockResolvedValueOnce([
      { id: "p1", name: "Pista 1", active: true }, { id: "p2", name: "Pista 2", active: true },
    ] as never);
    pricing.replaceMany.mockResolvedValue([]);
    const nativeConfirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Aplicar a todas las pistas/ }));
    expect(nativeConfirm).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", { name: "¿Aplicar a todas las pistas?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(pricing.replaceMany).toHaveBeenCalled());
    nativeConfirm.mockRestore();
  });

  // Revisión de C6: sustituye los precios de todas las pistas y no se deshace, así que un Intro de más no debe aplicarlo
  it("al abrir «¿Aplicar a todas las pistas?», el foco está en «Cancelar»", async () => {
    vi.mocked(adminService.courts.list).mockResolvedValueOnce([
      { id: "p1", name: "Pista 1", active: true }, { id: "p2", name: "Pista 2", active: true },
    ] as never);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Aplicar a todas las pistas/ }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Aplicar a todas las pistas?" });
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Aplicar" })).not.toHaveFocus();
  });

  it("con una sola pista no ofrece «Aplicar a todas las pistas»", async () => {
    renderPage();
    await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    expect(screen.queryByRole("button", { name: /Aplicar a todas las pistas/ })).not.toBeInTheDocument();
  });

  it("una oferta sin descuento válido no se manda", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nueva oferta/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nueva oferta" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "X" } });
    fireEvent.change(dialog.getByLabelText("Desde"), { target: { value: "2027-08-01" } });
    fireEvent.change(dialog.getByLabelText("Hasta (incluido)"), { target: { value: "2027-08-31" } });
    fireEvent.change(dialog.getByLabelText("Descuento (%)"), { target: { value: "150" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar oferta" }));
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringContaining("entre 1 y 100"));
    expect(svc.priceOffers.create).not.toHaveBeenCalled();
  });

  describe("con un rol de solo lectura (Recepción lee la configuración)", () => {
    beforeEach(() => {
      accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
      svc.seasons.list.mockResolvedValue([
        { id: "s1", clubId: "c1", name: "Verano", startDate: "2027-06-01", endDate: "2027-09-15" },
      ]);
      svc.priceOffers.list.mockResolvedValue([
        { id: "o1", clubId: "c1", name: "Mañanas de agosto", startDate: "2027-08-01", endDate: "2027-08-31",
          daysOfWeek: [1, 2, 3], startTime: "09:00", endTime: "14:00", courtIds: [], discountPercent: 20, membersOnly: false },
      ]);
    });

    it("ve los precios, las temporadas y las ofertas, sin botones de guardar, añadir, editar ni borrar", async () => {
      renderPage();
      const price = await screen.findByLabelText("Precio 90 min, franja 1 (€)");
      expect(price).toHaveValue("12.5");
      expect(price).toBeDisabled();
      expect(await screen.findByText("Mañanas de agosto")).toBeInTheDocument();
      // En el selector y en la lista de temporadas
      expect(screen.getAllByText("Verano").length).toBeGreaterThan(0);

      for (const name of [
        /Guardar/, /Añadir franja/, /Aplicar a todas las pistas/, /Nueva temporada/, /Nueva oferta/,
        /Editar Verano/, /Borrar Verano/, /Editar Mañanas de agosto/, /Borrar Mañanas de agosto/, /Eliminar franja/,
      ]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
      // Los botones «L-V / S-D / Todos» de cada franja tampoco
      expect(screen.queryByRole("button", { name: "L-V" })).not.toBeInTheDocument();
    });

    it("con escritura están todos", async () => {
      accessMock.can.mockReturnValue(true);
      renderPage();
      await screen.findByLabelText("Precio 90 min, franja 1 (€)");
      for (const name of [/Añadir franja/, /Nueva temporada/, /Nueva oferta/, /Editar Verano/, /Borrar Mañanas de agosto/]) {
        expect(await screen.findByRole("button", { name })).toBeInTheDocument();
      }
      // «Guardar» sale con el primer cambio de la cuadrícula
      fireEvent.change(screen.getByLabelText("Precio 90 min, franja 1 (€)"), { target: { value: "13" } });
      expect(await screen.findByRole("button", { name: /^Guardar$/ })).toBeInTheDocument();
    });
  });

  it("el descuento de socios se ve y se cambia aquí, aclarando que no se suma a las ofertas", async () => {
    renderPage();
    const input = await screen.findByLabelText("Descuento para socios (%)");
    expect(input).toHaveValue("10");
    expect(screen.getByText(/No se suma a las ofertas/)).toBeTruthy();

    const apply = screen.getByRole("button", { name: "Aplicar" });
    expect(apply).toBeDisabled();
    fireEvent.change(input, { target: { value: "150" } });
    expect(apply).toBeDisabled();
    fireEvent.change(input, { target: { value: "15" } });
    fireEvent.click(apply);
    await waitFor(() => expect(svc.config.update).toHaveBeenCalledWith("c1", { memberDiscountPercent: 15 }));
  });
});

const VERANO = { id: "s1", clubId: "c1", name: "Verano", startDate: "2027-06-21T00:00:00.000Z", endDate: "2027-09-20T00:00:00.000Z" };
const TWO_COURTS = [
  { id: "p1", name: "Pista 1", active: true },
  { id: "p2", name: "Pista 2", active: true },
];

describe("Precios — la cuadrícula como borrador", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.mocked(adminService.courts.list).mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }] as never);
    accessMock.can.mockReturnValue(true);
    pricing.list.mockResolvedValue([{ ...SLOT, priceCents: 1250 }]);
    pricing.replace.mockResolvedValue([]);
    svc.courtDurations.list.mockResolvedValue([{ id: "d1", courtId: "p1", minutes: 90, isDefault: true }]);
    svc.operatingHours.list.mockResolvedValue([]);
    svc.seasons.list.mockResolvedValue([]);
    svc.priceOffers.list.mockResolvedValue([]);
    svc.config.get.mockResolvedValue({ memberDiscountPercent: 10 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mirar la cuadrícula no es un cambio; tocar un precio saca el pie con «Guardar» y «Descartar» lo deja como estaba", async () => {
    renderPage();
    const input = await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "20" } });
    expect(await screen.findByText("Hay cambios sin guardar en los precios")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByLabelText("Precio 90 min, franja 1 (€)")).toHaveValue("12.5");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("al guardar suelta el borrador y toma lo guardado", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Precio 90 min, franja 1 (€)"), { target: { value: "20" } });
    pricing.list.mockResolvedValue([{ ...SLOT, priceCents: 2000 }]);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(pricing.replace).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument());
    expect(screen.getByLabelText("Precio 90 min, franja 1 (€)")).toHaveValue("20");
    expect(toastMock.success).toHaveBeenCalledWith("Precios guardados");
  });

  it("si el back rechaza el guardado, lo dice y el borrador sigue ahí", async () => {
    pricing.replace.mockRejectedValue({ response: { data: { message: "Precio no válido" } } });
    renderPage();
    fireEvent.change(await screen.findByLabelText("Precio 90 min, franja 1 (€)"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith("Precio no válido"));
    expect(screen.getByLabelText("Precio 90 min, franja 1 (€)")).toHaveValue("20");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("añadir una franja la deja en blanco y sin precio no se guarda; quitarla es un cambio", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Añadir franja/ }));
    expect(await screen.findByLabelText("Nombre de la franja 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringContaining("Franja 2"));
    expect(pricing.replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar franja 2" }));
    expect(screen.queryByLabelText("Nombre de la franja 2")).not.toBeInTheDocument();
    // Con la franja quitada vuelve a ser lo guardado
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("los atajos de días («L-V», «S-D», «Todos») y cada día se pueden cambiar", async () => {
    renderPage();
    await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    const group = within(screen.getByRole("group", { name: "Días de la franja 1" }));
    expect(group.getAllByRole("button", { pressed: true })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "L-V" }));
    expect(group.getAllByRole("button", { pressed: true })).toHaveLength(5);
    fireEvent.click(group.getByRole("button", { name: "Sáb" }));
    expect(group.getAllByRole("button", { pressed: true })).toHaveLength(6);
  });

  it("una duración con precio que la pista ya no ofrece sale marcada, y los huecos sin precio se avisan", async () => {
    pricing.list.mockResolvedValue([{ ...SLOT, durationMinutes: 120, priceCents: 1800 }]);
    renderPage();
    expect(await screen.findByRole("columnheader", { name: "120 min (no ofrecida)" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "90 min" })).toBeInTheDocument();
    expect(screen.getByText("Huecos sin precio (no se podrá reservar ahí)")).toBeInTheDocument();
    expect(screen.getByText(/La pista no ofrece 120 min/)).toBeInTheDocument();
  });

  it("una pista sin precios dice qué hacer; y en una temporada, que se cobran los base", async () => {
    pricing.list.mockImplementation((_c: string, _p: string, seasonId: string | null) =>
      Promise.resolve(seasonId ? [] : [{ ...SLOT, priceCents: 1250 }]),
    );
    svc.seasons.list.mockResolvedValue([VERANO]);
    renderPage();
    await screen.findByLabelText("Precio 90 min, franja 1 (€)");
    fireEvent.click(screen.getByRole("button", { name: "Verano" }));
    expect(await screen.findByText("Esta pista no tiene precios en esta temporada")).toBeInTheDocument();
    expect(screen.getByText(/se cobran los precios base/)).toBeInTheDocument();
  });

  it("si no llegan los precios de la pista, lo dice con «Reintentar» y no enseña una cuadrícula vacía", async () => {
    pricing.list.mockRejectedValueOnce(new Error("caído"));
    renderPage();
    expect(await screen.findByText("No se han podido cargar los precios de la pista.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Precio 90 min/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByLabelText("Precio 90 min, franja 1 (€)")).toBeInTheDocument();
  });

  it("un club sin pistas lo dice y lleva a crearlas (si puede)", async () => {
    vi.mocked(adminService.courts.list).mockResolvedValue([] as never);
    renderPage();
    expect(await screen.findByText("Este club aún no tiene pistas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crea pistas en Datos del club" })).toHaveAttribute("href", "/mi-club");
  });

  it("quien no es de un club ve el aviso, sin pedir nada", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(svc.seasons.list).not.toHaveBeenCalled();
  });

  describe("con varias pistas y temporadas", () => {
    beforeEach(() => {
      vi.mocked(adminService.courts.list).mockResolvedValue(TWO_COURTS as never);
      svc.seasons.list.mockResolvedValue([VERANO]);
      svc.courtDurations.list.mockImplementation((_c: string, courtId: string) =>
        Promise.resolve([{ id: `d-${courtId}`, courtId, minutes: 90, isDefault: true }]),
      );
      pricing.list.mockImplementation((_c: string, courtId: string) =>
        Promise.resolve([{ ...SLOT, courtId, priceCents: courtId === "p1" ? 1250 : 1500 }]),
      );
    });

    it("sin cambios, cambiar de pista carga la otra sin preguntar", async () => {
      renderPage();
      await screen.findByDisplayValue("12.5");
      fireEvent.click(screen.getByRole("button", { name: "Pista 2" }));
      expect(await screen.findByDisplayValue("15")).toBeInTheDocument();
      expect(pricing.list).toHaveBeenCalledWith("c1", "p2", null);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("con cambios sin guardar, cambiar de pista pregunta: «Seguir editando» se queda y «Descartar y cambiar» se va", async () => {
      renderPage();
      fireEvent.change(await screen.findByDisplayValue("12.5"), { target: { value: "99" } });

      fireEvent.click(screen.getByRole("button", { name: "Pista 2" }));
      let dialog = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios de los precios?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(screen.getByDisplayValue("99")).toBeInTheDocument();
      expect(pricing.list).not.toHaveBeenCalledWith("c1", "p2", null);

      fireEvent.click(screen.getByRole("button", { name: "Pista 2" }));
      dialog = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios de los precios?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Descartar y cambiar" }));
      expect(await screen.findByDisplayValue("15")).toBeInTheDocument();
      expect(screen.queryByDisplayValue("99")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    });

    it("con cambios sin guardar, cambiar de temporada también pregunta", async () => {
      renderPage();
      fireEvent.change(await screen.findByDisplayValue("12.5"), { target: { value: "99" } });
      fireEvent.click(screen.getByRole("button", { name: "Verano" }));
      expect(await screen.findByRole("alertdialog", { name: "¿Descartar los cambios de los precios?" })).toBeInTheDocument();
      expect(pricing.list).not.toHaveBeenCalledWith("c1", "p1", "s1");
    });

    it("«Aplicar a todas las pistas» sustituye los de todas con la cuadrícula escrita y suelta el borrador", async () => {
      pricing.replaceMany.mockResolvedValue([]);
      renderPage();
      fireEvent.change(await screen.findByDisplayValue("12.5"), { target: { value: "14" } });
      fireEvent.click(screen.getByRole("button", { name: /Aplicar a todas las pistas/ }));
      const dialog = await screen.findByRole("alertdialog", { name: "¿Aplicar a todas las pistas?" });
      expect(dialog).toHaveTextContent("Sustituye los precios base de 2 pistas");
      fireEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));

      await waitFor(() =>
        expect(pricing.replaceMany).toHaveBeenCalledWith("c1", {
          courtIds: ["p1", "p2"],
          slots: [expect.objectContaining({ priceCents: 1400 })],
        }),
      );
      await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument());
    });

    it("si el back no aplica a alguna pista, lo dice entero y no cambia nada", async () => {
      pricing.replaceMany.mockRejectedValue({ response: { data: { message: "Pista 2 no ofrece 120 min" } } });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: /Aplicar a todas las pistas/ }));
      const dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
      await waitFor(() =>
        expect(toastMock.error).toHaveBeenCalledWith("No se ha aplicado a ninguna pista. Pista 2 no ofrece 120 min", {
          duration: 10000,
        }),
      );
    });
  });
});

describe("Precios — temporadas, ofertas y descuento", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.mocked(adminService.courts.list).mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }] as never);
    accessMock.can.mockReturnValue(true);
    pricing.list.mockResolvedValue([{ ...SLOT, priceCents: 1250 }]);
    svc.courtDurations.list.mockResolvedValue([{ id: "d1", courtId: "p1", minutes: 90, isDefault: true }]);
    svc.operatingHours.list.mockResolvedValue([]);
    svc.seasons.list.mockResolvedValue([]);
    svc.priceOffers.list.mockResolvedValue([]);
    svc.config.get.mockResolvedValue({ memberDiscountPercent: 10 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("una temporada nueva se crea con su nombre y fechas, y queda elegida", async () => {
    svc.seasons.create.mockResolvedValue({ ...VERANO, id: "s9" });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nueva temporada/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nueva temporada" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Verano" } });
    fireEvent.change(dialog.getByLabelText("Desde"), { target: { value: "2027-06-21" } });
    fireEvent.change(dialog.getByLabelText("Hasta (incluido)"), { target: { value: "2027-09-20" } });
    svc.seasons.list.mockResolvedValue([{ ...VERANO, id: "s9" }]);
    fireEvent.click(dialog.getByRole("button", { name: "Guardar temporada" }));

    await waitFor(() =>
      expect(svc.seasons.create).toHaveBeenCalledWith("c1", { name: "Verano", startDate: "2027-06-21", endDate: "2027-09-20" }),
    );
    await waitFor(() => expect(pricing.list).toHaveBeenCalledWith("c1", "p1", "s9"));
    expect(toastMock.success).toHaveBeenCalledWith("Temporada creada");
  });

  it("una temporada sin nombre o con el fin antes del inicio no se manda", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nueva temporada/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nueva temporada" }));
    fireEvent.click(dialog.getByRole("button", { name: "Guardar temporada" }));
    expect(toastMock.error).toHaveBeenCalledWith("Pon nombre, fecha de inicio y fecha de fin");

    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Verano" } });
    fireEvent.change(dialog.getByLabelText("Desde"), { target: { value: "2027-09-20" } });
    fireEvent.change(dialog.getByLabelText("Hasta (incluido)"), { target: { value: "2027-06-21" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar temporada" }));
    expect(toastMock.error).toHaveBeenCalledWith("La fecha de inicio no puede ser posterior a la de fin");
    expect(svc.seasons.create).not.toHaveBeenCalled();
  });

  it("editar una temporada carga sus datos y manda el cambio a esa", async () => {
    svc.seasons.list.mockResolvedValue([VERANO]);
    svc.seasons.update.mockResolvedValue(VERANO);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Verano" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Editar temporada" }));
    expect(dialog.getByLabelText("Nombre")).toHaveValue("Verano");
    expect(dialog.getByLabelText("Desde")).toHaveValue("2027-06-21");
    fireEvent.change(dialog.getByLabelText("Hasta (incluido)"), { target: { value: "2027-09-30" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar temporada" }));
    await waitFor(() =>
      expect(svc.seasons.update).toHaveBeenCalledWith("c1", "s1", { name: "Verano", startDate: "2027-06-21", endDate: "2027-09-30" }),
    );
  });

  it("las ofertas salen con su descuento, a quién y cuándo; borrar una pide confirmar", async () => {
    svc.priceOffers.list.mockResolvedValue([
      { id: "o1", clubId: "c1", name: "Mañanas de agosto", startDate: "2027-08-01", endDate: "2027-08-31",
        daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "14:00", courtIds: ["p1"], discountPercent: 20, membersOnly: true },
    ]);
    svc.priceOffers.remove.mockResolvedValue(undefined);
    renderPage();
    const row = within(await screen.findByRole("row", { name: /Mañanas de agosto/ }));
    expect(row.getByText("-20 %")).toBeInTheDocument();
    expect(row.getByText("Solo socios")).toBeInTheDocument();
    expect(row.getByText("Laborables · 09:00–14:00")).toBeInTheDocument();
    expect(row.getByText("Pista 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Borrar Mañanas de agosto" }));
    expect(svc.priceOffers.remove).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Borrar oferta" }));
    await waitFor(() => expect(svc.priceOffers.remove).toHaveBeenCalledWith("c1", "o1"));
  });

  it("editar una oferta carga sus valores y la guarda en esa", async () => {
    svc.priceOffers.list.mockResolvedValue([
      { id: "o1", clubId: "c1", name: "Mañanas de agosto", startDate: "2027-08-01", endDate: "2027-08-31",
        daysOfWeek: [1, 2], startTime: "09:00", endTime: "14:00", courtIds: [], discountPercent: 20, membersOnly: false },
    ]);
    svc.priceOffers.update.mockResolvedValue({});
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Mañanas de agosto" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Editar oferta" }));
    expect(dialog.getByLabelText("Descuento (%)")).toHaveValue(20);
    expect(dialog.getByRole("button", { name: "Lun", pressed: true })).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Mié", pressed: false })).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText("Descuento (%)"), { target: { value: "25" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar oferta" }));
    await waitFor(() =>
      expect(svc.priceOffers.update).toHaveBeenCalledWith("c1", "o1", expect.objectContaining({ discountPercent: 25, daysOfWeek: [1, 2] })),
    );
  });

  it("una oferta para unas pistas pide elegir al menos una", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nueva oferta/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nueva oferta" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Valle" } });
    fireEvent.change(dialog.getByLabelText("Desde"), { target: { value: "2027-08-01" } });
    fireEvent.change(dialog.getByLabelText("Hasta (incluido)"), { target: { value: "2027-08-31" } });
    fireEvent.change(dialog.getByLabelText("Descuento (%)"), { target: { value: "10" } });
    fireEvent.click(dialog.getByRole("checkbox", { name: "Todas las pistas" }));
    fireEvent.click(dialog.getByRole("button", { name: "Guardar oferta" }));
    expect(toastMock.error).toHaveBeenCalledWith("Elige al menos una pista");
    expect(svc.priceOffers.create).not.toHaveBeenCalled();
  });

  it("sin ofertas lo dice", async () => {
    renderPage();
    expect(await screen.findByText("Aún no hay ofertas")).toBeInTheDocument();
  });

  it("el descuento de socios solo se aplica con un entero de 0 a 100, y dice cuál es el error", async () => {
    renderPage();
    const input = await screen.findByLabelText("Descuento para socios (%)");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(await screen.findByText("Un número entero de 0 a 100")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.queryByText("Un número entero de 0 a 100")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeEnabled();
  });

  it("si no llega el descuento de socios, lo dice y no enseña un campo con un valor inventado", async () => {
    svc.config.get.mockRejectedValueOnce(new Error("caído"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar el descuento de socios")).toBeInTheDocument();
    expect(screen.queryByLabelText("Descuento para socios (%)")).not.toBeInTheDocument();
  });
});
