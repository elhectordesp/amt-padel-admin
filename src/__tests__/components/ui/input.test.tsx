/**
 * Campo y buscador (spec §4.2): el campo usa la letra y el alto de los tokens y
 * deja el error a `aria-invalid`; el buscador tiene etiqueta (oculta a la vista),
 * lupa y «Borrar búsqueda», que vacía y devuelve el foco al campo.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Input, MoneyInput, SearchInput } from "@/components/ui/input";

describe("Input", () => {
  it("es un campo normal con su etiqueta y los tokens de alto y letra", () => {
    render(
      <label>
        Teléfono
        <Input type="tel" inputMode="tel" autoComplete="tel" />
      </label>,
    );
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAttribute("autocomplete", "tel");
    expect(input).toHaveClass("h-(--control-h)", "text-(length:--field-font)", "border-control");
  });

  it("el error se marca con aria-invalid y pinta el borde de peligro", () => {
    render(<Input aria-label="Teléfono" aria-invalid="true" />);
    const input = screen.getByRole("textbox", { name: "Teléfono" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveClass("aria-invalid:border-danger");
  });

  it("reenvía la ref (react-hook-form)", () => {
    const ref = { current: null as HTMLInputElement | null };
    render(<Input aria-label="Nombre" ref={ref} />);
    expect(ref.current).toBe(screen.getByRole("textbox", { name: "Nombre" }));
  });
});

function Search({ onValueChange }: { onValueChange?: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <SearchInput
      label="Buscar clientes"
      placeholder="Nombre, teléfono o email"
      value={value}
      onValueChange={(next) => {
        onValueChange?.(next);
        setValue(next);
      }}
    />
  );
}

describe("SearchInput", () => {
  it("es un buscador con nombre aunque la etiqueta no se vea", () => {
    render(<Search />);
    const input = screen.getByRole("searchbox", { name: "Buscar clientes" });
    expect(input).toHaveAttribute("inputmode", "search");
    expect(screen.getByText("Buscar clientes")).toHaveClass("sr-only");
  });

  it("escribir avisa con el valor y aparece «Borrar búsqueda»", async () => {
    const onValueChange = vi.fn();
    render(<Search onValueChange={onValueChange} />);
    expect(screen.queryByRole("button", { name: "Borrar búsqueda" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar clientes" }), "Car");
    expect(onValueChange).toHaveBeenLastCalledWith("Car");
    expect(screen.getByRole("button", { name: "Borrar búsqueda" })).toBeInTheDocument();
  });

  it("«Borrar búsqueda» vacía el campo, desaparece y devuelve el foco al campo", async () => {
    render(<Search />);
    const input = screen.getByRole("searchbox", { name: "Buscar clientes" });
    await userEvent.type(input, "Carlos");
    await userEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Borrar búsqueda" })).not.toBeInTheDocument();
  });
});

function Money({ onValueChange }: { onValueChange?: (text: string, cents: number | null) => void }) {
  const [value, setValue] = useState("20,00");
  return (
    <label>
      Importe cobrado
      <MoneyInput
        value={value}
        onValueChange={(text, cents) => {
          onValueChange?.(text, cents);
          setValue(text);
        }}
      />
    </label>
  );
}

describe("MoneyInput", () => {
  it("teclado decimal, el «€» a la vista y fuera del nombre", () => {
    render(<Money />);
    const input = screen.getByRole("textbox", { name: "Importe cobrado" });
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveValue("20,00");
    expect(screen.getByText("€")).toHaveAttribute("aria-hidden");
  });

  it("da el texto y los céntimos; si no es un importe, null", async () => {
    const onValueChange = vi.fn();
    render(<Money onValueChange={onValueChange} />);
    const input = screen.getByRole("textbox", { name: "Importe cobrado" });
    await userEvent.clear(input);
    await userEvent.type(input, "12,5");
    expect(onValueChange).toHaveBeenLastCalledWith("12,5", 1250);
    await userEvent.type(input, "0");
    expect(onValueChange).toHaveBeenLastCalledWith("12,50", 1250);
    await userEvent.type(input, "x");
    expect(onValueChange).toHaveBeenLastCalledWith("12,50x", null);
  });
});
