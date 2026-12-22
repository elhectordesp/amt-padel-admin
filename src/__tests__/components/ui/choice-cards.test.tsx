/**
 * Tarjetas de opción (spec §4.5): un grupo de radios con nombre; una sola
 * parada del tabulador y las flechas eligen; la elegida lleva el ✓; el error
 * marca el grupo y se anuncia; `focusChoiceCards` lleva el foco al grupo. Pulsar una
 * tarjeta avisa con `onOptionActivate` (el camino rápido del cobro) y las
 * flechas no.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Banknote, CreditCard, Smartphone } from "lucide-react";
import { ChoiceCards, focusChoiceCards } from "@/components/ui/choice-cards";

type Method = "CASH" | "CARD" | "BIZUM";
const OPTIONS = [
  { value: "CASH", label: "Efectivo", icon: Banknote },
  { value: "CARD", label: "Tarjeta", icon: CreditCard },
  { value: "BIZUM", label: "Bizum", icon: Smartphone, hint: "Pregunta a qué móvil llegó" },
] as const;

function Harness({
  onValueChange,
  onOptionActivate,
  error,
  initial = null,
  disabled,
}: {
  onValueChange?: (v: Method) => void;
  onOptionActivate?: (v: Method) => void;
  error?: string;
  initial?: Method | null;
  disabled?: boolean;
}) {
  const [value, setValue] = useState<Method | null>(initial);
  return (
    <>
      <ChoiceCards
        id="metodo"
        label="¿Cómo paga?"
        value={value}
        onValueChange={(v) => {
          onValueChange?.(v);
          setValue(v);
        }}
        onOptionActivate={onOptionActivate}
        options={OPTIONS}
        columns={3}
        error={error}
        disabled={disabled}
      />
      <button onClick={() => focusChoiceCards("metodo")}>Ir al grupo</button>
    </>
  );
}

describe("ChoiceCards", () => {
  it("es un grupo de radios con nombre, sin ninguno elegido al principio", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "¿Cómo paga?" });
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Efectivo", "Tarjeta", "BizumPregunta a qué móvil llegó"]);
    expect(radios.every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(group).not.toHaveAttribute("aria-invalid");
  });

  it("la ayuda de una tarjeta es su descripción, no su nombre", () => {
    render(<Harness />);
    const bizum = screen.getByRole("radio", { name: "Bizum" });
    expect(bizum).toHaveAccessibleDescription("Pregunta a qué móvil llegó");
  });

  it("pulsar una tarjeta la elige y avisa de que se ha pulsado", async () => {
    const onValueChange = vi.fn();
    const onOptionActivate = vi.fn();
    render(<Harness onValueChange={onValueChange} onOptionActivate={onOptionActivate} />);
    await userEvent.click(screen.getByRole("radio", { name: "Tarjeta" }));
    expect(onValueChange).toHaveBeenCalledWith("CARD");
    expect(onOptionActivate).toHaveBeenCalledTimes(1);
    expect(onOptionActivate).toHaveBeenCalledWith("CARD");
    expect(screen.getByRole("radio", { name: "Tarjeta" })).toHaveAttribute("aria-checked", "true");
  });

  it("una sola parada del tabulador; las flechas eligen, pero no cuentan como pulsar", async () => {
    const onValueChange = vi.fn();
    const onOptionActivate = vi.fn();
    render(<Harness initial="CASH" onValueChange={onValueChange} onOptionActivate={onOptionActivate} />);
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "Efectivo" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Tarjeta" })).toHaveFocus();
    expect(onValueChange).toHaveBeenLastCalledWith("CARD");
    expect(onOptionActivate).not.toHaveBeenCalled();
    // Del grupo se sale con un solo Tab
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Ir al grupo" })).toHaveFocus();
  });

  it("Espacio sobre la tarjeta enfocada cuenta como pulsarla", async () => {
    const onOptionActivate = vi.fn();
    render(<Harness initial="CARD" onOptionActivate={onOptionActivate} />);
    await userEvent.tab();
    await userEvent.keyboard(" ");
    expect(onOptionActivate).toHaveBeenCalledWith("CARD");
  });

  it("el error marca el grupo, lo describe y se anuncia; focusChoiceCards lleva al grupo", async () => {
    render(<Harness error="Elige cómo paga" />);
    const group = screen.getByRole("radiogroup", { name: "¿Cómo paga?" });
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAccessibleDescription("Elige cómo paga");
    expect(screen.getByText("Elige cómo paga").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    await userEvent.click(screen.getByRole("button", { name: "Ir al grupo" }));
    expect(screen.getByRole("radio", { name: "Efectivo" })).toHaveFocus();
  });

  it("focusChoiceCards va a la elegida si la hay", async () => {
    render(<Harness initial="BIZUM" />);
    await userEvent.click(screen.getByRole("button", { name: "Ir al grupo" }));
    expect(screen.getByRole("radio", { name: "Bizum" })).toHaveFocus();
  });

  it("deshabilitado: ni elige ni avisa", async () => {
    const onValueChange = vi.fn();
    const onOptionActivate = vi.fn();
    render(<Harness disabled onValueChange={onValueChange} onOptionActivate={onOptionActivate} />);
    await userEvent.click(screen.getByRole("radio", { name: "Efectivo" }));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onOptionActivate).not.toHaveBeenCalled();
  });
  it("la ayuda se corta a una línea; con wrapHints se parte en varias, y una sola columna es posible", () => {
    const options = [{ value: "A", label: "Todos", hint: "Cualquier jugador ve en la app qué parejas están inscritas." }] as const;
    const { rerender } = render(
      <ChoiceCards label="Quién ve" value={null} onValueChange={() => {}} options={options} />,
    );
    expect(screen.getByText(options[0].hint)).toHaveClass("truncate");
    rerender(<ChoiceCards label="Quién ve" value={null} onValueChange={() => {}} options={options} columns={1} wrapHints />);
    expect(screen.getByText(options[0].hint)).not.toHaveClass("truncate");
    expect(screen.getByRole("radiogroup", { name: "Quién ve" })).toHaveClass("grid-cols-1");
  });
});
