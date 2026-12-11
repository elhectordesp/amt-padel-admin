/**
 * Avisos (spec §4.13): `toast` tiene la API de sonner; su `error` dura 10 s y
 * trae un aspa de 44 px, o se queda hasta cerrarlo con `persist`. Lo demás pasa
 * tal cual a sonner.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const sonner = vi.hoisted(() => {
  const fn = vi.fn(() => "id") as ReturnType<typeof vi.fn> & Record<string, ReturnType<typeof vi.fn>>;
  for (const method of ["success", "info", "warning", "error", "message", "loading", "custom", "promise", "dismiss", "getHistory", "getToasts"]) {
    fn[method] = vi.fn(() => "id");
  }
  return fn;
});
vi.mock("sonner", () => ({ toast: sonner }));

import { toast, ERROR_TOAST_DURATION_MS, CLOSE_BUTTON_44_CLASS } from "@/lib/toast";

describe("lib/toast", () => {
  beforeEach(() => vi.clearAllMocks());

  it("error, por defecto: 10 s y botón de cerrar de 44 px", () => {
    toast.error("No se ha podido cobrar la reserva");
    expect(ERROR_TOAST_DURATION_MS).toBe(10_000);
    expect(sonner.error).toHaveBeenCalledWith(
      "No se ha podido cobrar la reserva",
      expect.objectContaining({ duration: 10_000, closeButton: true }),
    );
    const { classNames } = sonner.error.mock.calls[0][1];
    expect(classNames.closeButton).toContain("!size-11");
    expect(classNames.toast).toContain("!pr-12");
    expect(CLOSE_BUTTON_44_CLASS).toContain("!size-11");
  });

  it("persist: se queda hasta que se cierra", () => {
    toast.error("La caja de ayer sigue abierta: ciérrala para cobrar", { persist: true });
    const options = sonner.error.mock.calls[0][1];
    expect(options.duration).toBe(Infinity);
    expect(options.closeButton).toBe(true);
    expect(options).not.toHaveProperty("persist");
  });

  it("lo que pase la pantalla manda sobre los valores por defecto, y sus clases se suman", () => {
    toast.error("Error", { id: "cobro", duration: 3_000, description: "Detalle", classNames: { toast: "mi-aviso", closeButton: "mi-aspa" } });
    const options = sonner.error.mock.calls[0][1];
    expect(options).toMatchObject({ id: "cobro", duration: 3_000, description: "Detalle", closeButton: true });
    expect(options.classNames.toast).toContain("mi-aviso");
    expect(options.classNames.toast).toContain("!pr-12");
    expect(options.classNames.closeButton).toContain("mi-aspa");
    expect(options.classNames.closeButton).toContain("!size-11");
  });

  it("success, info y el resto van tal cual a sonner", () => {
    toast.success("Reserva creada", { duration: 2_000 });
    expect(sonner.success).toHaveBeenCalledWith("Reserva creada", { duration: 2_000 });
    toast.dismiss("cobro");
    expect(sonner.dismiss).toHaveBeenCalledWith("cobro");
  });

  it("toast() a secas también funciona, como en sonner", () => {
    toast("Guardado", { description: "Hace un momento" });
    expect(sonner).toHaveBeenCalledWith("Guardado", { description: "Hace un momento" });
  });
});
