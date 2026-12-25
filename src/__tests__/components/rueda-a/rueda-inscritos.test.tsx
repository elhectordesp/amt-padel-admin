/**
 * Los inscritos de la ficha de una rueda en A (R3 E5), trasladado de
 * `rueda-inscritos.test.tsx` con sus mismos casos: parejas, sueltos y lista de
 * espera en la tabla de inscripciones; juntar dos sueltos (se eligen dos),
 * emparejar al azar (el panel propone, se retoca y una sola llamada junta
 * todas), separar una pareja y el mensaje del back cuando no se puede.
 * Empezada la rueda solo queda cobrar. El cobro por jugador (el suelto se cobra
 * solo) se comprueba aquí y, con los dorados, en `golden/registration-rueda-table.test.tsx`.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { AdminRegistration, RuedaView, Tournament } from "@/types";

// La zona del club, ya sabida: sin las cuentas, solo se corrige el cobro de hoy en ella
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));

const registrations = vi.hoisted(() => ({
  list: vi.fn(), payPair: vi.fn(), updatePayment: vi.fn(), bulkStatus: vi.fn(), moveCategory: vi.fn(), replacePartner: vi.fn(),
}));
const rueda = vi.hoisted(() => ({ joinPairs: vi.fn(), splitPair: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations, rueda, players: { create: vi.fn(), setMissingGender: vi.fn() } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: vi.fn(async () => []) }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
const access = vi.hoisted(() => ({ role: "OWNER" as string }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        canAccess([access.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: true,
    }),
  };
});

import { RuedaInscritos } from "@/components/admin/rueda-a/rueda-inscritos";
import { ApiError } from "@/lib/api";
import { registrationsQK, ruedaViewQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { withoutPrivateData } from "../../golden/registration-money-rows";
import { renderA } from "../inscripciones-a/render-a";

const reg = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  tournamentId: "t1",
  categoryId: "k1",
  userId: `u-${id}`,
  partnerId: null,
  user: { name, email: `${id}@x.es`, gender: null },
  partner: null,
  category: { gender: "G", level: "4a", price: 15 },
  status: "CONFIRMED",
  paid: false,
  partnerPayment: null,
  createdAt: "2026-12-01T10:00:00Z",
  ...over,
}) as AdminRegistration;

/** Ana y Bea ya pagaron: en una rueda que no cambia queda su «⋯» con la corrección del cobro, y nada más. */
const PAID_PAIR = reg("p1", "Ana López", {
  partnerId: "u-bea", partner: { name: "Bea Ruiz" }, paid: true, paymentMethod: "CASH", paidAmountCents: 750,
  partnerPayment: { paid: true, paymentMethod: "CASH", paidAmountCents: 750 },
});

const REGS = [
  reg("p1", "Ana López", { partnerId: "u-bea", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false } }),
  reg("s1", "Carlos Gil"),
  reg("s2", "Diana Soto", { status: "PENDING" }),
  reg("s3", "Elena Mora"),
  reg("w1", "Fran Pérez", { status: "WAITLIST", waitlistedAt: "2026-12-02T10:00:00Z" }),
  reg("x1", "Gema Vidal", { status: "CANCELLED" }),
];

const TOURNAMENT = {
  id: "t1",
  name: "Pozo",
  kind: "RUEDA",
  status: "OPEN",
  club: { id: "club-1", name: "Helike" },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 5, confirmedCount: 3, waitlistCount: 1, price: 15 }],
} as Tournament;

const view = (over: Record<string, unknown> = {}) => ({
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" }, phase: "REGISTRATION", roundMinutes: 20, maxRounds: 6, courts: [],
  pairs: [], rounds: [], queue: [], standings: [], start: { canStart: false, blockers: [] },
  ...over,
}) as RuedaView;

let ctx: ReturnType<typeof renderA>;
async function renderInscritos(
  props: Record<string, unknown> = {},
  regs: AdminRegistration[] = REGS,
) {
  registrations.list.mockResolvedValue(regs);
  ctx = renderA(<RuedaInscritos tournament={TOURNAMENT} view={view()} {...props} />);
  // La lista llega pedida: hasta entonces hay un esqueleto
  await screen.findByRole("group", { name: "Filtrar inscripciones" });
  return ctx;
}
const rowOf = (name: string) => within(screen.getByText(name, { selector: "span" }).closest("tr")!);
const menuOf = (name: string) => screen.getByRole("button", { name: new RegExp(`^Más acciones de .*${name}`) });
const cancelledHeading = (re: RegExp = /^Canceladas con cobro/) => screen.getByRole("heading", { name: re });

describe("RuedaInscritos", () => {
  beforeAll(() => {
    // «Hoy» es el 16/12/2026 a las 12:00 de Madrid: los cobros «de hoy» de las pruebas son de ese día
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T11:00:00.000Z"));
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    access.role = "OWNER";
  });
  afterEach(() => vi.restoreAllMocks());

  describe("el reparto", () => {
    it("parejas y sueltos en una sola lista, la de espera con su puesto; las canceladas sin cobro no salen", async () => {
      await renderInscritos();
      expect(rowOf("Ana López").getByText("Bea Ruiz")).toBeInTheDocument();
      for (const name of ["Carlos Gil", "Diana Soto", "Elena Mora"]) {
        expect(rowOf(name).getByText("Suelto")).toBeInTheDocument();
      }
      expect(rowOf("Fran Pérez").getByText("En espera · 1.ª")).toBeInTheDocument();
      expect(screen.queryByText("Gema Vidal")).toBeNull();
      expect(screen.getByText(/^1 pareja · 3 sueltos/)).toHaveTextContent("1 pareja · 3 sueltos · 1 en espera");
    });

    it("sin nadie en espera, el resumen no habla de espera", async () => {
      await renderInscritos({}, REGS.filter((r) => r.status !== "WAITLIST"));
      expect(screen.getByText(/^1 pareja · 3 sueltos/)).not.toHaveTextContent(/en espera/);
    });

    it("los números de los filtros no cuentan las canceladas", async () => {
      await renderInscritos();
      const group = screen.getByRole("group", { name: "Filtrar inscripciones" });
      expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
        "Todas 5", "Confirmadas 3", "Por confirmar 1", "En espera 1", "Sin cobrar 4",
      ]);
    });

    it("las plazas son jugadores y el cobro es por jugador: el suelto debe solo su mitad", async () => {
      await renderInscritos({}, [reg("s1", "Carlos Gil", { paid: true, paymentMethod: "CASH", paidAmountCents: 750 })]);
      expect(screen.getByText(/5 de 16 plazas ocupadas \(jugadores\)/)).toBeInTheDocument();
      // 15 € por pareja = 7,50 € por jugador: pagado y total de un jugador
      const totals = screen.getByRole("group", { name: "Cobros de la rueda" });
      expect(totals).toHaveTextContent("Cobrado 7,50 €");
      expect(totals).toHaveTextContent("Sin cobrar 0,00 €");
      expect(totals).toHaveTextContent("Total 7,50 €");
      expect(rowOf("Carlos Gil").getByText("Carlos Gil · Cobrado (Efectivo)")).toBeInTheDocument();
    });
  });

  describe("las canceladas con cobro", () => {
    // Ines y Hugo: él pagó 7,50 € por Bizum y ella quedó marcada sin importe (su mitad: 7,50 €)
    const CANCELLED_PAID = reg("x2", "Hugo Ríos", {
      status: "CANCELLED", paid: true, paymentMethod: "BIZUM", paidAmountCents: 750,
      partnerId: "u-ines", partner: { name: "Inés Cano" }, partnerPayment: { paid: true },
    });

    it("salen en su sección, con quién pagó, cuánto y cómo; las canceladas sin cobro siguen sin salir", async () => {
      await renderInscritos({}, [...REGS, CANCELLED_PAID]);
      expect(cancelledHeading(/^Canceladas con cobro \(1\)/)).toBeInTheDocument();
      const table = within(screen.getByRole("table", { name: "Canceladas con cobro" }));
      const row = within(table.getByText("Hugo Ríos", { selector: "p" }).closest("tr")!);
      expect(row.getByText("Inés Cano", { selector: "p" })).toBeInTheDocument();
      const lines = row.getAllByRole("listitem").map((li) => li.textContent);
      expect(lines).toEqual([
        "Hugo Ríos · 7,50 € · Bizum",
        "Inés Cano · 7,50 € (importe sin anotar) · Sin método",
      ]);
      // La cancelada sin cobro (Gema Vidal) sigue fuera
      expect(screen.queryByText("Gema Vidal")).toBeNull();
      // No cuenta como pareja ni ocupa plaza en el recuento
      expect(screen.getByText(/1 pareja · 3 sueltos/)).toBeInTheDocument();
    });

    it("dice que la rueda no devuelve nada sola", async () => {
      await renderInscritos({}, [...REGS, CANCELLED_PAID]);
      expect(screen.getByText(/La rueda no devuelve nada sola/)).toBeInTheDocument();
    });

    it("«Cobrado» las cuenta; lo pendiente y el total no cambian", async () => {
      await renderInscritos({}, [...REGS, CANCELLED_PAID]);
      const totals = screen.getByRole("group", { name: "Cobros de la rueda" });
      expect(totals).toHaveTextContent("Cobrado 15,00 € (con 15,00 € de canceladas)");
      expect(totals).toHaveTextContent("Sin cobrar 37,50 €");
      expect(totals).toHaveTextContent("Total 37,50 €");
    });

    it("sin ninguna cancelada con cobro no hay sección y «Cobrado» no dice nada de canceladas", async () => {
      await renderInscritos();
      expect(screen.queryByRole("heading", { name: /Canceladas con cobro/ })).toBeNull();
      expect(screen.getByRole("group", { name: "Cobros de la rueda" })).not.toHaveTextContent(/canceladas/);
    });

    it("el texto de la pantalla dice «Canceladas», nunca «Anuladas»", async () => {
      await renderInscritos({}, [...REGS, CANCELLED_PAID]);
      expect(document.body.textContent).not.toMatch(/Anulad/);
    });

    it("en una rueda cancelada van antes que la lista (vacía); en una abierta, después", async () => {
      const precedes = (a: HTMLElement, b: HTMLElement) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      await renderInscritos({ tournament: { ...TOURNAMENT, status: "CANCELLED" } }, [CANCELLED_PAID]);
      expect(precedes(cancelledHeading(), screen.getByRole("group", { name: "Filtrar inscripciones" }))).toBe(true);
      ctx.unmount();

      await renderInscritos({}, [...REGS, CANCELLED_PAID]);
      expect(precedes(screen.getByRole("table", { name: "Inscripciones" }), cancelledHeading())).toBe(true);
    });

    const cancelledTable = () => within(screen.getByRole("table", { name: "Canceladas con cobro" }));
    const cancelledMenu = () => cancelledTable().getByRole("button", { name: "Más acciones de Hugo Ríos y Inés Cano" });

    it("no se cobran: ni «Cobrar» ni nada para cambiar la inscripción, solo corregir el cobro de cada uno", async () => {
      const { user } = await renderInscritos({}, [CANCELLED_PAID]);
      expect(cancelledTable().queryByRole("button", { name: /^Cobrar/ })).toBeNull();
      await user.click(cancelledMenu());
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toEqual(["Corregir cobro de Hugo Ríos", "Corregir cobro de Inés Cano"]);
    });

    it("«Corregir cobro de Inés Cano» abre la ventana de su cobro y quitarlo lo manda con su lado y su id (así se puede borrar la rueda)", async () => {
      registrations.updatePayment.mockResolvedValue({});
      const { user, invalidate } = await renderInscritos({}, [...REGS, CANCELLED_PAID]);
      await user.click(cancelledMenu());
      await user.click(await screen.findByRole("menuitem", { name: "Corregir cobro de Inés Cano" }));

      const dialog = await screen.findByRole("dialog", { name: "Corregir cobro" });
      expect(dialog).toHaveAccessibleDescription(/^Inés Cano/);
      await user.click(within(dialog).getByRole("button", { name: "Quitar el cobro" }));
      await user.click(within(await screen.findByRole("alertdialog", { name: "Quitar el cobro de Inés Cano" })).getByRole("button", { name: "Quitar el cobro" }));

      await waitFor(() => expect(registrations.updatePayment).toHaveBeenCalledWith("x2", expect.objectContaining({
        paid: false, player: "partner", playerId: "u-ines",
      })));
      expect(invalidate).toHaveBeenCalledWith({ queryKey: registrationsQK.list("t1") });
      expect(toast.success).toHaveBeenCalledWith("Cobro quitado");
    });

    // Los dos cobraron hoy (a las 11:00 de Madrid): sin las cuentas, solo se corrige el de hoy
    const TODAY = "2026-12-16T10:00:00.000Z";
    const CANCELLED_PAID_TODAY = { ...CANCELLED_PAID, paidAt: TODAY, partnerPayment: { paid: true, paidAt: TODAY } } as AdminRegistration;

    it("Recepción corrige las de hoy (caja); Resultados no las ve: no recibe los cobros", async () => {
      access.role = "RECEPTION";
      const reception = await renderInscritos({}, [CANCELLED_PAID_TODAY]);
      expect(cancelledMenu()).toBeInTheDocument();
      expect(screen.queryByText(/Se cobró otro día/)).toBeNull();
      reception.unmount();

      access.role = "RESULTS";
      await renderInscritos({}, [withoutPrivateData(CANCELLED_PAID_TODAY)]);
      expect(screen.queryByRole("heading", { name: /^Canceladas con cobro/ })).toBeNull();
      expect(screen.queryByRole("table", { name: /^Canceladas con cobro/ })).toBeNull();
    });

    it("Recepción no corrige las de otro día ni las sin fecha: no hay acciones y cada cobro dice que es del propietario o el gestor", async () => {
      access.role = "RECEPTION";
      // Hugo cobró ayer; Inés, sin fecha
      await renderInscritos({}, [{ ...CANCELLED_PAID, paidAt: "2026-12-15T10:00:00.000Z", partnerPayment: { paid: true } } as AdminRegistration]);
      expect(cancelledTable().queryByRole("button")).toBeNull();
      expect(cancelledTable().queryByRole("columnheader", { name: "Acciones" })).toBeNull();
      const lines = cancelledTable().getAllByRole("listitem").map((li) => li.textContent);
      expect(lines).toEqual([
        "Hugo Ríos · 7,50 € · BizumSe cobró otro día: corregir el cobro de Hugo Ríos es del propietario o el gestor.",
        "Inés Cano · 7,50 € (importe sin anotar) · Sin métodoSe cobró otro día: corregir el cobro de Inés Cano es del propietario o el gestor.",
      ]);
    });

    it("se decide por jugador: con el de hoy y el de ayer, solo ofrece corregir el de hoy", async () => {
      access.role = "TOURNAMENTS";
      const { user } = await renderInscritos({}, [{ ...CANCELLED_PAID, paidAt: TODAY, partnerPayment: { paid: true, paidAt: "2026-12-15T10:00:00.000Z" } } as AdminRegistration]);
      await user.click(cancelledMenu());
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toEqual(["Corregir cobro de Hugo Ríos"]);
      expect(screen.getByText("Se cobró otro día: corregir el cobro de Inés Cano es del propietario o el gestor.")).toBeInTheDocument();
    });

    it("el propietario las corrige todas, sea del día que sea, y no dice nada de otro día", async () => {
      access.role = "OWNER";
      const { user } = await renderInscritos({}, [{ ...CANCELLED_PAID, paidAt: "2026-12-10T10:00:00.000Z" } as AdminRegistration]);
      await user.click(cancelledMenu());
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toEqual(["Corregir cobro de Hugo Ríos", "Corregir cobro de Inés Cano"]);
      expect(screen.queryByText(/Se cobró otro día/)).toBeNull();
    });
  });

  describe("juntar dos sueltos", () => {
    const solo = (name: string) => screen.getByRole("checkbox", { name: `Elegir a ${name}` });

    it("los sueltos tienen su casilla; las parejas y la espera, no; y no hay «Elegir todas»", async () => {
      await renderInscritos();
      for (const name of ["Carlos Gil", "Diana Soto", "Elena Mora"]) expect(solo(name)).toBeInTheDocument();
      expect(screen.queryByRole("checkbox", { name: /Ana López/ })).toBeNull();
      expect(screen.queryByRole("checkbox", { name: /Fran Pérez/ })).toBeNull();
      expect(screen.queryByRole("checkbox", { name: "Elegir todas" })).toBeNull();
    });

    it("con dos elegidos, una llamada con esas dos inscripciones; repinta con la vista que devuelve", async () => {
      const next = view({ pairs: [{ registrationId: "s1", status: "CONFIRMED", solo: false }] });
      rueda.joinPairs.mockResolvedValue(next);
      const { user, qc } = await renderInscritos();
      const juntar = screen.getByRole("button", { name: /Juntar/ });
      expect(juntar).toBeDisabled();

      await user.click(solo("Carlos Gil"));
      expect(juntar).toBeDisabled();
      await user.click(solo("Elena Mora"));
      expect(juntar).toBeEnabled();
      await user.click(juntar);

      await waitFor(() => expect(rueda.joinPairs).toHaveBeenCalledWith("t1", [["s1", "s3"]]));
      expect(rueda.joinPairs).toHaveBeenCalledTimes(1);
      // Sin pedirla otra vez: la vista que devolvió la ruta
      await waitFor(() => expect(qc.getQueryData(ruedaViewQK("t1"))).toBe(next));
      expect(toast.success).toHaveBeenCalledWith("Pareja formada");
      expect(toast.warning).not.toHaveBeenCalled();
      // La selección se vacía
      await waitFor(() => expect(screen.getByRole("button", { name: /Juntar/ })).toHaveTextContent(/^Juntar$/));
    });

    it("si la pareja queda pendiente (uno no estaba confirmado), el aviso lo dice en vez de un «Pareja formada» a secas", async () => {
      rueda.joinPairs.mockResolvedValue(view({ pairs: [{ registrationId: "s1", status: "PENDING", solo: false }] }));
      const { user } = await renderInscritos();
      // Carlos (confirmado) y Diana (pendiente)
      await user.click(solo("Carlos Gil"));
      await user.click(solo("Diana Soto"));
      await user.click(screen.getByRole("button", { name: /Juntar/ }));

      await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
      expect(vi.mocked(toast.warning).mock.calls[0][0]).toMatch(/^Pareja formada, pero queda pendiente\./);
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("con tres elegidos no se puede juntar: son de dos en dos", async () => {
      const { user } = await renderInscritos();
      for (const name of ["Carlos Gil", "Diana Soto", "Elena Mora"]) await user.click(solo(name));
      expect(screen.getByRole("button", { name: /Juntar/ })).toBeDisabled();
    });

    it("si el back lo rechaza, enseña su mensaje: dice qué pareja falla", async () => {
      rueda.joinPairs.mockRejectedValue(new ApiError("Pareja 1: \"Carlos Gil\" ya tiene pareja", 400, "RUEDA_JOIN_INVALID"));
      const { user } = await renderInscritos();
      await user.click(solo("Carlos Gil"));
      await user.click(solo("Elena Mora"));
      await user.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Pareja 1: \"Carlos Gil\" ya tiene pareja"));
    });

    it("un elegido que deja de ser suelto (otro lo juntó) sale de lo elegido: no se cuenta, no se manda y no vuelve solo", async () => {
      const { user, qc } = await renderInscritos();
      await user.click(solo("Carlos Gil"));
      await user.click(solo("Elena Mora"));
      const juntar = () => screen.getByRole("button", { name: /Juntar/ });
      expect(juntar()).toHaveTextContent("Juntar (2/2)");
      expect(juntar()).toBeEnabled();

      // Al volver a pedir la lista, Carlos ya tiene pareja
      const withPartner = REGS.map((r) => (r.id === "s1" ? { ...r, partnerId: "u-xavi", partner: { name: "Xavi Mora" } } : r));
      qc.setQueryData(registrationsQK.list("t1"), withPartner);
      await waitFor(() => expect(juntar()).toHaveTextContent("Juntar (1/2)"));
      expect(juntar()).toBeDisabled();
      await user.click(juntar());
      expect(rueda.joinPairs).not.toHaveBeenCalled();

      // Si Carlos vuelve a quedar suelto, no sale elegido de antes
      qc.setQueryData(registrationsQK.list("t1"), REGS);
      await waitFor(() => expect(solo("Carlos Gil")).toBeInTheDocument());
      expect(solo("Carlos Gil")).not.toBeChecked();
      expect(solo("Elena Mora")).toBeChecked();
      expect(juntar()).toHaveTextContent("Juntar (1/2)");
    });

    it("un elegido que se cancela (deja de ser suelto) tampoco se manda al juntar", async () => {
      rueda.joinPairs.mockResolvedValue(view({ pairs: [{ registrationId: "s1", status: "PENDING", solo: false }] }));
      const { user, qc } = await renderInscritos();
      await user.click(solo("Carlos Gil"));
      await user.click(solo("Elena Mora"));
      qc.setQueryData(registrationsQK.list("t1"), REGS.map((r) => (r.id === "s3" ? { ...r, status: "CANCELLED" } : r)));
      await waitFor(() => expect(screen.getByRole("button", { name: /Juntar/ })).toBeDisabled());
      await user.click(solo("Diana Soto"));
      // Carlos y Diana: dos sueltos de verdad, sin Elena
      await user.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(rueda.joinPairs).toHaveBeenCalledWith("t1", [["s1", "s2"]]));
      await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/^Pareja formada, pero queda pendiente/)));
    });
  });

  describe("emparejar al azar", () => {
    // Sin barajar de verdad: Math.random siempre en 0.999 deja el orden como está
    beforeEach(() => {
      vi.spyOn(Math, "random").mockReturnValue(0.999);
    });

    const openDialog = async () => {
      await ctx.user.click(screen.getByRole("button", { name: /Emparejar al azar/ }));
      return within(await screen.findByRole("dialog"));
    };

    it("propone parejas con los sueltos y deja a uno sin pareja si son impares", async () => {
      await renderInscritos();
      const dialog = await openDialog();
      expect(dialog.getByLabelText("Pareja 1, primer jugador")).toHaveValue("s1");
      expect(dialog.getByLabelText("Pareja 1, segundo jugador")).toHaveValue("s2");
      expect(dialog.getByText("Se quedan sin pareja")).toBeInTheDocument();
      expect(dialog.getByLabelText("Sin pareja 1")).toHaveValue("s3");
      expect(dialog.getByRole("button", { name: "Juntar la pareja" })).toBeEnabled();
    });

    it("se retoca (quien estaba en ese sitio pasa al del otro) y una sola llamada junta todas", async () => {
      // s1-s4 (los dos confirmados) queda confirmada; s3-s2 (Diana, pendiente), pendiente
      rueda.joinPairs.mockResolvedValue(view({ pairs: [
        { registrationId: "s1", status: "CONFIRMED", solo: false },
        { registrationId: "s3", status: "PENDING", solo: false },
      ] }));
      const { user } = await renderInscritos({}, [...REGS, reg("s4", "Hugo Ríos")]);
      const dialog = await openDialog();
      expect(dialog.getByText("Pareja 2")).toBeInTheDocument();

      // Hugo (que iba con Elena) cambia de sitio con Diana: s1-s4 y s3-s2
      await user.selectOptions(dialog.getByLabelText("Pareja 1, segundo jugador"), "s4");
      expect(dialog.getByLabelText("Pareja 1, segundo jugador")).toHaveValue("s4");
      expect(dialog.getByLabelText("Pareja 2, segundo jugador")).toHaveValue("s2");

      await user.click(dialog.getByRole("button", { name: "Juntar las 2 parejas" }));
      await waitFor(() => expect(rueda.joinPairs).toHaveBeenCalledTimes(1));
      expect(rueda.joinPairs).toHaveBeenCalledWith("t1", [["s1", "s4"], ["s3", "s2"]]);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/^2 parejas formadas; 1 queda pendiente\./));
    });

    it("barajar de nuevo cambia la propuesta", async () => {
      const { user } = await renderInscritos({}, [...REGS, reg("s4", "Hugo Ríos")]);
      const dialog = await openDialog();
      vi.spyOn(Math, "random").mockReturnValue(0);
      await user.click(dialog.getByRole("button", { name: /Barajar de nuevo/ }));
      expect(dialog.getByLabelText("Pareja 1, primer jugador")).not.toHaveValue("s1");
    });

    it("si el back rechaza alguna, el diálogo sigue abierto con su mensaje y no se junta ninguna", async () => {
      rueda.joinPairs.mockRejectedValue(new ApiError("Pareja 2: la categoría mixta es de un jugador y una jugadora", 400, "RUEDA_JOIN_INVALID"));
      const { user } = await renderInscritos({}, [...REGS, reg("s4", "Hugo Ríos")]);
      const dialog = await openDialog();
      await user.click(dialog.getByRole("button", { name: "Juntar las 2 parejas" }));
      expect(await dialog.findByRole("alert")).toHaveTextContent("Pareja 2: la categoría mixta es de un jugador y una jugadora");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      // Una sola llamada y el mensaje, en el diálogo: no se repite en un aviso
      expect(rueda.joinPairs).toHaveBeenCalledTimes(1);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("con menos de dos sueltos no se ofrece", async () => {
      await renderInscritos({}, REGS.filter((r) => r.id !== "s2" && r.id !== "s3"));
      expect(screen.getByRole("button", { name: /Emparejar al azar/ })).toBeDisabled();
      expect(screen.getByText("Hacen falta al menos dos sueltos para juntarlos.")).toBeInTheDocument();
    });

    it("en la mixta, cada pareja es un jugador y una jugadora", async () => {
      const man = (id: string, name: string) => reg(id, name, { user: { name, gender: "M" } });
      const woman = (id: string, name: string) => reg(id, name, { user: { name, gender: "F" } });
      await renderInscritos(
        { tournament: { ...TOURNAMENT, categories: [{ ...TOURNAMENT.categories[0], gender: "MX" }] } },
        [man("m1", "Mario"), man("m2", "Marcos"), woman("f1", "Flora"), woman("f2", "Fabi")],
      );
      const dialog = await openDialog();
      for (const n of [1, 2]) {
        const first = (dialog.getByLabelText(`Pareja ${n}, primer jugador`) as HTMLSelectElement).value;
        const second = (dialog.getByLabelText(`Pareja ${n}, segundo jugador`) as HTMLSelectElement).value;
        expect(first.startsWith("m")).toBe(true);
        expect(second.startsWith("f")).toBe(true);
      }
      expect(dialog.queryByText(/Se quedan sin pareja/)).toBeNull();
    });
  });

  describe("separar", () => {
    const openSplit = async () => {
      await ctx.user.click(menuOf("Ana López"));
      await ctx.user.click(await screen.findByRole("menuitem", { name: "Separar" }));
      return within(await screen.findByRole("alertdialog", { name: "Separar la pareja" }));
    };

    it("pide confirmar y separa la pareja con su inscripción; repinta con la vista", async () => {
      const next = view({ pairs: [] });
      rueda.splitPair.mockResolvedValue(next);
      await renderInscritos();
      const dialog = await openSplit();
      expect(rueda.splitPair).not.toHaveBeenCalled();
      expect(dialog.getByText(/Ana López y Bea Ruiz pasarán a ser dos sueltos/)).toBeInTheDocument();
      await ctx.user.click(dialog.getByRole("button", { name: "Separar" }));

      await waitFor(() => expect(rueda.splitPair).toHaveBeenCalledWith("p1"));
      await waitFor(() => expect(ctx.qc.getQueryData(ruedaViewQK("t1"))).toBe(next));
      expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Pareja separada"));
    });

    it("«Separar la pareja» se puede dejar con «Volver» sin separar nada", async () => {
      await renderInscritos();
      const dialog = await openSplit();
      await ctx.user.click(dialog.getByRole("button", { name: "Volver" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(rueda.splitPair).not.toHaveBeenCalled();
    });

    it("a una pareja no se le cambia el compañero (borraría el pago del que sale): se separa", async () => {
      await renderInscritos();
      await ctx.user.click(menuOf("Ana López"));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toContain("Separar");
      expect(items.join("|")).not.toMatch(/pareja|compañero/i);
    });

    it("«Separar» va antes de «Cancelar inscripción», que sigue la última", async () => {
      await renderInscritos();
      await ctx.user.click(menuOf("Ana López"));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items.indexOf("Separar")).toBeGreaterThan(-1);
      expect(items.indexOf("Separar")).toBeLessThan(items.indexOf("Cancelar inscripción"));
      expect(items[items.length - 1]).toBe("Cancelar inscripción");
    });

    it("solo las parejas se separan: un suelto no tiene la entrada", async () => {
      await renderInscritos();
      await ctx.user.click(menuOf("Carlos Gil"));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).not.toContain("Separar");
    });

    it("si el back lo rechaza, enseña su mensaje", async () => {
      rueda.splitPair.mockRejectedValue(new ApiError("La rueda ya ha empezado", 409, "RUEDA_ALREADY_STARTED"));
      await renderInscritos();
      const dialog = await openSplit();
      await ctx.user.click(dialog.getByRole("button", { name: "Separar" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado"));
    });
  });

  describe("cobrar (por jugador)", () => {
    it("el cobro de cada jugador lleva su nombre (también el de un suelto), no solo «Sin cobrar»", async () => {
      await renderInscritos();
      expect(rowOf("Ana López").getByText("Ana López · Sin cobrar")).toBeInTheDocument();
      expect(rowOf("Ana López").getByText("Bea Ruiz · Sin cobrar")).toBeInTheDocument();
      expect(rowOf("Carlos Gil").getByText("Carlos Gil · Sin cobrar")).toBeInTheDocument();
    });

    it("a una pareja sin cobrar se le ofrece «Cobrar pareja» y abre el cobro de esa inscripción", async () => {
      registrations.list.mockResolvedValue(REGS);
      await renderInscritos();
      await ctx.user.click(rowOf("Ana López").getByRole("button", { name: "Cobrar pareja de Ana López y Bea Ruiz" }));
      expect(await screen.findByRole("dialog", { name: /Cobrar/ })).toBeInTheDocument();
    });

    it("un suelto se cobra a él solo: «Cobrar a Carlos Gil», nunca «Cobrar pareja»", async () => {
      await renderInscritos();
      const row = rowOf("Carlos Gil");
      expect(row.getByRole("button", { name: "Cobrar a Carlos Gil" })).toBeInTheDocument();
      expect(row.queryByRole("button", { name: /pareja/i })).toBeNull();
    });

    it("a 0 € y sin cobros sale «Gratis» y no se pide cobrar; los totales no deben nada", async () => {
      const free = { category: { gender: "G", level: "4a", price: 0 } };
      await renderInscritos({}, [
        reg("p1", "Ana López", { partnerId: "u-bea", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false }, ...free }),
        reg("s1", "Carlos Gil", free),
      ]);
      expect(rowOf("Ana López").getByText("Ana López · Gratis")).toBeInTheDocument();
      expect(rowOf("Ana López").getByText("Bea Ruiz · Gratis")).toBeInTheDocument();
      expect(rowOf("Carlos Gil").getByText("Carlos Gil · Gratis")).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Cobros de la rueda" })).toHaveTextContent("Sin cobrar 0,00 €");
    });

    it("sin permiso de cobro (Resultados) no se cobra", async () => {
      access.role = "RESULTS";
      await renderInscritos();
      expect(screen.queryByRole("button", { name: /Cobrar/ })).toBeNull();
    });
  });

  describe("confirmar y cancelar", () => {
    it("confirmar una pendiente es una llamada con su inscripción", async () => {
      registrations.bulkStatus.mockResolvedValue({});
      const { user, invalidate } = await renderInscritos();
      // Diana (suelta, pendiente y sin cobrar): su principal es cobrar; «Confirmar» está en «⋯»
      await user.click(menuOf("Diana Soto"));
      await user.click(await screen.findByRole("menuitem", { name: "Confirmar" }));
      await waitFor(() => expect(registrations.bulkStatus).toHaveBeenCalledWith(["s2"], "CONFIRMED", undefined));
      await waitFor(() => expect(invalidate).toHaveBeenCalled());
    });

    it("cancelar pide confirmar antes, con el aviso a los jugadores a elección", async () => {
      registrations.bulkStatus.mockResolvedValue({});
      const { user } = await renderInscritos();
      await user.click(menuOf("Elena Mora"));
      await user.click(await screen.findByRole("menuitem", { name: "Cancelar inscripción" }));
      expect(registrations.bulkStatus).not.toHaveBeenCalled();
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(dialog.getByRole("checkbox", { name: "Avisar a los jugadores" })).toBeChecked();
      await user.click(dialog.getByRole("button", { name: "Cancelar inscripción" }));
      await waitFor(() => expect(registrations.bulkStatus).toHaveBeenCalledWith(["s3"], "CANCELLED", undefined, true));
    });
  });

  describe("si el back responde con un 409, la rueda ya no es la que se ve: se vuelve a pedir su vista", () => {
    const viewRefetch = { queryKey: ruedaViewQK("t1"), exact: true };
    const conflict = new ApiError("La rueda ya ha empezado", 409, "RUEDA_ALREADY_STARTED");
    const solo = (name: string) => screen.getByRole("checkbox", { name: `Elegir a ${name}` });
    const confirmDiana = async () => {
      await ctx.user.click(menuOf("Diana Soto"));
      await ctx.user.click(await screen.findByRole("menuitem", { name: "Confirmar" }));
    };

    it("al juntar", async () => {
      rueda.joinPairs.mockRejectedValue(conflict);
      const { user, invalidate } = await renderInscritos();
      await user.click(solo("Carlos Gil"));
      await user.click(solo("Elena Mora"));
      await user.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
      expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado");
    });

    it("al emparejar al azar (con el diálogo abierto)", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.999);
      rueda.joinPairs.mockRejectedValue(conflict);
      const { user, invalidate } = await renderInscritos();
      await user.click(screen.getByRole("button", { name: /Emparejar al azar/ }));
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Juntar la pareja" }));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
    });

    it("al separar", async () => {
      rueda.splitPair.mockRejectedValue(conflict);
      const { user, invalidate } = await renderInscritos();
      await user.click(menuOf("Ana López"));
      await user.click(await screen.findByRole("menuitem", { name: "Separar" }));
      await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Separar" }));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
    });

    it("al confirmar", async () => {
      registrations.bulkStatus.mockRejectedValue(conflict);
      const { invalidate } = await renderInscritos();
      await confirmDiana();
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
      expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado");
    });

    const cancelElena = async () => {
      await ctx.user.click(menuOf("Elena Mora"));
      await ctx.user.click(await screen.findByRole("menuitem", { name: "Cancelar inscripción" }));
      await ctx.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar inscripción" }));
    };

    it("al cancelar desde la tabla: se vuelve a pedir la vista y la lista, y el motivo se queda en el diálogo", async () => {
      registrations.bulkStatus.mockRejectedValue(conflict);
      const { invalidate } = await renderInscritos();
      await cancelElena();
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
      expect(invalidate).toHaveBeenCalledWith({ queryKey: registrationsQK.list("t1") });
      expect(within(screen.getByRole("alertdialog")).getByText("La rueda ya ha empezado")).toBeInTheDocument();
    });

    it("al cancelar con un error que no es un 409 no se vuelve a pedir nada (el mensaje basta)", async () => {
      registrations.bulkStatus.mockRejectedValue(new ApiError("No se pudo", 500));
      const { invalidate } = await renderInscritos();
      await cancelElena();
      expect(await screen.findByText("No se pudo")).toBeInTheDocument();
      expect(invalidate).not.toHaveBeenCalledWith(viewRefetch);
      expect(invalidate).not.toHaveBeenCalledWith({ queryKey: registrationsQK.list("t1") });
    });

    it("si no es un 409 no se vuelve a pedir (el mensaje basta)", async () => {
      rueda.joinPairs.mockRejectedValue(new ApiError("Pareja 1: \"Carlos Gil\" ya tiene pareja", 400, "RUEDA_JOIN_INVALID"));
      rueda.splitPair.mockRejectedValue(new ApiError("No se pudo", 400));
      registrations.bulkStatus.mockRejectedValue(new ApiError("No se pudo", 500));
      const { user, invalidate } = await renderInscritos();
      await user.click(solo("Carlos Gil"));
      await user.click(solo("Elena Mora"));
      await user.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
      await confirmDiana();
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
      await user.click(menuOf("Ana López"));
      await user.click(await screen.findByRole("menuitem", { name: "Separar" }));
      await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Separar" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(3));
      expect(invalidate).not.toHaveBeenCalledWith(viewRefetch);
    });

    it("la pregunta «¿Confirmar igualmente?» (categoría llena) no es un conflicto: no se repite la vista", async () => {
      registrations.bulkStatus.mockRejectedValue(new ApiError("La categoría está llena. Confirma para forzar.", 409, "CATEGORY_FULL"));
      const { invalidate } = await renderInscritos();
      await confirmDiana();
      expect(await screen.findByText("¿Confirmar igualmente?")).toBeInTheDocument();
      expect(invalidate).not.toHaveBeenCalledWith(viewRefetch);
    });

    it("repetir el cambio «Confirmar igualmente» lo manda con la bandera de confirmar", async () => {
      registrations.bulkStatus
        .mockRejectedValueOnce(new ApiError("La categoría está llena. Confirma para forzar.", 409, "CATEGORY_FULL"))
        .mockResolvedValueOnce({});
      await renderInscritos();
      await confirmDiana();
      const dialog = within(await screen.findByRole("alertdialog", { name: "¿Confirmar igualmente?" }));
      await ctx.user.click(dialog.getByRole("button", { name: "Confirmar igualmente" }));
      await waitFor(() => expect(registrations.bulkStatus).toHaveBeenLastCalledWith(["s2"], "CONFIRMED", true));
    });
  });

  describe.each([
    ["CANCELLED", "La rueda está cancelada: las inscripciones no cambian"],
    ["FINISHED", "La rueda ha terminado: las inscripciones no cambian"],
  ])("con la rueda %s (aunque no hubiera empezado)", (status, notice) => {
    it("el aviso dice lo que toca a su estado, no que ha empezado", async () => {
      await renderInscritos({ tournament: { ...TOURNAMENT, status } });
      expect(screen.getByText(new RegExp(notice))).toBeInTheDocument();
      expect(screen.queryByText(/ya ha empezado/)).toBeNull();
    });

    it("no se juntan, separan, confirman, cancelan ni inscriben; se sigue cobrando", async () => {
      await renderInscritos({ tournament: { ...TOURNAMENT, status } });
      for (const name of [/Juntar/, /Emparejar al azar/, /Inscribir/]) {
        expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      }
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(screen.getAllByRole("button", { name: /Cobrar/ }).length).toBeGreaterThan(0);
    });

    it("de una pareja ya cobrada solo queda corregir el cobro", async () => {
      await renderInscritos({ tournament: { ...TOURNAMENT, status } }, [PAID_PAIR]);
      await ctx.user.click(menuOf("Ana López"));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toEqual(["Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]);
    });
  });

  describe("con la rueda empezada", () => {
    it("no se juntan, separan, confirman, cancelan ni inscriben: solo se cobra", async () => {
      await renderInscritos({ view: view({ phase: "RUEDA" }) });
      expect(screen.getByText(/La rueda ya ha empezado: las inscripciones no cambian/)).toBeInTheDocument();
      for (const name of [/Juntar/, /Emparejar al azar/, /Inscribir/]) {
        expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      }
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(screen.getAllByRole("button", { name: /Cobrar/ }).length).toBeGreaterThan(0);
    });

    it("de una pareja ya cobrada solo queda corregir el cobro: ni separar ni cancelar", async () => {
      await renderInscritos({ view: view({ phase: "RUEDA" }) }, [PAID_PAIR]);
      await ctx.user.click(menuOf("Ana López"));
      const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
      expect(items).toEqual(["Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]);
    });
  });

  describe("por rol", () => {
    it.each(["OWNER", "MANAGER", "TOURNAMENTS"])("%s inscribe, junta y separa", async (role) => {
      access.role = role;
      await renderInscritos();
      expect(screen.getByRole("button", { name: "Inscribir" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Juntar/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Emparejar al azar/ })).toBeInTheDocument();
      await ctx.user.click(menuOf("Ana López"));
      expect(await screen.findByRole("menuitem", { name: "Separar" })).toBeInTheDocument();
    });

    it.each(["RECEPTION", "RESULTS", "COACH"])("%s ve todo pero no cambia las inscripciones", async (role) => {
      access.role = role;
      await renderInscritos();
      for (const name of [/Juntar/, /Emparejar al azar/, /^Inscribir$/]) {
        expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      }
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(screen.getByText("Carlos Gil")).toBeInTheDocument();
    });

    it("Recepción cobra y corrige el cobro, sin gestionar", async () => {
      access.role = "RECEPTION";
      await renderInscritos();
      expect(screen.getByRole("button", { name: "Cobrar a Carlos Gil" })).toBeEnabled();
    });
  });

  describe("quien no ve los cobros de los jugadores (Resultados)", () => {
    it("RESULTS: ni totales de cobro, ni columna Cobro, ni «Sin cobrar», pero sí los nombres, el estado y el resumen", async () => {
      access.role = "RESULTS";
      await renderInscritos({}, REGS.map(withoutPrivateData));
      expect(screen.queryByRole("group", { name: "Cobros de la rueda" })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Cobro" })).toBeNull();
      expect(screen.queryByText(/Sin cobrar|Cobrado|Gratis/)).toBeNull();
      const group = screen.getByRole("group", { name: "Filtrar inscripciones" });
      expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
        "Todas 5", "Confirmadas 3", "Por confirmar 1", "En espera 1",
      ]);
      expect(rowOf("Ana López").getByText("Bea Ruiz")).toBeInTheDocument();
      expect(rowOf("Fran Pérez").getByText("En espera · 1.ª")).toBeInTheDocument();
      expect(screen.getByText(/^1 pareja · 3 sueltos/)).toHaveTextContent("1 pareja · 3 sueltos · 1 en espera");
    });

    it.each(["OWNER", "MANAGER", "TOURNAMENTS", "RECEPTION"])("%s sí: totales, columna Cobro y «Sin cobrar»", async (role) => {
      access.role = role;
      await renderInscritos();
      expect(screen.getByRole("group", { name: "Cobros de la rueda" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Cobro" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sin cobrar 4" })).toBeInTheDocument();
    });
  });

  describe("las que impiden empezar", () => {
    it("la lista se reduce a ellas, con su aviso y «Ver todas»", async () => {
      const onShowAll = vi.fn();
      const { user } = await renderInscritos({ highlight: ["s2", "s3"], onShowAll });
      expect(screen.getByText("Las inscripciones que impiden empezar")).toBeInTheDocument();
      expect(screen.getByText("Diana Soto")).toBeInTheDocument();
      expect(screen.getByText("Elena Mora")).toBeInTheDocument();
      expect(screen.queryByText("Carlos Gil")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Ver todas" }));
      expect(onShowAll).toHaveBeenCalledTimes(1);
    });

    it("sin ninguna señalada, la lista entera y sin aviso", async () => {
      await renderInscritos();
      expect(screen.queryByText("Las inscripciones que impiden empezar")).toBeNull();
      expect(screen.getByText("Carlos Gil")).toBeInTheDocument();
    });
  });

  describe("al cargar", () => {
    it("un fallo al pedir las inscripciones se dice, con «Reintentar»", async () => {
      registrations.list.mockRejectedValue(new Error("caído"));
      ctx = renderA(<RuedaInscritos tournament={TOURNAMENT} view={view()} />);
      expect(await screen.findByText("No se pudieron cargar las inscripciones.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    });
  });

  it("«Inscribir» abre el alta de la rueda", async () => {
    const { user } = await renderInscritos();
    await user.click(screen.getByRole("button", { name: "Inscribir" }));
    expect(await screen.findByRole("dialog", { name: "Inscribir" })).toBeInTheDocument();
  });
});
