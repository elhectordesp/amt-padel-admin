/**
 * Etiqueta de persona (spec §4.10, R2a E2 pieza 7), con lo que traen una
 * reserva y una parte: el nombre, «Sin app» si es un cliente del club sin
 * cuenta, y el teléfono debajo si se pide y lo hay.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PersonName } from "@/components/ui/person-name";

const slot = (container: HTMLElement) => container.querySelector('[data-slot="person-name"]')!;

describe("PersonName", () => {
  it("el nombre en 14/600", () => {
    render(<PersonName person={{ name: "Beatriz Cañas Ortega" }} />);
    expect(screen.getByText("Beatriz Cañas Ortega").className.split(" ")).toEqual(
      expect.arrayContaining(["text-sm", "font-semibold"]),
    );
  });

  it("un cliente sin cuenta en la app lleva «Sin app», un chip neutro y sin icono", () => {
    const { container } = render(<PersonName person={{ name: "Sergio Mora", hasApp: false }} />);
    const chip = container.querySelector('[data-slot="status-chip"]')!;
    expect(chip).toHaveTextContent("Sin app");
    expect(chip).toHaveAttribute("data-tone", "neutral");
    expect(chip.querySelector("svg")).toBeNull();
    expect(slot(container)).toHaveTextContent("Sergio MoraSin app");
  });

  it("con cuenta, o sin saberlo, no dice nada", () => {
    const { rerender } = render(<PersonName person={{ name: "Pedro García", hasApp: true }} />);
    expect(screen.queryByText("Sin app")).not.toBeInTheDocument();
    rerender(<PersonName person={{ name: "Pedro García" }} />);
    expect(screen.queryByText("Sin app")).not.toBeInTheDocument();
  });

  it("con secondary=\"phone\", el teléfono debajo, en grupos de 3", () => {
    render(<PersonName person={{ name: "Sergio Mora", phone: "612345678" }} secondary="phone" />);
    const phone = screen.getByText("612 345 678");
    expect(phone.className.split(" ")).toEqual(expect.arrayContaining(["text-xs", "text-muted-foreground"]));
  });

  it("sin pedirlo, o sin teléfono, no hay segunda línea", () => {
    const { container, rerender } = render(<PersonName person={{ name: "Sergio Mora", phone: "612345678" }} />);
    expect(screen.queryByText("612 345 678")).not.toBeInTheDocument();
    rerender(<PersonName person={{ name: "Sergio Mora", phone: null }} secondary="phone" />);
    expect(slot(container).children).toHaveLength(1);
  });
});
