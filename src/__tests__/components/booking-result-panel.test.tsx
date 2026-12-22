/**
 * El resultado de una reserva en la ficha (R2-7): los equipos, el marcador,
 * quién gana y, hasta 30 días después, poner o corregir el resultado. Antes se
 * probaba a través de la ficha de hoy; ahora, el panel solo (la ficha A lo
 * monta tal cual dentro de «Resultado»).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";
import type { Booking } from "@/types/bookings";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const svc = vi.hoisted(() => ({ bookings: { setResult: vi.fn() } }));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import { BookingResultPanel } from "@/components/admin/booking-result-panel";

const PLAYED = {
  id: "b1", shortCode: "AMT-XP9W", clubId: "c1", status: "COMPLETED", isCompetitive: true,
  startsAt: "2026-11-02T17:00:00.000Z", endsAt: "2026-11-02T18:30:00.000Z",
  resultAdminDeadlineAt: "2099-01-01T00:00:00.000Z",
  resultEntryDeadlineAt: "2099-01-01T00:00:00.000Z",
  participants: [
    { id: "a", userId: "u1", guestName: null, isCreator: false, status: "ACCEPTED", team: 1, user: { id: "u1", name: "Ana" } },
    { id: "b", userId: "u2", guestName: null, isCreator: false, status: "ACCEPTED", team: 1, user: { id: "u2", name: "Bea" } },
    { id: "c", userId: "u3", guestName: null, isCreator: false, status: "ACCEPTED", team: 2, user: { id: "u3", name: "Carla" } },
    { id: "d", userId: "u4", guestName: null, isCreator: false, status: "ACCEPTED", team: 2, user: { id: "u4", name: "Dani" } },
  ],
  result: {
    set1Home: 6, set1Away: 4, set2Home: 6, set2Away: 3, set3Home: null, set3Away: null, winnerTeam: 1,
    enteredByUserId: "u1", enteredAt: "", finalizedAt: null, processedLspaAt: null,
  },
} as unknown as Booking;

const browserTz = process.env.TZ;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
  process.env.TZ = "Europe/Madrid";
});
afterAll(() => {
  process.env.TZ = browserTz;
  vi.useRealTimers();
});

function renderPanel(booking: Booking, timeZone = "Europe/Madrid") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BookingResultPanel booking={booking} timeZone={timeZone} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.roles = ["OWNER"];
  svc.bookings.setResult.mockResolvedValue({});
});

describe("Resultado de la reserva (R2-7)", () => {
  it("enseña los equipos, el marcador y quién gana", () => {
    renderPanel(PLAYED);
    expect(screen.getByText("6-4 · 6-3")).toBeInTheDocument();
    expect(screen.getByText("Gana el equipo 1")).toBeInTheDocument();
    expect(screen.getByText("Ana y Bea")).toBeInTheDocument();
    expect(screen.getByText("Carla y Dani")).toBeInTheDocument();
  });

  it("el club corrige el resultado y se manda con PUT", async () => {
    renderPanel(PLAYED);
    fireEvent.click(screen.getByRole("button", { name: /Corregir resultado/ }));
    fireEvent.change(screen.getByLabelText("Set 2, juegos del equipo 1"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Set 2, juegos del equipo 2"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Set 3, juegos del equipo 1"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Set 3, juegos del equipo 2"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar resultado/ }));

    await waitFor(() =>
      expect(svc.bookings.setResult).toHaveBeenCalledWith("b1", {
        set1Home: 6, set1Away: 4, set2Home: 4, set2Away: 6, set3Home: 10, set3Away: 7,
      }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Resultado guardado"));
  });

  it("si el SPA ya se calculó, lo avisa antes de corregir", () => {
    renderPanel({ ...PLAYED, result: { ...PLAYED.result!, finalizedAt: "x", processedLspaAt: "2026-10-27T10:00:00.000Z" } } as Booking);
    fireEvent.click(screen.getByRole("button", { name: /Corregir resultado/ }));
    expect(screen.getByRole("note")).toHaveTextContent("El SPA ya se calculó con el resultado anterior");
  });

  it("sin resultado ofrece ponerlo", () => {
    renderPanel({ ...PLAYED, result: null, status: "WITHOUT_RESULT" } as Booking);
    expect(screen.getByText("Sin resultado.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Poner resultado/ })).toBeInTheDocument();
  });

  it("en una no competitiva (p. ej. apuntada ya empezada) dice que el resultado no puntúa, y se puede poner", () => {
    renderPanel({ ...PLAYED, isCompetitive: false, result: null } as Booking);
    expect(screen.getByText(/el resultado se guarda, pero no puntúa/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Poner resultado/ })).toBeInTheDocument();
  });

  it("en una competitiva no sale esa nota", () => {
    renderPanel(PLAYED);
    expect(screen.queryByText(/no puntúa en el SPA/)).not.toBeInTheDocument();
  });

  it("pasado el plazo de 30 días no se puede tocar", () => {
    renderPanel({ ...PLAYED, resultAdminDeadlineAt: "2020-01-01T00:00:00.000Z" } as Booking);
    expect(screen.getByText("6-4 · 6-3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Corregir resultado/ })).not.toBeInTheDocument();
  });

  it("el Entrenador lo ve, pero no «Corregir resultado» ni «Poner resultado»", () => {
    state.roles = ["COACH"];
    renderPanel(PLAYED);
    expect(screen.getByText(/6-4/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Corregir resultado|Poner resultado/ })).not.toBeInTheDocument();
  });

  it("los plazos van en la hora del club (Canarias), no en la del navegador (Madrid)", () => {
    renderPanel({
      ...PLAYED,
      resultAdminDeadlineAt: "2099-01-01T00:30:00.000Z",
      resultEntryDeadlineAt: "2099-01-01T00:30:00.000Z",
    } as Booking, "Atlantic/Canary");
    expect(screen.getByText("Hasta el 1/1/99, 0:30")).toBeInTheDocument();
    expect(screen.getByText("Los jugadores lo pueden cambiar hasta el 1/1/99, 0:30.")).toBeInTheDocument();
  });
});
