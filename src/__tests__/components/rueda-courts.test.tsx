/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * El orden de las pistas de la rueda: se cambia con las flechas y se guarda de
 * una vez (PUT .../rueda/courts), solo antes de empezar.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: { rueda: { setCourts: vi.fn() } },
  ruedaViewQK: (id: string) => ["registrations", id, "rueda"],
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { RuedaCourts } from "../../../components/admin/rueda/rueda-courts";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const setCourts = vi.mocked(adminService.rueda.setCourts);

const court = (courtId: string, name: string, position: number, active = true) => ({ courtId, name, position, active });
const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "POZO" },
  phase: "REGISTRATION",
  courts: [court("c1", "Pista 1", 1), court("c2", "Pista 2", 2), court("c3", "Pista 3", 3)],
  ...over,
});

let qc: QueryClient;
function renderCourts(v: any = view(), editable = true) {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RuedaCourts tournamentId="t1" view={v} editable={editable} />
    </QueryClientProvider>,
  );
}
const names = () => screen.getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);

describe("RuedaCourts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("las pistas en su orden; la primera es la de arriba del pozo", () => {
    renderCourts();
    expect(names()).toEqual(["Pista 1", "Pista 2", "Pista 3"]);
    expect(screen.getByText("La de arriba")).toBeInTheDocument();
    expect(screen.getByText(/quien gana sube hacia ella/)).toBeInTheDocument();
  });

  it("la primera no sube ni la última baja", () => {
    renderCourts();
    expect(screen.getByRole("button", { name: "Subir Pista 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bajar Pista 3" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Subir Pista 2" })).toBeEnabled();
  });

  it("las flechas cambian el orden y «Guardar orden» lo manda de una vez; repinta con la vista que devuelve", async () => {
    const next = view({ courts: [court("c2", "Pista 2", 1), court("c3", "Pista 3", 2), court("c1", "Pista 1", 3)] });
    setCourts.mockResolvedValue(next);
    renderCourts();
    // Sin cambios no hay nada que guardar
    expect(screen.queryByRole("button", { name: "Guardar orden" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Bajar Pista 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Bajar Pista 1" }));
    expect(names()).toEqual(["Pista 2", "Pista 3", "Pista 1"]);
    expect(setCourts).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
    await waitFor(() => expect(setCourts).toHaveBeenCalledWith("t1", ["c2", "c3", "c1"]));
    expect(setCourts).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(qc.getQueryData(ruedaViewQK("t1"))).toBe(next));
    expect(toast.success).toHaveBeenCalledWith("Orden de las pistas guardado");
  });

  it("descartar vuelve al orden guardado", () => {
    renderCourts();
    fireEvent.click(screen.getByRole("button", { name: "Subir Pista 3" }));
    expect(names()).toEqual(["Pista 1", "Pista 3", "Pista 2"]);
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(names()).toEqual(["Pista 1", "Pista 2", "Pista 3"]);
  });

  it("si el back lo rechaza, enseña su mensaje y deja el orden que se estaba haciendo", async () => {
    setCourts.mockRejectedValue(new ApiError("La rueda ya ha empezado: el orden de las pistas ya no se cambia", 409, "RUEDA_ALREADY_STARTED"));
    renderCourts();
    fireEvent.click(screen.getByRole("button", { name: "Subir Pista 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado: el orden de las pistas ya no se cambia"));
    expect(names()).toEqual(["Pista 2", "Pista 1", "Pista 3"]);
  });

  it("con un 409 la rueda ya no es la que se ve y se vuelve a pedir su vista; con otro error, no", async () => {
    renderCourts();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(screen.getByRole("button", { name: "Subir Pista 2" }));

    setCourts.mockRejectedValueOnce(new ApiError("No se pudo guardar", 400, "RUEDA_COURTS_INVALID"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo guardar"));
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ruedaViewQK("t1"), exact: true });

    setCourts.mockRejectedValueOnce(new ApiError("La rueda ya ha empezado", 409, "RUEDA_ALREADY_STARTED"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ruedaViewQK("t1"), exact: true }));
    expect(toast.error).toHaveBeenCalledWith("La rueda ya ha empezado");
  });

  it("una pista que el club dio de baja hay que quitarla para poder guardar el orden", async () => {
    setCourts.mockResolvedValue(view());
    renderCourts(view({ courts: [court("c1", "Pista 1", 1), court("c2", "Pista vieja", 2, false), court("c3", "Pista 3", 3)] }));
    expect(screen.getByText(/El club la dio de baja/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Subir Pista 3" }));
    expect(screen.getByRole("button", { name: "Guardar orden" })).toBeDisabled();
    expect(screen.getByText(/Quita las pistas dadas de baja/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quitar Pista vieja" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
    await waitFor(() => expect(setCourts).toHaveBeenCalledWith("t1", ["c1", "c3"]));
  });

  it("con la rueda empezada el orden ya no se cambia: sin flechas ni guardar, y se dice por qué", () => {
    renderCourts(view({ phase: "RUEDA" }), false);
    expect(names()).toEqual(["Pista 1", "Pista 2", "Pista 3"]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/La rueda ya ha empezado: el orden de las pistas ya no se cambia/)).toBeInTheDocument();
  });

  it("sin permiso de escritura, tampoco, con su motivo", () => {
    renderCourts(view(), false);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/No tienes permiso para cambiar el orden/)).toBeInTheDocument();
  });

  it("en la americana no hay «pista de arriba»", () => {
    renderCourts(view({ config: { format: "AMERICANA" } }));
    expect(screen.queryByText("La de arriba")).toBeNull();
  });
});
