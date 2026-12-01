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

  it("la vista cuelga de la clave de las inscripciones: invalidarlas la refresca, y con exact solo la lista", () => {
    const list = registrationsQK.list("t1");
    expect(ruedaViewQK("t1").slice(0, list.length)).toEqual([...list]);
    expect(ruedaViewQK("t1")).not.toEqual([...list]);
  });
});
