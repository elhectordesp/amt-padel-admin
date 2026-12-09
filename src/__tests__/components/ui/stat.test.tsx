/**
 * KPI (spec §4.11): la cifra siempre con su etiqueta y, si la hay, la pista del
 * alcance. Con href la tarjeta entera es un enlace con nombre; loading pinta un
 * esqueleto; tone="primary" destaca el total.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Stat } from "@/components/ui/stat";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("Stat", () => {
  it("enseña la etiqueta, la cifra y la pista", () => {
    render(<Stat label="Reservas sin cobrar" value="55" hint="De cualquier día" />);
    expect(screen.getByText("Reservas sin cobrar")).toBeInTheDocument();
    expect(screen.getByText("55")).toHaveClass("text-2xl", "font-bold", "tabular-nums");
    expect(screen.getByText("De cualquier día")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("con href, la tarjeta entera es un enlace cuyo nombre dice qué cuenta y cuánto", () => {
    render(
      <Stat
        label="Sin cobrar de días ya jugados"
        value="3"
        hint="Hasta ayer"
        href="/mi-club/reservas/bookings?sinpagar=1&vista=historial"
      />,
    );
    const link = screen.getByRole("link", { name: /Sin cobrar de días ya jugados.*3.*Hasta ayer/ });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings?sinpagar=1&vista=historial");
  });

  it("cargando, pinta un esqueleto en vez de la cifra", () => {
    render(<Stat label="Ocupación de hoy" value="64 %" loading />);
    expect(screen.queryByText("64 %")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    expect(screen.getByText("Ocupación de hoy").parentElement).toHaveAttribute("aria-busy", "true");
  });

  it("tone=primary lleva el fondo y el borde de la selección", () => {
    render(<Stat label="Total del día" value="357,00 €" tone="primary" />);
    expect(screen.getByText("Total del día").parentElement).toHaveClass("bg-primary-soft", "border-primary");
  });
});
