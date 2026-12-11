/**
 * Cambiar el club de la sesión, lo mismo en los dos temas (el selector de club
 * y «Salir del modo soporte»): pide la sesión nueva, vacía la caché y carga la
 * página entera; si falla, vuelve a pedir la cuenta y deja el aviso a quien llama.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

const activateClub = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ activateClub }));

import { leaveSupport, switchClub } from "@/lib/active-club";
import { ME_QUERY_KEY } from "@/lib/use-me";

const originalLocation = window.location;

function client() {
  const qc = new QueryClient();
  qc.setQueryData(["club-cash", "c1"], { total: 1 });
  vi.spyOn(qc, "clear");
  vi.spyOn(qc, "invalidateQueries");
  return qc;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, "location", { value: { href: "" }, writable: true });
});

afterEach(() => {
  Object.defineProperty(window, "location", { value: originalLocation });
});

describe("switchClub", () => {
  it("activa el club, vacía la caché y carga la portada entera", async () => {
    activateClub.mockResolvedValueOnce({});
    const qc = client();
    await switchClub(qc, "c2");
    expect(activateClub).toHaveBeenCalledWith("c2");
    expect(qc.clear).toHaveBeenCalled();
    expect(qc.getQueryData(["club-cash", "c1"])).toBeUndefined();
    expect(window.location.href).toBe("/");
  });

  it("si el back lo rechaza: vuelve a pedir la cuenta, lanza el error y no navega ni vacía la caché", async () => {
    activateClub.mockRejectedValueOnce(new Error("Ya no formas parte del equipo de ese club."));
    const qc = client();
    await expect(switchClub(qc, "c2")).rejects.toThrow("Ya no formas parte del equipo de ese club.");
    expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ME_QUERY_KEY });
    expect(qc.clear).not.toHaveBeenCalled();
    expect(window.location.href).toBe("");
  });
});

describe("leaveSupport", () => {
  it("deja el club (null), vacía la caché y vuelve a la lista de clubes de AMT", async () => {
    activateClub.mockResolvedValueOnce({});
    const qc = client();
    await leaveSupport(qc);
    expect(activateClub).toHaveBeenCalledWith(null);
    expect(qc.clear).toHaveBeenCalled();
    expect(window.location.href).toBe("/clubes");
  });

  it("si falla, como al cambiar de club: cuenta de nuevo y el error a quien llama", async () => {
    activateClub.mockRejectedValueOnce(new Error("caída"));
    const qc = client();
    await expect(leaveSupport(qc)).rejects.toThrow("caída");
    expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ME_QUERY_KEY });
    expect(window.location.href).toBe("");
  });
});
