/**
 * Avatar (spec §4.23): 32 px con las iniciales; decorativo, porque el nombre va
 * siempre escrito al lado.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Avatar, initialsOf } from "@/components/ui/avatar";

describe("initialsOf", () => {
  it.each([
    ["Sergio Mora", "SM"],
    ["Beatriz Cañas Ortega", "BC"],
    ["ana", "A"],
    ["  Óscar   ñúñez ", "ÓÑ"],
    ["", ""],
  ])("«%s» → «%s»", (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe("Avatar", () => {
  it("pinta las iniciales en 32 px y no se lee", () => {
    render(<Avatar name="Sergio Mora" />);
    const avatar = screen.getByText("SM");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar).toHaveClass("size-8", "rounded-full");
  });
});
