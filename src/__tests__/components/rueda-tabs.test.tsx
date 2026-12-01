/**
 * Las pestañas de la ficha de la rueda: se eligen con un clic y, en una pantalla
 * estrecha, dicen que hay más a la derecha mientras alguna quede fuera de la vista.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RuedaTabs } from "../../../components/admin/rueda/rueda-tabs";

const TABS = [
  { key: "inscritos", label: "Inscritos (6 jugadores)" },
  { key: "pistas", label: "Pistas" },
  { key: "rondas", label: "Rondas" },
  { key: "clasificacion", label: "Clasificación" },
  { key: "ajustes", label: "Ajustes" },
];

/** jsdom no calcula medidas: se le dan al desplazable. */
function measure(el: HTMLElement, { scrollWidth, clientWidth, scrollLeft = 0 }: { scrollWidth: number; clientWidth: number; scrollLeft?: number }) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
  Object.defineProperty(el, "scrollLeft", { configurable: true, value: scrollLeft });
}
const scroller = () => screen.getByRole("tablist").parentElement as HTMLElement;
const more = () => screen.queryByTestId("rueda-tabs-more");

describe("RuedaTabs", () => {
  it("una pestaña por sección, con la elegida marcada, y un clic elige otra", () => {
    const onSelect = vi.fn();
    render(<RuedaTabs tabs={TABS} active="rondas" onSelect={onSelect} />);

    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(TABS.map((t) => t.label));
    expect(screen.getByRole("tab", { name: "Rondas" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Pistas" })).toHaveAttribute("aria-selected", "false");
    fireEvent.click(screen.getByRole("tab", { name: "Ajustes" }));
    expect(onSelect).toHaveBeenCalledWith("ajustes");
  });

  it("si caben todas, no sale la flecha de «hay más»", () => {
    render(<RuedaTabs tabs={TABS} active="rondas" onSelect={vi.fn()} />);
    measure(scroller(), { scrollWidth: 600, clientWidth: 600 });
    fireEvent.scroll(scroller());
    expect(more()).toBeNull();
  });

  it("si alguna queda fuera por la derecha, sale la flecha; al llegar al final, se va; al volver, vuelve", () => {
    render(<RuedaTabs tabs={TABS} active="rondas" onSelect={vi.fn()} />);

    measure(scroller(), { scrollWidth: 700, clientWidth: 400, scrollLeft: 0 });
    fireEvent.scroll(scroller());
    expect(more()).toBeInTheDocument();

    measure(scroller(), { scrollWidth: 700, clientWidth: 400, scrollLeft: 300 });
    fireEvent.scroll(scroller());
    expect(more()).toBeNull();

    measure(scroller(), { scrollWidth: 700, clientWidth: 400, scrollLeft: 120 });
    fireEvent.scroll(scroller());
    expect(more()).toBeInTheDocument();
  });

  it("al cambiar el tamaño de la pantalla se vuelve a medir", () => {
    render(<RuedaTabs tabs={TABS} active="rondas" onSelect={vi.fn()} />);
    expect(more()).toBeNull();

    measure(scroller(), { scrollWidth: 700, clientWidth: 400 });
    fireEvent(window, new Event("resize"));
    expect(more()).toBeInTheDocument();

    measure(scroller(), { scrollWidth: 700, clientWidth: 800 });
    fireEvent(window, new Event("resize"));
    expect(more()).toBeNull();
  });

  it("la flecha no tapa las pestañas ni las lee un lector de pantalla", () => {
    render(<RuedaTabs tabs={TABS} active="rondas" onSelect={vi.fn()} />);
    measure(scroller(), { scrollWidth: 700, clientWidth: 400 });
    fireEvent.scroll(scroller());

    expect(more()).toHaveAttribute("aria-hidden", "true");
    expect(more()).toHaveClass("pointer-events-none");
  });
});
