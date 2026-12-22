/**
 * Desplegable (spec §4.3): un `<select>` nativo con las opciones como datos,
 * «Elige…» deshabilitada si no hay valor por defecto, y el chevrón de adorno.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";

const COURTS = [
  { value: "p1", label: "Pista 1" },
  { value: "p2", label: "Pista 2" },
  { value: "p3", label: "Pista 3", disabled: true },
] as const;

describe("Select", () => {
  it("es el desplegable nativo, con las opciones de los datos", () => {
    render(
      <Field label="Pista">
        <Select defaultValue="p2" options={COURTS} />
      </Field>,
    );
    const select = screen.getByRole("combobox", { name: "Pista" });
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveValue("p2");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Pista 1", "Pista 2", "Pista 3"]);
    expect(screen.getByRole("option", { name: "Pista 3" })).toBeDisabled();
  });

  it("sin valor por defecto, empieza en «Elige…», que no se puede volver a elegir", () => {
    render(
      <Field label="Pista">
        <Select defaultValue="" placeholder="Elige…" options={COURTS} />
      </Field>,
    );
    const placeholder = screen.getByRole("option", { name: "Elige…" });
    expect(placeholder).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Pista" })).toHaveValue("");
  });

  it("avisa al cambiar, como el nativo", async () => {
    const onChange = vi.fn();
    render(
      <Field label="Pista">
        <Select defaultValue="p1" options={COURTS} onChange={(e) => onChange(e.target.value)} />
      </Field>,
    );
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Pista" }), "p2");
    expect(onChange).toHaveBeenCalledWith("p2");
  });

  it("el chevrón es adorno: no se lee ni recibe el toque", () => {
    const { container } = render(<Select aria-label="Pista" options={COURTS} />);
    const chevron = container.querySelector("svg");
    expect(chevron).toHaveAttribute("aria-hidden");
    expect(chevron).toHaveClass("pointer-events-none");
  });
});
