/**
 * Entrar como soporte desde Clubes (A): activa el club con el mismo endpoint que el selector de
 * club, vacía la caché de AMT y va a la portada del club; si falla, lo dice y deja volver a
 * intentarlo.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
const auth = vi.hoisted(() => ({ activateClub: vi.fn() }));
vi.mock("@/lib/auth", () => auth);
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs: {} } }));

import { useEnterSupport } from "@/components/admin/amt-a/club-actions";

function setup() {
  const qc = new QueryClient();
  const clear = vi.spyOn(qc, "clear");
  const view = renderHook(() => useEnterSupport(), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  return { ...view, clear };
}

describe("useEnterSupport", () => {
  const location = { href: "/clubes", origin: "http://localhost:3001", assign: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("location", location);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("activa el club, vacía la caché y va a la portada del club", async () => {
    auth.activateClub.mockResolvedValue({});
    const { result, clear } = setup();

    await act(async () => {
      await result.current.enter("c-1");
    });

    expect(auth.activateClub).toHaveBeenCalledWith("c-1");
    expect(clear).toHaveBeenCalled();
    // La portada del propio sitio, con carga completa, por su URL absoluta
    expect(location.assign).toHaveBeenCalledWith("http://localhost:3001");
  });

  it("si falla, enseña el error, no cambia de página y libera la fila", async () => {
    auth.activateClub.mockRejectedValue(new Error("Ya no formas parte del equipo de ese club."));
    const { result, clear } = setup();

    await act(async () => {
      await result.current.enter("c-1");
    });

    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith("Ya no formas parte del equipo de ese club."));
    expect(clear).not.toHaveBeenCalled();
    expect(location.assign).not.toHaveBeenCalled();
    expect(result.current.enteringId).toBeNull();
  });
});
