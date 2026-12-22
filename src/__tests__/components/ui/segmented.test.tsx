/**
 * Filtro segmentado (spec §4.6): botones con `aria-pressed` en un grupo con
 * nombre, el contador dentro del nombre, pulsar el activo no lo quita, y por
 * debajo de 640 px o con más de 5 opciones es un desplegable con la misma
 * etiqueta.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Segmented, type SegmentedItem } from "@/components/ui/segmented";

type View = "hoy" | "proximas" | "historico" | "todas";
const ITEMS: SegmentedItem<View>[] = [
  { value: "hoy", label: "Hoy" },
  { value: "proximas", label: "Próximas" },
  { value: "historico", label: "Histórico", count: 11 },
  { value: "todas", label: "Todas" },
];

function Harness({ items = ITEMS, onValueChange }: { items?: SegmentedItem<View>[]; onValueChange?: (v: View) => void }) {
  const [value, setValue] = useState<View>("hoy");
  return (
    <Segmented
      label="Filtrar reservas"
      value={value}
      onValueChange={(v) => {
        onValueChange?.(v);
        setValue(v);
      }}
      items={items}
    />
  );
}

/** El ancho de la pantalla para `useMediaQuery` (jsdom no trae matchMedia). */
function stubWidth(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return {
      matches: max ? width <= Number(max[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Segmented", () => {
  it("es un grupo con nombre de botones con aria-pressed; el contador va en el nombre", () => {
    stubWidth(1280);
    render(<Harness />);
    expect(screen.getByRole("group", { name: "Filtrar reservas" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hoy" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Próximas" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Histórico 11" })).toBeInTheDocument();
  });

  it("pulsar otro lo activa; pulsar el activo no lo quita", async () => {
    stubWidth(1280);
    const onValueChange = vi.fn();
    render(<Harness onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Próximas" }));
    expect(onValueChange).toHaveBeenLastCalledWith("proximas");
    expect(screen.getByRole("button", { name: "Próximas" })).toHaveAttribute("aria-pressed", "true");
    onValueChange.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Próximas" }));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Próximas" })).toHaveAttribute("aria-pressed", "true");
  });

  it("los segmentos alcanzan los 44 px con el dedo por su ::after", () => {
    stubWidth(1280);
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Hoy" })).toHaveAttribute("data-touch", "expand");
  });

  it("por debajo de 640 px es un desplegable con la misma etiqueta", async () => {
    stubWidth(390);
    const onValueChange = vi.fn();
    render(<Harness onValueChange={onValueChange} />);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    const select = screen.getByRole("combobox", { name: "Filtrar reservas" });
    expect(select).toHaveValue("hoy");
    expect(screen.getByRole("option", { name: "Histórico (11)" })).toBeInTheDocument();
    await userEvent.selectOptions(select, "todas");
    expect(onValueChange).toHaveBeenLastCalledWith("todas");
  });

  it("con más de 5 opciones también es un desplegable", () => {
    stubWidth(1280);
    const many = [1, 2, 3, 4, 5, 6].map((n) => ({ value: `d${n}`, label: `Opción ${n}` }));
    render(<Segmented label="Filtrar" value="d1" onValueChange={() => {}} items={many} />);
    expect(screen.getByRole("combobox", { name: "Filtrar" })).toBeInTheDocument();
  });
});
