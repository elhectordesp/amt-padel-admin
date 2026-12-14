/**
 * Teclado de la rejilla del calendario (spec §4.22): una sola parada del
 * tabulador; ← → cambian de pista a la misma hora (y la recuerdan al cruzar
 * una reserva); ↑ ↓ media hora, y ↓ desde una reserva salta a su final;
 * Inicio y Fin; Re Pág y Av Pág, dos horas; Intro y Espacio son del botón de
 * la celda (se activa una sola vez); las teclas no desplazan la caja.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useGridNavigation, type GridSpan } from "@/lib/use-grid-navigation";

const COURTS = ["Pista 1", "Pista 2", "Pista 3"];
const ROWS = 10; // 08:00 a 12:30
const hhmm = (r: number) => `${String(8 + Math.floor(r / 2)).padStart(2, "0")}:${r % 2 ? "30" : "00"}`;
// Reservas: Pista 1 de 09:00 a 10:30 (filas 2-4) y Pista 2 de 08:00 a 09:00 (filas 0-1)
const BOOKINGS = [
  { col: 0, row: 2, span: 3 },
  { col: 1, row: 0, span: 2 },
];
const cellAt = (row: number, col: number): GridSpan => {
  const b = BOOKINGS.find((x) => x.col === col && row >= x.row && row < x.row + x.span);
  return b ? { row: b.row, span: b.span } : { row, span: 1 };
};

function Grid({ onOpen = () => {} }: { onOpen?: (row: number, col: number) => void }) {
  const nav = useGridNavigation({ rows: ROWS, cols: COURTS.length, cellAt });
  return (
    <>
      <table role="grid" aria-label="Reservas">
        <tbody>
          {Array.from({ length: ROWS }, (_, row) => (
            <tr key={row}>
              {COURTS.map((court, col) => {
                const cell = cellAt(row, col);
                if (cell.row !== row) return null; // la tapa la reserva de arriba
                const booking = cell.span > 1;
                return (
                  <td key={col} role="gridcell" rowSpan={cell.span}>
                    <button {...nav.cellProps(row, col)} onClick={() => onOpen(row, col)}>
                      {booking ? `Reserva ${court} ${hhmm(row)}` : `${court} ${hhmm(row)}`}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <button>Después</button>
    </>
  );
}

const cell = (name: string) => screen.getByRole("button", { name });

describe("useGridNavigation", () => {
  it("una sola parada del tabulador para toda la rejilla", async () => {
    const user = userEvent.setup();
    render(<Grid />);
    const inGrid = screen.getAllByRole("button").filter((b) => b.closest("table"));
    expect(inGrid.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    await user.tab();
    expect(cell("Pista 1 08:00")).toHaveFocus();
    await user.tab();
    expect(cell("Después")).toHaveFocus();
  });

  it("← y → cambian de pista a la misma hora; la parada se mueve con el foco", async () => {
    const user = userEvent.setup();
    render(<Grid />);
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(cell("Reserva Pista 2 08:00")).toHaveFocus();
    expect(cell("Reserva Pista 2 08:00")).toHaveAttribute("tabindex", "0");
    expect(cell("Pista 1 08:00")).toHaveAttribute("tabindex", "-1");
    await user.keyboard("{ArrowRight}");
    expect(cell("Pista 3 08:00")).toHaveFocus();
    // En el borde no se sale
    await user.keyboard("{ArrowRight}");
    expect(cell("Pista 3 08:00")).toHaveFocus();
  });

  it("al cruzar una reserva se recuerda la hora: se vuelve a la misma media hora", async () => {
    const user = userEvent.setup();
    render(<Grid />);
    await user.click(cell("Pista 2 09:30"));
    await user.keyboard("{ArrowLeft}");
    // Pista 1 a las 09:30 está dentro de la reserva de 09:00
    expect(cell("Reserva Pista 1 09:00")).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(cell("Pista 2 09:30")).toHaveFocus();
  });

  it("↑ y ↓ media hora; desde una reserva, ↓ va a la media hora siguiente a su final", async () => {
    const user = userEvent.setup();
    render(<Grid />);
    await user.click(cell("Pista 1 08:30"));
    await user.keyboard("{ArrowDown}");
    expect(cell("Reserva Pista 1 09:00")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(cell("Pista 1 10:30")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(cell("Reserva Pista 1 09:00")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(cell("Pista 1 08:30")).toHaveFocus();
  });

  it("Inicio y Fin: primera y última media hora de la pista", async () => {
    const user = userEvent.setup();
    render(<Grid />);
    await user.click(cell("Pista 3 10:00"));
    await user.keyboard("{End}");
    expect(cell("Pista 3 12:30")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(cell("Pista 3 08:00")).toHaveFocus();
  });

  it("Re Pág y Av Pág: dos horas arriba o abajo, sin salirse", async () => {
    const user = userEvent.setup();
    render(<Grid />);
    await user.click(cell("Pista 3 08:30"));
    await user.keyboard("{PageDown}");
    expect(cell("Pista 3 10:30")).toHaveFocus();
    await user.keyboard("{PageDown}");
    expect(cell("Pista 3 12:30")).toHaveFocus();
    await user.keyboard("{PageUp}");
    expect(cell("Pista 3 10:30")).toHaveFocus();
    // En la Pista 2, dos horas arriba de las 09:00 cae en la reserva de las 08:00
    await user.click(cell("Pista 2 09:00"));
    await user.keyboard("{PageUp}");
    expect(cell("Reserva Pista 2 08:00")).toHaveFocus();
  });

  it("Intro y Espacio activan la celda una sola vez (las da el botón)", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<Grid onOpen={onOpen} />);
    await user.click(cell("Reserva Pista 1 09:00"));
    onOpen.mockClear();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(2, 0);
    await user.keyboard(" ");
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("las teclas de la rejilla no desplazan la caja; las demás siguen su curso", () => {
    render(<Grid />);
    const first = cell("Pista 1 08:00");
    // fireEvent devuelve false si el evento se canceló
    expect(fireEvent.keyDown(first, { key: "ArrowDown" })).toBe(false);
    expect(fireEvent.keyDown(first, { key: "PageDown" })).toBe(false);
    expect(fireEvent.keyDown(first, { key: "a" })).toBe(true);
    expect(fireEvent.keyDown(first, { key: "Tab" })).toBe(true);
  });
});
