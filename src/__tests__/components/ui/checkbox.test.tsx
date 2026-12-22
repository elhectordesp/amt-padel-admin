/**
 * Casilla (spec §4.5): con nombre por su etiqueta, se pulsa en toda la
 * etiqueta, la indeterminada es `aria-checked="mixed"` y la deshabilitada no
 * responde.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Checkbox } from "@/components/ui/checkbox";

function Harness({ onCheckedChange, disabled }: { onCheckedChange?: (checked: boolean) => void; disabled?: boolean }) {
  const [checked, setChecked] = useState(false);
  return (
    <Checkbox
      label="Solo sin cobrar"
      checked={checked}
      disabled={disabled}
      onCheckedChange={(next) => {
        onCheckedChange?.(next);
        setChecked(next);
      }}
    />
  );
}

describe("Checkbox", () => {
  it("tiene el nombre de su etiqueta y empieza sin marcar", () => {
    render(<Harness />);
    expect(screen.getByRole("checkbox", { name: "Solo sin cobrar" })).toHaveAttribute("aria-checked", "false");
  });

  it("se marca y se desmarca pulsando el texto de la etiqueta", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} />);
    await userEvent.click(screen.getByText("Solo sin cobrar"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("checkbox", { name: "Solo sin cobrar" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByText("Solo sin cobrar"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
  });

  it("con el teclado: Espacio la marca", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} />);
    await userEvent.tab();
    expect(screen.getByRole("checkbox", { name: "Solo sin cobrar" })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
  });

  it("indeterminada: aria-checked «mixed», con un guion", () => {
    render(<Checkbox label="Seleccionar todo" checked={false} indeterminate onCheckedChange={() => {}} />);
    expect(screen.getByRole("checkbox", { name: "Seleccionar todo" })).toHaveAttribute("aria-checked", "mixed");
  });

  it("deshabilitada no cambia", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} disabled />);
    await userEvent.click(screen.getByText("Solo sin cobrar"));
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Solo sin cobrar" })).toHaveAttribute("aria-disabled", "true");
  });
});
