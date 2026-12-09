/**
 * Vacío (spec §4.16): «primera vez» explica y ofrece empezar; «sin resultados»
 * dice qué no coincide y ofrece quitar filtros.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

describe("EmptyState", () => {
  it("primera vez: título, para qué sirve y la acción para empezar", async () => {
    const onCreate = vi.fn();
    render(
      <EmptyState
        kind="first-use"
        title="Aún no hay reservas fijas"
        description="Las fijas se repiten cada semana a la misma hora."
        action={<button onClick={onCreate}>Nueva reserva fija</button>}
      />,
    );
    expect(screen.getByText("Aún no hay reservas fijas")).toBeInTheDocument();
    expect(screen.getByText("Las fijas se repiten cada semana a la misma hora.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Nueva reserva fija" }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("sin resultados lleva su icono por defecto, oculto a los lectores", () => {
    const { container } = render(<EmptyState kind="no-results" title="Ninguna reserva coincide con «Carlos»" />);
    const root = container.firstElementChild!;
    expect(root).toHaveAttribute("data-kind", "no-results");
    expect(root.querySelector("svg")).toHaveClass("lucide-search-x");
    expect(root.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("admite otro icono", () => {
    const { container } = render(<EmptyState kind="first-use" icon={CalendarDays} title="Sin clases" />);
    expect(container.querySelector("svg")).toHaveClass("lucide-calendar-days");
  });
});
