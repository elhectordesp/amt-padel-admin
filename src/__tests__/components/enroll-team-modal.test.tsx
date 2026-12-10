/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Inscribir una pareja desde el panel (D2): los buscadores de los dos
 * jugadores solo ofrecen a quien puede jugar la categoría elegida (masculina,
 * jugadores; femenina, jugadoras; mixta, del otro género que su pareja;
 * general y junior, cualquiera), con una pista para quien no sale por no
 * tener el género en su ficha. Si aun así el back lo rechaza, se enseña su
 * aviso.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: {
    players:       { list: vi.fn(), create: vi.fn() },
    // La lista de inscritos la lee el modal al abrirse (para marcar a quien ya está inscrito): sin nadie por defecto
    registrations: { enroll: vi.fn(), list: vi.fn(async () => []) },
  },
  invalidateRegistrations: vi.fn(),
  registrationsQK: { list: (id: string) => ["registrations", id] },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
// Con club y escritura en «customers», los buscadores piden también los clientes sin app (darle de alta une su ficha)
const access = vi.hoisted(() => ({ customers: ["read", "write"] as string[] }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: null,
    can: (area: string, level = "read") => (area === "customers" ? access.customers.includes(level) : true),
  }),
}));
const customersSvc = vi.hoisted(() => ({
  list: vi.fn(async () => ({ items: [] as unknown[], total: 0, page: 1, pageSize: 5 })),
}));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customersSvc,
}));
// El cobro de siempre tiene sus propios tests: aquí solo importa qué inscripción y cómo se abre
vi.mock("@/components/admin/pay-pair-modal", () => ({
  default: ({ registration, tournamentId, clubId, perPlayer, onClose }: any) => (
    <div>
      <p>modal-cobro {registration.id} {tournamentId} {clubId} {perPlayer ? "por-jugador" : "por-pareja"}</p>
      <button onClick={onClose}>cerrar-cobro</button>
    </div>
  ),
}));

import { EnrollTeamModal } from "../../../components/admin/enroll-team-modal";
import { adminService } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const LUIS  = { id: "u-luis",  name: "Luis Mora", gender: "M", level: "3a", points: 40 };
const CARLA = { id: "u-carla", name: "Carla Gil", gender: "F", level: "3a", points: 30 };

const category = (id: string, gender: string) =>
  ({ id, gender, level: "3a", totalSpots: 8, occupiedCount: 0, confirmedCount: 0, waitlistCount: 0 });
const TOURNAMENT: any = {
  id: "t1",
  name: "Open de otoño",
  status: "OPEN",
  categories: [category("c-f", "F"), category("c-mx", "MX"), category("c-g", "G"), category("c-m", "M")],
};

const list = vi.mocked(adminService.players.list);
const searchBoxes = () => screen.getAllByPlaceholderText("Buscar por nombre o email…");
const pickCategory = (id: string) => fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: id } });
// La sección de un jugador («Jugador 1» o «Jugador 2»): su buscador, sus resultados y su aviso
const slot = (label: string) => within(screen.getByText(label).parentElement!);
const SEARCH = "Buscar por nombre o email…";

function renderModal(tournament: any = TOURNAMENT) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <EnrollTeamModal tournament={tournament} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, qc };
}

describe("EnrollTeamModal — quién sale en los buscadores por su género", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.mockImplementation(async (params) =>
      ({ data: params?.gender === "M" ? [LUIS] : params?.gender === "F" ? [CARLA] : [LUIS, CARLA] }) as any,
    );
  });

  it("femenina: los dos buscadores piden jugadoras y dicen qué hacer si falta alguien", async () => {
    renderModal();
    pickCategory("c-f");

    expect(screen.getAllByText(
      "Femenina: solo salen jugadoras con el género en su ficha. Si falta alguien, ponle el género en su ficha.",
    )).toHaveLength(2);
    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    expect(await screen.findByRole("button", { name: /Carla Gil/ })).toHaveTextContent("Fem. · 3ª");
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith({ q: "Car", gender: "F", pageSize: 8 });
  });

  it("mixta: sin pareja elegida, jugadores y jugadoras; con un jugador, su pareja se busca entre jugadoras", async () => {
    renderModal();
    pickCategory("c-mx");

    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });
    fireEvent.click(await screen.findByRole("button", { name: /Luis Mora/ }));
    expect(list).toHaveBeenCalledWith({ q: "Lu", gender: "M", pageSize: 8 });
    expect(list).toHaveBeenCalledWith({ q: "Lu", gender: "F", pageSize: 8 });

    list.mockClear();
    expect(screen.getByText(/^Mixta, un jugador y una jugadora: solo salen jugadoras con el género/)).toBeInTheDocument();
    fireEvent.change(searchBoxes()[1], { target: { value: "Car" } });
    await screen.findByRole("button", { name: /Carla Gil/ });
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith({ q: "Car", gender: "F", pageSize: 8 });
  });

  it("mixta: si el otro se eligió en una general y no tiene género, avisa de que así no puede jugarla y su pareja se busca entre los dos", async () => {
    // El back lo manda con gender 'M' y hasGender false
    const LEO = { id: "u-leo", name: "Leo Martín", gender: "M", hasGender: false, level: "3a", points: 10 };
    list.mockImplementation(async (params) =>
      ({ data: params?.gender === "M" ? [LUIS] : params?.gender === "F" ? [CARLA] : [LEO, LUIS, CARLA] }) as any,
    );
    renderModal();
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Leo" } });
    const leo = await screen.findByRole("button", { name: /Leo Martín/ });
    // «Sin género», no la «M» de relleno
    expect(leo).toHaveTextContent("Sin género · 3ª");
    fireEvent.click(leo);
    expect(slot("Jugador 1").getByText(/^Sin género · 3ª/)).toBeInTheDocument();
    // En la general puede jugar
    expect(screen.queryByText(/no tiene el género en su ficha:/)).not.toBeInTheDocument();

    pickCategory("c-mx");
    expect(slot("Jugador 1").getByText(
      "\"Leo Martín\" no tiene el género en su ficha: indícalo aquí para que pueda jugar una categoría mixta.",
    )).toBeInTheDocument();
    // Y lo puede poner allí mismo, sin pedírselo a AMT
    expect(slot("Jugador 1").getByRole("button", { name: "Femenino" })).toBeInTheDocument();

    list.mockClear();
    expect(screen.getByText(/^Mixta, un jugador y una jugadora: solo salen jugadores y jugadoras con el género/)).toBeInTheDocument();
    fireEvent.change(searchBoxes()[1], { target: { value: "Gil" } });
    await screen.findByRole("button", { name: /Carla Gil/ });
    expect(list).toHaveBeenCalledWith({ q: "Gil", gender: "M", pageSize: 8 });
    expect(list).toHaveBeenCalledWith({ q: "Gil", gender: "F", pageSize: 8 });
  });

  it("general: cualquiera, también sin género, y sin pista", async () => {
    renderModal();
    pickCategory("c-g");

    expect(screen.queryByText(/con el género en su ficha/)).not.toBeInTheDocument();
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });
    await screen.findByRole("button", { name: /Luis Mora/ });
    expect(list).toHaveBeenCalledWith({ q: "Lu", pageSize: 8 });
  });

  it("si el back dice que al jugador le falta el género (GENDER_REQUIRED), enseña su aviso y no cierra", async () => {
    // El texto de categoryGenderError del back para un jugador desde el panel
    const message = "\"Carla Gil\" no tiene el género en su perfil: sin él no puede jugar una categoría femenina. Lo puede poner desde la app, o AMT desde su ficha.";
    vi.mocked(adminService.registrations.enroll).mockRejectedValue(new ApiError(message, 400, "GENDER_REQUIRED"));
    const { onClose } = renderModal();
    pickCategory("c-f");

    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    fireEvent.click(screen.getByRole("button", { name: /Inscribir pareja/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("EnrollTeamModal — cuando cambian los géneros que admite", () => {
  const PABLO = { id: "u-pablo", name: "Pablo Ruiz", gender: "M", level: "3a", points: 20 };

  beforeEach(() => {
    vi.clearAllMocks();
    list.mockImplementation(async (params) =>
      ({ data: params?.gender === "M" ? [LUIS, PABLO] : params?.gender === "F" ? [CARLA] : [LUIS, PABLO, CARLA] }) as any,
    );
  });

  it("mixta: si se elige a un jugador después de buscar en el otro, sus resultados se rehacen con jugadoras (no siguen los de antes)", async () => {
    renderModal();
    pickCategory("c-mx");
    // El jugador 2 busca primero: jugadores y jugadoras
    fireEvent.change(slot("Jugador 2").getByPlaceholderText(SEARCH), { target: { value: "Ru" } });
    expect(await slot("Jugador 2").findByRole("button", { name: /Pablo Ruiz/ })).toBeInTheDocument();

    fireEvent.change(slot("Jugador 1").getByPlaceholderText(SEARCH), { target: { value: "Lu" } });
    fireEvent.click(await slot("Jugador 1").findByRole("button", { name: /Luis Mora/ }));

    expect(await slot("Jugador 2").findByRole("button", { name: /Carla Gil/ })).toBeInTheDocument();
    expect(slot("Jugador 2").queryByRole("button", { name: /Pablo Ruiz/ })).not.toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith({ q: "Ru", gender: "F", pageSize: 8 });
  });

  it("al cambiar la categoría, los resultados se rehacen con su regla: de la general a la femenina, fuera los jugadores", async () => {
    renderModal();
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });
    expect(await screen.findByRole("button", { name: /Luis Mora/ })).toBeInTheDocument();

    pickCategory("c-f");
    // Los de antes se van al momento, sin esperar a la búsqueda nueva
    expect(screen.queryByRole("button", { name: /Luis Mora/ })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Carla Gil/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Luis Mora/ })).not.toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith({ q: "Lu", gender: "F", pageSize: 8 });
  });

  it("una respuesta que llega tarde, de antes de cambiar la categoría, no pisa los resultados nuevos", async () => {
    const BEA = { id: "u-bea", name: "Bea Ruiz", gender: "F", level: "3a", points: 5 };
    let answerOld!: (page: unknown) => void;
    list.mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }) as any);
    renderModal();
    pickCategory("c-f");
    fireEvent.change(searchBoxes()[0], { target: { value: "Ru" } });
    await waitFor(() => expect(list).toHaveBeenCalledWith({ q: "Ru", gender: "F", pageSize: 8 }));

    pickCategory("c-g");
    expect(await screen.findByRole("button", { name: /Pablo Ruiz/ })).toBeInTheDocument();
    await act(async () => { answerOld({ data: [BEA] }); });

    expect(screen.queryByRole("button", { name: /Bea Ruiz/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pablo Ruiz/ })).toBeInTheDocument();
  });

  it("si al cambiar la categoría los elegidos ya no encajan, lo avisa con la regla del back; si vuelven a encajar, se va", async () => {
    renderModal();
    pickCategory("c-m");
    fireEvent.change(slot("Jugador 1").getByPlaceholderText(SEARCH), { target: { value: "Lu" } });
    fireEvent.click(await slot("Jugador 1").findByRole("button", { name: /Luis Mora/ }));
    fireEvent.change(slot("Jugador 2").getByPlaceholderText(SEARCH), { target: { value: "Pa" } });
    fireEvent.click(await slot("Jugador 2").findByRole("button", { name: /Pablo Ruiz/ }));
    expect(screen.queryByText(/no puede jugarla/)).not.toBeInTheDocument();

    // Dos jugadores en la mixta: ninguno encaja con su pareja
    pickCategory("c-mx");
    expect(slot("Jugador 1").getByText(
      "\"Luis Mora\" no puede jugarla: la categoría mixta es de un jugador y una jugadora.",
    )).toBeInTheDocument();
    expect(slot("Jugador 2").getByText(
      "\"Pablo Ruiz\" no puede jugarla: la categoría mixta es de un jugador y una jugadora.",
    )).toBeInTheDocument();

    pickCategory("c-f");
    expect(slot("Jugador 1").getByText(
      "\"Luis Mora\" no puede jugarla: la categoría femenina es solo de jugadoras.",
    )).toBeInTheDocument();

    pickCategory("c-g");
    expect(screen.queryByText(/no puede jugarla/)).not.toBeInTheDocument();
  });
});

describe("EnrollTeamModal — alta confirmada en un torneo que exige el pago (B4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.mockImplementation(async () => ({ data: [CARLA] }) as any);
  });

  it("sin el pago, el 400 PAYMENT_REQUIRED_TO_CONFIRM se enseña tal cual, no cierra y no se reintenta forzando", async () => {
    const message = "El torneo exige el pago para confirmar. Falta por pagar: Carla Gil.";
    vi.mocked(adminService.registrations.enroll).mockRejectedValue(new ApiError(message, 400, "PAYMENT_REQUIRED_TO_CONFIRM"));
    const { onClose } = renderModal();
    pickCategory("c-f");

    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmada" }));
    fireEvent.click(screen.getByRole("button", { name: /Inscribir pareja/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(adminService.registrations.enroll).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(adminService.registrations.enroll).mock.calls[0][1];
    expect(payload).toMatchObject({ status: "CONFIRMED", forceEnroll: undefined });
    // El panel ya no marca pagado al inscribir: se cobra con el cobro de siempre
    expect(payload).not.toHaveProperty("paid");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("«No avisar a los jugadores» viene desmarcada y, marcada, se manda", async () => {
    vi.mocked(adminService.registrations.enroll).mockRejectedValue(new Error("x"));
    renderModal();
    pickCategory("c-f");
    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    const box = screen.getByRole("checkbox", { name: "No avisar a los jugadores" });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: /Inscribir pareja/ }));
    await waitFor(() => expect(adminService.registrations.enroll).toHaveBeenCalled());
    expect(vi.mocked(adminService.registrations.enroll).mock.calls[0][1]).toMatchObject({ skipPlayerNotices: true });
  });
});

describe("EnrollTeamModal — «Cobrar al inscribir»", () => {
  const enroll = vi.mocked(adminService.registrations.enroll);
  const registrationsList = vi.mocked(adminService.registrations.list);
  const CLUB_TOURNAMENT = { ...TOURNAMENT, club: { id: "club-1" } };
  // Una rueda tiene exactamente una categoría (el back lo exige): no se elige
  const CLUB_RUEDA = { ...CLUB_TOURNAMENT, kind: "RUEDA", categories: [category("c-g", "G")] };
  const ENROLLED = { registration1: { id: "r-new" }, registration2: null, status: "PENDING", movedToWaitlist: false } as any;
  // Lo que pinta la lista de inscritos: la inscripción nueva con sus jugadores y su precio
  const LISTED = [{ id: "r-old" }, { id: "r-new", user: { name: "Carla Gil" }, category: { price: 20 } }] as any;

  beforeEach(() => {
    vi.clearAllMocks();
    enroll.mockReset();
    registrationsList.mockReset();
    list.mockImplementation(async () => ({ data: [CARLA] }) as any);
  });

  /** Elige a Carla y la inscribe sola (sin pareja), en la categoría femenina si hay varias que elegir. */
  async function enrollCarla({ collect = false }: { collect?: boolean } = {}) {
    if (screen.queryByRole("combobox")) pickCategory("c-f");
    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    if (collect) fireEvent.click(screen.getByRole("checkbox", { name: "Cobrar al inscribir" }));
    // «Inscribir pareja» en torneos y ligas; «Inscribir» en una rueda
    fireEvent.click(screen.getByRole("button", { name: /^Inscribir( pareja)?$/ }));
  }

  it("«Pago recibido» ya no existe: viene «Cobrar al inscribir», desmarcada", () => {
    renderModal();
    expect(screen.queryByText(/Pago recibido/)).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Cobrar al inscribir" })).not.toBeChecked();
  });

  it("sin marcarla, inscribe sin mandar `paid`, no abre ningún cobro y cierra", async () => {
    enroll.mockResolvedValue(ENROLLED);
    const { onClose } = renderModal(CLUB_TOURNAMENT);
    await enrollCarla();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(enroll.mock.calls[0][1]).not.toHaveProperty("paid");
    // La lista se pide una vez, al abrir (para marcar a los inscritos); para el cobro no se pide otra
    expect(registrationsList).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/modal-cobro/)).toBeNull();
  });

  it("marcada, inscribe sin mandar `paid` y abre el cobro de la inscripción recién creada, sin cerrar", async () => {
    enroll.mockResolvedValue(ENROLLED);
    registrationsList.mockResolvedValue(LISTED);
    const { onClose } = renderModal(CLUB_TOURNAMENT);
    await enrollCarla({ collect: true });

    // El cobro del torneo, por pareja, sobre la inscripción que se acaba de crear (no sobre otra de la lista)
    expect(await screen.findByText("modal-cobro r-new t1 club-1 por-pareja")).toBeInTheDocument();
    expect(enroll.mock.calls[0][1]).not.toHaveProperty("paid");
    expect(onClose).not.toHaveBeenCalled();
    // El alta ya no se ve: queda solo el cobro
    expect(screen.queryByRole("button", { name: /Inscribir pareja/ })).toBeNull();

    // Cerrar el cobro (cobrando o no) cierra también el alta: la inscripción ya está hecha
    fireEvent.click(screen.getByRole("button", { name: "cerrar-cobro" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("en una rueda, el cobro es por jugador", async () => {
    enroll.mockResolvedValue(ENROLLED);
    registrationsList.mockResolvedValue(LISTED);
    renderModal(CLUB_RUEDA);
    await enrollCarla({ collect: true });

    expect(await screen.findByText("modal-cobro r-new t1 club-1 por-jugador")).toBeInTheDocument();
  });

  it("en la lista de espera no se abre el cobro (no sumaría en «Cobrado»): el aviso dice que se cobra al tener plaza y se cierra", async () => {
    enroll.mockResolvedValue({ ...ENROLLED, status: "WAITLIST", movedToWaitlist: true });
    registrationsList.mockResolvedValue(LISTED);
    const { onClose } = renderModal(CLUB_TOURNAMENT);
    await enrollCarla({ collect: true });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.warning).toHaveBeenCalledWith(
      "La categoría está llena o tiene cola: la pareja va a la lista de espera. Se cobrará cuando tenga plaza.",
      expect.anything(),
    );
    // Solo la de al abrir: para un cobro que no se abre no se pide otra
    expect(registrationsList).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/modal-cobro/)).toBeNull();
  });

  it("en la lista de espera de una rueda con el cobro marcado, igual: sin cobro y con el aviso de la rueda", async () => {
    enroll.mockResolvedValue({ ...ENROLLED, status: "WAITLIST", movedToWaitlist: true });
    const { onClose } = renderModal(CLUB_RUEDA);
    await enrollCarla({ collect: true });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.warning).toHaveBeenCalledWith(
      "La rueda está llena o tiene cola: el suelto va a la lista de espera. Se cobrará cuando tenga plaza.",
      expect.anything(),
    );
    expect(screen.queryByText(/modal-cobro/)).toBeNull();
  });

  it("si la inscripción nueva no sale en la lista, lo avisa y cierra, sin dejar un cobro sobre otra", async () => {
    enroll.mockResolvedValue(ENROLLED);
    registrationsList.mockResolvedValue([{ id: "r-old" }] as any);
    const { onClose } = renderModal(CLUB_TOURNAMENT);
    await enrollCarla({ collect: true });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.warning).toHaveBeenCalledWith("No se pudo abrir el cobro: cóbrala desde la lista de inscritos.");
    expect(screen.queryByText(/modal-cobro/)).toBeNull();
  });

  it("si la lista no se puede pedir, igual: la inscripción ya está hecha, se avisa y se cierra", async () => {
    enroll.mockResolvedValue(ENROLLED);
    registrationsList.mockRejectedValue(new Error("sin red"));
    const { onClose } = renderModal(CLUB_TOURNAMENT);
    await enrollCarla({ collect: true });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.warning).toHaveBeenCalledWith("No se pudo abrir el cobro: cóbrala desde la lista de inscritos.");
  });

  it("si el alta falla, no se abre ningún cobro y el alta sigue abierta", async () => {
    enroll.mockRejectedValue(new ApiError("Carla Gil ya está inscrita en esta categoría", 409, "ALREADY_REGISTERED"));
    const { onClose } = renderModal(CLUB_TOURNAMENT);
    await enrollCarla({ collect: true });

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Carla Gil ya está inscrita en esta categoría"));
    // Solo la de al abrir: tras el fallo del alta no se pide otra para el cobro
    expect(registrationsList).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/modal-cobro/)).toBeNull();
  });

  it("un torneo que exige el pago no deja confirmar antes de cobrar: con el cobro marcado, inscribe pendiente y el cobro la confirma", async () => {
    enroll
      .mockRejectedValueOnce(new ApiError("El torneo exige el pago para confirmar. Falta por pagar: Carla Gil.", 400, "PAYMENT_REQUIRED_TO_CONFIRM"))
      .mockResolvedValueOnce(ENROLLED);
    registrationsList.mockResolvedValue(LISTED);
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-f");
    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmada" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Cobrar al inscribir" }));
    fireEvent.click(screen.getByRole("button", { name: /Inscribir pareja/ }));

    expect(await screen.findByText(/modal-cobro r-new/)).toBeInTheDocument();
    expect(enroll).toHaveBeenCalledTimes(2);
    expect(enroll.mock.calls[0][1]).toMatchObject({ status: "CONFIRMED" });
    expect(enroll.mock.calls[1][1]).toMatchObject({ status: "PENDING" });
    expect(toast.error).not.toHaveBeenCalled();
    // El aviso no dice «inscrita» a secas: entró pendiente y lo sigue si se cierra el cobro sin cobrar
    expect(toast.success).toHaveBeenCalledWith(
      "Pareja inscrita correctamente. Queda pendiente hasta cobrar: si se cierra el cobro sin cobrar, sigue pendiente.",
      expect.anything(),
    );
  });

  it("sin reintento (pendiente de entrada, o confirmada sin que el torneo exija el pago), el aviso es el de siempre", async () => {
    enroll.mockResolvedValue(ENROLLED);
    registrationsList.mockResolvedValue(LISTED);
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-f");
    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmada" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Cobrar al inscribir" }));
    fireEvent.click(screen.getByRole("button", { name: /Inscribir pareja/ }));

    expect(await screen.findByText(/modal-cobro r-new/)).toBeInTheDocument();
    expect(enroll).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita correctamente.", expect.anything());
  });
});

describe("EnrollTeamModal — en una rueda", () => {
  const enroll = vi.mocked(adminService.registrations.enroll);
  const RUEDA: any = { id: "r1", name: "Pozo del viernes", kind: "RUEDA", status: "OPEN", categories: [category("c-g", "G")] };
  const ENROLLED = { registration1: { id: "r-new" }, registration2: null, status: "PENDING", movedToWaitlist: false } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    enroll.mockReset();
    list.mockImplementation(async () => ({ data: [LUIS, CARLA] }) as any);
  });

  /** Elige a Luis (jugador 1) y, si hay pareja, a Carla (jugador 2). */
  async function pickPlayers({ pair }: { pair: boolean }) {
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });
    fireEvent.click(await screen.findByRole("button", { name: /Luis Mora/ }));
    if (pair) {
      fireEvent.change(searchBoxes()[1], { target: { value: "Car" } });
      fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    } else {
      fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    }
  }

  it("el título y el botón dicen «Inscribir»; un torneo sigue diciendo «Inscribir pareja»", () => {
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}><EnrollTeamModal tournament={RUEDA} onClose={vi.fn()} /></QueryClientProvider>,
    );
    expect(screen.getByRole("heading", { name: "Inscribir" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inscribir" })).toBeInTheDocument();
    expect(screen.queryByText("Inscribir pareja")).toBeNull();
    unmount();

    renderModal();
    expect(screen.getByRole("heading", { name: "Inscribir pareja" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inscribir pareja" })).toBeInTheDocument();
  });

  it("una rueda sin abrir avisa de «La rueda» y con el estado de una rueda; un torneo, de «El torneo»", () => {
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}><EnrollTeamModal tournament={{ ...RUEDA, status: "DRAFT" }} onClose={vi.fn()} /></QueryClientProvider>,
    );
    expect(screen.getByText(/^La rueda está/)).toHaveTextContent("La rueda está «Borrador». La inscripción se creará igualmente.");
    unmount();

    renderModal({ ...TOURNAMENT, status: "DRAFT" });
    expect(screen.getByText(/^El torneo está/)).toHaveTextContent("El torneo está «Borrador». La inscripción se creará igualmente.");
  });

  it("el aviso de éxito de una pareja dice que es de la rueda", async () => {
    enroll.mockResolvedValue(ENROLLED);
    const { onClose } = renderModal(RUEDA);
    await pickPlayers({ pair: true });
    fireEvent.click(screen.getByRole("button", { name: "Inscribir" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita en la rueda.", expect.anything());
  });

  it("el de un suelto dice que se juntará con otro, no «Pareja inscrita»", async () => {
    enroll.mockResolvedValue(ENROLLED);
    const { onClose } = renderModal(RUEDA);
    await pickPlayers({ pair: false });
    fireEvent.click(screen.getByRole("button", { name: "Inscribir" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith("Suelto inscrito en la rueda: se juntará con otro antes de empezar.", expect.anything());
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("sin plaza, el suelto y la pareja van a la lista de espera de la rueda, no de la categoría", async () => {
    enroll.mockResolvedValue({ ...ENROLLED, status: "WAITLIST", movedToWaitlist: true });
    renderModal(RUEDA);
    await pickPlayers({ pair: false });
    fireEvent.click(screen.getByRole("button", { name: "Inscribir" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(
      "La rueda está llena o tiene cola: el suelto va a la lista de espera.", expect.anything(),
    ));
  });

  it("un torneo conserva sus avisos de siempre", async () => {
    enroll.mockResolvedValue(ENROLLED);
    const { onClose } = renderModal();
    pickCategory("c-g");
    await pickPlayers({ pair: true });
    fireEvent.click(screen.getByRole("button", { name: "Inscribir pareja" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita correctamente.", expect.anything());
  });
});

describe("EnrollTeamModal — con varias categorías hay que elegir una (sin ninguna por defecto)", () => {
  const enroll = vi.mocked(adminService.registrations.enroll);
  const ENROLLED = { registration1: { id: "r-new" }, registration2: null, status: "PENDING", movedToWaitlist: false } as any;
  // La primera está llena: antes venía elegida y la inscripción se iba a su lista de espera sin querer
  const FIRST_FULL: any = {
    id: "t2", name: "Open de invierno", kind: "TOURNAMENT", status: "OPEN",
    categories: [{ ...category("c-lleno", "F"), occupiedCount: 8 }, category("c-libre", "F")],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    enroll.mockReset();
    list.mockImplementation(async () => ({ data: [CARLA] }) as any);
  });

  /** Elige a Carla y pulsa «Inscribir pareja» (sin pareja). */
  async function pressEnroll() {
    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    fireEvent.click(screen.getByRole("button", { name: "Inscribir pareja" }));
  }

  it("ninguna viene elegida: el campo dice «Elige una categoría», es obligatorio y no se avisa de plazas de una que nadie ha elegido", () => {
    renderModal(FIRST_FULL);
    const select = screen.getAllByRole("combobox")[0];
    expect(select).toHaveValue("");
    expect(select).toBeRequired();
    expect(within(select).getByRole("option", { name: "Elige una categoría" })).toBeInTheDocument();
    expect(screen.queryByText(/Plazas ocupadas/)).not.toBeInTheDocument();
    expect(screen.queryByText(/la inscripción irá a lista de espera/)).not.toBeInTheDocument();
  });

  it("sin elegirla no se inscribe: lo avisa y no manda nada ni cierra", async () => {
    const { onClose } = renderModal(FIRST_FULL);
    await pressEnroll();

    expect(toast.error).toHaveBeenCalledWith("Elige una categoría");
    expect(enroll).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("al elegir una, se inscribe en ella (la que se eligió, no la primera de la lista)", async () => {
    enroll.mockResolvedValue(ENROLLED);
    const { onClose } = renderModal(FIRST_FULL);
    pickCategory("c-libre");
    expect(screen.getByText("Plazas ocupadas: 0 / 8")).toBeInTheDocument();
    await pressEnroll();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(enroll.mock.calls[0][1]).toMatchObject({ categoryId: "c-libre", player1Id: "u-carla" });
  });

  it("si se vuelve a «Elige una categoría», tampoco se inscribe", async () => {
    renderModal(FIRST_FULL);
    pickCategory("c-libre");
    pickCategory("");
    await pressEnroll();

    expect(toast.error).toHaveBeenCalledWith("Elige una categoría");
    expect(enroll).not.toHaveBeenCalled();
  });
});

describe("EnrollTeamModal — con una sola categoría", () => {
  const enroll = vi.mocked(adminService.registrations.enroll);
  const ENROLLED = { registration1: { id: "r-new" }, registration2: null, status: "PENDING", movedToWaitlist: false } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    enroll.mockReset();
    list.mockImplementation(async () => ({ data: [CARLA] }) as any);
  });

  it.each([
    ["una rueda", { id: "r1", name: "Pozo", kind: "RUEDA", status: "OPEN", categories: [category("c-g", "G")] }],
    ["un torneo", { id: "t9", name: "Open", kind: "TOURNAMENT", status: "OPEN", categories: [category("c-f", "F")] }],
  ])("%s: no se pide elegirla y se inscribe en esa", async (_name, tournament) => {
    enroll.mockResolvedValue(ENROLLED);
    const { onClose } = renderModal(tournament);

    expect(screen.queryByText("Categoría")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    // Las plazas de esa categoría se siguen viendo
    expect(screen.getByText("Plazas ocupadas: 0 / 8")).toBeInTheDocument();

    fireEvent.change(searchBoxes()[0], { target: { value: "Car" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Inscribir( pareja)?$/ }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(enroll.mock.calls[0][1]).toMatchObject({ categoryId: tournament.categories[0].id, player1Id: "u-carla", noPartner: true });
  });

  it("con varias, sí: el selector sigue ahí", () => {
    renderModal();
    expect(screen.getByText("Categoría")).toBeInTheDocument();
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
  });
});

describe("EnrollTeamModal — quien ya está inscrito en la categoría", () => {
  const enroll = vi.mocked(adminService.registrations.enroll);
  const registrationsList = vi.mocked(adminService.registrations.list);
  const ANA = { id: "u-ana", name: "Ana Soto", gender: "F", level: "3a", points: 10 };
  const PABLO = { id: "u-pablo", name: "Pablo Ruiz", gender: "M", level: "3a", points: 20 };
  const TWO_CATEGORIES: any = {
    id: "t3", name: "Open de primavera", kind: "TOURNAMENT", status: "OPEN",
    categories: [category("c-1", "G"), category("c-2", "G")],
  };
  // La lista que pintan las páginas: Carla, titular de c-1; Luis, la pareja de Ana en c-1; Pablo, cancelado en c-1;
  // Ana, además, en c-2 con otra pareja
  const REGISTRATIONS = [
    { id: "r1", categoryId: "c-1", userId: "u-carla", partnerId: null,     status: "CONFIRMED" },
    { id: "r2", categoryId: "c-1", userId: "u-ana",   partnerId: "u-luis", status: "PENDING" },
    { id: "r3", categoryId: "c-1", userId: "u-pablo", partnerId: null,     status: "CANCELLED" },
    { id: "r4", categoryId: "c-2", userId: "u-ana",   partnerId: null,     status: "WAITLIST" },
  ] as any;

  beforeEach(() => {
    vi.clearAllMocks();
    enroll.mockReset();
    registrationsList.mockReset();
    registrationsList.mockResolvedValue(REGISTRATIONS);
    list.mockImplementation(async () => ({ data: [LUIS, CARLA, PABLO] }) as any);
  });

  it("sin categoría elegida no se marca a nadie", async () => {
    renderModal(TWO_CATEGORIES);
    await waitFor(() => expect(registrationsList).toHaveBeenCalledWith("t3"));
    fireEvent.change(searchBoxes()[0], { target: { value: "Ca" } });

    expect(await screen.findByRole("button", { name: /Carla Gil/ })).toBeEnabled();
    expect(screen.queryByText("Ya inscrito en esta categoría")).not.toBeInTheDocument();
  });

  it("en la categoría elegida, el titular y la pareja de una inscripción viva salen desactivados; un cancelado, no", async () => {
    renderModal(TWO_CATEGORIES);
    pickCategory("c-1");
    await waitFor(() => expect(registrationsList).toHaveBeenCalled());
    fireEvent.change(searchBoxes()[0], { target: { value: "Ca" } });

    const carla = await screen.findByRole("button", { name: /Carla Gil/ });
    await waitFor(() => expect(carla).toBeDisabled());
    expect(carla).toHaveTextContent("Ya inscrito en esta categoría");
    // Luis es la pareja de otra inscripción de c-1 (partnerId)
    const luis = screen.getByRole("button", { name: /Luis Mora/ });
    expect(luis).toBeDisabled();
    expect(luis).toHaveTextContent("Ya inscrito en esta categoría");
    // Pablo tiene una inscripción cancelada: puede volver a inscribirse
    expect(screen.getByRole("button", { name: /Pablo Ruiz/ })).toBeEnabled();

    // Un desactivado no se elige: el desplegable sigue abierto y no hay jugador elegido
    fireEvent.click(carla);
    expect(screen.getByRole("button", { name: /Pablo Ruiz/ })).toBeInTheDocument();
    expect(searchBoxes()[0]).toHaveValue("Ca");
  });

  it("en otra categoría no están inscritos: los mismos salen activos", async () => {
    renderModal(TWO_CATEGORIES);
    pickCategory("c-2");
    await waitFor(() => expect(registrationsList).toHaveBeenCalled());
    fireEvent.change(searchBoxes()[0], { target: { value: "Ca" } });

    expect(await screen.findByRole("button", { name: /Carla Gil/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Luis Mora/ })).toBeEnabled();
    // Ana sí está en c-2 (lista de espera: no está cancelada)
    list.mockImplementation(async () => ({ data: [ANA] }) as any);
    fireEvent.change(searchBoxes()[0], { target: { value: "An" } });
    const ana = await screen.findByRole("button", { name: /Ana Soto/ });
    await waitFor(() => expect(ana).toBeDisabled());
  });

  it("si el elegido pasa a estar inscrito al cambiar de categoría, avisa bajo su ficha y no se envía", async () => {
    const { onClose } = renderModal(TWO_CATEGORIES);
    pickCategory("c-2");
    await waitFor(() => expect(registrationsList).toHaveBeenCalled());
    fireEvent.change(searchBoxes()[0], { target: { value: "Ca" } });
    fireEvent.click(await screen.findByRole("button", { name: /Carla Gil/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sin pareja/ }));
    expect(screen.queryByText("Ya inscrito en esta categoría")).not.toBeInTheDocument();

    pickCategory("c-1");
    expect(slot("Jugador 1").getByText("Ya inscrito en esta categoría")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Inscribir pareja" }));
    expect(toast.error).toHaveBeenCalledWith("Ya inscrito en esta categoría");
    expect(enroll).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // De vuelta a la categoría donde no está, el aviso se va y se inscribe
    pickCategory("c-2");
    expect(screen.queryByText("Ya inscrito en esta categoría")).not.toBeInTheDocument();
    enroll.mockResolvedValue({ registration1: { id: "r-new" }, registration2: null, status: "PENDING", movedToWaitlist: false } as any);
    fireEvent.click(screen.getByRole("button", { name: "Inscribir pareja" }));
    await waitFor(() => expect(enroll).toHaveBeenCalledTimes(1));
    expect(enroll.mock.calls[0][1]).toMatchObject({ categoryId: "c-2", player1Id: "u-carla" });
  });

  it("lo mismo con el segundo jugador: si ya está inscrito, no se envía", async () => {
    renderModal(TWO_CATEGORIES);
    pickCategory("c-2");
    await waitFor(() => expect(registrationsList).toHaveBeenCalled());
    fireEvent.change(slot("Jugador 1").getByPlaceholderText(SEARCH), { target: { value: "Pa" } });
    fireEvent.click(await slot("Jugador 1").findByRole("button", { name: /Pablo Ruiz/ }));
    fireEvent.change(slot("Jugador 2").getByPlaceholderText(SEARCH), { target: { value: "Lu" } });
    fireEvent.click(await slot("Jugador 2").findByRole("button", { name: /Luis Mora/ }));

    pickCategory("c-1");
    expect(slot("Jugador 2").getByText("Ya inscrito en esta categoría")).toBeInTheDocument();
    expect(slot("Jugador 1").queryByText("Ya inscrito en esta categoría")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Inscribir pareja" }));
    expect(toast.error).toHaveBeenCalledWith("Ya inscrito en esta categoría");
    expect(enroll).not.toHaveBeenCalled();
  });

  it("en una rueda dice «Ya inscrito en esta rueda»", async () => {
    const RUEDA: any = { id: "r9", name: "Pozo del jueves", kind: "RUEDA", status: "OPEN", categories: [category("c-g", "G")] };
    registrationsList.mockResolvedValue([{ id: "r1", categoryId: "c-g", userId: "u-carla", partnerId: null, status: "PENDING" }] as any);
    renderModal(RUEDA);
    await waitFor(() => expect(registrationsList).toHaveBeenCalledWith("r9"));
    fireEvent.change(searchBoxes()[0], { target: { value: "Ca" } });

    const carla = await screen.findByRole("button", { name: /Carla Gil/ });
    await waitFor(() => expect(carla).toBeDisabled());
    expect(carla).toHaveTextContent("Ya inscrito en esta rueda");
    expect(screen.queryByText("Ya inscrito en esta categoría")).not.toBeInTheDocument();
  });

  it("si la lista de inscritos no llega, no se marca a nadie (el back sigue siendo quien decide)", async () => {
    registrationsList.mockRejectedValue(new Error("sin red"));
    renderModal(TWO_CATEGORIES);
    pickCategory("c-1");
    await waitFor(() => expect(registrationsList).toHaveBeenCalled());
    fireEvent.change(searchBoxes()[0], { target: { value: "Ca" } });

    expect(await screen.findByRole("button", { name: /Carla Gil/ })).toBeEnabled();
  });
});

describe("EnrollTeamModal — clientes del club sin app en el selector", () => {
  const enroll = vi.mocked(adminService.registrations.enroll);
  const create = vi.mocked(adminService.players.create);
  const CLUB_TOURNAMENT: any = { ...TOURNAMENT, club: { id: "club-1" } };
  const customer = (extra: Record<string, unknown>) => ({
    id: "cu-1", clubId: "club-1", userId: null, hasAccount: false, name: "Jesús Pérez Lara", phone: "612 345 678", email: "jesus@mail.com",
    isMember: false, memberNumber: null, memberSince: null, notes: null, tags: [], source: "BOOKING", archivedAt: null, createdAt: "2026-12-01",
    ...extra,
  });
  const JESUS = customer({});
  const NICO = customer({ id: "cu-2", name: "Nico Ruiz", phone: null, email: null, guardianConsentMissing: true });
  const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 5 });
  const SEARCH_CLIENTS_FAILED = "No se pudieron buscar los clientes del club";

  beforeEach(() => {
    vi.clearAllMocks();
    access.customers = ["read", "write"];
    enroll.mockReset();
    create.mockReset();
    list.mockImplementation(async () => ({ data: [LUIS] }) as any);
    customersSvc.list.mockReset();
    customersSvc.list.mockResolvedValue(page([JESUS]));
  });

  /** Busca «Je» en el jugador 1 (categoría general) y devuelve el botón del cliente. */
  async function searchJesus() {
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Je" } });
    return screen.findByRole("button", { name: /Jesús Pérez Lara/ });
  }

  it("con club y acceso a clientes, la misma búsqueda pide los clientes sin app (5) y los enseña con su teléfono", async () => {
    renderModal(CLUB_TOURNAMENT);
    const jesus = await searchJesus();

    expect(customersSvc.list).toHaveBeenCalledTimes(1);
    expect(customersSvc.list).toHaveBeenCalledWith("club-1", { q: "Je", hasAccount: "false", pageSize: 5 });
    expect(jesus).toHaveTextContent("612 345 678");
  });

  it("con jugadores y clientes, el desplegable los separa con su título; con solo uno de los dos, no", async () => {
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });
    await screen.findByRole("button", { name: /Luis Mora/ });
    await screen.findByRole("button", { name: /Jesús Pérez Lara/ });
    expect(screen.getByText("Jugadores")).toBeInTheDocument();
    expect(screen.getByText("Clientes del club sin app")).toBeInTheDocument();

    // Solo clientes
    list.mockImplementation(async () => ({ data: [] }) as any);
    fireEvent.change(searchBoxes()[0], { target: { value: "Jes" } });
    await screen.findByRole("button", { name: /Jesús Pérez Lara/ });
    expect(screen.queryByRole("button", { name: /Luis Mora/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Jugadores")).not.toBeInTheDocument();
    expect(screen.queryByText("Clientes del club sin app")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin resultados")).not.toBeInTheDocument();
  });

  it("elegir un cliente abre «Nuevo jugador» con su nombre (nombre = primera palabra, apellidos = el resto) y manda fromCustomerId", async () => {
    create.mockResolvedValue({ id: "u-new", name: "Jesús Pérez Lara", email: "jesus@mail.com" } as any);
    const { qc } = renderModal(CLUB_TOURNAMENT);
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(await searchJesus());

    expect(screen.getByText("Nuevo jugador · desde el cliente «Jesús Pérez Lara»")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Nombre *")).toHaveValue("Jesús");
    expect(screen.getByPlaceholderText("Apellidos *")).toHaveValue("Pérez Lara");
    // El teléfono y el email son los de su ficha: se dicen, no se piden (borrarlos los perdería)
    const unido = screen.getByText(/Quedará unido a su ficha de cliente del club, con su teléfono y su email/);
    expect(unido).toHaveTextContent("612 345 678 · jesus@mail.com");
    expect(unido).toHaveTextContent("Al email le llega la invitación para activar la cuenta.");
    expect(screen.queryByPlaceholderText("Teléfono")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/^Email \(opcional/)).not.toBeInTheDocument();

    // El género se pide como siempre
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));
    expect(screen.getByText("Obligatorio")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByDisplayValue("Género *"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toEqual({
      firstName: "Jesús", lastName: "Pérez Lara", gender: "M", categoryLevel: undefined, fromCustomerId: "cu-1",
    });
    // Queda elegido como jugador 1, y las consultas de jugadores y de clientes del club se refrescan
    expect(await slot("Jugador 1").findByText("Jesús Pérez Lara")).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "players"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-customers", "club-1"] });
  });

  it("un cliente con un solo nombre abre el formulario con los apellidos vacíos (obligatorios, como hoy)", async () => {
    customersSvc.list.mockResolvedValue(page([customer({ name: "Jesús" })]));
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Je" } });
    fireEvent.click(await screen.findByRole("button", { name: /Jesús/ }));

    expect(screen.getByPlaceholderText("Nombre *")).toHaveValue("Jesús");
    expect(screen.getByPlaceholderText("Apellidos *")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));
    expect(screen.getAllByText("Obligatorio").length).toBeGreaterThan(0);
    expect(create).not.toHaveBeenCalled();
  });

  it("cerrar el formulario olvida al cliente: el siguiente alta a mano no manda fromCustomerId", async () => {
    create.mockResolvedValue({ id: "u-new", name: "Eva Gil", email: null } as any);
    renderModal(CLUB_TOURNAMENT);
    fireEvent.click(await searchJesus());
    const title = screen.getByText(/^Nuevo jugador · desde el cliente/);
    fireEvent.click(title.parentElement!.querySelector("button")!);

    fireEvent.click(slot("Jugador 1").getByRole("button", { name: /Crear nuevo jugador/ }));
    expect(screen.getByText("Nuevo jugador")).toBeInTheDocument();
    expect(screen.queryByText(/desde el cliente/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Quedará unido a su ficha/)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Nombre *")).toHaveValue("");
    // El alta a mano sí pide teléfono y email
    expect(screen.getByPlaceholderText("Teléfono")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/^Email \(opcional/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Nombre *"), { target: { value: "Eva" } });
    fireEvent.change(screen.getByPlaceholderText("Apellidos *"), { target: { value: "Gil" } });
    fireEvent.change(screen.getByDisplayValue("Género *"), { target: { value: "F" } });
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].fromCustomerId).toBeUndefined();
  });

  it("un menor sin el consentimiento del tutor sale desactivado, con el motivo, y no abre el formulario", async () => {
    customersSvc.list.mockResolvedValue(page([NICO]));
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Ni" } });

    const nico = await screen.findByRole("button", { name: /Nico Ruiz/ });
    expect(nico).toBeDisabled();
    expect(nico).toHaveTextContent("Menor: apunta el consentimiento del tutor en su ficha");
    fireEvent.click(nico);
    expect(screen.queryByText(/Nuevo jugador/)).not.toBeInTheDocument();
  });

  it("un cliente sin teléfono lo dice", async () => {
    customersSvc.list.mockResolvedValue(page([customer({ phone: null })]));
    renderModal(CLUB_TOURNAMENT);

    expect(await searchJesus()).toHaveTextContent("Sin teléfono");
  });

  it("sin club en el torneo, no se piden clientes", async () => {
    renderModal(TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });

    await screen.findByRole("button", { name: /Luis Mora/ });
    expect(customersSvc.list).not.toHaveBeenCalled();
  });

  it("una ficha sin teléfono ni email: lo dice, y sin invitación", async () => {
    customersSvc.list.mockResolvedValue(page([customer({ phone: null, email: null })]));
    renderModal(CLUB_TOURNAMENT);
    fireEvent.click(await searchJesus());

    const unido = screen.getByText(/Quedará unido a su ficha de cliente del club/);
    expect(unido).toHaveTextContent("no tiene ninguno.");
    expect(unido).not.toHaveTextContent(/invitación/);
  });

  it.each([
    ["solo los lee (el rol de torneos): darle de alta cambia su ficha", ["read"]],
    ["sin acceso a ellos", []],
  ])("sin escribir en los clientes del club, no se piden: %s", async (_label, levels) => {
    access.customers = levels;
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });

    await screen.findByRole("button", { name: /Luis Mora/ });
    expect(customersSvc.list).not.toHaveBeenCalled();
    expect(screen.queryByText("Clientes del club sin app")).not.toBeInTheDocument();
  });

  it("si falla la búsqueda de clientes, lo dice en una línea y los jugadores se siguen viendo", async () => {
    customersSvc.list.mockRejectedValue(new Error("500"));
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Lu" } });

    expect(await screen.findByRole("button", { name: /Luis Mora/ })).toBeEnabled();
    expect(await screen.findByText(SEARCH_CLIENTS_FAILED)).toBeInTheDocument();
    // Sin grupos: de clientes no hay nada que separar
    expect(screen.queryByText("Jugadores")).not.toBeInTheDocument();
  });

  it("si falla la de clientes y no hay jugadores, sigue la línea del fallo y no dice «Sin resultados» (no se buscó en los clientes)", async () => {
    list.mockImplementation(async () => ({ data: [] }) as any);
    customersSvc.list.mockRejectedValue(new Error("500"));
    renderModal(CLUB_TOURNAMENT);
    pickCategory("c-g");
    fireEvent.change(searchBoxes()[0], { target: { value: "Zz" } });

    expect(await screen.findByText(SEARCH_CLIENTS_FAILED)).toBeInTheDocument();
    expect(screen.queryByText("Sin resultados")).not.toBeInTheDocument();
  });

  it("si falla la de jugadores, los clientes se siguen viendo", async () => {
    list.mockRejectedValue(new Error("500"));
    renderModal(CLUB_TOURNAMENT);

    expect(await searchJesus()).toBeEnabled();
    expect(screen.queryByText(SEARCH_CLIENTS_FAILED)).not.toBeInTheDocument();
  });

  it("si el back rechaza la unión con un motivo del cliente (p. ej. ya tiene cuenta), se enseña ese motivo y el formulario sigue abierto", async () => {
    const message = "Este cliente ya tiene cuenta: búscalo como jugador";
    create.mockRejectedValue(new ApiError(message, 409, "CLUB_CUSTOMER_HAS_ACCOUNT"));
    renderModal(CLUB_TOURNAMENT);
    fireEvent.click(await searchJesus());
    fireEvent.change(screen.getByDisplayValue("Género *"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(screen.getByText(/^Nuevo jugador · desde el cliente/)).toBeInTheDocument();
  });

  it("si el email de su ficha ya es de otra cuenta, se enseña el motivo del back (qué hacer)", async () => {
    const message = "Ya hay una cuenta con el email de este cliente: búscala como jugador por ese email";
    create.mockRejectedValue(new ApiError(message, 409, "EMAIL_ALREADY_EXISTS"));
    renderModal(CLUB_TOURNAMENT);
    fireEvent.click(await searchJesus());
    fireEvent.change(screen.getByDisplayValue("Género *"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
  });

  it("otros fallos al crear siguen diciendo lo de siempre", async () => {
    create.mockRejectedValue(new Error("boom"));
    renderModal(CLUB_TOURNAMENT);
    fireEvent.click(await searchJesus());
    fireEvent.change(screen.getByDisplayValue("Género *"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: /Crear y seleccionar/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo crear el jugador"));
  });
});
