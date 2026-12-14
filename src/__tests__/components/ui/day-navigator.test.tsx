/**
 * Navegador de días (spec §4.4, R2a E2 pieza 6): «‹ Hoy ›» con «Día anterior» y
 * «Día siguiente», la fecha corta («jue 3 dic») que se anuncia al cambiar, y el
 * selector: un botón «Elegir fecha» que abre el calendario del sistema o, si el
 * navegador no sabe, el campo de fecha a la vista.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DayNavigator } from "@/components/ui/day-navigator";

const TODAY = "2026-12-03";

function stubShowPicker() {
  const showPicker = vi.fn();
  Object.defineProperty(HTMLInputElement.prototype, "showPicker", { value: showPicker, configurable: true, writable: true });
  return showPicker;
}

afterEach(() => {
  Reflect.deleteProperty(HTMLInputElement.prototype, "showPicker");
});

function Controlled({ initial = TODAY, onChange = vi.fn() }: { initial?: string; onChange?: (day: string) => void }) {
  const [day, setDay] = useState(initial);
  return (
    <DayNavigator
      value={day}
      today={TODAY}
      label="Día del calendario"
      onChange={(next) => {
        onChange(next);
        setDay(next);
      }}
    />
  );
}

const group = () => screen.getByRole("group", { name: "Día del calendario" });

describe("DayNavigator", () => {
  it("es un grupo con nombre: «Día anterior», «Hoy», «Día siguiente» y la fecha corta", () => {
    render(<Controlled />);
    const g = group();
    expect(within(g).getByRole("button", { name: "Día anterior" })).toBeInTheDocument();
    expect(within(g).getByRole("button", { name: "Hoy" })).toBeInTheDocument();
    expect(within(g).getByRole("button", { name: "Día siguiente" })).toBeInTheDocument();
    expect(within(g).getByText("jue 3 dic")).toHaveAttribute("aria-live", "polite");
  });

  it("las flechas van al día de antes y al de después, también al cambiar de año", () => {
    const onChange = vi.fn();
    render(<Controlled initial="2026-12-31" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    expect(onChange).toHaveBeenLastCalledWith("2027-01-01");
    // De otro año, con el año y sin el día de la semana
    expect(screen.getByText("1 ene 2027")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Día anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Día anterior" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-12-30");
    expect(screen.getByText("mié 30 dic")).toBeInTheDocument();
  });

  it("«Hoy» vuelve a hoy; si ya se está en hoy, no hace nada", () => {
    const onChange = vi.fn();
    render(<Controlled initial="2026-12-10" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    expect(onChange).toHaveBeenCalledWith(TODAY);
    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("«Elegir fecha» abre el calendario del sistema; lo elegido allí cambia el día y borrarlo no", () => {
    const showPicker = stubShowPicker();
    const onChange = vi.fn();
    const { container } = render(<Controlled onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Elegir fecha" }));
    expect(showPicker).toHaveBeenCalledTimes(1);

    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(showPicker.mock.contexts[0]).toBe(input);
    // Fuera del tabulador y de los lectores de pantalla: se llega por el botón
    expect(input).toHaveAttribute("tabindex", "-1");
    expect(input).toHaveAttribute("aria-hidden", "true");

    fireEvent.change(input, { target: { value: "2026-12-24" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-12-24");
    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("si el navegador no sabe abrir el calendario, el campo de fecha está a la vista", () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    expect(screen.queryByRole("button", { name: "Elegir fecha" })).not.toBeInTheDocument();
    const input = screen.getByLabelText("Elegir fecha");
    expect(input).toHaveValue(TODAY);
    fireEvent.change(input, { target: { value: "2026-12-05" } });
    expect(onChange).toHaveBeenCalledWith("2026-12-05");
  });
});
