/**
 * Acciones de fila (spec §4.7, R2a E2 pieza 8): la acción principal y «⋯» con
 * el sujeto en el nombre; en el menú, lo destructivo al final; como mucho 3
 * paradas del tabulador por fila; en la tarjeta del móvil, la principal a la
 * izquierda y «⋯» a la derecha.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Trash2 } from "lucide-react";
import { RowActions } from "@/components/ui/row-actions";
import { Table } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function Row({ onCancel = vi.fn(), onMove = vi.fn(), items }: { onCancel?: () => void; onMove?: () => void; items?: [] }) {
  return (
    <Table label="Reservas">
      <Table.Head>
        <Table.Col primary>Titular</Table.Col>
        <Table.Col actions>Acciones</Table.Col>
      </Table.Head>
      <Table.Row>
        <Table.Cell>
          <Table.Link href="/mi-club/reservas/bookings/b1">Pedro García</Table.Link>
        </Table.Cell>
        <Table.Cell>
          <RowActions
            primary={<Button size="sm" variant="secondary">Cobrar a Pedro García</Button>}
            menuLabel="Más acciones de Pedro García"
            items={
              items ?? [
                { label: "Cancelar reserva", icon: Trash2, danger: true, onSelect: onCancel },
                { label: "Cambiar hora o pista", onSelect: onMove },
              ]
            }
          />
        </Table.Cell>
      </Table.Row>
    </Table>
  );
}

describe("RowActions", () => {
  it("la principal y «⋯», con el sujeto en el nombre", () => {
    render(<Row />);
    const footer = document.querySelector('[data-slot="row-actions"]') as HTMLElement;
    const buttons = within(footer).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Cobrar a Pedro García",
      "Más acciones de Pedro García",
    ]);
    expect(screen.getByRole("button", { name: "Más acciones de Pedro García" })).toHaveAttribute("aria-haspopup", "menu");
  });

  it("«⋯» abre el menú con las demás; lo destructivo va al final, tras un separador", async () => {
    const onMove = vi.fn();
    render(<Row onMove={onMove} />);
    await userEvent.click(screen.getByRole("button", { name: "Más acciones de Pedro García" }));
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Cambiar hora o pista", "Cancelar reserva"]);
    expect(within(menu).getByRole("separator")).toBeInTheDocument();

    await userEvent.click(within(menu).getByRole("menuitem", { name: "Cambiar hora o pista" }));
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("como mucho 3 paradas del tabulador por fila: el enlace, la principal y «⋯»", async () => {
    const user = userEvent.setup();
    render(<Row />);
    const row = screen.getAllByRole("row")[1];
    const visited: Element[] = [];
    for (let i = 0; i < 3; i++) {
      await user.tab();
      visited.push(document.activeElement!);
    }
    expect(visited).toEqual([
      within(row).getByRole("link", { name: "Pedro García" }),
      within(row).getByRole("button", { name: "Cobrar a Pedro García" }),
      within(row).getByRole("button", { name: "Más acciones de Pedro García" }),
    ]);
    await user.tab();
    expect(row.contains(document.activeElement)).toBe(false);
  });

  it("en la tarjeta del móvil, sus botones pasan al pie: «⋯» a la derecha aunque no haya principal", () => {
    render(<Row />);
    const group = document.querySelector('[data-slot="row-actions-group"]') as HTMLElement;
    expect(group).toHaveClass("max-sm:contents");
    expect(screen.getByRole("button", { name: "Más acciones de Pedro García" })).toHaveClass("max-sm:ml-auto");
  });

  it("sin más acciones no hay «⋯»", () => {
    render(<Row items={[]} />);
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cobrar a Pedro García" })).toBeInTheDocument();
  });
});
