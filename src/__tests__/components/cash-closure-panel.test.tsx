/**
 * Cierre de caja del día (módulo «Cuentas»): cerrar con el efectivo contado y el
 * datáfono, ver el cierre hecho, volver a cerrar si cambió (un día anterior a
 * hoy, solo propietario y gestor) y reabrir (solo propietario y gestor).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const access = vi.hoisted(() => ({ enabled: true, roles: ["OWNER"] as string[] | null }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => access.enabled }));
// El área «accounts» es de propietario y gestor; lo demás, de quien entra
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: access.roles,
    can: (area: string) =>
      area !== "accounts" || access.roles === null || access.roles.some((r) => r === "OWNER" || r === "MANAGER"),
  }),
}));
const svc = vi.hoisted(() => ({ get: vi.fn(), close: vi.fn(), reopen: vi.fn(), unclosed: vi.fn() }));
vi.mock("@/lib/services/cash-closure", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash-closure")>()),
  cashClosureService: svc,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "@/lib/toast";
import { CashClosurePanel } from "@/components/admin/cash-closure-panel";
import { zonedDayKey } from "@/lib/utils/time-zone";

const DATE = "2020-03-10";
const NOTE_HINT = "Con descuadre, anota el motivo (3 caracteres como mínimo) para poder cerrar";
const CURRENT = {
  expectedByMethod: { CASH: 12000, CARD: 8000 },
  expectedCashCents: 12000,
  expectedCardCents: 8000,
};
const OPEN_STATE = { date: DATE, closure: null, current: CURRENT, changedSinceClose: false, changes: [] };
const CLOSURE = {
  id: "c1", date: DATE,
  expectedByMethod: { CASH: 12000, CARD: 8000 },
  expectedCashCents: 12000, countedCashCents: 11850, cashDiffCents: -150,
  expectedCardCents: 8000, cardTerminalCents: null, cardDiffCents: null,
  notes: null, closedByName: "Marta", closedAt: "2020-03-10T21:00:00.000Z",
};

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CashClosurePanel clubId="club-1" date={DATE} timeZone="Europe/Madrid" />
    </QueryClientProvider>,
  );
}

describe("CashClosurePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.enabled = true;
    access.roles = ["OWNER"];
    svc.get.mockResolvedValue(OPEN_STATE);
    svc.close.mockResolvedValue(CLOSURE);
    svc.reopen.mockResolvedValue({ reopened: true, date: DATE });
  });

  it("con el módulo apagado no sale ni pide nada", () => {
    access.enabled = false;
    renderPanel();
    expect(screen.queryByText("Cerrar el día")).not.toBeInTheDocument();
    expect(svc.get).not.toHaveBeenCalled();
  });

  it("un día futuro no se puede cerrar: no sale", () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <CashClosurePanel clubId="club-1" date="2999-01-01" timeZone="Europe/Madrid" />
      </QueryClientProvider>,
    );
    expect(screen.queryByText("Cerrar el día")).not.toBeInTheDocument();
    expect(svc.get).not.toHaveBeenCalled();
  });

  it("cerrar: enseña lo esperado, el resultado en vivo y manda el cierre en céntimos", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("120,00 €")).toBeInTheDocument();

    // Sin teclear nada, no se puede confirmar
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "118,50" } });
    expect(within(dialog).getByText("Faltan 1,50 €")).toBeInTheDocument();
    expect(within(dialog).getByText("Sin comparar")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "80" } });
    expect(within(dialog).getByText("Cuadra")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "82,25" } });
    expect(within(dialog).getByText("Sobran 2,25 €")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("Nota del cierre"), { target: { value: "  Falta un euro  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar cierre/ }));
    // Hay diferencia (faltan 1,50 € en efectivo, sobran 2,25 € en tarjeta): pide confirmar
    expect(svc.close).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Faltan 1,50 € en efectivo y sobran 2,25 € en tarjeta. ¿Cerrar igualmente?");
    fireEvent.click(within(dialog).getByRole("button", { name: /Cerrar igualmente/ }));
    await waitFor(() =>
      expect(svc.close).toHaveBeenCalledWith("club-1", {
        date: DATE, countedCashCents: 11850, cardTerminalCents: 8225, notes: "Falta un euro",
      }),
    );
  });

  it("con diferencia pide la nota y luego confirmar, y deja volver a contar", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "115" } });
    fireEvent.change(within(dialog).getByLabelText("Nota del cierre"), { target: { value: "Cambio mal dado" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar cierre/ }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent("Faltan 5,00 € en efectivo. ¿Cerrar igualmente?");
    expect(svc.close).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Volver a contar" }));
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    // Al cuadrar, se cierra de una vez
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "120" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar cierre/ }));
    await waitFor(() => expect(svc.close).toHaveBeenCalledTimes(1));
  });

  it("con descuadre la nota es obligatoria: sin ella (o en blanco) no deja cerrar y dice por qué", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    const note = within(dialog).getByLabelText("Nota del cierre");
    // La etiqueta de la nota (el datáfono también lleva su «(opcional)»)
    const noteLabel = within(note.closest("label")!);
    // Cuadrando, la nota es opcional y no se reclama
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "120" } });
    expect(noteLabel.getByText("(opcional)")).toBeInTheDocument();
    expect(note).toHaveAttribute("aria-required", "false");
    expect(within(dialog).queryByText(NOTE_HINT)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();

    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "115" } });
    expect(noteLabel.getByText("(obligatoria con descuadre)")).toBeInTheDocument();
    expect(noteLabel.queryByText("(opcional)")).not.toBeInTheDocument();
    expect(within(dialog).getByText(NOTE_HINT)).toBeInTheDocument();
    expect(note).toHaveAttribute("aria-required", "true");
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    // Una nota solo con espacios es una nota vacía
    fireEvent.change(note, { target: { value: "   " } });
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    fireEvent.change(note, { target: { value: "Cambio mal dado" } });
    expect(within(dialog).queryByText(NOTE_HINT)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar cierre/ }));

    // En la confirmación, «Cerrar igualmente» también exige la nota
    fireEvent.change(note, { target: { value: "" } });
    expect(within(dialog).getByRole("button", { name: /Cerrar igualmente/ })).toBeDisabled();
    expect(within(dialog).getByText(NOTE_HINT)).toBeInTheDocument();
    expect(svc.close).not.toHaveBeenCalled();

    fireEvent.change(note, { target: { value: " Cambio mal dado " } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Cerrar igualmente/ }));
    await waitFor(() =>
      expect(svc.close).toHaveBeenCalledWith("club-1", {
        date: DATE, countedCashCents: 11500, cardTerminalCents: null, notes: "Cambio mal dado",
      }),
    );
  });

  it("la nota de un descuadre necesita 3 caracteres como mínimo (sin contar espacios de los lados) y el aviso lo dice", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "115" } });
    const note = within(dialog).getByLabelText("Nota del cierre");
    expect(within(dialog).getByText(NOTE_HINT)).toHaveTextContent("3 caracteres como mínimo");

    // 2 caracteres, aunque lleven espacios alrededor: no vale
    for (const text of ["ab", "  ab  "]) {
      fireEvent.change(note, { target: { value: text } });
      expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();
      expect(within(dialog).getByText(NOTE_HINT)).toBeInTheDocument();
    }

    // 3 caracteres: vale
    fireEvent.change(note, { target: { value: "abc" } });
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();
    expect(within(dialog).queryByText(NOTE_HINT)).not.toBeInTheDocument();
  });

  it("el descuadre de la tarjeta también exige la nota; el datáfono en blanco no cuenta", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "120" } });
    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "79" } });
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();
    expect(within(dialog).getByText(NOTE_HINT)).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "80" } });
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();
    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "" } });
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();
  });

  it("si el servidor rechaza el cierre porque lo esperado cambió, enseña su mensaje y vuelve a pedir lo esperado", async () => {
    const message = "Con descuadre, la nota del cierre es obligatoria";
    svc.close.mockRejectedValue(Object.assign(new Error("Request failed"), { response: { data: { message } } }));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    // Con lo esperado que se ve (120 €) cuadra y la nota no se pide
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "120" } });
    expect(within(dialog).getByText("Esperado en efectivo: 120,00 €")).toBeInTheDocument();

    // Mientras tanto se cobró más en efectivo
    svc.get.mockResolvedValue({
      ...OPEN_STATE,
      current: { expectedByMethod: { CASH: 13500, CARD: 8000 }, expectedCashCents: 13500, expectedCardCents: 8000 },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar cierre/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    // Vuelve a pedir lo esperado y el diálogo pasa a ver el descuadre y a pedir la nota
    expect(await within(dialog).findByText("Esperado en efectivo: 135,00 €")).toBeInTheDocument();
    expect(svc.get).toHaveBeenCalledTimes(2);
    expect(within(dialog).getByText("Faltan 15,00 €")).toBeInTheDocument();
    expect(within(dialog).getByText(NOTE_HINT)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();
  });

  it("datáfono en blanco: se manda null; un importe que no vale no deja confirmar", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Efectivo contado"), { target: { value: "120" } });
    expect(within(dialog).getByText("Cuadra")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "abc" } });
    expect(within(dialog).getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Total del datáfono"), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar cierre/ }));
    await waitFor(() =>
      expect(svc.close).toHaveBeenCalledWith("club-1", {
        date: DATE, countedCashCents: 12000, cardTerminalCents: null, notes: undefined,
      }),
    );
  });

  it("ya cerrado: la tarjeta del cierre con el resultado, quién lo cerró y sin aviso de cambios", async () => {
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
    renderPanel();
    expect(await screen.findByText(/Día cerrado por Marta/)).toBeInTheDocument();
    expect(screen.getByText("Faltan 1,50 €")).toBeInTheDocument();
    expect(screen.getByText("Sin comparar")).toBeInTheDocument();
    expect(screen.queryByText("Ha cambiado después del cierre")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Volver a cerrar" })).not.toBeInTheDocument();
  });

  it("cambió después del cierre: aviso con las diferencias y «Volver a cerrar» con lo anterior", async () => {
    svc.get.mockResolvedValue({
      ...OPEN_STATE,
      closure: CLOSURE,
      changedSinceClose: true,
      changes: [{ method: "CASH", closedCents: 12000, nowCents: 13500 }],
    });
    renderPanel();
    expect(await screen.findByText("Ha cambiado después del cierre")).toBeInTheDocument();
    expect(screen.getByText(/Efectivo: al cerrar 120,00 €, ahora 135,00 €/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a cerrar" }));
    const dialog = screen.getByRole("dialog", { name: "Volver a cerrar el día" });
    expect(within(dialog).getByLabelText("Efectivo contado")).toHaveValue("118,50");
  });

  it("reabrir: solo propietario y gestor, con confirmación", async () => {
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reabrir el día/ }));
    expect(svc.reopen).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(svc.reopen).toHaveBeenCalledWith("club-1", DATE));
  });

  it("recepción no ve «Reabrir el día»", async () => {
    access.roles = ["RECEPTION"];
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
    renderPanel();
    await screen.findByText(/Día cerrado por Marta/);
    expect(screen.queryByRole("button", { name: /Reabrir el día/ })).not.toBeInTheDocument();
  });

  describe("volver a cerrar un día anterior ya cerrado es del área de cuentas", () => {
    const CHANGED = {
      ...OPEN_STATE,
      closure: CLOSURE,
      changedSinceClose: true,
      changes: [{ method: "CASH", closedCents: 12000, nowCents: 13500 }],
    };
    const LOCKED = "Este día ya está cerrado: volver a cerrarlo es del propietario o el gestor.";

    it("recepción, cambiado después del cierre: sin «Volver a cerrar» y dice de quién es", async () => {
      access.roles = ["RECEPTION"];
      svc.get.mockResolvedValue(CHANGED);
      renderPanel();
      // El aviso de que ha cambiado sí lo ve: es lo que hay que contarle al gestor
      expect(await screen.findByText("Ha cambiado después del cierre")).toBeInTheDocument();
      expect(screen.getByText(LOCKED)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Volver a cerrar" })).not.toBeInTheDocument();
    });

    it.each([["OWNER"], ["MANAGER"]])("%s, cambiado después del cierre: «Volver a cerrar», sin la línea", async (role) => {
      access.roles = [role];
      svc.get.mockResolvedValue(CHANGED);
      renderPanel();
      expect(await screen.findByRole("button", { name: "Volver a cerrar" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("recepción, sin cambios: tampoco hay «Volver a cerrar» ni la línea (no hay nada que volver a cerrar)", async () => {
      access.roles = ["RECEPTION"];
      svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
      renderPanel();
      await screen.findByText(/Día cerrado por Marta/);
      expect(screen.queryByRole("button", { name: "Volver a cerrar" })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("recepción sí hace el primer cierre de un día pasado sin cerrar", async () => {
      access.roles = ["RECEPTION"];
      renderPanel();
      expect(await screen.findByRole("button", { name: /Cerrar el día/ })).toBeInTheDocument();
    });

    it("hoy, recepción sí vuelve a cerrar si cambió", async () => {
      access.roles = ["RECEPTION"];
      const today = zonedDayKey(new Date(), "Europe/Madrid");
      svc.get.mockResolvedValue({ ...CHANGED, date: today });
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <CashClosurePanel clubId="club-1" date={today} timeZone="Europe/Madrid" />
        </QueryClientProvider>,
      );
      expect(await screen.findByRole("button", { name: "Volver a cerrar" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });
  });
});
