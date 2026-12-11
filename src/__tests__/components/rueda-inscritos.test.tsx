/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Los inscritos de la ficha de una rueda: parejas, sueltos y lista de espera
 * aparte; juntar dos sueltos (se eligen dos), emparejar al azar (el panel
 * propone, se retoca y una sola llamada junta todas), separar una pareja y el
 * mensaje del back cuando no se puede. Empezada la rueda solo queda cobrar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: {
    rueda:         { joinPairs: vi.fn(), splitPair: vi.fn() },
    registrations: { bulkStatus: vi.fn() },
  },
  registrationsQK:         { list: (id: string) => ["registrations", id] },
  ruedaViewQK:             (id: string) => ["registrations", id, "rueda"],
  invalidateRegistrations: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
// Los modales de cobro, alta y compañero son los de torneos y tienen sus propios tests
vi.mock("@/components/admin/enroll-team-modal", () => ({ EnrollTeamModal: () => <div>modal-alta</div> }));
vi.mock("@/components/admin/pay-pair-modal", () => ({
  default: ({ registration, perPlayer }: any) => <div>modal-cobrar-pareja {registration.id} {perPlayer ? "por-jugador" : "por-pareja"}</div>,
}));
vi.mock("@/components/admin/payment-modal", () => ({
  default: ({ registration, player }: any) => <div>modal-pago {registration.id} {player}</div>,
}));
vi.mock("@/components/admin/replace-partner-modal", () => ({
  default: ({ registration }: any) => <div>modal-compañero {registration.id}</div>,
}));

import { RuedaInscritos } from "../../../components/admin/rueda/rueda-inscritos";
import { adminService, ruedaViewQK, invalidateRegistrations } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const join = vi.mocked(adminService.rueda.joinPairs);
const split = vi.mocked(adminService.rueda.splitPair);
const bulkStatus = vi.mocked(adminService.registrations.bulkStatus);

const reg = (id: string, name: string, over: Record<string, unknown> = {}): any => ({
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
});

const REGS = [
  reg("p1", "Ana López", { partnerId: "u-bea", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false } }),
  reg("s1", "Carlos Gil"),
  reg("s2", "Diana Soto", { status: "PENDING" }),
  reg("s3", "Elena Mora"),
  reg("w1", "Fran Pérez", { status: "WAITLIST", waitlistedAt: "2026-12-02T10:00:00Z" }),
  reg("x1", "Gema Vidal", { status: "CANCELLED" }),
];

const TOURNAMENT: any = {
  id: "t1",
  name: "Pozo",
  kind: "RUEDA",
  status: "OPEN",
  club: { id: "club-1", name: "Helike" },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 5, confirmedCount: 3, waitlistCount: 1, price: 15 }],
};

const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "POZO" }, phase: "REGISTRATION", roundMinutes: 20, maxRounds: 6, courts: [],
  pairs: [], rounds: [], queue: [], standings: [], start: { canStart: false, blockers: [] },
  ...over,
});

let qc: QueryClient;
const inscritos = (props: Record<string, unknown> = {}) => (
  <QueryClientProvider client={qc}>
    <RuedaInscritos tournament={TOURNAMENT} view={view()} registrations={REGS} canEdit canCash {...props} />
  </QueryClientProvider>
);
function renderInscritos(props: Record<string, unknown> = {}) {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(inscritos(props));
}

const section = (title: RegExp) => within(screen.getByRole("heading", { name: title }).closest("section")!);

describe("RuedaInscritos", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  describe("el reparto", () => {
    it("parejas, sueltos y lista de espera, cada uno en su sitio; las canceladas sin cobro no salen", () => {
      renderInscritos();
      expect(section(/^Parejas/).getByText("Ana López")).toBeInTheDocument();
      expect(section(/^Parejas/).getByText("Bea Ruiz")).toBeInTheDocument();
      for (const name of ["Carlos Gil", "Diana Soto", "Elena Mora"]) expect(section(/^Sueltos/).getByText(name)).toBeInTheDocument();
      expect(section(/^Lista de espera/).getByText("Fran Pérez")).toBeInTheDocument();
      expect(screen.queryByText("Gema Vidal")).toBeNull();
      expect(screen.getByText(/1 pareja · 3 sueltos/)).toBeInTheDocument();
    });

    it("sin nadie en espera no hay lista de espera", () => {
      renderInscritos({ registrations: REGS.filter((r) => r.status !== "WAITLIST") });
      expect(screen.queryByRole("heading", { name: /Lista de espera/ })).toBeNull();
    });

    it("las plazas son jugadores y el cobro es por jugador: el suelto debe solo su mitad", () => {
      renderInscritos({ registrations: [reg("s1", "Carlos Gil", { paid: true })] });
      expect(screen.getByText(/5 de 16 plazas ocupadas \(jugadores\)/)).toBeInTheDocument();
      // 15 € por pareja = 7,50 € por jugador: pagado y total de un jugador
      expect(screen.getByTitle("Cobrado / total del jugador")).toHaveTextContent("7,50 € / 7,50 €");
      expect(screen.getByRole("group", { name: "Cobros de la rueda" })).toHaveTextContent("Sin cobrar 0,00 €");
    });
  });

  describe("las anuladas con cobro", () => {
    // Ines y Hugo: él pagó 7,50 € por Bizum y ella quedó marcada sin importe (su mitad: 7,50 €)
    const CANCELLED_PAID = reg("x2", "Hugo Ríos", {
      status: "CANCELLED", paid: true, paymentMethod: "BIZUM", paidAmountCents: 750,
      partnerId: "u-ines", partner: { name: "Inés Cano" }, partnerPayment: { paid: true },
    });

    it("salen en su sección, con quién pagó, cuánto y cómo; las anuladas sin cobro siguen sin salir", () => {
      renderInscritos({ registrations: [...REGS, CANCELLED_PAID] });
      const anuladas = section(/^Anuladas con cobro \(1\)/);
      const row = anuladas.getByText("Hugo Ríos", { selector: "p" }).closest("tr")!;
      expect(within(row).getByText("Inés Cano", { selector: "p" })).toBeInTheDocument();
      const lines = within(row).getAllByRole("listitem").map((li) => li.textContent);
      expect(lines).toEqual([
        "Hugo Ríos · 7,50 € · Bizum",
        "Inés Cano · 7,50 € (importe sin anotar) · Sin método",
      ]);
      // La anulada sin cobro (Gema Vidal) sigue fuera
      expect(screen.queryByText("Gema Vidal")).toBeNull();
      // No cuenta como pareja ni ocupa plaza en el recuento
      expect(screen.getByText(/1 pareja · 3 sueltos/)).toBeInTheDocument();
    });

    it("dice que la rueda no devuelve nada sola", () => {
      renderInscritos({ registrations: [...REGS, CANCELLED_PAID] });
      expect(screen.getByText(/La rueda no devuelve nada sola/)).toBeInTheDocument();
    });

    it("«Cobrado» las cuenta; lo pendiente y el total no cambian", () => {
      renderInscritos({ registrations: [...REGS, CANCELLED_PAID] });
      const totals = screen.getByRole("group", { name: "Cobros de la rueda" });
      expect(totals).toHaveTextContent("Cobrado 15,00 € (con 15,00 € de anuladas)");
      expect(totals).toHaveTextContent("Sin cobrar 37,50 €");
      expect(totals).toHaveTextContent("Total 37,50 €");
    });

    it("sin ninguna anulada con cobro no hay sección y «Cobrado» no dice nada de anuladas", () => {
      renderInscritos();
      expect(screen.queryByRole("heading", { name: /Anuladas con cobro/ })).toBeNull();
      expect(screen.getByRole("group", { name: "Cobros de la rueda" })).not.toHaveTextContent(/anuladas/);
    });

    it("en una rueda cancelada van antes que las parejas y los sueltos (vacíos); en una abierta, al final", () => {
      const precedes = (a: RegExp, b: RegExp) =>
        !!(screen.getByRole("heading", { name: a }).compareDocumentPosition(screen.getByRole("heading", { name: b }))
          & Node.DOCUMENT_POSITION_FOLLOWING);
      const { unmount } = renderInscritos({ tournament: { ...TOURNAMENT, status: "CANCELLED" }, registrations: [CANCELLED_PAID] });
      expect(precedes(/^Anuladas con cobro/, /^Parejas/)).toBe(true);
      expect(precedes(/^Anuladas con cobro/, /^Sueltos/)).toBe(true);
      unmount();

      renderInscritos({ registrations: [...REGS, CANCELLED_PAID] });
      expect(precedes(/^Parejas/, /^Anuladas con cobro/)).toBe(true);
      expect(precedes(/^Lista de espera/, /^Anuladas con cobro/)).toBe(true);
    });

    it("solo se leen: sin botones para cobrar ni cambiar nada", () => {
      renderInscritos({ registrations: [CANCELLED_PAID] });
      const row = section(/^Anuladas con cobro/).getByText("Hugo Ríos", { selector: "p" }).closest("tr")!;
      expect(within(row).queryByRole("button")).toBeNull();
    });
  });

  describe("juntar dos sueltos", () => {
    it("con dos elegidos, una llamada con esas dos inscripciones; repinta con la vista que devuelve", async () => {
      const next = view({ pairs: [{ registrationId: "s1", status: "CONFIRMED", solo: false }] });
      join.mockResolvedValue(next);
      renderInscritos();
      const juntar = screen.getByRole("button", { name: /Juntar/ });
      expect(juntar).toBeDisabled();

      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      expect(juntar).toBeDisabled();
      fireEvent.click(screen.getByLabelText("Elegir a Elena Mora"));
      expect(juntar).toBeEnabled();
      fireEvent.click(juntar);

      await waitFor(() => expect(join).toHaveBeenCalledWith("t1", [["s1", "s3"]]));
      expect(join).toHaveBeenCalledTimes(1);
      // Sin pedirla otra vez: la vista que devolvió la ruta
      await waitFor(() => expect(qc.getQueryData(ruedaViewQK("t1"))).toBe(next));
      expect(toast.success).toHaveBeenCalledWith("Pareja formada");
      expect(toast.warning).not.toHaveBeenCalled();
    });

    it("si la pareja queda pendiente (uno no estaba confirmado), el aviso lo dice en vez de un «Pareja formada» a secas", async () => {
      join.mockResolvedValue(view({ pairs: [{ registrationId: "s1", status: "PENDING", solo: false }] }));
      renderInscritos();
      // Carlos (confirmado) y Diana (pendiente)
      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      fireEvent.click(screen.getByLabelText("Elegir a Diana Soto"));
      fireEvent.click(screen.getByRole("button", { name: /Juntar/ }));

      await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
      expect(vi.mocked(toast.warning).mock.calls[0][0]).toMatch(/^Pareja formada, pero queda pendiente\./);
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("con tres elegidos no se puede juntar: son de dos en dos", () => {
      renderInscritos();
      for (const name of ["Carlos Gil", "Diana Soto", "Elena Mora"]) fireEvent.click(screen.getByLabelText(`Elegir a ${name}`));
      expect(screen.getByRole("button", { name: /Juntar/ })).toBeDisabled();
    });

    it("si el back lo rechaza, enseña su mensaje: dice qué pareja falla", async () => {
      join.mockRejectedValue(new ApiError("Pareja 1: \"Carlos Gil\" ya tiene pareja", 400, "RUEDA_JOIN_INVALID"));
      renderInscritos();
      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      fireEvent.click(screen.getByLabelText("Elegir a Elena Mora"));
      fireEvent.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Pareja 1: \"Carlos Gil\" ya tiene pareja"));
    });

    it("un elegido que deja de ser suelto (otro lo juntó) sale de lo elegido: no se cuenta, no se manda y no vuelve solo", async () => {
      const { rerender } = renderInscritos();
      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      fireEvent.click(screen.getByLabelText("Elegir a Elena Mora"));
      const juntar = screen.getByRole("button", { name: /Juntar/ });
      expect(juntar).toHaveTextContent("Juntar (2/2)");
      expect(juntar).toBeEnabled();

      // Al volver a pedir la lista, Carlos ya tiene pareja
      const withPartner = REGS.map((r) => (r.id === "s1" ? { ...r, partnerId: "u-xavi", partner: { name: "Xavi Mora" } } : r));
      rerender(inscritos({ registrations: withPartner }));
      expect(screen.getByRole("button", { name: /Juntar/ })).toHaveTextContent("Juntar (1/2)");
      expect(screen.getByRole("button", { name: /Juntar/ })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: /Juntar/ }));
      expect(join).not.toHaveBeenCalled();

      // Si Carlos vuelve a quedar suelto, no sale elegido de antes
      rerender(inscritos());
      expect(screen.getByLabelText("Elegir a Carlos Gil")).not.toBeChecked();
      expect(screen.getByLabelText("Elegir a Elena Mora")).toBeChecked();
      expect(screen.getByRole("button", { name: /Juntar/ })).toHaveTextContent("Juntar (1/2)");
    });

    it("un elegido que se anula (deja de ser suelto) tampoco se manda al juntar", async () => {
      join.mockResolvedValue(view({ pairs: [{ registrationId: "s1", status: "PENDING", solo: false }] }));
      const { rerender } = renderInscritos();
      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      fireEvent.click(screen.getByLabelText("Elegir a Elena Mora"));
      rerender(inscritos({ registrations: REGS.map((r) => (r.id === "s3" ? { ...r, status: "CANCELLED" } : r)) }));
      expect(screen.getByRole("button", { name: /Juntar/ })).toBeDisabled();
      fireEvent.click(screen.getByLabelText("Elegir a Diana Soto"));
      // Carlos y Diana: dos sueltos de verdad, sin Elena
      fireEvent.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(join).toHaveBeenCalledWith("t1", [["s1", "s2"]]));
      await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/^Pareja formada, pero queda pendiente/)));
    });
  });

  describe("emparejar al azar", () => {
    // Sin barajar de verdad: Math.random siempre en 0.999 deja el orden como está
    beforeEach(() => { vi.spyOn(Math, "random").mockReturnValue(0.999); });

    const openDialog = () => {
      fireEvent.click(screen.getByRole("button", { name: /Emparejar al azar/ }));
      return within(screen.getByRole("dialog"));
    };

    it("propone parejas con los sueltos y deja a uno sin pareja si son impares", () => {
      renderInscritos();
      const dialog = openDialog();
      expect(dialog.getByLabelText("Pareja 1, primer jugador")).toHaveValue("s1");
      expect(dialog.getByLabelText("Pareja 1, segundo jugador")).toHaveValue("s2");
      expect(dialog.getByText("Se quedan sin pareja")).toBeInTheDocument();
      expect(dialog.getByLabelText("Sin pareja 1")).toHaveValue("s3");
      expect(dialog.getByRole("button", { name: "Juntar la pareja" })).toBeEnabled();
    });

    it("se retoca (quien estaba en ese sitio pasa al del otro) y una sola llamada junta todas", async () => {
      // s1-s4 (los dos confirmados) queda confirmada; s3-s2 (Diana, pendiente), pendiente
      join.mockResolvedValue(view({ pairs: [
        { registrationId: "s1", status: "CONFIRMED", solo: false },
        { registrationId: "s3", status: "PENDING", solo: false },
      ] }));
      renderInscritos({ registrations: [...REGS, reg("s4", "Hugo Ríos")] });
      const dialog = openDialog();
      expect(dialog.getByText("Pareja 2")).toBeInTheDocument();

      // Hugo (que iba con Elena) cambia de sitio con Diana: s1-s4 y s3-s2
      fireEvent.change(dialog.getByLabelText("Pareja 1, segundo jugador"), { target: { value: "s4" } });
      expect(dialog.getByLabelText("Pareja 1, segundo jugador")).toHaveValue("s4");
      expect(dialog.getByLabelText("Pareja 2, segundo jugador")).toHaveValue("s2");

      fireEvent.click(dialog.getByRole("button", { name: "Juntar las 2 parejas" }));
      await waitFor(() => expect(join).toHaveBeenCalledTimes(1));
      expect(join).toHaveBeenCalledWith("t1", [["s1", "s4"], ["s3", "s2"]]);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/^2 parejas formadas; 1 queda pendiente\./));
    });

    it("barajar de nuevo cambia la propuesta", () => {
      renderInscritos({ registrations: [...REGS, reg("s4", "Hugo Ríos")] });
      const dialog = openDialog();
      vi.spyOn(Math, "random").mockReturnValue(0);
      fireEvent.click(dialog.getByRole("button", { name: /Barajar de nuevo/ }));
      expect(dialog.getByLabelText("Pareja 1, primer jugador")).not.toHaveValue("s1");
    });

    it("si el back rechaza alguna, el diálogo sigue abierto con su mensaje y no se junta ninguna", async () => {
      join.mockRejectedValue(new ApiError("Pareja 2: la categoría mixta es de un jugador y una jugadora", 400, "RUEDA_JOIN_INVALID"));
      renderInscritos({ registrations: [...REGS, reg("s4", "Hugo Ríos")] });
      const dialog = openDialog();
      fireEvent.click(dialog.getByRole("button", { name: "Juntar las 2 parejas" }));
      expect(await dialog.findByRole("alert")).toHaveTextContent("Pareja 2: la categoría mixta es de un jugador y una jugadora");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      // Una sola llamada y el mensaje, en el diálogo: no se repite en un aviso
      expect(join).toHaveBeenCalledTimes(1);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("con menos de dos sueltos no se ofrece", () => {
      renderInscritos({ registrations: REGS.filter((r) => r.id !== "s2" && r.id !== "s3") });
      expect(screen.getByRole("button", { name: /Emparejar al azar/ })).toBeDisabled();
    });

    it("en la mixta, cada pareja es un jugador y una jugadora", () => {
      const man = (id: string, name: string) => reg(id, name, { user: { name, gender: "M" } });
      const woman = (id: string, name: string) => reg(id, name, { user: { name, gender: "F" } });
      renderInscritos({
        tournament: { ...TOURNAMENT, categories: [{ ...TOURNAMENT.categories[0], gender: "MX" }] },
        registrations: [man("m1", "Mario"), man("m2", "Marcos"), woman("f1", "Flora"), woman("f2", "Fabi")],
      });
      const dialog = openDialog();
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
    it("pide confirmar y separa la pareja con su inscripción; repinta con la vista", async () => {
      const next = view({ pairs: [] });
      split.mockResolvedValue(next);
      renderInscritos();
      fireEvent.click(within(section(/^Parejas/).getByText("Ana López").closest("tr")!).getByRole("button", { name: /Separar/ }));
      expect(split).not.toHaveBeenCalled();
      const dialog = within(screen.getByRole("alertdialog"));
      expect(dialog.getByText(/Ana López y Bea Ruiz pasarán a ser dos sueltos/)).toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Separar" }));

      await waitFor(() => expect(split).toHaveBeenCalledWith("p1"));
      await waitFor(() => expect(qc.getQueryData(ruedaViewQK("t1"))).toBe(next));
      expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Pareja separada"));
    });

    it("al abrir «Separar la pareja», el foco va a «Cancelar», no a «Separar»", () => {
      renderInscritos();
      fireEvent.click(within(section(/^Parejas/).getByText("Ana López").closest("tr")!).getByRole("button", { name: /Separar/ }));
      const dialog = within(screen.getByRole("alertdialog", { name: "Separar la pareja" }));
      expect(dialog.getByRole("button", { name: "Cancelar" })).toHaveFocus();
      expect(dialog.getByRole("button", { name: "Separar" })).not.toHaveFocus();
    });

    it("a una pareja no se le cambia el compañero (borraría el pago del que sale): se separa; a un suelto sí se le pone", () => {
      renderInscritos();
      const pair = section(/^Parejas/).getByText("Ana López").closest("tr")!;
      expect(within(pair).queryByRole("button", { name: /compañero/ })).toBeNull();
      expect(within(pair).getByRole("button", { name: /Separar/ })).toBeInTheDocument();
      const solo = section(/^Sueltos/).getByText("Carlos Gil").closest("tr")!;
      fireEvent.click(within(solo).getByRole("button", { name: "Poner compañero a Carlos Gil" }));
      expect(screen.getByText("modal-compañero s1")).toBeInTheDocument();
    });

    it("solo las parejas se separan: un suelto no tiene el botón", () => {
      renderInscritos();
      const row = section(/^Sueltos/).getByText("Carlos Gil").closest("tr")!;
      expect(within(row).queryByRole("button", { name: /Separar/ })).toBeNull();
    });

    it("si el back lo rechaza, enseña su mensaje", async () => {
      split.mockRejectedValue(new ApiError("La rueda ya ha empezado", 409, "RUEDA_ALREADY_STARTED"));
      renderInscritos();
      fireEvent.click(within(section(/^Parejas/).getByText("Ana López").closest("tr")!).getByRole("button", { name: /Separar/ }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Separar" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado"));
    });
  });

  describe("cobrar", () => {
    it("el pago de cada jugador lleva su nombre (también el de un suelto), no solo «Sin cobrar»", () => {
      renderInscritos();
      const row = (name: string) => within(screen.getByText(name, { selector: "p" }).closest("tr")!);
      expect(row("Ana López").getByRole("button", { name: "Pago de Ana López: Sin cobrar" })).toHaveTextContent("Ana López: Sin cobrar");
      expect(row("Ana López").getByRole("button", { name: "Pago de Bea Ruiz: Sin cobrar" })).toHaveTextContent("Bea Ruiz: Sin cobrar");
      expect(row("Carlos Gil").getByRole("button", { name: "Pago de Carlos Gil: Sin cobrar" })).toHaveTextContent("Carlos Gil: Sin cobrar");
    });

    it("«Cobrar pareja» abre el cobro por jugador de esa inscripción", () => {
      renderInscritos();
      fireEvent.click(within(section(/^Parejas/).getByText("Ana López").closest("tr")!).getByRole("button", { name: /Cobrar pareja/ }));
      expect(screen.getByText("modal-cobrar-pareja p1 por-jugador")).toBeInTheDocument();
    });

    it("un suelto se cobra con «Cobrar» y cada jugador, desde su pago", () => {
      renderInscritos();
      const row = section(/^Sueltos/).getByText("Carlos Gil").closest("tr")!;
      fireEvent.click(within(row).getByRole("button", { name: "Cobrar" }));
      expect(screen.getByText("modal-cobrar-pareja s1 por-jugador")).toBeInTheDocument();
    });

    it("con todo pagado, «Cobrar pareja» pasa a secundario (sin el dorado); con algo por pagar, sigue destacado", () => {
      const paid = { paid: true, partnerPayment: { paid: true } };
      renderInscritos({
        registrations: [
          reg("p1", "Ana López", { partnerId: "u-bea", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false } }),
          reg("p2", "Inés Cano", { partnerId: "u-hugo", partner: { name: "Hugo Ríos" }, ...paid }),
          reg("p3", "Julia Mena", { partnerId: "u-kiko", partner: { name: "Kiko Gil" }, paid: true, partnerPayment: { paid: false } }),
          reg("s1", "Carlos Gil", { paid: true }),
          reg("s2", "Diana Soto"),
        ],
      });
      const cobrar = (name: string, button: string | RegExp) =>
        within(screen.getByText(name, { selector: "p" }).closest("tr")!).getByRole("button", { name: button });
      const highlighted = (el: HTMLElement) => el.className.includes("bg-[#D4AF37]");

      // Nadie ha pagado, o solo uno de los dos: sigue destacado
      expect(highlighted(cobrar("Ana López", /Cobrar pareja/))).toBe(true);
      expect(highlighted(cobrar("Julia Mena", /Cobrar pareja/))).toBe(true);
      // Los dos pagados: secundario, con su borde, pero el botón sigue ahí y abre el cobro
      const done = cobrar("Inés Cano", /Cobrar pareja/);
      expect(highlighted(done)).toBe(false);
      expect(done).toHaveClass("border");
      fireEvent.click(done);
      expect(screen.getByText("modal-cobrar-pareja p2 por-jugador")).toBeInTheDocument();
      // Un suelto, igual: pagado, secundario; sin pagar, destacado
      expect(highlighted(cobrar("Carlos Gil", "Cobrar"))).toBe(false);
      expect(highlighted(cobrar("Diana Soto", "Cobrar"))).toBe(true);
    });

    it("a 0 € y sin cobros sale «Gratis» y «Cobrar» pasa a secundario; con un cobro apuntado, como siempre; nada pendiente", () => {
      const free = { category: { gender: "G", level: "4a", price: 0 } };
      renderInscritos({
        registrations: [
          reg("p1", "Ana López", { partnerId: "u-bea", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false }, ...free }),
          reg("p2", "Inés Cano", { partnerId: "u-hugo", partner: { name: "Hugo Ríos" }, partnerPayment: { paid: false }, paid: true, ...free }),
          reg("s1", "Carlos Gil", free),
        ],
      });
      const row = (name: string) => within(screen.getByText(name, { selector: "p" }).closest("tr")!);
      const highlighted = (el: HTMLElement) => el.className.includes("bg-[#D4AF37]");

      // Nadie ha pagado nada: «Gratis» en vez de «Sin cobrar», y el botón sigue ahí pero sin el dorado
      expect(row("Ana López").getAllByText("Gratis")).toHaveLength(2);
      expect(row("Ana López").queryByText("Sin cobrar")).toBeNull();
      const pair = row("Ana López").getByRole("button", { name: /Cobrar pareja/ });
      expect(highlighted(pair)).toBe(false);
      expect(pair).toHaveClass("border");
      fireEvent.click(pair);
      expect(screen.getByText("modal-cobrar-pareja p1 por-jugador")).toBeInTheDocument();
      // Un suelto, igual
      expect(row("Carlos Gil").getAllByText("Gratis")).toHaveLength(1);
      expect(highlighted(row("Carlos Gil").getByRole("button", { name: "Cobrar" }))).toBe(false);
      // Con un cobro apuntado se ve como hoy: Cobrado y Sin cobrar, y el botón destacado
      expect(row("Inés Cano").queryByText("Gratis")).toBeNull();
      expect(row("Inés Cano").getByText("Cobrado")).toBeInTheDocument();
      expect(row("Inés Cano").getByText("Sin cobrar")).toBeInTheDocument();
      expect(highlighted(row("Inés Cano").getByRole("button", { name: /Cobrar pareja/ }))).toBe(true);
      // Los totales: a 0 € no se debe nada
      expect(screen.getByRole("group", { name: "Cobros de la rueda" })).toHaveTextContent("Sin cobrar 0,00 €");
    });

    it("sin permiso de caja no se cobra", () => {
      renderInscritos({ canCash: false });
      expect(screen.queryByRole("button", { name: /Cobrar/ })).toBeNull();
    });
  });

  describe("confirmar y anular", () => {
    it("confirmar una pendiente es una llamada con su inscripción", async () => {
      bulkStatus.mockResolvedValue({});
      renderInscritos();
      fireEvent.click(screen.getByTitle("Confirmar la inscripción de Diana Soto"));
      await waitFor(() => expect(bulkStatus).toHaveBeenCalledWith(["s2"], "CONFIRMED", undefined));
      await waitFor(() => expect(invalidateRegistrations).toHaveBeenCalled());
    });

    it("anular pide confirmar antes", async () => {
      bulkStatus.mockResolvedValue({});
      renderInscritos();
      fireEvent.click(screen.getByRole("button", { name: "Anular la inscripción de Elena Mora" }));
      expect(bulkStatus).not.toHaveBeenCalled();
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Anular" }));
      await waitFor(() => expect(bulkStatus).toHaveBeenCalledWith(["s3"], "CANCELLED", undefined));
    });
  });

  describe("si el back responde con un 409, la rueda ya no es la que se ve: se vuelve a pedir su vista", () => {
    const viewRefetch = { queryKey: ruedaViewQK("t1"), exact: true };
    const conflict = new ApiError("La rueda ya ha empezado", 409, "RUEDA_ALREADY_STARTED");
    let invalidate: ReturnType<typeof vi.spyOn>;
    const arm = (props: Record<string, unknown> = {}) => {
      renderInscritos(props);
      invalidate = vi.spyOn(qc, "invalidateQueries");
    };

    it("al juntar", async () => {
      join.mockRejectedValue(conflict);
      arm();
      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      fireEvent.click(screen.getByLabelText("Elegir a Elena Mora"));
      fireEvent.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
      expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado");
    });

    it("al emparejar al azar (con el diálogo abierto)", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.999);
      join.mockRejectedValue(conflict);
      arm();
      fireEvent.click(screen.getByRole("button", { name: /Emparejar al azar/ }));
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Juntar la pareja" }));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
    });

    it("al separar", async () => {
      split.mockRejectedValue(conflict);
      arm();
      fireEvent.click(within(section(/^Parejas/).getByText("Ana López").closest("tr")!).getByRole("button", { name: /Separar/ }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Separar" }));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
    });

    it("al confirmar o anular", async () => {
      bulkStatus.mockRejectedValue(conflict);
      arm();
      fireEvent.click(screen.getByTitle("Confirmar la inscripción de Diana Soto"));
      await waitFor(() => expect(invalidate).toHaveBeenCalledWith(viewRefetch));
      expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado");
    });

    it("si no es un 409 no se vuelve a pedir (el mensaje basta)", async () => {
      join.mockRejectedValue(new ApiError("Pareja 1: \"Carlos Gil\" ya tiene pareja", 400, "RUEDA_JOIN_INVALID"));
      split.mockRejectedValue(new ApiError("No se pudo", 400));
      bulkStatus.mockRejectedValue(new ApiError("No se pudo", 500));
      arm();
      fireEvent.click(screen.getByLabelText("Elegir a Carlos Gil"));
      fireEvent.click(screen.getByLabelText("Elegir a Elena Mora"));
      fireEvent.click(screen.getByRole("button", { name: /Juntar/ }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
      fireEvent.click(screen.getByTitle("Confirmar la inscripción de Diana Soto"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
      fireEvent.click(within(section(/^Parejas/).getByText("Ana López").closest("tr")!).getByRole("button", { name: /Separar/ }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Separar" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(3));
      expect(invalidate).not.toHaveBeenCalledWith(viewRefetch);
    });

    it("la pregunta «¿Confirmar igualmente?» (categoría llena) no es un conflicto: no se repite la vista", async () => {
      bulkStatus.mockRejectedValue(new ApiError("La categoría está llena. Confirma para forzar.", 409, "CATEGORY_FULL"));
      arm();
      fireEvent.click(screen.getByTitle("Confirmar la inscripción de Diana Soto"));
      expect(await screen.findByText("¿Confirmar igualmente?")).toBeInTheDocument();
      expect(invalidate).not.toHaveBeenCalledWith(viewRefetch);
    });
  });

  describe.each([
    ["CANCELLED", "La rueda está cancelada: las inscripciones no cambian"],
    ["FINISHED", "La rueda ha terminado: las inscripciones no cambian"],
  ])("con la rueda %s (aunque no hubiera empezado)", (status, notice) => {
    it("el aviso dice lo que toca a su estado, no que ha empezado", () => {
      renderInscritos({ tournament: { ...TOURNAMENT, status } });
      expect(screen.getByText(new RegExp(notice))).toBeInTheDocument();
      expect(screen.queryByText(/ya ha empezado/)).toBeNull();
    });

    it("no se juntan, separan, confirman, anulan ni inscriben; se sigue cobrando", () => {
      renderInscritos({ tournament: { ...TOURNAMENT, status } });
      for (const name of [/Juntar/, /Emparejar al azar/, /Separar/, /Confirmar/, /Anular/, /Inscribir/, /compañero/]) {
        expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      }
      expect(screen.queryByLabelText("Elegir a Carlos Gil")).toBeNull();
      expect(screen.getAllByRole("button", { name: /Cobrar/ }).length).toBeGreaterThan(0);
    });
  });

  describe("con la rueda empezada", () => {
    it("no se juntan, separan, confirman, anulan ni inscriben: solo se cobra", () => {
      renderInscritos({ view: view({ phase: "RUEDA" }) });
      expect(screen.getByText(/La rueda ya ha empezado: las inscripciones no cambian/)).toBeInTheDocument();
      for (const name of [/Juntar/, /Emparejar al azar/, /Separar/, /Confirmar/, /Anular/, /Inscribir/, /compañero/]) {
        expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      }
      expect(screen.queryByLabelText("Elegir a Carlos Gil")).toBeNull();
      expect(screen.getAllByRole("button", { name: /Cobrar/ }).length).toBeGreaterThan(0);
    });
  });

  describe("sin permiso de escritura", () => {
    it("se ve todo pero no se cambia nada", () => {
      renderInscritos({ canEdit: false });
      for (const name of [/Juntar/, /Emparejar al azar/, /Separar/, /Anular/, /Inscribir/]) {
        expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      }
      expect(screen.getByText("Carlos Gil")).toBeInTheDocument();
    });
  });

  describe("las que impiden empezar", () => {
    it("se señalan y la vista va a la primera", () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      renderInscritos({ highlight: ["s2", "s3"] });
      const row = (name: string) => screen.getByText(name).closest("tr")!;
      expect(row("Diana Soto")).toHaveAttribute("data-highlighted", "true");
      expect(row("Elena Mora")).toHaveAttribute("data-highlighted", "true");
      expect(row("Carlos Gil")).not.toHaveAttribute("data-highlighted");
      expect(row("Diana Soto")).toHaveAttribute("id", "rueda-reg-s2");
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(row("Diana Soto"));
    });

    it("sin ninguna señalada no se mueve la vista", () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      renderInscritos();
      expect(document.querySelector("[data-highlighted]")).toBeNull();
      expect(scroll).not.toHaveBeenCalled();
    });
  });

  it("«Inscribir» abre el alta de los de siempre", () => {
    renderInscritos();
    fireEvent.click(screen.getByRole("button", { name: /Inscribir/ }));
    expect(screen.getByText("modal-alta")).toBeInTheDocument();
  });
});
