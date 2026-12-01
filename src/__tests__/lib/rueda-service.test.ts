/**
 * Las llamadas de la ficha de una rueda: sus rutas y su cuerpo. Las que
 * escriben devuelven la vista de la rueda, y es lo que devuelve el servicio.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

import { adminService, registrationsQK, ruedaViewQK } from "../../../lib/services/admin";
import { api } from "../../../lib/api";

const get = api.get as ReturnType<typeof vi.fn>;
const post = api.post as ReturnType<typeof vi.fn>;
const put = api.put as ReturnType<typeof vi.fn>;
const patch = api.patch as ReturnType<typeof vi.fn>;
const del = api.delete as ReturnType<typeof vi.fn>;

const view = { phase: "REGISTRATION", pairs: [], courts: [] };

describe("adminService.rueda", () => {
  beforeEach(() => vi.clearAllMocks());

  it("view: GET /admin/tournaments/:id/rueda", async () => {
    get.mockResolvedValueOnce({ data: view });
    await expect(adminService.rueda.view("t1")).resolves.toEqual(view);
    expect(get).toHaveBeenCalledWith("/admin/tournaments/t1/rueda");
  });

  it("setCourts: PUT .../rueda/courts con las pistas en orden, y devuelve la vista", async () => {
    put.mockResolvedValueOnce({ data: view });
    await expect(adminService.rueda.setCourts("t1", ["c2", "c1"])).resolves.toEqual(view);
    expect(put).toHaveBeenCalledWith("/admin/tournaments/t1/rueda/courts", { courtIds: ["c2", "c1"] });
  });

  it("joinPairs: POST .../rueda/pairs/join, todas las parejas en una sola llamada", async () => {
    post.mockResolvedValueOnce({ data: view });
    await expect(adminService.rueda.joinPairs("t1", [["a", "b"], ["c", "d"]])).resolves.toEqual(view);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/admin/tournaments/t1/rueda/pairs/join", {
      pairs: [{ registrationIds: ["a", "b"] }, { registrationIds: ["c", "d"] }],
    });
  });

  it("splitPair: POST /admin/registrations/:id/rueda-split", async () => {
    post.mockResolvedValueOnce({ data: view });
    await expect(adminService.rueda.splitPair("r1")).resolves.toEqual(view);
    expect(post).toHaveBeenCalledWith("/admin/registrations/r1/rueda-split");
  });

  it("start: POST .../rueda/start; sin ronda 1 el cuerpo va vacío y con ella, en firstRound", async () => {
    post.mockResolvedValue({ data: view });
    await expect(adminService.rueda.start("t1")).resolves.toEqual(view);
    expect(post).toHaveBeenLastCalledWith("/admin/tournaments/t1/rueda/start", {});
    const firstRound = [{ courtId: "c1", registrationIds: ["a", "b"] as [string, string] }];
    await adminService.rueda.start("t1", firstRound);
    expect(post).toHaveBeenLastCalledWith("/admin/tournaments/t1/rueda/start", { firstRound });
  });

  it("setRound: PUT .../rueda/rounds/:round con los partidos de la ronda", async () => {
    put.mockResolvedValueOnce({ data: view });
    const matches = [{ courtId: "c1", registrationIds: ["a", "b"] as [string, string] }];
    await expect(adminService.rueda.setRound("t1", 3, matches)).resolves.toEqual(view);
    expect(put).toHaveBeenCalledWith("/admin/tournaments/t1/rueda/rounds/3", { matches });
  });

  it("setResult: PATCH /admin/matches/:id/rueda-result con los dos marcadores", async () => {
    patch.mockResolvedValueOnce({ data: view });
    await expect(adminService.rueda.setResult("m1", 6, 4)).resolves.toEqual(view);
    expect(patch).toHaveBeenCalledWith("/admin/matches/m1/rueda-result", { score1: 6, score2: 4 });
  });

  it("clearResult: DELETE /admin/matches/:id/rueda-result", async () => {
    del.mockResolvedValueOnce({ data: view });
    await expect(adminService.rueda.clearResult("m1")).resolves.toEqual(view);
    expect(del).toHaveBeenCalledWith("/admin/matches/m1/rueda-result");
  });

  it("finish y reopen: POST .../rueda/finish y .../rueda/reopen, y devuelven la vista", async () => {
    post.mockResolvedValue({ data: view });
    await expect(adminService.rueda.finish("t1")).resolves.toEqual(view);
    expect(post).toHaveBeenLastCalledWith("/admin/tournaments/t1/rueda/finish");
    await expect(adminService.rueda.reopen("t1")).resolves.toEqual(view);
    expect(post).toHaveBeenLastCalledWith("/admin/tournaments/t1/rueda/reopen");
  });

  it("la vista cuelga de la clave de las inscripciones: invalidarlas la refresca, y con exact solo la lista", () => {
    const list = registrationsQK.list("t1");
    expect(ruedaViewQK("t1").slice(0, list.length)).toEqual([...list]);
    expect(ruedaViewQK("t1")).not.toEqual([...list]);
  });
});
