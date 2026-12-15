/**
 * Pestañas de contenido (spec §4.6): roles y `aria-selected`, el contador dentro
 * del nombre, las flechas mueven y activan, una sola parada del tabulador, y la
 * fila que se desplaza lleva la activa a la vista y difumina el lado que oculta.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tabs, type TabItem } from "@/components/ui/tabs";

type View = "dia" | "deudas" | "cierre";

const ITEMS: readonly TabItem<View>[] = [
  { value: "dia", label: "Caja del día" },
  { value: "deudas", label: "Sin cobrar", count: 3 },
  { value: "cierre", label: "Cierre" },
];

function Harness({
  items = ITEMS,
  initial = "dia",
  onValueChange,
  keepMounted,
}: {
  items?: readonly TabItem<View>[];
  initial?: View;
  onValueChange?: (value: View) => void;
  keepMounted?: boolean;
}) {
  const [value, setValue] = useState<View>(initial);
  return (
    <>
      <button type="button">Antes</button>
      <Tabs
        label="Caja"
        value={value}
        onValueChange={(next) => {
          onValueChange?.(next);
          setValue(next);
        }}
        items={items}
      >
        <Tabs.Panel value="dia" keepMounted={keepMounted}>
          Movimientos del día
        </Tabs.Panel>
        <Tabs.Panel value="deudas" keepMounted={keepMounted}>
          Deudas pendientes
        </Tabs.Panel>
        <Tabs.Panel value="cierre" keepMounted={keepMounted}>
          Cierre de caja
        </Tabs.Panel>
      </Tabs>
      <button type="button">Después</button>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Tabs", () => {
  it("roles: tablist con nombre, una pestaña por elemento y la elegida con aria-selected", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Caja" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Caja del día" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Cierre" })).toHaveAttribute("aria-selected", "false");
  });

  it("el contador sale como «Sin cobrar · 3» y forma parte del nombre", () => {
    render(<Harness />);
    expect(screen.getByRole("tab", { name: "Sin cobrar · 3" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Sin cobrar" })).not.toBeInTheDocument();
  });

  it("un contador a 0 también se escribe", () => {
    render(<Harness items={[{ value: "dia", label: "Caja del día" }, { value: "deudas", label: "Sin cobrar", count: 0 }]} />);
    expect(screen.getByRole("tab", { name: "Sin cobrar · 0" })).toBeInTheDocument();
  });

  it("solo se pinta el panel de la pestaña activa, con su tabpanel", () => {
    render(<Harness />);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Movimientos del día");
    expect(screen.queryByText("Deudas pendientes")).not.toBeInTheDocument();
  });

  it("pulsar una pestaña avisa y cambia el panel", async () => {
    const onValueChange = vi.fn();
    render(<Harness onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("tab", { name: "Sin cobrar · 3" }));
    expect(onValueChange).toHaveBeenCalledWith("deudas");
    expect(screen.getByRole("tab", { name: "Sin cobrar · 3" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Deudas pendientes");
  });

  it("con keepMounted, los demás paneles siguen en la página, ocultos", () => {
    const { container } = render(<Harness keepMounted />);
    expect(container.textContent).toContain("Deudas pendientes");
    expect(screen.getByText("Deudas pendientes")).not.toBeVisible();
    expect(screen.getByText("Movimientos del día")).toBeVisible();
  });

  it("las flechas mueven la pestaña y la activan; Inicio y Fin van a los extremos", async () => {
    const onValueChange = vi.fn();
    render(<Harness onValueChange={onValueChange} />);
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "Caja del día" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Sin cobrar · 3" })).toHaveFocus();
    expect(onValueChange).toHaveBeenLastCalledWith("deudas");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Deudas pendientes");
    await userEvent.keyboard("{End}");
    expect(onValueChange).toHaveBeenLastCalledWith("cierre");
    await userEvent.keyboard("{Home}");
    expect(onValueChange).toHaveBeenLastCalledWith("dia");
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Cierre" })).toHaveFocus();
    expect(onValueChange).toHaveBeenLastCalledWith("cierre");
  });

  it("la lista es una sola parada del tabulador: Tab sale de ella", async () => {
    render(<Harness />);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Antes" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "Caja del día" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "Caja del día" })).not.toHaveFocus();
  });

  it("una pestaña desactivada no se elige, ni con el clic ni con las flechas", async () => {
    const onValueChange = vi.fn();
    render(
      <Harness
        onValueChange={onValueChange}
        items={[
          { value: "dia", label: "Caja del día" },
          { value: "deudas", label: "Sin cobrar", disabled: true },
          { value: "cierre", label: "Cierre" },
        ]}
      />,
    );
    const disabled = screen.getByRole("tab", { name: "Sin cobrar" });
    expect(disabled).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(disabled);
    expect(onValueChange).not.toHaveBeenCalled();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(onValueChange).not.toHaveBeenCalledWith("deudas");
    expect(screen.getByRole("tab", { name: "Sin cobrar" })).toHaveAttribute("aria-selected", "false");
  });

  it("la activa lleva el subrayado en primary y la fila se desplaza en horizontal", () => {
    render(<Harness />);
    const active = screen.getByRole("tab", { name: "Caja del día" });
    expect(active).toHaveAttribute("data-active");
    expect(active.className).toContain("data-active:border-primary");
    expect(screen.getByRole("tablist").parentElement!.className).toContain("overflow-x-auto");
  });
});

describe("Tabs · fila que se desplaza", () => {
  function stubMetrics({ clientWidth, scrollWidth, tabLeft, tabWidth }: { clientWidth: number; scrollWidth: number; tabLeft: number; tabWidth: number }) {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(tabLeft);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(tabWidth);
  }

  it("si la activa queda fuera por la derecha, la fila se desplaza hasta verla", () => {
    stubMetrics({ clientWidth: 300, scrollWidth: 600, tabLeft: 450, tabWidth: 100 });
    render(<Harness initial="cierre" />);
    // right (550) − ancho visible (300) + el difuminado (20)
    expect(screen.getByRole("tablist").parentElement!.scrollLeft).toBe(270);
  });

  it("si la activa ya se ve, no la mueve", () => {
    stubMetrics({ clientWidth: 300, scrollWidth: 600, tabLeft: 40, tabWidth: 100 });
    render(<Harness initial="dia" />);
    expect(screen.getByRole("tablist").parentElement!.scrollLeft).toBe(0);
  });

  it("al cambiar de pestaña desde fuera (value), la nueva activa se lleva a la vista", () => {
    stubMetrics({ clientWidth: 300, scrollWidth: 600, tabLeft: 450, tabWidth: 100 });
    // Solo «Cierre» queda en el extremo derecho
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return this.textContent === "Cierre" ? 450 : 0;
    });
    function Controlled({ value }: { value: View }) {
      return <Tabs label="Caja" value={value} onValueChange={() => {}} items={ITEMS} />;
    }
    const { rerender } = render(<Controlled value="dia" />);
    const box = screen.getByRole("tablist").parentElement!;
    expect(box.scrollLeft).toBe(0);
    rerender(<Controlled value="cierre" />);
    expect(box.scrollLeft).toBe(270);
  });

  it("difumina el borde del lado que oculta pestañas, y solo ese", () => {
    stubMetrics({ clientWidth: 300, scrollWidth: 600, tabLeft: 40, tabWidth: 100 });
    render(<Harness />);
    const box = screen.getByRole("tablist").parentElement!;
    // Al principio, queda contenido por la derecha
    expect(box).not.toHaveAttribute("data-fade-start");
    expect(box).toHaveAttribute("data-fade-end");
    box.scrollLeft = 150;
    fireEvent.scroll(box);
    expect(box).toHaveAttribute("data-fade-start");
    expect(box).toHaveAttribute("data-fade-end");
    box.scrollLeft = 300;
    fireEvent.scroll(box);
    expect(box).toHaveAttribute("data-fade-start");
    expect(box).not.toHaveAttribute("data-fade-end");
  });

  it("si todo cabe, no difumina nada", () => {
    stubMetrics({ clientWidth: 600, scrollWidth: 600, tabLeft: 0, tabWidth: 100 });
    render(<Harness />);
    const box = screen.getByRole("tablist").parentElement!;
    fireEvent.scroll(box);
    expect(box).not.toHaveAttribute("data-fade-start");
    expect(box).not.toHaveAttribute("data-fade-end");
  });
});
