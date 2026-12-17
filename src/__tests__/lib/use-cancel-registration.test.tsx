/**
 * Cancelar con el aviso a los jugadores a elección (R3 E2, decisión O2): `notify`
 * viaja en el cambio de estado en bloque; sin avisar manda `notify: false` y con
 * aviso no manda nada (como hoy). Los partidos que deja sin jugar se avisan; el
 * error del back se queda en el diálogo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const api = vi.hoisted(() => ({ patch: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { ...(await orig<typeof import("@/lib/api")>()).api, patch: api.patch } }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));

import { ApiError } from "@/lib/api";
import { registrationsQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useCancelRegistration } from "@/lib/use-cancel-registration";

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onDone = vi.fn();
  const onError = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { ...renderHook(() => useCancelRegistration({ tournamentId: "t1", onDone, onError }), { wrapper }), onDone, onError, invalidate };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.patch.mockResolvedValue({ data: { count: 1 } });
});

describe("useCancelRegistration", () => {
  it("avisando (lo marcado por defecto): no manda `notify`, como hoy", async () => {
    const { result, onDone } = setup();
    await act(async () => { result.current.cancel(["r1", "r2"], true); });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());

    expect(api.patch).toHaveBeenCalledWith("/admin/registrations/bulk-status", { ids: ["r1", "r2"], status: "CANCELLED" });
    expect(toast.success).toHaveBeenCalledWith("Inscripción cancelada");
  });

  it("sin avisar: manda `notify: false` y lo dice", async () => {
    const { result, onDone } = setup();
    await act(async () => { result.current.cancel(["r1"], false); });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());

    expect(api.patch).toHaveBeenCalledWith("/admin/registrations/bulk-status", { ids: ["r1"], status: "CANCELLED", notify: false });
    expect(toast.success).toHaveBeenCalledWith("Inscripción cancelada. No se ha avisado a los jugadores");
  });

  it("si deja partidos sin jugar, avisa con la lista", async () => {
    api.patch.mockResolvedValue({
      data: { count: 1, leftMatches: [{ matchId: "m1", categoryId: "c1", phase: "QF", label: "Cuartos: Ana / Bea vs por definir" }] },
    });
    const { result, onDone } = setup();
    await act(async () => { result.current.cancel(["r1"], true); });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain("Cuartos: Ana / Bea vs por definir");
  });

  it("si el back lo rechaza, el error queda en `error` y no se cierra", async () => {
    api.patch.mockRejectedValue(new Error("No se puede cancelar"));
    const { result, onDone } = setup();
    await act(async () => { result.current.cancel(["r1"], true); });
    await vi.waitFor(() => expect(result.current.error).toBe("No se puede cancelar"));
    expect(onDone).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un 409 (lo que se veía ya no es lo que hay) vuelve a pedir las inscripciones y avisa a `onError`, sin cerrar", async () => {
    const conflict = new ApiError("La rueda ya ha empezado", 409, "RUEDA_ALREADY_STARTED");
    api.patch.mockRejectedValue(conflict);
    const { result, onDone, onError, invalidate } = setup();
    await act(async () => { result.current.cancel(["r1"], true); });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(conflict));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: registrationsQK.list("t1") });
    // `onError` se llama antes de que el estado de la mutación llegue al hook
    await vi.waitFor(() => expect(result.current.error).toBe("La rueda ya ha empezado"));
    expect(onDone).not.toHaveBeenCalled();
  });

  it("cualquier otro error avisa a `onError` pero no recarga: el mensaje basta", async () => {
    const failure = new ApiError("Error del servidor", 500);
    api.patch.mockRejectedValue(failure);
    const { result, onError, invalidate } = setup();
    await act(async () => { result.current.cancel(["r1"], true); });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(failure));

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("un segundo toque mientras cancela no repite la llamada", async () => {
    let release!: () => void;
    api.patch.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ data: { count: 1 } }); }));
    const { result, onDone } = setup();
    await act(async () => { result.current.cancel(["r1"], true); });
    await vi.waitFor(() => expect(result.current.pending).toBe(true));
    act(() => { result.current.cancel(["r1"], true); });
    await act(async () => { release(); });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(api.patch).toHaveBeenCalledTimes(1);
  });
});
