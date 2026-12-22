/**
 * Las etiquetas de un cliente en el formulario de su ficha (R2b E8). Port de
 * `tag-input.test.tsx` (`TagInput`, que se va con la ficha vieja). Lo que cambia
 * a propósito: es un campo más del formulario (con su `Field` «Etiquetas»), la
 * coma también cierra la etiqueta, Intro no envía el formulario, hay un máximo, y
 * ya no hay modo «solo lectura»: quien solo lee ve las etiquetas como chips en
 * `CustomerReadOnly` (probado en `customer-detail.test.tsx`).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { CustomerTagsField, MAX_TAGS, MAX_TAG_LENGTH } from "@/components/admin/clientes-a/customer-tags-field";

const field = () => screen.getByRole("textbox", { name: "Etiquetas (opcional)" });
const enter = (value: string) => {
  fireEvent.change(field(), { target: { value } });
  fireEvent.keyDown(field(), { key: "Enter" });
};

describe("CustomerTagsField", () => {
  it("añade con Intro, no repite sin distinguir mayúsculas y quita con la x (port de TagInput)", () => {
    const onChange = vi.fn();
    const { rerender } = render(<CustomerTagsField tags={["profe"]} suggestions={["nivel 3"]} onChange={onChange} />);

    enter("Profe");
    expect(onChange).not.toHaveBeenCalled();

    enter("  nivel   3 ");
    expect(onChange).toHaveBeenCalledWith(["profe", "nivel 3"]);

    rerender(<CustomerTagsField tags={["profe"]} suggestions={["nivel 3"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "nivel 3" }));
    expect(onChange).toHaveBeenLastCalledWith(["profe", "nivel 3"]);

    fireEvent.click(screen.getByRole("button", { name: "Quitar la etiqueta profe" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("Intro no envía el formulario que lo contiene (se añade la etiqueta y se sigue)", () => {
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={submit}>
        <CustomerTagsField tags={[]} suggestions={[]} onChange={vi.fn()} />
      </form>,
    );
    fireEvent.change(field(), { target: { value: "profe" } });
    const notPrevented = fireEvent.keyDown(field(), { key: "Enter" });
    expect(notPrevented).toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });

  it("la coma cierra la etiqueta como Intro, y el campo queda vacío", () => {
    const onChange = vi.fn();
    render(<CustomerTagsField tags={[]} suggestions={[]} onChange={onChange} />);
    fireEvent.change(field(), { target: { value: "nivel 3," } });
    expect(onChange).toHaveBeenCalledWith(["nivel 3"]);
    expect(field()).toHaveValue("");
  });

  it("una etiqueta vacía (o solo espacios) no se añade", () => {
    const onChange = vi.fn();
    render(<CustomerTagsField tags={[]} suggestions={[]} onChange={onChange} />);
    enter("   ");
    fireEvent.change(field(), { target: { value: "," } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("recorta a la longitud máxima que acepta el back", () => {
    const onChange = vi.fn();
    render(<CustomerTagsField tags={[]} suggestions={[]} onChange={onChange} />);
    const long = "x".repeat(MAX_TAG_LENGTH + 10);
    enter(long);
    expect(onChange).toHaveBeenCalledWith(["x".repeat(MAX_TAG_LENGTH)]);
  });

  it("al escribir sugiere las que el club ya usa y no están puestas, hasta seis", () => {
    const suggestions = ["profe", "nivel 1", "nivel 2", "nivel 3", "nivel 4", "nivel 5", "nivel 6", "nivel 7"];
    render(<CustomerTagsField tags={["profe"]} suggestions={suggestions} onChange={vi.fn()} />);
    // Sin escribir: seis de las que faltan, sin la que ya tiene
    const chosen = () => screen.getAllByRole("button").filter((b) => !b.getAttribute("aria-label"));
    expect(chosen().map((b) => b.textContent)).toEqual(["nivel 1", "nivel 2", "nivel 3", "nivel 4", "nivel 5", "nivel 6"]);
    // Escribiendo, filtra por lo escrito
    fireEvent.change(field(), { target: { value: "7" } });
    expect(chosen().map((b) => b.textContent)).toEqual(["nivel 7"]);
  });

  it("con el máximo de etiquetas el campo se bloquea y lo dice", () => {
    const tags = Array.from({ length: MAX_TAGS }, (_, i) => `e${i}`);
    render(<CustomerTagsField tags={tags} suggestions={["otra"]} onChange={vi.fn()} />);
    expect(field()).toBeDisabled();
    expect(screen.getByText(`Máximo ${MAX_TAGS} etiquetas.`)).toBeInTheDocument();
  });
});
