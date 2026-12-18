/**
 * El enlace de un aviso del club y cuánto hace que llegó (`lib/utils/club-notices.ts`), que usa la
 * campana del armazón (`components/shell/notices-bell.tsx`).
 */
import { describe, it, expect } from "vitest";
import { noticeHref, timeAgo } from "@/lib/utils/club-notices";

describe("noticeHref / timeAgo", () => {
  it("la reserva manda sobre el torneo; sin ninguno, null", () => {
    expect(noticeHref({ data: { bookingId: "b", tournamentId: "t" } })).toBe("/mi-club/reservas/bookings/b");
    expect(noticeHref({ data: { tournamentId: "t" } })).toBe("/torneos/t");
    expect(noticeHref({ data: {} })).toBeNull();
    expect(noticeHref({ data: null })).toBeNull();
  });

  it("hace cuánto", () => {
    const now = new Date("2026-11-17T12:00:00Z");
    expect(timeAgo("2026-11-17T11:59:40Z", now)).toBe("ahora");
    expect(timeAgo("2026-11-17T11:30:00Z", now)).toBe("hace 30 min");
    expect(timeAgo("2026-11-17T09:00:00Z", now)).toBe("hace 3 h");
    expect(timeAgo("2026-11-16T09:00:00Z", now)).toBe("hace 1 día");
    expect(timeAgo("2026-11-14T09:00:00Z", now)).toBe("hace 3 días");
  });
});
