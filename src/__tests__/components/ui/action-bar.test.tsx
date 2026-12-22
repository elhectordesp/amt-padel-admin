/**
 * Pie de acciones fijo (spec §4.20): aparece y se va con `visible`, el estado se
 * anuncia con `aria-live="polite"` también al aparecer el pie, y los botones
 * solo están a la mano mientras se ve.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";

const secondary = <Button variant="secondary">Descartar</Button>;
const primary = <Button size="lg">Guardar cambios</Button>;

describe("ActionBar", () => {
  it("visible: el estado y las dos acciones", () => {
    render(<ActionBar visible status="3 cambios sin guardar" secondary={secondary} primary={primary} />);
    expect(screen.getByText("3 cambios sin guardar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });

  it("visible: pegado abajo (sticky) y con el margen del iPhone", () => {
    const { container } = render(<ActionBar visible primary={primary} />);
    const bar = container.querySelector('[data-slot="action-bar"]')!;
    expect(bar).toHaveAttribute("data-visible", "true");
    expect(bar.className).toContain("sticky");
    expect(bar.className).toContain("bottom-0");
    expect(bar.className).toContain("env(safe-area-inset-bottom)");
  });

  it("sin visible, no se ven ni el estado ni los botones", () => {
    const { container } = render(
      <ActionBar visible={false} status="3 cambios sin guardar" secondary={secondary} primary={primary} />,
    );
    expect(screen.queryByText("3 cambios sin guardar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(container.querySelector('[data-slot="action-bar"]')).toHaveAttribute("data-visible", "false");
  });

  it("aparece y se va al cambiar `visible`", () => {
    const { rerender } = render(<ActionBar visible={false} status="1 cambio sin guardar" primary={primary} />);
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    rerender(<ActionBar visible status="1 cambio sin guardar" primary={primary} />);
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
    expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
    rerender(<ActionBar visible={false} status="1 cambio sin guardar" primary={primary} />);
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
  });

  it("el estado va en una zona aria-live=\"polite\"", () => {
    render(<ActionBar visible status="5 presentes · 1 ausente" primary={primary} />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("5 presentes · 1 ausente");
  });

  it("la zona del aviso es la misma antes y después de aparecer: el cambio se anuncia", () => {
    const { rerender } = render(<ActionBar visible={false} status="1 cambio sin guardar" primary={primary} />);
    const zone = screen.getByRole("status");
    expect(zone).toBeEmptyDOMElement();
    rerender(<ActionBar visible status="1 cambio sin guardar" primary={primary} />);
    expect(screen.getByRole("status")).toBe(zone);
    expect(zone).toHaveTextContent("1 cambio sin guardar");
  });

  it("la acción secundaria es opcional", () => {
    render(<ActionBar visible primary={primary} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
