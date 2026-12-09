/**
 * Providers: el <Toaster> y la barra de navegación van en un contenedor que
 * lleva data-ui="a" mientras hay una pantalla del diseño nuevo montada, y
 * ninguno en el tema actual (spec R1 §2.9, «Detalles»).
 */
import { describe, it, expect, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

vi.mock("@/components/admin/nav-progress", () => ({ NavProgress: () => <style data-testid="nav-progress" /> }));
vi.mock("@/components/admin/search-modal", () => ({ SearchModal: () => null }));
vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: () => false }));

import { Providers } from "@/components/providers";
import { enterUiScopeA } from "@/lib/ui-scope";

describe("Providers — ámbito del tema de los avisos", () => {
  it("en el tema actual, ni los avisos ni la barra llevan data-ui; con una pantalla A montada, sí (y la página no)", () => {
    render(
      <Providers>
        <p>Contenido</p>
      </Providers>,
    );
    const toaster = screen.getByRole("region", { name: /Notifications/ });
    const progress = screen.getByTestId("nav-progress");
    expect(toaster.closest("[data-ui]")).toBeNull();
    expect(progress.closest("[data-ui]")).toBeNull();

    let leave = () => {};
    act(() => { leave = enterUiScopeA(); });
    expect(toaster.closest('[data-ui="a"]')).not.toBeNull();
    expect(progress.closest('[data-ui="a"]')).toBe(toaster.closest('[data-ui="a"]'));
    expect(screen.getByText("Contenido").closest("[data-ui]")).toBeNull();

    act(() => leave());
    expect(toaster.closest("[data-ui]")).toBeNull();
  });
});
