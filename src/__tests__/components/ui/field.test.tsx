/**
 * Campo (spec §4.2): la etiqueta siempre visible y asociada a su entrada, la
 * marca «(opcional)», la ayuda y el error enlazados con `aria-describedby`, el
 * error marcado con `aria-invalid` y anunciado en una zona `aria-live` que
 * existe antes de que aparezca. Lo que pasa quien usa la entrada manda.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

describe("Field", () => {
  it("la etiqueta nombra a la entrada de dentro", () => {
    render(
      <Field label="Teléfono">
        <Input type="tel" />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: "Teléfono" })).toBeInTheDocument();
  });

  it("marca los opcionales, no los obligatorios", () => {
    const { rerender } = render(
      <Field label="Nota" optional>
        <Input />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: "Nota (opcional)" })).toBeInTheDocument();
    rerender(
      <Field label="Nota">
        <Input />
      </Field>,
    );
    expect(screen.queryByText("(opcional)")).not.toBeInTheDocument();
  });

  it("la ayuda describe la entrada; sin error, no está inválida", () => {
    render(
      <Field label="Teléfono" hint="Para avisarle de cambios">
        <Input />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAccessibleDescription("Para avisarle de cambios");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("el error marca la entrada, la describe y sale en la zona que se anuncia", () => {
    const { rerender } = render(
      <Field label="Teléfono" hint="Para avisarle de cambios">
        <Input />
      </Field>,
    );
    // La zona del error ya existe, vacía, antes del error: así se anuncia al aparecer
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    const live = document.getElementById(`${input.id}-error`);
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();

    rerender(
      <Field label="Teléfono" hint="Para avisarle de cambios" error="Escribe un teléfono de 9 cifras">
        <Input />
      </Field>,
    );
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Para avisarle de cambios Escribe un teléfono de 9 cifras");
    expect(live).toHaveTextContent("Escribe un teléfono de 9 cifras");
  });

  it("el id se elige en el Field; la descripción de quien usa la entrada se suma y su aria-invalid manda", () => {
    render(
      <>
        <p id="externa">Se guarda al momento</p>
        <Field id="importe" label="Importe" error="Escribe un importe válido">
          <Input id="otro" aria-describedby="externa" aria-invalid={false} />
        </Field>
      </>,
    );
    const input = screen.getByRole("textbox", { name: "Importe" });
    expect(input).toHaveAttribute("id", "importe");
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(input).toHaveAccessibleDescription("Se guarda al momento Escribe un importe válido");
  });

  it("vale para el importe y para el desplegable", () => {
    render(
      <>
        <Field label="Importe cobrado" error="Escribe un importe válido">
          <MoneyInput value="" onValueChange={() => {}} />
        </Field>
        <Field label="Pista">
          <Select options={[{ value: "p1", label: "Pista 1" }]} />
        </Field>
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Importe cobrado" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("combobox", { name: "Pista" })).toBeInTheDocument();
  });
});
