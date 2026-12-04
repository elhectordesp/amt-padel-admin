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
    registrations: { enroll: vi.fn(), list: vi.fn() },
  },
  invalidateRegistrations: vi.fn(),
  registrationsQK: { list: (id: string) => ["registrations", id] },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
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
import { toast } from "sonner";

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
  return { onClose };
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
    expect(registrationsList).not.toHaveBeenCalled();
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
    expect(registrationsList).not.toHaveBeenCalled();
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
    expect(registrationsList).not.toHaveBeenCalled();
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
