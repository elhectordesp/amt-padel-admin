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

import { toast } from "@/lib/toast";
import { useCancelRegistration } from "@/lib/use-cancel-registration";

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onDone = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { ...renderHook(() => useCancelRegistration({ tournamentId: "t1", onDone }), { wrapper }), onDone };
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
