/**
 * `TagInput`: las etiquetas de un cliente. Salen de `mi-club-clientes-page.test.tsx`
 * (R2b E5), que probaba la lista vieja; el componente sigue siendo el de la ficha
 * vieja del cliente hasta R2b E8.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { TagInput } from "@/components/admin/tag-input";

describe("TagInput", () => {
  it("añade con Intro, no repite sin distinguir mayúsculas y quita con la x", () => {
    const onChange = vi.fn();
    const { rerender } = render(<TagInput tags={["profe"]} suggestions={["nivel 3"]} onChange={onChange} />);
    const input = screen.getByLabelText("Añadir etiqueta");

    fireEvent.change(input, { target: { value: "Profe" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  nivel   3 " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(["profe", "nivel 3"]);

    rerender(<TagInput tags={["profe"]} suggestions={["nivel 3"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "nivel 3" }));
    expect(onChange).toHaveBeenLastCalledWith(["profe", "nivel 3"]);

    fireEvent.click(screen.getByRole("button", { name: "Quitar la etiqueta profe" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("de solo lectura enseña las etiquetas sin quitarlas, sin campo y sin sugerencias", () => {
    render(<TagInput tags={["profe"]} suggestions={["nivel 3"]} onChange={vi.fn()} readOnly />);
    expect(screen.getByText("profe")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quitar la etiqueta/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Añadir etiqueta")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "nivel 3" })).not.toBeInTheDocument();
  });
});
