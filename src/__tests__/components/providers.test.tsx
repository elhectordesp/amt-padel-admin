/**
 * Providers: el <Toaster> y la barra de navegación van en un contenedor que
 * lleva data-ui="a" mientras hay una pantalla del diseño nuevo montada, y
 * ninguno en el tema actual (spec R1 §2.9, «Detalles»). Con una pantalla A, los
 * avisos van como dice §4.13 y la búsqueda del tema actual no se monta (el
 * armazón A pinta la suya). En los dos temas, el aspa se llama «Cerrar aviso».
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { toast as sonnerToast } from "sonner";

vi.mock("@/components/admin/nav-progress", () => ({ NavProgress: () => <style data-testid="nav-progress" /> }));
vi.mock("@/components/admin/search-modal", () => ({ SearchModal: () => <div data-testid="search-modal-actual" /> }));
vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: () => false }));

import { Providers } from "@/components/providers";
import { enterUiScopeA } from "@/lib/ui-scope";
import { toast } from "@/lib/toast";

let leave = () => {};

afterEach(() => {
  act(() => {
    leave();
    sonnerToast.dismiss();
  });
  leave = () => {};
});

function renderProviders() {
  return render(
    <Providers>
      <p>Contenido</p>
    </Providers>,
  );
}

describe("Providers — ámbito del tema de los avisos", () => {
  it("en el tema actual, ni los avisos ni la barra llevan data-ui; con una pantalla A montada, sí (y la página no)", () => {
    renderProviders();
    const toaster = screen.getByRole("region", { name: /Notifications/ });
    const progress = screen.getByTestId("nav-progress");
    expect(toaster.closest("[data-ui]")).toBeNull();
    expect(progress.closest("[data-ui]")).toBeNull();

    act(() => { leave = enterUiScopeA(); });
    expect(screen.getByRole("region", { name: /Notifications/ }).closest('[data-ui="a"]')).not.toBeNull();
    expect(progress.closest('[data-ui="a"]')).toBe(screen.getByRole("region", { name: /Notifications/ }).closest('[data-ui="a"]'));
    expect(screen.getByText("Contenido").closest("[data-ui]")).toBeNull();

    act(() => leave());
    expect(screen.getByRole("region", { name: /Notifications/ }).closest("[data-ui]")).toBeNull();
  });

  it("la búsqueda del tema actual solo se monta fuera de A: así Ctrl K abre una sola", () => {
    renderProviders();
    expect(screen.getByTestId("search-modal-actual")).toBeInTheDocument();
    act(() => { leave = enterUiScopeA(); });
    expect(screen.queryByTestId("search-modal-actual")).not.toBeInTheDocument();
    act(() => leave());
    expect(screen.getByTestId("search-modal-actual")).toBeInTheDocument();
  });
});

describe("Providers — los avisos (§4.13)", () => {
  it("tema actual: abajo a la derecha, oscuros, y el aspa de los errores se llama «Cerrar aviso»", async () => {
    renderProviders();
    act(() => { toast.error("No se ha podido cobrar"); });
    const item = (await screen.findByText("No se ha podido cobrar")).closest("[data-sonner-toast]") as HTMLElement;
    const list = item.closest("[data-sonner-toaster]") as HTMLElement;
    expect(list).toHaveAttribute("data-y-position", "bottom");
    expect(list).toHaveAttribute("data-x-position", "right");
    // El tema actual no cambia: el margen de sonner en el móvil
    expect(list.style.getPropertyValue("--mobile-offset-top")).toBe("16px");
    expect(item.style.background).toBe("rgb(26, 26, 26)");
    expect(item.querySelector("[data-close-button]")).toHaveAttribute("aria-label", "Cerrar aviso");
  });

  it("tema A: arriba a la derecha a 72 px, blancos con borde y sombra, y aspa de 44 px en todos", async () => {
    renderProviders();
    act(() => { leave = enterUiScopeA(); });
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

  it("el aviso sigue al pasar de una pantalla A a una del tema actual (un solo Toaster)", async () => {
    renderProviders();
    act(() => { leave = enterUiScopeA(); });
    act(() => { sonnerToast("Guardado"); });
    await screen.findByText("Guardado");
    act(() => leave());
    await waitFor(() => expect(screen.getByText("Guardado")).toBeInTheDocument());
  });
});
