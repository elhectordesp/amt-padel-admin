/**
 * Providers: el <Toaster> y la barra de navegación van en un contenedor que
 * lleva data-ui="a" (spec R1 §2.9, «Detalles»), y los avisos son los de §4.13.
 * El aspa de cada aviso se llama «Cerrar aviso».
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { toast as sonnerToast } from "sonner";

vi.mock("@/components/admin/nav-progress", () => ({ NavProgress: () => <style data-testid="nav-progress" /> }));
vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: () => false }));

import { Providers } from "@/components/providers";
import { toast } from "@/lib/toast";

afterEach(() => {
  act(() => {
    sonnerToast.dismiss();
  });
});

function renderProviders() {
  return render(
    <Providers>
      <p>Contenido</p>
    </Providers>,
  );
}

describe("Providers — ámbito del tema de los avisos", () => {
  it("los avisos y la barra de navegación llevan data-ui=\"a\" (y la página no)", () => {
    renderProviders();
    const toaster = screen.getByRole("region", { name: /Notifications/ });
    const progress = screen.getByTestId("nav-progress");
    expect(toaster.closest('[data-ui="a"]')).not.toBeNull();
    expect(progress.closest('[data-ui="a"]')).toBe(toaster.closest('[data-ui="a"]'));
    expect(screen.getByText("Contenido").closest("[data-ui]")).toBeNull();
  });
});

describe("Providers — los avisos (§4.13)", () => {
  it("arriba a la derecha a 72 px, blancos con borde y sombra, y aspa de 44 px en todos", async () => {
    renderProviders();
    act(() => { sonnerToast.success("Reserva creada"); });
    const item = (await screen.findByText("Reserva creada")).closest("[data-sonner-toast]") as HTMLElement;
    const list = item.closest("[data-sonner-toaster]") as HTMLElement;
    expect(list).toHaveAttribute("data-y-position", "top");
    expect(list).toHaveAttribute("data-x-position", "right");
    expect(list.style.getPropertyValue("--offset-top")).toBe("72px");
    // En el móvil, debajo de la barra superior de 56 px (sonner trae 16 y la tapaba)
    expect(list.style.getPropertyValue("--mobile-offset-top")).toBe("64px");
    expect(item.style.background).toBe("var(--surface)");
    expect(item.style.boxShadow).toBe("var(--elev-2)");
    const close = item.querySelector("[data-close-button]") as HTMLElement;
    expect(close).toHaveAttribute("aria-label", "Cerrar aviso");
    expect(close).toHaveClass("!size-11");
  });

  it("el aspa de los errores de lib/toast también se llama «Cerrar aviso»", async () => {
    renderProviders();
    act(() => { toast.error("No se ha podido cobrar"); });
    const item = (await screen.findByText("No se ha podido cobrar")).closest("[data-sonner-toast]") as HTMLElement;
    expect(item.querySelector("[data-close-button]")).toHaveAttribute("aria-label", "Cerrar aviso");
  });
});
