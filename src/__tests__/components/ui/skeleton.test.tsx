/**
 * Carga (spec §4.16): el contenedor dice que está ocupado y «Cargando…» se lee
 * aunque no se vea; las formas no se leen y dejan de latir con movimiento reducido.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Skeleton } from "@/components/ui/skeleton";

describe("Skeleton", () => {
  it("es un status ocupado con «Cargando…» oculto a la vista", () => {
    render(<Skeleton />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Cargando…")).toHaveClass("sr-only");
  });

  it("las formas no se leen, laten cada 1,6 s y se paran con movimiento reducido", () => {
    const { container } = render(<Skeleton variant="block" />);
    const shape = container.querySelector("[aria-hidden]") as HTMLElement;
    expect(shape).toHaveClass("animate-pulse", "motion-reduce:animate-none");
    expect(shape.style.animationDuration).toBe("1.6s");
  });

  it("table pinta 5 filas por defecto, o las que se pidan", () => {
    const { container, rerender } = render(<Skeleton variant="table" />);
    expect(container.querySelectorAll(".min-h-\\(--row-h\\)")).toHaveLength(5);
    rerender(<Skeleton variant="table" rows={3} />);
    expect(container.querySelectorAll(".min-h-\\(--row-h\\)")).toHaveLength(3);
  });

  it("row pinta una sola fila", () => {
    const { container } = render(<Skeleton variant="row" />);
    expect(container.querySelectorAll(".min-h-\\(--row-h\\)")).toHaveLength(1);
  });
});
