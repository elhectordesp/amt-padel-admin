/**
 * useSupportClub: el club del modo soporte de AMT, una sola consulta para el
 * aviso de soporte de los dos temas (`components/admin/support-mode.tsx` y
 * `components/shell/support-banner.tsx`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const findOne = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs: { findOne } } }));

import { useSupportClub } from "@/lib/use-support-club";

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const settle = () => new Promise((r) => setTimeout(r, 30));

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  findOne.mockResolvedValue({ id: "club-1", name: "Club Uno" });
});

describe("useSupportClub", () => {
  it("en soporte, pide el club y lo devuelve, guardado como [\"support-club\", id]", async () => {
    const { result } = renderHook(() => useSupportClub("club-1"), { wrapper });
    await waitFor(() => expect(result.current).toEqual({ id: "club-1", name: "Club Uno" }));
    expect(findOne).toHaveBeenCalledWith("club-1");
    expect(qc.getQueryData(["support-club", "club-1"])).toEqual({ id: "club-1", name: "Club Uno" });
  });

  it("fuera de soporte (sin club) no pide nada", async () => {
    const { result } = renderHook(() => useSupportClub(null), { wrapper });
    await settle();
    expect(result.current).toBeUndefined();
    expect(findOne).not.toHaveBeenCalled();
  });

  it("los dos avisos comparten la consulta: el segundo no vuelve a pedir el club", async () => {
    const first = renderHook(() => useSupportClub("club-1"), { wrapper });
    await waitFor(() => expect(first.result.current?.name).toBe("Club Uno"));
    const second = renderHook(() => useSupportClub("club-1"), { wrapper });
    expect(second.result.current?.name).toBe("Club Uno");
    await settle();
    expect(findOne).toHaveBeenCalledTimes(1);
  });
});
