/**
 * Bloque de reserva y hueco libre (spec §4.22): el nombre accesible con pista,
 * franja, titular y cobro; la tabla de colores (la reserva cobrada en
 * `success`, sin cobrar en `warning`; clase, torneo y bloqueo); los chips
 * («Cobrada», «20,00 €», «Bono», «Fija»); nunca «0 jug.»; el foco por fuera;
 * los estados pasado, cancelado y abierto; y el hueco libre con su nombre.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BookingBlock, FreeSlot, bookingPlayersText } from "@/components/ui/booking-block";

const BASE = { court: "Pista 1", start: "08:00", end: "09:30", title: "Carlos Fernández Ruiz" };

describe("BookingBlock · nombre accesible", () => {
  it.each([
    [{ state: "unpaid", amountCents: 2000 } as const, "Pista 1, 08:00 a 09:30, Carlos Fernández Ruiz, sin cobrar, 20,00 €"],
    [{ state: "paid" } as const, "Pista 1, 08:00 a 09:30, Carlos Fernández Ruiz, cobrada"],
    [{ state: "voucher" } as const, "Pista 1, 08:00 a 09:30, Carlos Fernández Ruiz, con bono"],
    [
      { state: "partial", pendingCents: 1000 } as const,
      "Pista 1, 08:00 a 09:30, Carlos Fernández Ruiz, cobrada en parte, 10,00 € por cobrar",
    ],
    [{ state: "partial" } as const, "Pista 1, 08:00 a 09:30, Carlos Fernández Ruiz, con partes por cobrar"],
  ])("%o", (payment, name) => {
    render(<BookingBlock {...BASE} payment={payment} />);
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });

  it("fija y cancelada lo dicen; una clase, su texto", () => {
    const { rerender } = render(<BookingBlock {...BASE} payment={{ state: "paid" }} fixed cancelled />);
    expect(screen.getByRole("button")).toHaveAccessibleName("Pista 1, 08:00 a 09:30, Carlos Fernández Ruiz, cobrada, fija, cancelada");
    rerender(<BookingBlock court="Pista 2" start="10:00" end="11:00" kind="class" title="Clase · Iniciación adultos" />);
    expect(screen.getByRole("button")).toHaveAccessibleName("Pista 2, 10:00 a 11:00, Clase · Iniciación adultos");
  });
});

describe("BookingBlock · colores y textos (tabla de §4.22)", () => {
  it("cobrada: barra success, fondo de reserva, hora en tinta y chip «Cobrada» en success", () => {
    render(<BookingBlock {...BASE} payment={{ state: "paid" }} />);
    const block = screen.getByRole("button");
    expect(block).toHaveClass("border-l-4", "border-l-success", "bg-booking");
    expect(within(block).getByText("08:00–09:30")).toHaveClass("text-primary-strong", "text-xs", "font-semibold");
    expect(within(block).getByText("Cobrada").closest("[data-slot=status-chip]")).toHaveAttribute("data-tone", "success");
    expect(within(block).getByText("Carlos Fernández Ruiz")).toHaveClass("text-sm", "font-semibold", "truncate");
  });

  it("sin cobrar: barra warning, fondo pendiente, hora en warning y el importe en el chip", () => {
    render(<BookingBlock {...BASE} payment={{ state: "unpaid", amountCents: 2000 }} />);
    const block = screen.getByRole("button");
    expect(block).toHaveClass("border-l-warning", "bg-booking-pending");
    expect(within(block).getByText("08:00–09:30")).toHaveClass("text-warning");
    expect(within(block).getByText("20,00 €").closest("[data-slot=status-chip]")).toHaveAttribute("data-tone", "warning");
  });

  it("cobrada en parte va como sin cobrar, con lo que falta; con bono, como cobrada", () => {
    const { rerender } = render(<BookingBlock {...BASE} payment={{ state: "partial", pendingCents: 1000 }} />);
    expect(screen.getByRole("button")).toHaveClass("border-l-warning");
    expect(screen.getByText("10,00 €")).toBeInTheDocument();
    // Sin saber cuánto falta (el listado no lo trae), «Por cobrar» y no un importe que no consta
    rerender(<BookingBlock {...BASE} payment={{ state: "partial" }} />);
    expect(screen.getByRole("button")).toHaveClass("border-l-warning");
    expect(screen.getByText("Por cobrar").closest("[data-slot=status-chip]")).toHaveAttribute("data-tone", "warning");
    rerender(<BookingBlock {...BASE} payment={{ state: "voucher" }} />);
    expect(screen.getByRole("button")).toHaveClass("border-l-success");
    expect(screen.getByText("Bono").closest("[data-slot=status-chip]")).toHaveAttribute("data-tone", "success");
  });

  it.each([
    ["class", ["bg-info-soft", "border-l-info"]],
    ["event", ["bg-event-soft", "border-l-event"]],
  ] as const)("%s: su fondo y su barra, sin chip de cobro", (kind, classes) => {
    render(<BookingBlock court="Pista 2" start="10:00" end="11:00" kind={kind} title="Rueda · Americana del sábado" />);
    expect(screen.getByRole("button")).toHaveClass(...classes);
    expect(document.querySelector("[data-slot=status-chip]")).toBeNull();
  });

  it("bloqueo: gris con rayas y sin barra de color", () => {
    render(<BookingBlock court="Pista 3" start="08:00" end="10:00" kind="blocked" title="Bloqueada · Mantenimiento" />);
    const block = screen.getByRole("button");
    expect(block).toHaveClass("bg-muted");
    expect(block.className).toMatch(/repeating-linear-gradient/);
    expect(block.className).not.toMatch(/border-l-(success|warning|info|event)/);
  });

  it("«Fija» con su icono y su texto", () => {
    render(<BookingBlock {...BASE} payment={{ state: "paid" }} fixed />);
    const chip = screen.getByText("Fija").closest("[data-slot=status-chip]");
    expect(chip).toHaveAttribute("data-tone", "neutral");
    expect(chip?.querySelector("svg")).not.toBeNull();
  });

  it("el foco va por fuera, para no pisar la barra; el contenido, arriba", () => {
    render(<BookingBlock {...BASE} payment={{ state: "paid" }} />);
    expect(screen.getByRole("button")).toHaveAttribute("data-focus", "raise");
    expect(screen.getByRole("button")).toHaveClass("flex", "flex-col", "justify-start");
  });

  it("pasada: fondo blanco y borde, con el texto y el chip iguales; cancelada, tachada; abierta, borde primary", () => {
    const { rerender } = render(<BookingBlock {...BASE} payment={{ state: "unpaid", amountCents: 2000 }} past />);
    // La barra del cobro se queda: una pasada sin cobrar se sigue viendo
    expect(screen.getByRole("button")).toHaveClass("bg-surface", "border-border", "border-l-warning");
    expect(screen.getByText("20,00 €")).toBeInTheDocument();
    rerender(<BookingBlock {...BASE} payment={{ state: "paid" }} cancelled />);
    expect(screen.getByRole("button")).toHaveClass("line-through");
    rerender(<BookingBlock {...BASE} payment={{ state: "paid" }} selected />);
    expect(screen.getByRole("button")).toHaveClass("inset-ring-2", "inset-ring-primary");
  });
});

describe("BookingBlock · línea secundaria y jugadores", () => {
  it("nunca «0 jug.»: sin jugadores no se dice nada", () => {
    expect(bookingPlayersText({ count: 0 })).toBeNull();
    expect(bookingPlayersText({ count: 1 })).toBe("1 jugador");
    expect(bookingPlayersText({ count: 4 })).toBe("4 jugadores");
    expect(bookingPlayersText({ count: 2, open: true, capacity: 4 })).toBe("Abierta · 2/4");
    expect(bookingPlayersText(undefined)).toBeNull();
  });

  it("«Por teléfono» sin jugadores, «App · 4 jugadores»; solo si se pide (cabe)", () => {
    const { rerender } = render(
      <BookingBlock {...BASE} payment={{ state: "paid" }} origin="Por teléfono" players={{ count: 0 }} showDetail />,
    );
    expect(screen.getByText("Por teléfono")).toBeInTheDocument();
    expect(screen.queryByText(/jug/)).not.toBeInTheDocument();
    rerender(<BookingBlock {...BASE} payment={{ state: "paid" }} origin="App" players={{ count: 4 }} showDetail />);
    expect(screen.getByText("App · 4 jugadores")).toBeInTheDocument();
    rerender(<BookingBlock {...BASE} payment={{ state: "paid" }} origin="App" players={{ count: 4 }} />);
    expect(screen.queryByText("App · 4 jugadores")).not.toBeInTheDocument();
  });
});

describe("FreeSlot", () => {
  it("se llama «Pista 2, jueves 3 de diciembre, 10:30, libre» y crea al pulsarlo", async () => {
    const onClick = vi.fn();
    render(<FreeSlot court="Pista 2" dayLabel="jueves 3 de diciembre" time="10:30" onClick={onClick} />);
    const slot = screen.getByRole("button", { name: "Pista 2, jueves 3 de diciembre, 10:30, libre" });
    expect(slot).toHaveClass("h-(--slot-h)");
    await userEvent.click(slot);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("con ratón, «+ Reservar» solo al pasar o enfocar; con el dedo, un «+» siempre", () => {
    render(<FreeSlot court="Pista 2" dayLabel="jueves 3 de diciembre" time="10:30" />);
    expect(screen.getByText("+ Reservar")).toHaveClass("pointer-fine:inline", "opacity-0", "group-hover/slot:opacity-100");
    expect(screen.getByText("+")).toHaveClass("pointer-fine:hidden", "text-control");
  });
});
