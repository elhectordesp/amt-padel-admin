/**
 * Cierre de caja del día en A (R2b E7; módulo «Cuentas»): cerrar con el efectivo
 * contado y el datáfono, ver el cierre hecho, volver a cerrar si cambió (un día
 * anterior a hoy, solo propietario y gestor), reabrir (solo propietario y
 * gestor) y que cerrar y reabrir salgan con una sola petición aunque se toque
 * dos veces. Port de `cash-closure-panel.test.tsx`, con la ventana de A.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const access = vi.hoisted(() => ({ enabled: true, roles: ["OWNER"] as string[] | null }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => access.enabled,
  useClubAccounts: () => ({ on: access.enabled, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
// El área «accounts» es de propietario y gestor; lo demás, de quien entra
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: access.roles,
    known: true,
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

import { CajaClosure } from "@/components/admin/caja-a/caja-closure";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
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

function renderPanel(date = DATE) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(
    <QueryClientProvider client={qc}>
      <CajaClosure clubId="club-1" date={date} timeZone="Europe/Madrid" />
    </QueryClientProvider>,
  );
  return { invalidate };
}

/** Abre «Cerrar el día» y devuelve su ventana. */
async function openClose() {
  fireEvent.click(await screen.findByRole("button", { name: /Cerrar el día/ }));
  return within(await screen.findByRole("dialog"));
}

/** Los dos campos de dinero y la nota de la ventana: sus etiquetas llevan «(opcional)» según el caso. */
const counted = (d: ReturnType<typeof within>) => d.getByLabelText("Efectivo contado");
const terminal = (d: ReturnType<typeof within>) => d.getByLabelText(/^Total del datáfono/);
const noteOf = (d: ReturnType<typeof within>) => d.getByLabelText(/^Nota del cierre/);

describe("CajaClosure", () => {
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
    renderPanel("2999-01-01");
    expect(screen.queryByText("Cerrar el día")).not.toBeInTheDocument();
    expect(svc.get).not.toHaveBeenCalled();
  });

  it("mientras llega el cierre, un esqueleto; si falla, lo dice y «Reintentar» lo vuelve a pedir", async () => {
    svc.get.mockRejectedValueOnce(new Error("caído"));
    renderPanel();
    expect(await screen.findByText("No se pudo cargar el cierre de la caja")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: /Cerrar el día/ })).toBeInTheDocument();
    expect(svc.get).toHaveBeenCalledTimes(2);
  });

  it("cerrar: enseña lo esperado, el resultado en vivo y manda el cierre en céntimos", async () => {
    renderPanel();
    const dialog = await openClose();
    expect(dialog.getByText("120,00 €")).toBeInTheDocument();

    // Sin teclear nada, no se puede confirmar
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    fireEvent.change(counted(dialog), { target: { value: "118,50" } });
    expect(dialog.getByText("Faltan 1,50 €")).toBeInTheDocument();
    expect(dialog.getByText("Sin comparar")).toBeInTheDocument();

    fireEvent.change(terminal(dialog), { target: { value: "80" } });
    expect(dialog.getByText("Cuadra")).toBeInTheDocument();
    fireEvent.change(terminal(dialog), { target: { value: "82,25" } });
    expect(dialog.getByText("Sobran 2,25 €")).toBeInTheDocument();

    fireEvent.change(noteOf(dialog), { target: { value: "  Falta un euro  " } });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));
    // Hay diferencia (faltan 1,50 € en efectivo, sobran 2,25 € en tarjeta): pide confirmar
    expect(svc.close).not.toHaveBeenCalled();
    expect(dialog.getByRole("alert")).toHaveTextContent("Faltan 1,50 € en efectivo y sobran 2,25 € en tarjeta. ¿Cerrar igualmente?");
    fireEvent.click(dialog.getByRole("button", { name: /Cerrar igualmente/ }));
    await waitFor(() =>
      expect(svc.close).toHaveBeenCalledWith("club-1", {
        date: DATE, countedCashCents: 11850, cardTerminalCents: 8225, notes: "Falta un euro",
      }),
    );
  });

  it("cerrado: avisa «Día cerrado», recarga el cierre y la ventana se cierra", async () => {
    const { invalidate } = renderPanel();
    const dialog = await openClose();
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Día cerrado"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure", "club-1"] });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("con diferencia pide la nota y luego confirmar, y deja volver a contar", async () => {
    renderPanel();
    const dialog = await openClose();
    fireEvent.change(counted(dialog), { target: { value: "115" } });
    fireEvent.change(noteOf(dialog), { target: { value: "Cambio mal dado" } });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));

    expect(dialog.getByRole("alert")).toHaveTextContent("Faltan 5,00 € en efectivo. ¿Cerrar igualmente?");
    expect(svc.close).not.toHaveBeenCalled();

    fireEvent.click(dialog.getByRole("button", { name: "Volver a contar" }));
    expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
    // Al cuadrar, se cierra de una vez
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));
    await waitFor(() => expect(svc.close).toHaveBeenCalledTimes(1));
  });

  it("con descuadre la nota es obligatoria: sin ella (o en blanco) no deja cerrar y dice por qué", async () => {
    renderPanel();
    const dialog = await openClose();
    const note = noteOf(dialog);
    const noteLabel = () => within(dialog.getByText(/Nota del cierre/).closest("label") as HTMLElement);
    // Cuadrando, la nota es opcional y no se reclama
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    expect(noteLabel().getByText("(opcional)")).toBeInTheDocument();
    expect(note).toHaveAttribute("aria-required", "false");
    expect(dialog.queryByText(NOTE_HINT)).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();

    fireEvent.change(counted(dialog), { target: { value: "115" } });
    expect(noteLabel().queryByText("(opcional)")).not.toBeInTheDocument();
    expect(dialog.getByText(NOTE_HINT)).toBeInTheDocument();
    expect(note).toHaveAttribute("aria-required", "true");
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    // Una nota solo con espacios es una nota vacía
    fireEvent.change(note, { target: { value: "   " } });
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    fireEvent.change(note, { target: { value: "Cambio mal dado" } });
    expect(dialog.queryByText(NOTE_HINT)).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));

    // En la confirmación, «Cerrar igualmente» también exige la nota
    fireEvent.change(note, { target: { value: "" } });
    expect(dialog.getByRole("button", { name: /Cerrar igualmente/ })).toBeDisabled();
    expect(dialog.getByText(NOTE_HINT)).toBeInTheDocument();
    expect(svc.close).not.toHaveBeenCalled();

    fireEvent.change(note, { target: { value: " Cambio mal dado " } });
    fireEvent.click(dialog.getByRole("button", { name: /Cerrar igualmente/ }));
    await waitFor(() =>
      expect(svc.close).toHaveBeenCalledWith("club-1", {
        date: DATE, countedCashCents: 11500, cardTerminalCents: null, notes: "Cambio mal dado",
      }),
    );
  });

  it("la nota de un descuadre necesita 3 caracteres como mínimo (sin contar espacios de los lados) y el aviso lo dice", async () => {
    renderPanel();
    const dialog = await openClose();
    fireEvent.change(counted(dialog), { target: { value: "115" } });
    const note = noteOf(dialog);
    expect(dialog.getByText(NOTE_HINT)).toHaveTextContent("3 caracteres como mínimo");

    // 2 caracteres, aunque lleven espacios alrededor: no vale
    for (const text of ["ab", "  ab  "]) {
      fireEvent.change(note, { target: { value: text } });
      expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();
      expect(dialog.getByText(NOTE_HINT)).toBeInTheDocument();
    }

    // 3 caracteres: vale
    fireEvent.change(note, { target: { value: "abc" } });
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();
    expect(dialog.queryByText(NOTE_HINT)).not.toBeInTheDocument();
  });

  it("el descuadre de la tarjeta también exige la nota; el datáfono en blanco no cuenta", async () => {
    renderPanel();
    const dialog = await openClose();
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    fireEvent.change(terminal(dialog), { target: { value: "79" } });
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();
    expect(dialog.getByText(NOTE_HINT)).toBeInTheDocument();

    fireEvent.change(terminal(dialog), { target: { value: "80" } });
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();
    fireEvent.change(terminal(dialog), { target: { value: "" } });
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeEnabled();
  });

  it("si el servidor rechaza el cierre porque lo esperado cambió, enseña su mensaje y vuelve a pedir lo esperado", async () => {
    const message = "Con descuadre, la nota del cierre es obligatoria";
    svc.close.mockRejectedValue(new ApiError(message, 400));
    renderPanel();
    const dialog = await openClose();
    // Con lo esperado que se ve (120 €) cuadra y la nota no se pide
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    expect(dialog.getByText("Esperado en efectivo: 120,00 €")).toBeInTheDocument();

    // Mientras tanto se cobró más en efectivo
    svc.get.mockResolvedValue({
      ...OPEN_STATE,
      current: { expectedByMethod: { CASH: 13500, CARD: 8000 }, expectedCashCents: 13500, expectedCardCents: 8000 },
    });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    // Vuelve a pedir lo esperado y el diálogo pasa a ver el descuadre y a pedir la nota
    expect(await dialog.findByText("Esperado en efectivo: 135,00 €")).toBeInTheDocument();
    expect(svc.get).toHaveBeenCalledTimes(2);
    expect(dialog.getByText("Faltan 15,00 €")).toBeInTheDocument();
    expect(dialog.getByText(NOTE_HINT)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();
  });

  it("datáfono en blanco: se manda null; un importe que no vale no deja confirmar", async () => {
    renderPanel();
    const dialog = await openClose();
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    expect(dialog.getByText("Cuadra")).toBeInTheDocument();

    fireEvent.change(terminal(dialog), { target: { value: "abc" } });
    expect(dialog.getByRole("button", { name: /Confirmar cierre/ })).toBeDisabled();

    fireEvent.change(terminal(dialog), { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));
    await waitFor(() =>
      expect(svc.close).toHaveBeenCalledWith("club-1", {
        date: DATE, countedCashCents: 12000, cardTerminalCents: null, notes: undefined,
      }),
    );
  });

  it("doble toque en «Confirmar cierre»: una sola petición", async () => {
    let finish: (value: unknown) => void = () => {};
    svc.close.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderPanel();
    const dialog = await openClose();
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    const confirm = dialog.getByRole("button", { name: /Confirmar cierre/ });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    finish(CLOSURE);
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(svc.close).toHaveBeenCalledTimes(1);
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

  it("ya cerrado con nota: la enseña", async () => {
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: { ...CLOSURE, notes: "Cambio mal dado" } });
    renderPanel();
    expect(await screen.findByText("Nota: Cambio mal dado")).toBeInTheDocument();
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
    const dialog = within(screen.getByRole("dialog", { name: "Volver a cerrar el día" }));
    expect(counted(dialog)).toHaveValue("118,50");
  });

  it("volver a cerrar: avisa «Día cerrado de nuevo»", async () => {
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE, changedSinceClose: true, changes: [] });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Volver a cerrar" }));
    const dialog = within(screen.getByRole("dialog", { name: "Volver a cerrar el día" }));
    fireEvent.change(counted(dialog), { target: { value: "120" } });
    fireEvent.click(dialog.getByRole("button", { name: /Confirmar cierre/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Día cerrado de nuevo"));
  });

  it("reabrir: solo propietario y gestor, con confirmación", async () => {
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
    const { invalidate } = renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reabrir el día/ }));
    expect(svc.reopen).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(svc.reopen).toHaveBeenCalledWith("club-1", DATE));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Día reabierto"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure", "club-1"] });
  });

  it("doble toque en «Reabrir»: una sola petición", async () => {
    let finish: (value: unknown) => void = () => {};
    svc.reopen.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reabrir el día/ }));
    const reopen = within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reabrir" });
    fireEvent.click(reopen);
    fireEvent.click(reopen);
    finish({ reopened: true, date: DATE });
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(svc.reopen).toHaveBeenCalledTimes(1);
  });

  it("si reabrir falla, dice el motivo y la confirmación sigue abierta", async () => {
    svc.get.mockResolvedValue({ ...OPEN_STATE, closure: CLOSURE });
    svc.reopen.mockRejectedValue(new ApiError("Día ya reabierto", 409));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reabrir el día/ }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Día ya reabierto"));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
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
      renderPanel(today);
      expect(await screen.findByRole("button", { name: "Volver a cerrar" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });
  });
});
