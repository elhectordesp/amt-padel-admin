/**
 * Marco de las páginas de reservas: la cabecera del panel va primero y fuera
 * del contenido, como en el resto de páginas. Con el enlace de volver encima,
 * en el móvil lo tapaba el botón del menú, y la cabecera se encogía al
 * compartir fila con otros botones.
 *
 * El enlace va a la portada de Ajustes de reservas: «Volver a Ajustes de
 * reservas» en las subpáginas de ajustes y, en las que se abren desde el menú
 * (calendario, listado, fijas), «Ajustes de reservas» con el icono de ajustes.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/admin/header", () => ({
  Header: ({ title }: { title: string }) => <header data-testid="header">{title}</header>,
}));
// Quien mira lee los ajustes salvo que el caso diga otra cosa
const access = vi.hoisted(() => ({ settings: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: null, can: (area: string) => (area === "settings" ? access.settings : true) }),
}));

import { ReservasPage } from "@/components/admin/reservas-page";

describe("ReservasPage", () => {
  beforeEach(() => {
    access.settings = true;
  });

  it("cabecera arriba y aparte; debajo, volver y el contenido", () => {
    render(
      <ReservasPage title="Calendario de reservas">
        <button type="button">Día</button>
      </ReservasPage>,
    );
    const header = screen.getByTestId("header");
    const back = screen.getByRole("link", { name: "Volver a Ajustes de reservas" });
    const day = screen.getByRole("button", { name: "Día" });
    const backLine = back.parentElement!;
    const content = backLine.parentElement!;

    expect(header).toHaveTextContent("Calendario de reservas");
    expect(back).toHaveAttribute("href", "/mi-club/reservas");
    // La cabecera va antes que el enlace y no dentro del contenido
    expect(header.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(content).not.toContainElement(header);
    // Ni comparte fila con los botones de la página
    expect(content).toContainElement(day);
    expect(header.parentElement).not.toBe(day.parentElement);
    // El enlace va solo en su línea (un bloque para él): lo de en línea que
    // venga detrás, como Día/Semana, no se le pega al lado
    expect(backLine.tagName).toBe("DIV");
    expect(backLine.children).toHaveLength(1);
    expect(backLine).not.toContainElement(day);
  });

  it("una página del menú ofrece el acceso a Ajustes de reservas, no un «Volver»", () => {
    render(
      <ReservasPage title="Calendario de reservas" settingsLink>
        <p>Contenido</p>
      </ReservasPage>,
    );
    const link = screen.getByRole("link", { name: "Ajustes de reservas" });
    expect(link).toHaveAttribute("href", "/mi-club/reservas");
    expect(screen.queryByRole("link", { name: /Volver/ })).not.toBeInTheDocument();
    expect(link.querySelector("svg")).toHaveClass("lucide-settings");
    expect(link.querySelector(".lucide-arrow-left")).toBeNull();
  });

  it("a quien no lee los ajustes (el entrenador) no se le ofrece el acceso", () => {
    access.settings = false;
    render(
      <ReservasPage title="Calendario de reservas" settingsLink>
        <p>Contenido</p>
      </ReservasPage>,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Contenido")).toBeInTheDocument();
  });

  it("el enlace de volver puede ir a otro sitio (el detalle vuelve al listado)", () => {
    render(
      <ReservasPage title="Reserva" back={{ href: "/mi-club/reservas/bookings", label: "Volver al listado" }} className="max-w-4xl">
        <p>Detalle</p>
      </ReservasPage>,
    );
    const back = screen.getByRole("link", { name: "Volver al listado" });
    expect(back).toHaveAttribute("href", "/mi-club/reservas/bookings");
    expect(back.parentElement!.parentElement).toHaveClass("max-w-4xl");
    // Con su propio destino, la flecha de volver
    expect(back.querySelector(".lucide-arrow-left")).not.toBeNull();
  });
});
