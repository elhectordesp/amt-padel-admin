/**
 * «Socios del club» de Cuentas en el tema A: la baja de un socio con la tesorería
 * encendida (confirma con lo que queda pendiente y ofrece «Saldar ahora»), sin
 * saldo o con la tesorería apagada (como siempre), alta, cambio de nombre,
 * reactivar y permisos; y las partes del reparto entre los socios (juegos con
 * fecha, a partes iguales o con porcentajes, aviso al salir). Mismos casos que
 * `accounts-partners-section.test.tsx` y la parte de partes de
 * `accounts-profit-section.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const access = vi.hoisted(() => ({ write: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: ["OWNER"], can: (_a: string, level = "read") => (level === "write" ? access.write : true) }),
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn(), create: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const treasury = vi.hoisted(() => ({ summary: vi.fn(), transfers: { create: vi.fn() } }));
vi.mock("@/lib/services/treasury", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/treasury")>()),
  treasuryService: treasury,
}));
const prof = vi.hoisted(() => ({ partnerShares: { get: vi.fn(), set: vi.fn() } }));
vi.mock("@/lib/services/profit", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/profit")>()),
  profitService: prof,
}));
vi.mock("@/lib/use-club-time-zone", () => ({ useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }) }));

import { Partners } from "@/components/admin/cuentas-a/partners";
import { PartnerShares } from "@/components/admin/cuentas-a/partner-shares";
import { toast } from "@/lib/toast";

const summary = (partners: { partnerId: string; name: string; active: boolean; heldCents: number; accountCents: number }[]) => ({
  started: true, startDate: "2026-11-01", today: "2026-11-25",
  places: partners.flatMap((p) => [
    { place: "PARTNER_HELD", partnerId: p.partnerId, label: `Guardado por ${p.name}`, balanceCents: p.heldCents, lastCount: null },
    { place: "PARTNER_ACCOUNT", partnerId: p.partnerId, label: `Cuenta de ${p.name} con el club`, balanceCents: p.accountCents, lastCount: null },
  ]).concat([
    { place: "CASH", partnerId: null as unknown as string, label: "Caja", balanceCents: 100000, lastCount: null },
    { place: "BANK", partnerId: null as unknown as string, label: "Banco", balanceCents: 100000, lastCount: null },
  ]),
  totalCents: 0, partners, unplaced: { count: 0, cents: 0 }, fundCents: 0,
});

function wrap(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}
const renderSection = (treasuryOn: boolean) => wrap(<Partners clubId="c1" treasuryOn={treasuryOn} />);

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: segmentados, ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  access.write = true;
  accounts.partners.list.mockResolvedValue([
    { id: "s1", name: "Marta", active: true },
    { id: "s2", name: "Luis", active: true },
    { id: "s3", name: "Antiguo", active: false },
  ]);
  accounts.partners.create.mockResolvedValue({ id: "s4", name: "Nuevo", active: true });
  accounts.partners.update.mockResolvedValue({});
  treasury.summary.mockResolvedValue(summary([
    { partnerId: "s1", name: "Marta", active: true, heldCents: 20000, accountCents: 0 },
    { partnerId: "s2", name: "Luis", active: true, heldCents: 0, accountCents: 0 },
    { partnerId: "s3", name: "Antiguo", active: false, heldCents: 0, accountCents: 5000 },
  ]));
  prof.partnerShares.get.mockResolvedValue({ sets: [], lockedUntil: null });
  prof.partnerShares.set.mockResolvedValue(undefined);
});

/** La fila de un socio de la lista, ya cargada. */
const rowOf = async (name: string) => {
  const table = await screen.findByRole("table", { name: "Socios del club" });
  return within(table).getByRole("rowheader", { name: new RegExp(name) }).closest("tr") as HTMLElement;
};
/** El botón «Dar de baja» de la fila de un socio. */
const leaveOf = async (name: string) => within(await rowOf(name)).getByRole("button", { name: `Dar de baja a ${name}` });

describe("lista", () => {
  it("enseña a cada socio, con «De baja» en el que ya no está, y la acción que toca en cada fila", async () => {
    renderSection(false);
    const marta = await rowOf("Marta");
    expect(marta).not.toHaveTextContent("De baja");
    expect(within(marta).getByRole("button", { name: "Dar de baja a Marta" })).toBeInTheDocument();
    const antiguo = await rowOf("Antiguo");
    expect(antiguo).toHaveTextContent("De baja");
    expect(within(antiguo).getByRole("button", { name: "Reactivar a Antiguo" })).toBeInTheDocument();
    // Un socio no se borra: se da de baja
    expect(screen.queryByRole("button", { name: /Borrar/ })).not.toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto, y si falla deja reintentar", async () => {
    accounts.partners.list.mockRejectedValueOnce(new Error("x"));
    renderSection(false);
    expect(await screen.findByText("No se pudieron cargar los socios")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await rowOf("Marta")).toBeInTheDocument();
  });

  it("sin socios, lo explica", async () => {
    accounts.partners.list.mockResolvedValue([]);
    renderSection(false);
    expect(await screen.findByText("Todavía no hay ningún socio")).toBeInTheDocument();
  });
});

describe("dar de baja con la tesorería encendida", () => {
  it("pide el resumen de Tesorería y, si guarda dinero del club, confirma con lo pendiente antes de dar de baja", async () => {
    renderSection(true);
    const button = await leaveOf("Marta");
    await waitFor(() => expect(button).toBeEnabled());
    expect(treasury.summary).toHaveBeenCalledWith("c1");
    fireEvent.click(button);
    const dialog = await screen.findByRole("alertdialog", { name: "¿Dar de baja a Marta?" });
    expect(dialog).toHaveTextContent("Marta guarda 200,00 € del club. Podrás saldarlo después.");
    expect(accounts.partners.update).not.toHaveBeenCalled();
    // La opción segura lleva el foco
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();

    // Cancelar no toca nada
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(accounts.partners.update).not.toHaveBeenCalled();

    // Confirmar sí
    fireEvent.click(await leaveOf("Marta"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s1", { active: false }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    // Tesorería se entera de la baja: el resumen se vuelve a pedir
    await waitFor(() => expect(treasury.summary).toHaveBeenCalledTimes(2));
  });

  it("tras la baja avisa de lo pendiente y «Saldar ahora» abre el diálogo de saldar", async () => {
    // Tras la baja, el resumen ya trae a Marta de baja con su efectivo
    treasury.summary
      .mockResolvedValueOnce(summary([{ partnerId: "s1", name: "Marta", active: true, heldCents: 20000, accountCents: 0 }]))
      .mockResolvedValue(summary([{ partnerId: "s1", name: "Marta", active: false, heldCents: 20000, accountCents: 0 }]));
    accounts.partners.list
      .mockResolvedValueOnce([{ id: "s1", name: "Marta", active: true }])
      .mockResolvedValue([{ id: "s1", name: "Marta", active: false }]);
    renderSection(true);
    const button = await leaveOf("Marta");
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Dar de baja" }));
    const aviso = await screen.findByText("Marta está de baja");
    const banner = aviso.closest("[data-slot=banner]") as HTMLElement;
    expect(banner).toHaveTextContent("Queda pendiente: Marta guarda 200,00 € del club.");
    fireEvent.click(within(banner).getByRole("button", { name: "Saldar ahora" }));
    const dialog = await screen.findByRole("dialog", { name: "Saldar a Marta" });
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("200,00");
    // El aviso se puede cerrar
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(banner).getByRole("button", { name: "Cerrar aviso" }));
    expect(screen.queryByText("Marta está de baja")).not.toBeInTheDocument();
  });

  it("dice con palabras si tiene dinero del club o si el club le debe", async () => {
    treasury.summary.mockResolvedValue(summary([
      { partnerId: "s1", name: "Marta", active: true, heldCents: 0, accountCents: 12000 },
      { partnerId: "s2", name: "Luis", active: true, heldCents: 0, accountCents: -8000 },
    ]));
    renderSection(true);
    const marta = await leaveOf("Marta");
    await waitFor(() => expect(marta).toBeEnabled());
    fireEvent.click(marta);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Marta tiene 120,00 € del club. Podrás saldarlo");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    fireEvent.click(await leaveOf("Luis"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("El club le debe 80,00 € a Luis. Podrás saldarlo");
  });

  it("cuenta las dos cosas cuando las hay", async () => {
    treasury.summary.mockResolvedValue(summary([
      { partnerId: "s1", name: "Marta", active: true, heldCents: 20000, accountCents: -8000 },
    ]));
    renderSection(true);
    const marta = await leaveOf("Marta");
    await waitFor(() => expect(marta).toBeEnabled());
    fireEvent.click(marta);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Marta guarda 200,00 € del club y el club le debe 80,00 €.");
  });

  it("sin saldo se da de baja directamente, sin preguntar", async () => {
    renderSection(true);
    const luis = await leaveOf("Luis");
    await waitFor(() => expect(luis).toBeEnabled());
    fireEvent.click(luis);
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s2", { active: false }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("con la tesorería sin empezar tampoco hay nada que avisar", async () => {
    treasury.summary.mockResolvedValue({ started: false });
    renderSection(true);
    const marta = await leaveOf("Marta");
    await waitFor(() => expect(marta).toBeEnabled());
    fireEvent.click(marta);
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s1", { active: false }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("hasta que llega el resumen no se puede dar de baja: el aviso depende de él", async () => {
    treasury.summary.mockReturnValue(new Promise(() => {}));
    renderSection(true);
    const marta = await leaveOf("Marta");
    expect(marta).toBeDisabled();
    fireEvent.click(marta);
    expect(accounts.partners.update).not.toHaveBeenCalled();
  });

  it("si falla la carga del resumen no se sabe lo que queda pendiente: no se da de baja a nadie, lo dice y deja reintentar", async () => {
    treasury.summary.mockRejectedValueOnce(new Error("x"));
    renderSection(true);
    const marta = await leaveOf("Marta");
    expect(await screen.findByText("No se pudo cargar lo que guarda cada socio")).toBeInTheDocument();
    expect(marta).toBeDisabled();
    expect(await leaveOf("Luis")).toBeDisabled();
    fireEvent.click(marta);
    expect(accounts.partners.update).not.toHaveBeenCalled();

    // Al reintentar y llegar el resumen, vuelve a poder darse de baja, con su aviso
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(marta).toBeEnabled());
    expect(screen.queryByText("No se pudo cargar lo que guarda cada socio")).not.toBeInTheDocument();
    fireEvent.click(marta);
    expect(await screen.findByRole("alertdialog", { name: "¿Dar de baja a Marta?" })).toBeInTheDocument();
    expect(accounts.partners.update).not.toHaveBeenCalled();
  });

  it("con la tesorería apagada no hay resumen que esperar ni aviso de fallo", async () => {
    renderSection(false);
    expect(await leaveOf("Marta")).toBeEnabled();
    expect(treasury.summary).not.toHaveBeenCalled();
    expect(screen.queryByText("No se pudo cargar lo que guarda cada socio")).not.toBeInTheDocument();
  });

  it("si el back rechaza la baja, lo dice y cierra la pregunta", async () => {
    accounts.partners.update.mockRejectedValue(Object.assign(new Error("No se pudo"), { code: "ACCOUNTS_PARTNER_NOT_FOUND" }));
    renderSection(true);
    const marta = await leaveOf("Marta");
    await waitFor(() => expect(marta).toBeEnabled());
    fireEvent.click(marta);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Marta está de baja")).not.toBeInTheDocument();
  });
});

describe("socio de baja con saldo", () => {
  it("la fila dice lo pendiente y «Saldar ahora» abre el diálogo de saldar de ese socio", async () => {
    renderSection(true);
    const antiguo = await rowOf("Antiguo");
    expect(antiguo).toHaveTextContent("Pendiente de saldar");
    expect(antiguo).toHaveTextContent("Tiene 50,00 € del club");
    fireEvent.click(await within(antiguo).findByRole("button", { name: "Saldar ahora a Antiguo" }));
    const dialog = await screen.findByRole("dialog", { name: "Saldar a Antiguo" });
    expect(within(dialog).getByLabelText("Importe")).toHaveValue("50,00");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saldo" }));
    await waitFor(() => expect(treasury.transfers.create).toHaveBeenCalledWith("c1", expect.objectContaining({
      amountCents: 5000, from: { place: "PARTNER_ACCOUNT", partnerId: "s3" }, to: { place: "BANK" },
    })));
  });

  it("si el back rechaza el saldo, enseña su mensaje y deja el diálogo abierto", async () => {
    treasury.transfers.create.mockRejectedValue(
      Object.assign(new Error("Antiguo está de baja: solo se le puede saldar 50,00 € de lo que tiene"), { code: "TREASURY_PARTNER_INACTIVE" }),
    );
    renderSection(true);
    fireEvent.click(await within(await rowOf("Antiguo")).findByRole("button", { name: "Saldar ahora a Antiguo" }));
    const dialog = await screen.findByRole("dialog", { name: "Saldar a Antiguo" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar saldo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Antiguo está de baja: solo se le puede saldar 50,00 € de lo que tiene"));
    expect(screen.getByRole("dialog", { name: "Saldar a Antiguo" })).toBeInTheDocument();
  });

  it("reactivarlo no pregunta nada, aunque tenga saldo", async () => {
    const user = userEvent.setup();
    renderSection(true);
    const antiguo = await rowOf("Antiguo");
    await user.click(await within(antiguo).findByRole("button", { name: "Más acciones de Antiguo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Reactivar" }));
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s3", { active: true }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("sin saldo, el socio de baja solo ofrece reactivar", async () => {
    treasury.summary.mockResolvedValue(summary([{ partnerId: "s3", name: "Antiguo", active: false, heldCents: 0, accountCents: 0 }]));
    renderSection(true);
    const antiguo = await rowOf("Antiguo");
    expect(antiguo).not.toHaveTextContent("Pendiente de saldar");
    fireEvent.click(within(antiguo).getByRole("button", { name: "Reactivar a Antiguo" }));
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s3", { active: true }));
    expect(screen.queryByRole("button", { name: /Saldar ahora/ })).not.toBeInTheDocument();
  });
});

describe("con la tesorería apagada", () => {
  it("no pide el resumen, da de baja como siempre y no hay partes del reparto", async () => {
    renderSection(false);
    const marta = await leaveOf("Marta");
    expect(marta).toBeEnabled();
    fireEvent.click(marta);
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s1", { active: false }));
    expect(treasury.summary).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(prof.partnerShares.get).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Reparto entre los socios" })).not.toBeInTheDocument();
    // Un socio de baja no lleva «Saldar ahora» sin tesorería
    expect(screen.queryByRole("button", { name: /Saldar ahora/ })).not.toBeInTheDocument();
  });
});

describe("alta y cambio de nombre", () => {
  it("añade un socio, limpia el campo y refresca la lista", async () => {
    renderSection(false);
    await rowOf("Marta");
    const add = screen.getByRole("button", { name: "Añadir socio" });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Nombre del nuevo socio"), { target: { value: "  Nuevo  " } });
    fireEvent.click(add);
    await waitFor(() => expect(accounts.partners.create).toHaveBeenCalledWith("c1", "Nuevo"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Socio añadido"));
    await waitFor(() => expect(screen.getByLabelText("Nombre del nuevo socio")).toHaveValue(""));
    await waitFor(() => expect(accounts.partners.list).toHaveBeenCalledTimes(2));
  });

  it("si el back rechaza el alta, enseña su texto", async () => {
    accounts.partners.create.mockRejectedValue(Object.assign(new Error("x"), { code: "ACCOUNTS_PARTNER_DUPLICATE" }));
    renderSection(false);
    await rowOf("Marta");
    fireEvent.change(screen.getByLabelText("Nombre del nuevo socio"), { target: { value: "Marta" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir socio" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("cambia el nombre desde «⋯», sin guardar un nombre vacío", async () => {
    const user = userEvent.setup();
    renderSection(false);
    const marta = await rowOf("Marta");
    await user.click(within(marta).getByRole("button", { name: "Más acciones de Marta" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cambiar el nombre" }));
    const dialog = await screen.findByRole("dialog", { name: "Cambiar el nombre" });
    const input = within(dialog).getByLabelText("Nombre del socio");
    expect(input).toHaveValue("Marta");
    fireEvent.change(input, { target: { value: "  " } });
    expect(within(dialog).getByRole("button", { name: "Guardar el nombre" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "Marta Díaz" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar el nombre" }));
    await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s1", { name: "Marta Díaz" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cambiar el nombre" })).not.toBeInTheDocument());
  });
});

describe("permisos", () => {
  it("sin permiso de escritura se ve la lista, pero no hay alta ni baja ni saldar", async () => {
    access.write = false;
    renderSection(true);
    const antiguo = await rowOf("Antiguo");
    expect(antiguo).toHaveTextContent("Pendiente de saldar");
    expect(screen.queryByRole("button", { name: /Dar de baja/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Saldar ahora/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reactivar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Añadir socio" })).not.toBeInTheDocument();
  });
});

// ── Partes del reparto entre los socios ──────────────────────────────────────

describe("partes de los socios", () => {
  const renderShares = () => wrap(<PartnerShares clubId="c1" />);

  beforeEach(() => {
    accounts.partners.list.mockResolvedValue([{ id: "a", name: "Ana", active: true }, { id: "b", name: "Bea", active: true }]);
    prof.partnerShares.get.mockResolvedValue({
      sets: [{
        fromMonth: "2026-09",
        shares: [{ partnerId: "a", name: "Ana", active: true, shareBps: 5000 }, { partnerId: "b", name: "Bea", active: true, shareBps: 5000 }],
      }],
      lockedUntil: "2026-10",
    });
  });

  it("propone empezar el mes siguiente al último repartido y enseña los juegos de antes", async () => {
    renderShares();
    expect(await screen.findByLabelText("Desde el mes")).toHaveValue("2026-11");
    expect(screen.getByText(/Ya hay repartos hasta octubre de 2026/)).toBeInTheDocument();
    const previas = screen.getByRole("region", { name: "Partes anteriores" });
    expect(previas).toHaveTextContent("Desde septiembre de 2026");
    expect(previas).toHaveTextContent("Ana 50 % · Bea 50 %");
  });

  it("mientras carga enseña el esqueleto y si falla deja reintentar", async () => {
    prof.partnerShares.get.mockRejectedValueOnce(new Error("x"));
    renderShares();
    expect(await screen.findByText("No se pudieron cargar las partes de los socios")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByLabelText("Desde el mes")).toBeInTheDocument();
  });

  it("sin socios activos, lo dice", async () => {
    accounts.partners.list.mockResolvedValue([{ id: "z", name: "Zoe", active: false }]);
    renderShares();
    expect(await screen.findByText("Añade al menos un socio activo para repartir el beneficio.")).toBeInTheDocument();
  });

  it("a partes iguales se guarda con los puntos básicos y el mes", async () => {
    prof.partnerShares.get.mockResolvedValue({ sets: [], lockedUntil: null });
    accounts.partners.list.mockResolvedValue([
      { id: "a", name: "Ana", active: true }, { id: "b", name: "Bea", active: true }, { id: "c", name: "Cai", active: true },
    ]);
    renderShares();
    expect(await screen.findByRole("radio", { name: "A partes iguales" })).toBeChecked();
    expect(screen.getByText(/33,34 %, 33,33 %, 33,33 %/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Desde el mes"), { target: { value: "2026-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar partes" }));
    await waitFor(() => expect(prof.partnerShares.set).toHaveBeenCalledWith("c1", {
      fromMonth: "2026-12",
      shares: [{ partnerId: "a", shareBps: 3334 }, { partnerId: "b", shareBps: 3333 }, { partnerId: "c", shareBps: 3333 }],
    }));
    expect(toast.success).toHaveBeenCalledWith("Partes guardadas");
  });

  it("un mes que no pasa del último repartido no deja guardar", async () => {
    renderShares();
    fireEvent.change(await screen.findByLabelText("Desde el mes"), { target: { value: "2026-10" } });
    expect(screen.getAllByText(/las partes solo pueden empezar después/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Guardar partes" })).toBeDisabled();
  });

  it("si ya hay un juego desde ese mes avisa de que se sustituye", async () => {
    prof.partnerShares.get.mockResolvedValue({
      sets: [{ fromMonth: "2026-12", shares: [{ partnerId: "a", name: "Ana", active: true, shareBps: 5000 }] }],
      lockedUntil: null,
    });
    renderShares();
    fireEvent.change(await screen.findByLabelText("Desde el mes"), { target: { value: "2026-12" } });
    expect(await screen.findByText(/al guardar se sustituyen/)).toBeInTheDocument();
  });

  it("el 409 de repartos hechos sale con su frase", async () => {
    prof.partnerShares.set.mockRejectedValue(Object.assign(new Error("x"), { code: "PROFIT_SHARES_LOCKED" }));
    renderShares();
    fireEvent.click(await screen.findByRole("button", { name: "Guardar partes" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/solo pueden empezar después del último mes repartido/)));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un socio de baja sigue en la lista de juegos con su etiqueta", async () => {
    prof.partnerShares.get.mockResolvedValue({
      sets: [{
        fromMonth: "2026-09",
        shares: [{ partnerId: "a", name: "Ana", active: true, shareBps: 5000 }, { partnerId: "z", name: "Zoe", active: false, shareBps: 5000 }],
      }],
      lockedUntil: null,
    });
    renderShares();
    expect(await screen.findByRole("region", { name: "Partes anteriores" })).toHaveTextContent("Zoe (de baja) 50 %");
  });

  it("con porcentajes tienen que sumar 100 y se guardan en puntos básicos", async () => {
    renderShares();
    // Con un juego anterior, el formulario parte de sus porcentajes
    expect(await screen.findByRole("radio", { name: "Con porcentajes" })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Porcentaje de Ana" })).toHaveValue("50");
    fireEvent.change(screen.getByRole("textbox", { name: "Porcentaje de Ana" }), { target: { value: "60" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Porcentaje de Bea" }), { target: { value: "30" } });
    expect(screen.getByText(/suman 90 %/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar partes" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Porcentaje de Bea" }), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar partes" }));
    await waitFor(() => expect(prof.partnerShares.set).toHaveBeenCalledWith("c1", {
      fromMonth: "2026-11",
      shares: [{ partnerId: "a", shareBps: 6000 }, { partnerId: "b", shareBps: 4000 }],
    }));
  });

  it("sin permiso de escritura no hay botón de guardar ni se pueden tocar los campos", async () => {
    access.write = false;
    renderShares();
    expect(await screen.findByLabelText("Desde el mes")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar partes" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Porcentaje de Ana" })).toBeDisabled();
  });

  it("con cambios sin guardar, un enlace de la página pregunta antes de salir", async () => {
    wrap(
      <>
        <a href="/mi-club/otra-cosa">Ir a otra pantalla</a>
        <PartnerShares clubId="c1" />
      </>,
    );
    // Sin cambios, el enlace no pregunta nada
    await screen.findByLabelText("Desde el mes");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Porcentaje de Ana" }), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("link", { name: "Ir a otra pantalla" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" });
    expect(dialog).toHaveTextContent("las partes que no hayas guardado se perderán");
    fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByRole("textbox", { name: "Porcentaje de Ana" })).toHaveValue("60");
  });
});
