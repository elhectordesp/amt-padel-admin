/**
 * La sección de R2b del catálogo (E1): enseña cada pieza y el pie de acciones
 * aparece al cambiar la nota, con su aviso al salir.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { UiCatalogR2b } from "../../../app/(a)/catalogo-ui/ui-catalog-r2b";

beforeEach(() => {
  window.history.replaceState(null, "", "/catalogo-ui");
});

/**
 * Pulsa el enlace y dice si el aviso lo paró. El oyente de después (captura en
 * `document`, tras el del aviso) impide que jsdom intente navegar de verdad.
 */
function clickAndReport(el: Element) {
  let stopped = false;
  const spy = (e: Event) => {
    stopped = e.defaultPrevented;
    e.preventDefault();
  };
  document.addEventListener("click", spy, true);
  fireEvent.click(el);
  document.removeEventListener("click", spy, true);
  return stopped;
}

describe("catálogo · R2b", () => {
  it("enseña las piezas: interruptores, pestañas, campos y etiquetas de persona", () => {
    render(<UiCatalogR2b />);
    expect(screen.getAllByRole("switch").length).toBeGreaterThanOrEqual(5);
    expect(screen.getByRole("switch", { name: "Cuentas del club" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("tab", { name: "Sin cobrar · 3" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Inscripciones · 12" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Teléfono (opcional)" })).toHaveAttribute("type", "tel");
    expect(screen.getByText("En texto: Rodri (de baja) · en un selector: Rodri (de baja)")).toBeInTheDocument();
  });

  it("el pie de acciones solo sale con cambios y se va al guardar", async () => {
    render(<UiCatalogR2b />);
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Nota del cliente" }), " Y bola nueva.");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 cambio sin guardar");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
  });

  it("con cambios, el enlace de salida pregunta", async () => {
    render(<UiCatalogR2b />);
    const link = screen.getByRole("link", { name: "Ir al calendario de reservas" });
    // Sin cambios, el enlace sigue (el clic no se para)
    expect(clickAndReport(link)).toBe(false);
    await userEvent.type(screen.getByRole("textbox", { name: "Nota del cliente" }), "x");
    expect(clickAndReport(link)).toBe(true);
    expect(screen.getByText("Tienes cambios sin guardar. ¿Salir?")).toBeInTheDocument();
    expect(screen.getByText("La nota de ejemplo no se ha guardado.")).toBeInTheDocument();
  });
});
