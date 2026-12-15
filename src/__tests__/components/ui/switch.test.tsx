/**
 * Interruptor (spec §4.5): rol `switch` con nombre por su etiqueta, Espacio y
 * el clic en toda la fila lo cambian, la descripción y el motivo van enlazados
 * y desactivado no responde.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Switch } from "@/components/ui/switch";

function Harness({
  onCheckedChange,
  ...props
}: { onCheckedChange?: (checked: boolean) => void } & Partial<React.ComponentProps<typeof Switch>>) {
  const [checked, setChecked] = useState(false);
  return (
    <Switch
      label="Avisar por email"
      checked={checked}
      onCheckedChange={(next) => {
        onCheckedChange?.(next);
        setChecked(next);
      }}
      {...props}
    />
  );
}

describe("Switch", () => {
  it("es un switch con el nombre de su etiqueta y empieza apagado", () => {
    render(<Harness />);
    expect(screen.getByRole("switch", { name: "Avisar por email" })).toHaveAttribute("aria-checked", "false");
  });

  it("pulsar el texto de la etiqueta lo enciende y lo apaga", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} />);
    await userEvent.click(screen.getByText("Avisar por email"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("switch", { name: "Avisar por email" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByText("Avisar por email"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("switch", { name: "Avisar por email" })).toHaveAttribute("aria-checked", "false");
  });

  it("con el teclado: se llega con el tabulador y Espacio lo cambia", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} />);
    await userEvent.tab();
    expect(screen.getByRole("switch", { name: "Avisar por email" })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("la descripción es su descripción accesible, no parte del nombre", () => {
    render(<Harness description="Se manda al guardar la reserva" />);
    const control = screen.getByRole("switch", { name: "Avisar por email" });
    expect(control).toHaveAccessibleDescription("Se manda al guardar la reserva");
  });

  it("con stateText escribe «No» y «Sí» sin que cambie su nombre", async () => {
    render(<Harness stateText />);
    expect(screen.getByText("No")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: "Avisar por email" }));
    expect(screen.getByText("Sí")).toBeInTheDocument();
    expect(screen.queryByText("No")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Avisar por email" })).toBeInTheDocument();
  });

  it("sin stateText no escribe «Sí» ni «No»", () => {
    render(<Harness />);
    expect(screen.queryByText("No")).not.toBeInTheDocument();
    expect(screen.queryByText("Sí")).not.toBeInTheDocument();
  });

  it("desactivado no cambia", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} disabled />);
    await userEvent.click(screen.getByText("Avisar por email"));
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(screen.getByRole("switch", { name: "Avisar por email" })).toHaveAttribute("aria-disabled", "true");
  });

  it("con un motivo, queda desactivado y el motivo se escribe y se lee como su descripción", async () => {
    const onCheckedChange = vi.fn();
    render(<Harness onCheckedChange={onCheckedChange} description="Se manda al guardar" disabledReason="Falta el email del club" />);
    const control = screen.getByRole("switch", { name: "Avisar por email" });
    expect(screen.getByText("Falta el email del club")).toBeInTheDocument();
    expect(control).toHaveAttribute("aria-disabled", "true");
    expect(control).toHaveAccessibleDescription("Se manda al guardar Falta el email del club");
    await userEvent.click(screen.getByText("Avisar por email"));
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});
