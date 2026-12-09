/**
 * El contenedor de página del tema A (spec R1 §3.4): una anchura por plantilla
 * (todo el ancho hasta 1600, estrecha de 720 y ajustes de 972) y los márgenes
 * de página de §2.4.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PageContainer } from "@/components/shell/page-container";

describe("PageContainer", () => {
  it.each([
    ["full", "max-w-[1600px]"],
    ["narrow", "max-w-[720px]"],
    ["settings", "max-w-[972px]"],
  ] as const)("%s: el contenido como mucho %s, centrado", (width, max) => {
    render(
      <PageContainer width={width}>
        <p>Contenido</p>
      </PageContainer>,
    );
    const inner = screen.getByText("Contenido").parentElement!;
    expect(inner).toHaveClass("mx-auto", max);
    expect(inner.parentElement).toHaveAttribute("data-width", width);
  });

  it("por defecto, todo el ancho; márgenes de 16, 20 y, desde 1280 px, 24 · 28 · 32", () => {
    render(
      <PageContainer>
        <p>Contenido</p>
      </PageContainer>,
    );
    const outer = screen.getByText("Contenido").parentElement!.parentElement!;
    expect(outer).toHaveAttribute("data-width", "full");
    expect(outer).toHaveClass("p-4", "sm:p-5", "xl:px-7", "xl:pt-6", "xl:pb-8");
  });
});
