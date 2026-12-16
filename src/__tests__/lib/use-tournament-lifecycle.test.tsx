/**
 * El ciclo de vida de la ficha del torneo (R3 E0, sacado de la página):
 * duplicar y borrar (con el «Deshacer» solo para AMT y el aviso de los cobros),
 * el estado (Más → Estado) y la publicación del horario por categorías.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const roleState = vi.hoisted(() => ({ role: "club" as "admin" | "club" | null }));
vi.mock("@/lib/use-role", () => ({ useRole: () => ({ role: roleState.role }) }));
const tournaments = vi.hoisted(() => ({ duplicate: vi.fn(), delete: vi.fn(), restore: vi.fn(), status: vi.fn() }));
const schedule = vi.hoisted(() => ({ publish: vi.fn(), publishAll: vi.fn(), unpublish: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { tournaments, schedule },
}));

import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import {
  useSchedulePublishing, useTournamentLifecycle, useTournamentStatus,
} from "@/lib/use-tournament-lifecycle";

function setup<T>(hook: () => T) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const rendered = renderHook(hook, {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  return { ...rendered, invalidated: () => invalidate.mock.calls.map(([f]) => (f as { queryKey: readonly unknown[] }).queryKey) };
}

beforeEach(() => {
  vi.resetAllMocks();
  roleState.role = "club";
});

describe("useTournamentLifecycle: duplicar", () => {
  it.each([
    [false, "/torneos", "Torneo duplicado"],
    [true, "/ligas", "Liga duplicada"],
  ])("liga=%s: avisa, recarga el listado y abre la copia en %s", async (league, base, message) => {
    tournaments.duplicate.mockResolvedValue({ id: "t2" });
    const { result, invalidated } = setup(() => useTournamentLifecycle("t1", league, base));

    act(() => result.current.duplicate.mutate());

    await waitFor(() => expect(push).toHaveBeenCalledWith(`${base}/t2`));
    expect(tournaments.duplicate).toHaveBeenCalledWith("t1");
    expect(toast.success).toHaveBeenCalledWith(message);
    expect(invalidated()).toContainEqual(["tournaments"]);
  });

  it("si falla, enseña el error y se queda en la ficha", async () => {
    tournaments.duplicate.mockRejectedValue(new Error("No se pudo"));
    const { result } = setup(() => useTournamentLifecycle("t1", false, "/torneos"));

    act(() => result.current.duplicate.mutate());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo"));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("useTournamentLifecycle: borrar", () => {
  it("AMT (admin) borra con «Deshacer» de 10 s, que restaura el torneo, y vuelve al listado", async () => {
    roleState.role = "admin";
    tournaments.delete.mockResolvedValue({});
    tournaments.restore.mockResolvedValue({ success: true, genderConflicts: [] });
    const { result } = setup(() => useTournamentLifecycle("t1", false, "/torneos"));
    expect(result.current.canRestore).toBe(true);

    act(() => result.current.deleteTournament.mutate(undefined));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/torneos"));
    expect(tournaments.delete).toHaveBeenCalledWith("t1", undefined);
    const [message, options] = vi.mocked(toast.success).mock.calls[0] as [string, { action: { label: string; onClick: () => void }; duration: number }];
    expect(message).toBe("Torneo eliminado");
    expect(options).toMatchObject({ action: { label: "Deshacer" }, duration: 10_000 });
    act(() => options.action.onClick());
    await waitFor(() => expect(tournaments.restore).toHaveBeenCalledWith("t1"));
  });

  it("un club borra sin «Deshacer»: solo AMT restaura", async () => {
    tournaments.delete.mockResolvedValue({});
    const { result } = setup(() => useTournamentLifecycle("t1", true, "/ligas"));
    expect(result.current.canRestore).toBe(false);

    act(() => result.current.deleteTournament.mutate(undefined));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/ligas"));
    expect(toast.success).toHaveBeenCalledWith("Liga eliminada", undefined);
  });

  it("con cobros no se borra ni forzándolo: cierra la ventana y deja el mensaje del back en un aviso", async () => {
    const msg = "Tiene 2 cobros por 40,00 €";
    tournaments.delete.mockRejectedValue(new ApiError(msg, 409, "TOURNAMENT_HAS_PAYMENTS"));
    const confirmSpy = vi.spyOn(window, "confirm");
    const { result } = setup(() => useTournamentLifecycle("t1", false, "/torneos"));
    act(() => result.current.setShowDeleteModal(true));

    act(() => result.current.deleteTournament.mutate(undefined));

    await waitFor(() => expect(result.current.deleteBlocked).toBe(msg));
    expect(result.current.showDeleteModal).toBe(false);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("«Confirma para…»: si se acepta, repite el borrado con force; si no, enseña el error", async () => {
    tournaments.delete
      .mockRejectedValueOnce(new Error("Confirma para borrar un torneo en curso"))
      .mockResolvedValueOnce({});
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { result } = setup(() => useTournamentLifecycle("t1", false, "/torneos"));

    act(() => result.current.deleteTournament.mutate(undefined));

    await waitFor(() => expect(tournaments.delete).toHaveBeenCalledWith("t1", true));
    expect(confirmSpy).toHaveBeenCalledWith("Confirma para borrar un torneo en curso\n\n¿Eliminarlo de todas formas?");

    tournaments.delete.mockReset();
    tournaments.delete.mockRejectedValue(new Error("Confirma para borrar un torneo en curso"));
    confirmSpy.mockReturnValue(false);
    act(() => result.current.deleteTournament.mutate(undefined));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Confirma para borrar un torneo en curso"));
    expect(tournaments.delete).toHaveBeenCalledTimes(1);
  });

  it("con diálogo propio (A): el «Confirma para…» no abre el del navegador, cierra la ventana y entrega cómo repetir forzado", async () => {
    tournaments.delete
      .mockRejectedValueOnce(new Error("Confirma para borrar un torneo en curso"))
      .mockResolvedValueOnce({});
    const confirmSpy = vi.spyOn(window, "confirm");
    const onNeedsForce = vi.fn();
    const { result } = setup(() => useTournamentLifecycle("t1", false, "/torneos", { onNeedsForce }));

    act(() => result.current.setShowDeleteModal(true));
    act(() => result.current.deleteTournament.mutate(undefined));

    await waitFor(() => expect(onNeedsForce).toHaveBeenCalledWith("Confirma para borrar un torneo en curso", expect.any(Function)));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(result.current.showDeleteModal).toBe(false);
    expect(toast.error).not.toHaveBeenCalled();
    expect(tournaments.delete).toHaveBeenCalledTimes(1);

    // Repetir lo que entrega: borra con force y vuelve al listado
    act(() => onNeedsForce.mock.calls[0][1]());
    await waitFor(() => expect(tournaments.delete).toHaveBeenLastCalledWith("t1", true));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/torneos"));
    confirmSpy.mockRestore();
  });

  it("con diálogo propio, un error que no es «Confirma para…» sigue saliendo como error", async () => {
    tournaments.delete.mockRejectedValue(new Error("No se pudo eliminar"));
    const onNeedsForce = vi.fn();
    const { result } = setup(() => useTournamentLifecycle("t1", false, "/torneos", { onNeedsForce }));

    act(() => result.current.deleteTournament.mutate(undefined));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo eliminar"));
    expect(onNeedsForce).not.toHaveBeenCalled();
  });
});

describe("useTournamentStatus", () => {
  it("solo pide el estado cuando se enseña", async () => {
    tournaments.status.mockResolvedValue({ ready: true });
    const hidden = setup(() => useTournamentStatus("t1", false));
    expect(hidden.result.current.tournamentStatus).toBeUndefined();
    expect(tournaments.status).not.toHaveBeenCalled();

    const shown = setup(() => useTournamentStatus("t1", true));
    await waitFor(() => expect(shown.result.current.tournamentStatus).toEqual({ ready: true }));
    expect(tournaments.status).toHaveBeenCalledWith("t1");
  });
});

describe("useSchedulePublishing", () => {
  it("con conflictos no publica: los guarda y abre el aviso de la categoría, desde el que se puede forzar", async () => {
    const conflicts = [{ type: "COURT_OVERLAP", description: "Pista 1 ocupada" }];
    schedule.publish.mockResolvedValue({ published: false, conflicts });
    const { result } = setup(() => useSchedulePublishing("t1"));

    act(() => result.current.publishMut.mutate({ catId: "c1" }));

    await waitFor(() => expect(result.current.showConflicts).toBe(true));
    expect(result.current.pendingConflicts).toEqual(conflicts);
    expect(result.current.publishCatId).toBe("c1");
    expect(toast.success).not.toHaveBeenCalled();
    expect(schedule.publish).toHaveBeenCalledWith("t1", "c1", undefined);

    schedule.publish.mockResolvedValue({ published: true, conflicts });
    act(() => result.current.publishMut.mutate({ catId: "c1", force: true }));
    await waitFor(() => expect(result.current.showConflicts).toBe(false));
    expect(schedule.publish).toHaveBeenLastCalledWith("t1", "c1", true);
    expect(result.current.publishCatId).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("Horario publicado con 1 advertencia(s)");
  });

  it("publicada sin advertencias: avisa de que se ha notificado a los jugadores y recarga el torneo", async () => {
    schedule.publish.mockResolvedValue({ published: true, conflicts: [] });
    const { result, invalidated } = setup(() => useSchedulePublishing("t1"));

    act(() => result.current.publishMut.mutate({ catId: "c1" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Horario publicado. Jugadores notificados."));
    expect(invalidated()).toContainEqual(["tournament", "t1"]);
  });

  it.each([
    [{ total: 3, publishedCount: 0 }, "warning", "Ninguna categoría se pudo publicar (revisa partidos sin asignar o conflictos)."],
    [{ total: 3, publishedCount: 2 }, "success", "2/3 categorías publicadas. 1 con partidos sin asignar o conflictos."],
    [{ total: 3, publishedCount: 3 }, "success", "Horario de las 3 categorías publicado. Jugadores notificados."],
  ])("publicar todas (%j) avisa con el texto que toca", async (res, kind, message) => {
    schedule.publishAll.mockResolvedValue(res);
    const { result } = setup(() => useSchedulePublishing("t1"));

    act(() => result.current.publishAllMut.mutate(false));

    await waitFor(() => expect(toast[kind as "success" | "warning"]).toHaveBeenCalledWith(message));
    expect(schedule.publishAll).toHaveBeenCalledWith("t1", false);
  });

  it("ocultar el cuadro avisa y cierra la confirmación de la categoría", async () => {
    schedule.unpublish.mockResolvedValue({});
    const { result } = setup(() => useSchedulePublishing("t1"));
    act(() => result.current.setUnpublishCatId("c1"));

    act(() => result.current.unpublishMut.mutate("c1"));

    await waitFor(() => expect(result.current.unpublishCatId).toBeNull());
    expect(schedule.unpublish).toHaveBeenCalledWith("t1", "c1");
    expect(toast.success).toHaveBeenCalledWith("Cuadro oculto: se ha avisado a los inscritos y sus grupos ya se pueden cambiar.");
  });
});
