/**
 * Campo de fecha (spec §4.4, R2a E2 pieza 6): el `type="date"` del navegador con
 * su etiqueta, `min` y `max`, el botón «Elegir fecha» que abre el calendario del
 * sistema (solo si el navegador sabe, `showPicker`) y los accesos «Hoy» y
 * «Mañana».
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { DateField } from "@/components/ui/date-field";

/** jsdom no trae `showPicker`: se pone uno de mentira y se quita al acabar. */
function stubShowPicker() {
  const showPicker = vi.fn();
  Object.defineProperty(HTMLInputElement.prototype, "showPicker", { value: showPicker, configurable: true, writable: true });
  return showPicker;
}

afterEach(() => {
  Reflect.deleteProperty(HTMLInputElement.prototype, "showPicker");
});

function Controlled({ initial = "2026-12-03", ...props }: { initial?: string; max?: string; disabled?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <DateField label="Fecha" value={value} onChange={setValue} presets={["hoy", "mañana"]} today="2026-12-03" {...props} />
  );
}

describe("DateField", () => {
  it("es un campo de fecha con su etiqueta visible, su valor ISO y sus límites", () => {
    const onChange = vi.fn();
    render(<DateField label="Fecha de fin" value="2026-12-03" onChange={onChange} min="2026-12-01" max="2027-06-30" />);
    const input = screen.getByLabelText("Fecha de fin");
    expect(input).toHaveAttribute("type", "date");
    expect(input).toHaveValue("2026-12-03");
    expect(input).toHaveAttribute("min", "2026-12-01");
    expect(input).toHaveAttribute("max", "2027-06-30");
    expect(screen.getByText("Fecha de fin").tagName).toBe("LABEL");

    fireEvent.change(input, { target: { value: "2027-01-15" } });
    expect(onChange).toHaveBeenCalledWith("2027-01-15");
  });

  it("«Elegir fecha» abre el calendario del sistema del propio campo", () => {
    const showPicker = stubShowPicker();
    render(<DateField label="Fecha" value="2026-12-03" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Elegir fecha" }));
    expect(showPicker).toHaveBeenCalledTimes(1);
    expect(showPicker.mock.contexts[0]).toBe(screen.getByLabelText("Fecha"));
    // El icono propio de Chrome se oculta: ya está el botón
    expect(screen.getByLabelText("Fecha").className).toContain("[&::-webkit-calendar-picker-indicator]:hidden");
  });

  it("si el navegador no sabe abrir el calendario, no hay botón: queda el campo", () => {
    render(<DateField label="Fecha" value="2026-12-03" onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Elegir fecha" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fecha").className).not.toContain("calendar-picker-indicator");
  });

  it("deshabilitado, el campo y el botón también; de solo lectura, sin botón", () => {
    stubShowPicker();
    const { rerender } = render(<DateField label="Fecha" value="2026-12-03" onChange={vi.fn()} disabled />);
    expect(screen.getByLabelText("Fecha")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Elegir fecha" })).toBeDisabled();

    rerender(<DateField label="Fecha" value="2026-12-03" onChange={vi.fn()} readOnly />);
    expect(screen.queryByRole("button", { name: "Elegir fecha" })).not.toBeInTheDocument();
  });

  it("«Hoy» y «Mañana» ponen ese día y se marcan cuando es el elegido", () => {
    render(<Controlled />);
    const hoy = screen.getByRole("button", { name: "Hoy" });
    const manana = screen.getByRole("button", { name: "Mañana" });
    expect(hoy).toHaveAttribute("aria-pressed", "true");
    expect(manana).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(manana);
    expect(screen.getByLabelText("Fecha")).toHaveValue("2026-12-04");
    expect(manana).toHaveAttribute("aria-pressed", "true");
    expect(hoy).toHaveAttribute("aria-pressed", "false");
  });

  it("un acceso rápido fuera de los límites se apaga", () => {
    render(<Controlled max="2026-12-03" />);
    expect(screen.getByRole("button", { name: "Hoy" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Mañana" })).toBeDisabled();
  });

  it("sin presets no hay accesos rápidos", () => {
    render(<DateField label="Fecha" value="" onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Hoy" })).not.toBeInTheDocument();
  });
});
