/**
 * Menú «⋯» (spec §4.8): se abre desde su botón, sus elementos son menuitem,
 * las flechas, Inicio y Fin lo recorren, Escape lo cierra y devuelve el foco, y
 * lo destructivo va al final tras un separador aunque llegue antes.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { Menu } from "@/components/ui/menu";
import { IconButton } from "@/components/ui/button";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function renderMenu(onSelect = vi.fn(), onCancel = vi.fn()) {
  render(
    <Menu
      trigger={<IconButton label="Más acciones de Sergio Mora" icon={MoreHorizontal} />}
      items={[
        { label: "Cancelar reserva", icon: Trash2, danger: true, onSelect: onCancel },
        { label: "Cambiar de hora", onSelect },
        { label: "Abrir ficha", href: "/mi-club/reservas/bookings/b1" },
        { label: "Exportar", disabled: true },
      ]}
    />,
  );
  return screen.getByRole("button", { name: "Más acciones de Sergio Mora" });
}

describe("Menu", () => {
  it("el botón anuncia que abre un menú, y al pulsarlo lo abre", async () => {
    const trigger = renderMenu();
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("lo destructivo va al final, tras un separador", async () => {
    await userEvent.click(renderMenu());
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Cambiar de hora", "Abrir ficha", "Exportar", "Cancelar reserva"]);
    const separator = within(menu).getByRole("separator");
    expect(separator.compareDocumentPosition(items[3]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(items[3]).toHaveClass("text-danger");
  });

  it("elegir un elemento lo ejecuta y cierra el menú", async () => {
    const onSelect = vi.fn();
    await userEvent.click(renderMenu(onSelect));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Cambiar de hora" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("con href es un enlace dentro del menú", async () => {
    await userEvent.click(renderMenu());
    const link = await screen.findByRole("menuitem", { name: "Abrir ficha" });
    expect(link.tagName).toBe("A");
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings/b1");
  });

  it("un elemento apagado no se puede elegir", async () => {
    await userEvent.click(renderMenu());
    expect(await screen.findByRole("menuitem", { name: "Exportar" })).toHaveAttribute("aria-disabled", "true");
  });

  it("con el teclado: Intro lo abre, las flechas, Inicio y Fin lo recorren y Escape devuelve el foco", async () => {
    const user = userEvent.setup();
    const trigger = renderMenu();
    trigger.focus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));

    await user.keyboard("{End}");
    expect(items[3]).toHaveFocus();
    await user.keyboard("{Home}");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("dentro del tema A, el menú se monta en su contenedor", async () => {
    render(
      <div data-ui="a" data-testid="tema-a">
        <Menu
          trigger={<IconButton label="Más" icon={MoreHorizontal} />}
          items={[{ label: "Editar", onSelect: vi.fn() }]}
        />
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Más" }));
    expect(screen.getByTestId("tema-a").contains(await screen.findByRole("menu"))).toBe(true);
  });
});
