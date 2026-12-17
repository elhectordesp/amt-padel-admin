/**
 * El historial del cliente en su ficha (R2b E8): sus reservas (las últimas 20 que
 * trae el back) y sus torneos, en dos pestañas con su cuenta. Cada fila lleva a la
 * reserva o al torneo; la hora sale en la zona del club; solo «Cobrada» es verde.
 * La ficha vieja no tenía test de esta parte (eran dos tablas sueltas): son casos
 * nuevos.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { CustomerHistory } from "@/components/admin/clientes-a/customer-history";
import { categoryLabel } from "@/lib/category-gender";
import { formatAmountCents, formatDateTimeShort } from "@/lib/format";
import type { ClubCustomerBooking, ClubCustomerDetail } from "@/lib/services/club-customers";

const ZONE = "Europe/Madrid";

const booking = (patch: Partial<ClubCustomerBooking> = {}): ClubCustomerBooking => ({
  id: "b1", shortCode: "AB12", startsAt: "2026-12-15T23:30:00.000Z", endsAt: "2026-12-16T01:00:00.000Z",
  status: "CONFIRMED", priceCents: 2400, paidAt: null, paymentMethod: null, court: { id: "p1", name: "Pista 1" },
  ...patch,
});

const registration = (patch: Partial<ClubCustomerDetail["registrations"][number]> = {}): ClubCustomerDetail["registrations"][number] => ({
  id: "r1", status: "CONFIRMED",
  tournament: { id: "t1", name: "Torneo de Navidad", startDate: "2026-12-20", status: "OPEN" },
  category: { id: "k1", gender: "MALE", level: "THIRD" },
  ...patch,
});

function renderHistory(patch: Partial<Pick<ClubCustomerDetail, "bookings" | "registrations" | "hasAccount">> = {}) {
  return render(
    <CustomerHistory customer={{ bookings: [], registrations: [], hasAccount: true, ...patch }} timeZone={ZONE} />,
  );
}

describe("Historial del cliente", () => {
  it("dos pestañas, «Reservas» y «Torneos», cada una con cuántos hay", () => {
    renderHistory({ bookings: [booking(), booking({ id: "b2" })], registrations: [registration()] });
    const tabs = screen.getByRole("tablist", { name: "Historial del cliente" });
    expect(within(tabs).getByRole("tab", { name: /Reservas/ })).toHaveTextContent("2");
    expect(within(tabs).getByRole("tab", { name: /Torneos/ })).toHaveTextContent("1");
    expect(within(tabs).getByRole("tab", { name: /Reservas/ })).toHaveAttribute("aria-selected", "true");
  });

  it("reservas: cada una lleva a su reserva, con la pista, la hora en la zona del club, el importe y su estado", () => {
    renderHistory({ bookings: [booking()] });
    const table = screen.getByRole("table", { name: "Reservas del cliente" });
    // 23:30 UTC es ya el día siguiente en Madrid: la zona es la del club, no la del navegador
    const label = `Pista 1 · ${formatDateTimeShort("2026-12-15T23:30:00.000Z", ZONE)}`;
    const link = within(table).getByRole("link", { name: label });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings/b1");
    expect(within(table).getByText(formatAmountCents(2400))).toBeInTheDocument();
    expect(within(table).getByText("Confirmada")).toBeInTheDocument();
    expect(within(table).queryByText("Cobrada")).not.toBeInTheDocument();
  });

  it("una reserva cobrada lleva además su chip «Cobrada», y es la única en verde", () => {
    renderHistory({ bookings: [booking({ paidAt: "2026-12-16T10:00:00.000Z", status: "COMPLETED" })] });
    const table = screen.getByRole("table", { name: "Reservas del cliente" });
    const paid = within(table).getByText("Cobrada");
    expect(paid.closest('[data-slot="status-chip"]')).toHaveAttribute("data-tone", "success");
    expect(within(table).getByText("Completada").closest('[data-slot="status-chip"]')).toHaveAttribute("data-tone", "neutral");
  });

  it.each([
    ["PENDING_INVITES", "Esperando invitaciones"],
    ["IN_PROGRESS", "En curso"],
    ["CANCELLED", "Cancelada"],
    ["WITHOUT_RESULT", "Sin resultado"],
  ])("el estado %s se lee «%s»", (status, text) => {
    renderHistory({ bookings: [booking({ status })] });
    expect(within(screen.getByRole("table", { name: "Reservas del cliente" })).getByText(text)).toBeInTheDocument();
  });

  it("un estado que no conoce se enseña tal cual, sin esconderlo", () => {
    renderHistory({ bookings: [booking({ status: "ALGO_NUEVO" })] });
    expect(screen.getByText("ALGO_NUEVO")).toBeInTheDocument();
  });

  it("una reserva sin pista (se borró) dice «Pista» a secas", () => {
    renderHistory({ bookings: [booking({ court: null })] });
    expect(screen.getByRole("link", { name: /^Pista · / })).toBeInTheDocument();
  });

  it("con 20 reservas avisa de que son las últimas 20; con menos, no", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => booking({ id: `b${i}` }));
    const { unmount } = renderHistory({ bookings: twenty });
    expect(screen.getByText("Se enseñan las 20 últimas reservas.")).toBeInTheDocument();
    unmount();
    renderHistory({ bookings: twenty.slice(0, 19) });
    expect(screen.queryByText(/Se enseñan las 20/)).not.toBeInTheDocument();
  });

  it("sin reservas, lo dice", () => {
    renderHistory();
    expect(screen.getByText("Todavía no tiene reservas en tu club")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("torneos: al abrir la pestaña, cada inscripción lleva a su torneo, con su categoría y su estado", async () => {
    renderHistory({ registrations: [registration(), registration({ id: "r2", status: "WAITLIST", tournament: { id: "t2", name: "Liga de invierno", startDate: "2027-01-10", status: "OPEN" } })] });
    expect(screen.queryByRole("table", { name: "Torneos del cliente" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /Torneos/ }));
    const table = await screen.findByRole("table", { name: "Torneos del cliente" });
    expect(within(table).getByRole("link", { name: "Torneo de Navidad" })).toHaveAttribute("href", "/torneos/t1");
    expect(within(table).getByRole("link", { name: "Liga de invierno" })).toHaveAttribute("href", "/torneos/t2");
    expect(within(table).getAllByText(categoryLabel({ gender: "MALE", level: "THIRD" }))).toHaveLength(2);
    expect(within(table).getByText("Confirmada")).toBeInTheDocument();
    expect(within(table).getByText("En lista de espera")).toBeInTheDocument();
  });

  it("sin torneos: con cuenta, «todavía no se ha inscrito»; sin cuenta, que no puede desde la app", async () => {
    const { unmount } = renderHistory({ hasAccount: true });
    await userEvent.click(screen.getByRole("tab", { name: /Torneos/ }));
    expect(await screen.findByText("Todavía no se ha inscrito en torneos de tu club")).toBeInTheDocument();
    unmount();

    renderHistory({ hasAccount: false });
    await userEvent.click(screen.getByRole("tab", { name: /Torneos/ }));
    expect(await screen.findByText("Sin cuenta no puede inscribirse en torneos desde la app")).toBeInTheDocument();
  });
});
