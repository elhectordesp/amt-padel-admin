/**
 * /mi-club/reservas en el diseño nuevo (R5 E1): ya no es una portada con el estado de la activación,
 * sino un `redirect` a la primera sección (Pistas). Los casos de la antigua portada (la fecha de
 * apertura en la zona del club, los datos del club que no llegan, la solicitud pendiente y la
 * invitación a solicitar) pasaron a `reservas-activacion-page.test.tsx`, que es donde se ve ahora.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const redirectMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import ReservasIndexPage from "../../../app/(a)/mi-club/reservas/page";

describe("/mi-club/reservas", () => {
  beforeEach(() => vi.clearAllMocks());

  it("redirige a la primera sección de las reservas: Pistas", () => {
    ReservasIndexPage();
    expect(redirectMock).toHaveBeenCalledTimes(1);
    expect(redirectMock).toHaveBeenCalledWith("/mi-club/reservas/pistas");
  });
});
