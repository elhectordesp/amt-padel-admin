"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { bookingsService } from "@/lib/services/bookings";
import {
  bookingSeriesQK, bookingSeriesService,
  type CreateSeriesPayload, type SeriesPlan, type SeriesPreview,
} from "@/lib/services/booking-series";
import { createdMessage, seriesErrorText } from "@/lib/utils/booking-series";
import type { CreateBookingPayload } from "@/types/bookings";

/**
 * Crear una reserva desde el panel, en los dos temas: la petición
 * (`buildBookingCreatePayload` da el cuerpo), lo que recarga y sus avisos. Los
 * avisos y la recarga van en las opciones de la mutación, no en las de `mutate`.
 *
 * `onCreated`: tras crearla (cerrar y vaciar el formulario).
 */
export function useBookingCreate({ onCreated }: { onCreated: () => void }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBookingPayload) => bookingsService.bookings.create(payload),
    onSuccess: (_booking, payload) => {
      toast.success("Reserva creada");
      qc.invalidateQueries({ queryKey: ["bookings", "list"] });
      // Nace cobrada: su cobro ya está en la caja del día y en lo esperado de su cierre
      if (payload.payNow) {
        qc.invalidateQueries({ queryKey: ["club-cash"] });
        qc.invalidateQueries({ queryKey: ["cash-closure"] });
      }
      onCreated();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err as Error)?.message ??
        "No se pudo crear la reserva";
      toast.error(msg);
    },
  });
}

/**
 * Crear una reserva fija, en dos pasos: la vista previa (cada fecha con su
 * estado y su precio) y la creación de todas. Sin avisos a jugadores ni cobro:
 * cada reserva se cobra a su tiempo.
 *
 * `onPreview`: con la vista previa. `onError`: el texto del error, que se
 * enseña en el formulario. `onCreated`: tras crearlas.
 */
export function useBookingSeriesCreate(
  clubId: string,
  { onPreview, onError, onCreated }: {
    onPreview: (preview: SeriesPreview) => void;
    onError:   (message: string) => void;
    onCreated: () => void;
  },
) {
  const qc = useQueryClient();
  const preview = useMutation({
    mutationFn: (plan: SeriesPlan) => bookingSeriesService.preview(clubId, plan),
    onSuccess: (result) => onPreview(result),
    onError: (err: unknown) => onError(seriesErrorText(err)),
  });
  const create = useMutation({
    mutationFn: (payload: CreateSeriesPayload) => bookingSeriesService.create(clubId, payload),
    onSuccess: (result) => {
      toast.success(createdMessage(result.occurrences));
      // Las reservas nuevas, en las listas y en el calendario (cuelgan de «list»)
      qc.invalidateQueries({ queryKey: ["bookings", "list"] });
      qc.invalidateQueries({ queryKey: bookingSeriesQK.all(clubId) });
      onCreated();
    },
    onError: (err: unknown) => onError(seriesErrorText(err)),
  });
  return { preview, create };
}
