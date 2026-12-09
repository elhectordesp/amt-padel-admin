import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const me = vi.fn();
const getToken = vi.fn();
vi.mock("@/lib/api", () => ({ getToken: () => getToken() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { me: () => me() } }));

import { useMe } from "@/lib/use-me";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useMe", () => {
  beforeEach(() => { me.mockReset().mockResolvedValue({ id: "u1" }); getToken.mockReset(); });

  it("sin sesión no pide /auth/me (su 401 recargaba /login en bucle)", async () => {
    getToken.mockReturnValue(null);
    renderHook(() => useMe(), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(me).not.toHaveBeenCalled();
  });

  it("con sesión sí lo pide", async () => {
    getToken.mockReturnValue("tok");
    renderHook(() => useMe(), { wrapper });
    await waitFor(() => expect(me).toHaveBeenCalled());
  });

  // El error #418: la página se hidrata después que el menú, que ya ha pedido la cuenta. Si al hidratarla
  // useMe daba la cuenta, la cabecera pintaba otras iniciales que las del HTML del servidor (sin sesión)
  it("mientras React hidrata, «aún no se sabe» aunque la cuenta ya esté en caché, como en el servidor; después, la cuenta", async () => {
    getToken.mockReturnValue("tok");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["admin-me"], { id: "u1", name: "Marta Ribera" });
    const seen: { id: string | undefined; isLoading: boolean }[] = [];
    const container = document.body.appendChild(document.createElement("div"));

    renderHook(
      () => {
        const state = useMe();
        seen.push({ id: state.data?.id, isLoading: state.isLoading });
        return state;
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
        hydrate: true,
        container,
      },
    );

    expect(seen[0]).toEqual({ id: undefined, isLoading: false });
    await waitFor(() => expect(seen.at(-1)?.id).toBe("u1"));
  });

  it("pintado ya en el navegador (no hidratando), la cuenta en caché sale a la primera", () => {
    getToken.mockReturnValue("tok");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["admin-me"], { id: "u1", name: "Marta Ribera" });
    const { result } = renderHook(() => useMe(), {
      wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });
    expect(result.current.data?.id).toBe("u1");
  });
});
