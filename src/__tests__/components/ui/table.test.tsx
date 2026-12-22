/**
 * Tabla de presentación (spec §4.7). Los papeles de tabla van escritos a mano,
 * porque por debajo de 640 px la tabla se lee como tarjetas (y Safari los quita
 * al cambiar el display). Cada celda de prioridad 1 lleva su rótulo para la
 * tarjeta; los chips y el importe no; la celda principal es la cabecera de la
 * fila con el enlace a la ficha; las acciones van al pie: la principal y «⋯».
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MoreHorizontal } from "lucide-react";
import { Table } from "@/components/ui/table";
import { Button, IconButton } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function Bookings() {
  return (
    <Table label="Próximas reservas" title="Próximas reservas">
      <Table.Head>
        <Table.Col>Hora</Table.Col>
        <Table.Col primary>Titular</Table.Col>
        <Table.Col priority={2}>Pista</Table.Col>
        <Table.Col priority={3}>Extras</Table.Col>
        <Table.Col numeric>Importe</Table.Col>
        <Table.Col status>Cobro</Table.Col>
        <Table.Col actions>Acciones</Table.Col>
      </Table.Head>
      {[
        { id: "b1", time: "18:00", holder: "Sergio Mora", amount: "20,00 €" },
        { id: "b2", time: "19:30", holder: "Pedro García", amount: "24,00 €" },
      ].map((b) => (
        <Table.Row key={b.id}>
          <Table.Cell>{b.time}</Table.Cell>
          <Table.Cell>
            <Table.Link href={`/mi-club/reservas/bookings/${b.id}`}>{b.holder}</Table.Link>
          </Table.Cell>
          <Table.Cell>Pista 1</Table.Cell>
          <Table.Cell>Luz</Table.Cell>
          <Table.Cell>{b.amount}</Table.Cell>
          <Table.Cell>
            <StatusChip tone="warning">Sin cobrar</StatusChip>
          </Table.Cell>
          <Table.Cell>
            <Button size="sm" variant="secondary">{`Cobrar a ${b.holder}`}</Button>
            <IconButton label={`Más acciones de ${b.holder}`} icon={MoreHorizontal} size="sm" />
          </Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}

describe("Table — papeles escritos a mano", () => {
  it("table con nombre, grupos de filas, filas, cabeceras de columna, de fila y celdas", () => {
    render(<Bookings />);
    const table = screen.getByRole("table", { name: "Próximas reservas" });
    expect(table).toHaveAttribute("role", "table");
    expect(within(table).getAllByRole("rowgroup")).toHaveLength(2);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    rows.forEach((row) => expect(row).toHaveAttribute("role", "row"));
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual(["Hora", "Titular", "Pista", "Extras", "Importe", "Cobro", "Acciones"]);
    headers.forEach((h) => expect(h).toHaveAttribute("scope", "col"));
    const rowHeaders = within(table).getAllByRole("rowheader");
    expect(rowHeaders.map((h) => h.textContent)).toEqual(["Sergio Mora", "Pedro García"]);
    rowHeaders.forEach((h) => expect(h).toHaveAttribute("scope", "row"));
    expect(within(rows[1]).getAllByRole("cell")).toHaveLength(6);
  });

  it("la barra de arriba lleva el título como encabezado", () => {
    render(<Bookings />);
    expect(screen.getByRole("heading", { name: "Próximas reservas" })).toBeInTheDocument();
  });

  it("la cabecera de las acciones solo la leen los lectores de pantalla", () => {
    render(<Bookings />);
    expect(screen.getByText("Acciones")).toHaveClass("sr-only");
  });

  it("la cabecera de la tabla se oculta a la vista en la tarjeta, no a los lectores", () => {
    render(<Bookings />);
    const thead = screen.getAllByRole("rowgroup")[0];
    expect(thead.tagName).toBe("THEAD");
    expect(thead).toHaveClass("max-sm:sr-only");
  });
});

describe("Table — la fila como tarjeta en el móvil", () => {
  const firstRowCells = () => {
    const row = screen.getAllByRole("row")[1];
    return { row, cells: within(row).getAllByRole("cell"), header: within(row).getByRole("rowheader") };
  };

  it("las celdas de prioridad 1 llevan su rótulo; chips, importe, principal y acciones, no", () => {
    render(<Bookings />);
    const { cells, header } = firstRowCells();
    const [hora, pista, extras, importe, cobro, acciones] = cells;
    expect(hora).toHaveAttribute("data-label", "Hora");
    expect(pista).toHaveAttribute("data-label", "Pista");
    expect(extras).toHaveAttribute("data-label", "Extras");
    expect(importe).not.toHaveAttribute("data-label");
    expect(cobro).not.toHaveAttribute("data-label");
    expect(acciones).not.toHaveAttribute("data-label");
    expect(header).not.toHaveAttribute("data-label");
    expect(hora).toHaveClass("max-sm:before:content-[attr(data-label)]");
  });

  it("las prioridades 2 y 3 se ocultan por anchura (1024 y 1280 px)", () => {
    render(<Bookings />);
    const { cells } = firstRowCells();
    expect(cells[1]).toHaveClass("max-lg:hidden");
    expect(cells[2]).toHaveClass("max-xl:hidden");
    expect(screen.getByRole("columnheader", { name: "Pista" })).toHaveClass("max-lg:hidden");
    expect(cells[0]).not.toHaveClass("max-lg:hidden", "max-xl:hidden");
  });

  it("la celda principal va arriba; el importe, a su derecha, en 600 y tabular", () => {
    render(<Bookings />);
    const { cells, header } = firstRowCells();
    expect(header).toHaveClass("max-sm:-order-2", "max-sm:flex-1");
    expect(cells[3]).toHaveClass("text-right", "font-semibold", "tabular-nums", "max-sm:-order-1", "max-sm:ml-auto");
  });

  it("al pie, la acción principal a la izquierda y «⋯» a la derecha, por encima del enlace estirado", () => {
    render(<Bookings />);
    const { row } = firstRowCells();
    const footer = row.querySelector('[data-slot="row-actions"]') as HTMLElement;
    expect(footer).toBe(row.lastElementChild);
    expect(footer).toHaveClass("max-sm:order-1", "max-sm:basis-full", "max-sm:justify-between", "relative", "z-[1]");
    const buttons = within(footer).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Cobrar a Sergio Mora",
      "Más acciones de Sergio Mora",
    ]);
  });

  it("la fila se abre con un enlace de verdad, estirado a toda la fila, sin onClick en el <tr>", () => {
    render(<Bookings />);
    const { row, header } = firstRowCells();
    const link = within(header).getByRole("link", { name: "Sergio Mora" });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings/b1");
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(row).toHaveClass("relative");
    expect(row.onclick).toBeNull();
  });
});

// R2a E2: la columna de casillas para «Cancelar varias» de la lista de reservas
describe("Table — columna de selección", () => {
  function Selectable({ selected = [] as string[] }: { selected?: string[] }) {
    return (
      <Table label="Reservas">
        <Table.Head>
          <Table.Col select>Seleccionar</Table.Col>
          <Table.Col>Hora</Table.Col>
          <Table.Col>Titular</Table.Col>
        </Table.Head>
        {["AB12", "CD34"].map((code) => (
          <Table.Row key={code} selected={selected.includes(code)}>
            <Table.Cell>
              <input type="checkbox" aria-label={`Seleccionar la reserva ${code}`} checked={selected.includes(code)} readOnly />
            </Table.Cell>
            <Table.Cell>18:00</Table.Cell>
            <Table.Cell>Sergio Mora</Table.Cell>
          </Table.Row>
        ))}
      </Table>
    );
  }

  it("su cabecera solo la leen los lectores de pantalla, y es estrecha", () => {
    render(<Selectable />);
    const header = screen.getByRole("columnheader", { name: "Seleccionar" });
    expect(within(header).getByText("Seleccionar")).toHaveClass("sr-only");
    expect(header).toHaveClass("w-10");
  });

  it("nunca es la principal: sin ninguna marcada, lo es la primera de después", () => {
    render(<Selectable />);
    const row = screen.getAllByRole("row")[1];
    expect(within(row).getByRole("rowheader")).toHaveTextContent("18:00");
    const select = within(row).getByRole("checkbox").closest("td")!;
    expect(select).toHaveAttribute("role", "cell");
    expect(select).not.toHaveAttribute("data-label");
  });

  it("la casilla queda por encima del enlace estirado y, en la tarjeta, arriba a la izquierda", () => {
    render(<Selectable />);
    const cell = screen.getByRole("checkbox", { name: "Seleccionar la reserva AB12" }).closest("td")!;
    expect(cell).toHaveAttribute("data-slot", "row-select");
    expect(cell).toHaveClass("relative", "z-[1]", "max-sm:-order-3", "max-sm:flex-none");
  });

  it("la fila seleccionada lleva primary-soft, también en la tarjeta; las demás, el fondo al pasar el ratón", () => {
    render(<Selectable selected={["AB12"]} />);
    const [, chosen, other] = screen.getAllByRole("row");
    expect(chosen).toHaveAttribute("data-selected");
    expect(chosen).toHaveClass("bg-primary-soft", "max-sm:bg-primary-soft");
    expect(chosen).not.toHaveClass("max-sm:bg-card", "pointer-fine:hover:bg-surface-muted");
    expect(other).not.toHaveAttribute("data-selected");
    expect(other).toHaveClass("max-sm:bg-card", "pointer-fine:hover:bg-surface-muted");
    expect(other).not.toHaveClass("bg-primary-soft");
  });
});

describe("Table — celda principal", () => {
  it("sin ninguna columna marcada, la principal es la primera", () => {
    render(
      <Table label="Clientes">
        <Table.Head>
          <Table.Col>Nombre</Table.Col>
          <Table.Col>Teléfono</Table.Col>
        </Table.Head>
        <Table.Row>
          <Table.Cell>Sergio Mora</Table.Cell>
          <Table.Cell>612 345 678</Table.Cell>
        </Table.Row>
      </Table>,
    );
    expect(screen.getByRole("rowheader")).toHaveTextContent("Sergio Mora");
    expect(screen.getByRole("cell")).toHaveAttribute("data-label", "Teléfono");
  });
});
