/**
 * Tarjeta (spec §4.11): cabecera opcional con título h3 y acciones, contenido,
 * pie opcional y relleno md (16/20) o lg.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "@/components/ui/card";

describe("Card", () => {
  it("pinta el contenido sin cabecera ni pie si no se le piden", () => {
    const { container } = render(<Card>Iniciación · martes 18:00</Card>);
    expect(screen.getByText("Iniciación · martes 18:00")).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("rounded-lg", "border", "bg-card", "p-4", "xl:p-5");
  });

  it("con título, es un h3, y las acciones van a su lado", () => {
    render(
      <Card title="Próximas clases" actions={<button>Ver todas</button>}>
        Contenido
      </Card>,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Próximas clases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver todas" })).toBeInTheDocument();
  });

  it("con pie, lo pinta al final", () => {
    render(<Card footer={<p>Actualizado hace 1 min</p>}>Contenido</Card>);
    const footer = screen.getByText("Actualizado hace 1 min");
    expect(screen.getByText("Contenido").compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("padding lg da más relleno", () => {
    const { container } = render(<Card padding="lg">Contenido</Card>);
    expect(container.firstElementChild).toHaveClass("p-5", "xl:p-6");
  });
});
