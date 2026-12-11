/**
 * Tecla (spec §4.23): un <kbd> de 12/500 con borde y radio pequeño.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Kbd } from "@/components/ui/kbd";

describe("Kbd", () => {
  it("es un <kbd> con el texto de la tecla", () => {
    render(<Kbd>Ctrl K</Kbd>);
    const kbd = screen.getByText("Ctrl K");
    expect(kbd.tagName).toBe("KBD");
    expect(kbd).toHaveClass("text-xs", "font-medium", "rounded-sm", "border");
  });
});
