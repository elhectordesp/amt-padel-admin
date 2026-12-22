/**
 * Las ventanas de una reserva fija que la página «Fijas» de A usa tal cual:
 * «Ver» (sus reservas por fecha), «Ampliar» (fechas nuevas con vista previa) y
 * «Terminar» (con lo que se cancela y lo que se queda), y el aviso de la ficha
 * de una reserva que es fija. Antes se probaban a través de la página de hoy;
 * ahora, cada ventana sola.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ApiError } from "@/lib/api";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const seriesSvc = vi.hoisted(() => ({ detail: vi.fn(), extendPreview: vi.fn(), extend: vi.fn(), end: vi.fn() }));
vi.mock("@/lib/services/booking-series", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/booking-series")>("@/lib/services/booking-series");
  return { ...actual, bookingSeriesService: seriesSvc };
});

import { BookingSeriesNotice } from "@/components/admin/booking-series-notice";
import { SeriesDetailDialog } from "@/components/admin/booking-series-detail-dialog";
import { SeriesEndDialog } from "@/components/admin/booking-series-end-dialog";
import { SeriesExtendDialog } from "@/components/admin/booking-series-extend-dialog";
import type { SeriesDetail, SeriesOccurrence, SeriesView } from "@/lib/services/booking-series";

const TODAY = "2026-10-28";

const occ = (date: string, status: SeriesOccurrence["status"], extra: Partial<SeriesOccurrence> = {}): SeriesOccurrence => ({
  date, startsAt: `${date}T17:00:00.000Z`, endsAt: `${date}T18:30:00.000Z`, status,
  courtId: "p1", courtName: "Pista 1", priceCents: 2000, reason: null, ...extra,
});

const SERIES: SeriesView = {
  id: "s1", courtId: "p3", courtName: "Pista 3", clubCustomerId: "k1", customerName: "Hugo", weekday: 2,
  startTime: "19:30", durationMinutes: 90, startDate: "2026-12-01", endDate: "2027-03-31", endedAt: null,
  upcomingCount: 12, nextStartsAt: "2026-12-01T18:30:00.000Z",
};

const row = (id: string, startsAt: string, extra: Record<string, unknown> = {}) => ({
  id, shortCode: `AMT-${id.toUpperCase()}`, startsAt, endsAt: startsAt, courtId: "p3", courtName: "Pista 3",
  status: "CONFIRMED", paymentMethod: "PENDING", priceCents: 2000, paidAmountCents: null, hasMoney: false, ...extra,
});

const DETAIL: SeriesDetail = {
  ...SERIES,
  bookings: [
    row("b1", "2026-12-01T18:30:00.000Z", { paymentMethod: "CASH", paidAmountCents: 2000, hasMoney: true }),
    row("b2", "2026-12-08T18:30:00.000Z", { courtId: "p4", courtName: "Pista 4" }),
    row("b3", "2026-12-15T18:30:00.000Z", { status: "CANCELLED" }),
  ] as SeriesDetail["bookings"],
};

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

function renderWith(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return { invalidate };
}

beforeEach(() => {
  vi.clearAllMocks();
  seriesSvc.detail.mockResolvedValue(DETAIL);
});

describe("«Ver» una reserva fija", () => {
  it("enseña sus reservas por fecha: cobro, pista distinta y enlace a cada ficha", async () => {
    const onClose = vi.fn();
    renderWith(<SeriesDetailDialog clubId="c1" seriesId="s1" timeZone="Europe/Madrid" today={TODAY} onClose={onClose} />);
    const dialog = await screen.findByRole("dialog", { name: "Reserva fija" });
    const items = await within(dialog).findAllByRole("listitem");
    expect(seriesSvc.detail).toHaveBeenCalledWith("c1", "s1");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("mar 1 dic");
    expect(items[0]).toHaveTextContent("Cobrada");
    expect(items[1]).toHaveTextContent("Pista 4");
    expect(items[1]).toHaveTextContent("Sin cobrar");
    expect(items[2]).toHaveTextContent("Cancelada");
    expect(within(items[0]).getByRole("link", { name: "Abrir la reserva AMT-B1" })).toHaveAttribute("href", "/mi-club/reservas/bookings/b1");
    expect(within(dialog).getByRole("list", { name: "Reservas de la reserva fija" })).toBeInTheDocument();
    // Se cierra con la X de la cabecera o con «Cerrar» del pie
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Cerrar" })[1]);
    expect(onClose).toHaveBeenCalled();
  });
});

describe("«Ampliar» una reserva fija", () => {
  const open = () => {
    const onClose = vi.fn();
    const view = renderWith(<SeriesExtendDialog clubId="c1" series={SERIES} today={TODAY} onClose={onClose} />);
    return { ...view, onClose };
  };

  it("propone el 30 de junio, enseña las fechas nuevas sin crear nada y, al confirmar, las crea", async () => {
    seriesSvc.extendPreview.mockResolvedValue({
      weekday: 2,
      occurrences: [
        occ("2027-04-06", "FREE", { courtId: "p3", courtName: "Pista 3" }),
        occ("2027-04-13", "OTHER_COURT", { courtId: "p4", courtName: "Pista 4" }),
      ],
      totals: { free: 1, otherCourt: 1, unavailable: 0, priceCents: 4000 },
    });
    seriesSvc.extend.mockResolvedValue({ series: SERIES, occurrences: [occ("2027-04-06", "FREE"), occ("2027-04-13", "OTHER_COURT")] });
    const { invalidate, onClose } = open();
    const dialog = await screen.findByRole("dialog", { name: /Ampliar la reserva fija de Hugo/ });
    expect(within(dialog).getByLabelText("Nueva fecha de fin")).toHaveValue("2027-06-30");
    fireEvent.click(within(dialog).getByRole("button", { name: "Ver fechas" }));

    await within(dialog).findByRole("list", { name: "Fechas" });
    expect(seriesSvc.extendPreview).toHaveBeenCalledWith("c1", "s1", "2027-06-30");
    expect(seriesSvc.extend).not.toHaveBeenCalled();
    expect(within(dialog).getByText("2 reservas · 40,00 €, 1 en otra pista")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Crear 2 reservas" }));
    await waitFor(() => expect(seriesSvc.extend).toHaveBeenCalledWith("c1", "s1", "2027-06-30"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Reserva fija ampliada: 2 reservas más, 1 en otra pista"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "list"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["booking-series", "c1"] });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("una fecha que no es posterior al fin actual no se puede pedir, y dice por qué", async () => {
    open();
    const dialog = await screen.findByRole("dialog", { name: /Ampliar/ });
    fireEvent.change(within(dialog).getByLabelText("Nueva fecha de fin"), { target: { value: "2027-03-31" } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("La nueva fecha tiene que ser posterior al 31/3.");
    expect(within(dialog).getByRole("button", { name: "Ver fechas" })).toBeDisabled();
  });

  it("si la reserva fija ya estaba terminada, el motivo sale en llano", async () => {
    seriesSvc.extendPreview.mockRejectedValue(new ApiError("Esta reserva fija ya está terminada", 409, "BOOKING_SERIES_ENDED"));
    open();
    const dialog = await screen.findByRole("dialog", { name: /Ampliar/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Ver fechas" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("crea otra desde el calendario");
  });
});

describe("«Terminar» una reserva fija", () => {
  const open = () => {
    const onClose = vi.fn();
    const view = renderWith(<SeriesEndDialog clubId="c1" series={SERIES} timeZone="Europe/Madrid" today={TODAY} onClose={onClose} />);
    return { ...view, onClose };
  };

  it("pide confirmación explicando qué se cancela, no manda nada hasta confirmar y enseña lo que se queda", async () => {
    seriesSvc.end.mockResolvedValue({
      series: { ...SERIES, endedAt: "2026-10-28T10:00:00.000Z" },
      cancelled: 9,
      kept: [{ id: "b2", shortCode: "AMT-B2", startsAt: "2026-12-08T18:30:00.000Z" }],
    });
    const { invalidate, onClose } = open();

    const confirm = await screen.findByRole("alertdialog", { name: /¿Terminar la reserva fija de Hugo\?/ });
    expect(confirm).toHaveTextContent("no tienen cobros ni deuda");
    expect(confirm).toHaveTextContent("Las que sí los tienen se quedan");
    expect(confirm).toHaveTextContent("Ahora le quedan 12 reservas por delante.");
    expect(within(confirm).getByLabelText("Terminar desde el día")).toHaveValue("2026-10-28");
    expect(seriesSvc.end).not.toHaveBeenCalled();

    fireEvent.change(within(confirm).getByLabelText("Motivo de la cancelación"), { target: { value: " Cambia de pista " } });
    fireEvent.click(within(confirm).getByRole("button", { name: "Sí, terminar" }));
    await waitFor(() => expect(seriesSvc.end).toHaveBeenCalledWith("c1", "s1", { fromDate: "2026-10-28", reason: "Cambia de pista" }));

    const result = await screen.findByRole("dialog", { name: "Reserva fija terminada" });
    expect(within(result).getByRole("status")).toHaveTextContent("Se han cancelado 9 reservas.");
    expect(result).toHaveTextContent("Esta reserva se queda porque tiene cobros o deuda");
    expect(within(result).getByRole("link", { name: "Abrir la reserva AMT-B2" })).toHaveAttribute("href", "/mi-club/reservas/bookings/b2");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "list"] });
    fireEvent.click(within(result).getByRole("button", { name: "Entendido" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("sin motivo no manda ninguno (el back pone «Fin de la reserva fija»)", async () => {
    seriesSvc.end.mockResolvedValue({ series: SERIES, cancelled: 0, kept: [] });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Sí, terminar" }));
    await waitFor(() => expect(seriesSvc.end).toHaveBeenCalledWith("c1", "s1", { fromDate: "2026-10-28" }));
    const result = await screen.findByRole("dialog", { name: "Reserva fija terminada" });
    expect(result).toHaveTextContent("No se ha cancelado ninguna reserva.");
    expect(result).toHaveTextContent("No se ha quedado ninguna reserva con cobros o deuda.");
  });

  it("«No, volver» cierra sin terminar nada", async () => {
    const { onClose } = open();
    fireEvent.click(await screen.findByRole("button", { name: "No, volver" }));
    expect(onClose).toHaveBeenCalled();
    expect(seriesSvc.end).not.toHaveBeenCalled();
  });

  it("un día anterior a hoy no deja confirmar", async () => {
    open();
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.change(within(confirm).getByLabelText("Terminar desde el día"), { target: { value: "2026-10-01" } });
    expect(within(confirm).getByRole("alert")).toHaveTextContent("Solo se puede terminar desde hoy en adelante.");
    expect(within(confirm).getByRole("button", { name: "Sí, terminar" })).toBeDisabled();
  });

  it("si el back rechaza, avisa con el texto en llano y el diálogo sigue abierto", async () => {
    seriesSvc.end.mockRejectedValue(new ApiError("Esta reserva fija ya está terminada", 409, "BOOKING_SERIES_ENDED"));
    const { onClose } = open();
    fireEvent.click(await screen.findByRole("button", { name: "Sí, terminar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("ya está terminada")));
    expect(screen.getByRole("alertdialog", { name: /¿Terminar la reserva fija/ })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("El aviso de la ficha de una reserva fija", () => {
  it("dice de quién es, qué día y hora, hasta cuándo, y enlaza a la reserva fija", async () => {
    renderWith(<BookingSeriesNotice clubId="c1" seriesId="s1" />);
    const notice = (await screen.findByText("Reserva fija de Hugo · martes 19:30 · hasta el 31/3")).parentElement as HTMLElement;
    expect(seriesSvc.detail).toHaveBeenCalledWith("c1", "s1");
    expect(within(notice).getByRole("link", { name: "Ver" })).toHaveAttribute("href", "/mi-club/reservas/fijas?serie=s1");
  });
});
