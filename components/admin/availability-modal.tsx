"use client";

import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { X, Loader2, CalendarDays, Save, Check } from "lucide-react";
import { toast } from "@/lib/toast";
import { adminService, registrationsQK } from "@/lib/services/admin";
import {
  availabilityChanged,
  availabilityDays,
  type AvailabilityDayState,
} from "@/lib/utils/registration-availability";

interface Props {
  registrationId: string;
  onClose: () => void;
  /** Abre en modo edición directamente (ej: desde post-enroll toast) */
  editMode?: boolean;
  /** Puede cambiar la disponibilidad (área «tournaments»); sin permiso, solo se ve. */
  canEdit?: boolean;
}

export function AvailabilityModal({ registrationId, onClose, editMode = false, canEdit = true }: Props) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(editMode && canEdit);
  const [days,    setDays]    = useState<AvailabilityDayState[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ["reg-availability", registrationId],
    queryFn:  () => adminService.tournaments.registrationAvailability(registrationId),
    // Una recarga a mitad de edición no tiene que pisar lo editado
    refetchOnWindowFocus: false,
  });

  // Lo guardado, por jornada: lo mismo para leer, para editar y para comparar
  const baseline = useMemo(() => (data ? availabilityDays(data) : []), [data]);

  useEffect(() => {
    // Solo la primera vez: lo que ya se está editando no se pisa
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDays((prev) => (prev.length ? prev : baseline));
  }, [baseline]);

  const saveMut = useMutation({
    mutationFn: () =>
      adminService.tournaments.updateAvailability(
        registrationId,
        days.map((d) => ({
          dayId:            d.dayId,
          fullAvailability: d.fullAvailability,
          unavailableSlots: d.fullAvailability ? [] : [...d.unavailableSlots],
        })),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reg-availability", registrationId] });
      // Las listas dicen si la pareja dio su disponibilidad (hasAvailability)
      qc.invalidateQueries({ queryKey: registrationsQK.all });
      toast.success("Disponibilidad guardada");
      setEditing(false);
    },
    // El interceptor de la API rechaza con Error(mensaje del back)
    onError: (err: Error) => toast.error(err.message || "Error al guardar"),
  });

  const toggleSlot = (dayIdx: number, slot: string) => {
    setDays((prev) =>
      prev.map((d, i) => {
        if (i !== dayIdx) return d;
        const next = new Set(d.unavailableSlots);
        if (next.has(slot)) { next.delete(slot); } else { next.add(slot); }
        return { ...d, unavailableSlots: next };
      }),
    );
  };

  const toggleFullDay = (dayIdx: number) => {
    setDays((prev) =>
      prev.map((d, i) =>
        i !== dayIdx ? d : { ...d, fullAvailability: !d.fullAvailability, unavailableSlots: new Set() },
      ),
    );
  };

  // Si la pareja ha dado alguna jornada (si no, en lectura sale el aviso)
  const hasGiven = baseline.some((d) => d.given);
  const hasUnsavedChanges = editing && days.length > 0 && availabilityChanged(days, baseline);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-card border border-border rounded-xl shadow-2xl flex flex-col max-h-[85vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <CalendarDays size={16} className="text-foreground" />
            <h3 className="font-heading text-sm text-foreground">Disponibilidad</h3>
            {data && (
              <span className="text-xs text-muted-foreground">
                — {data.player1}{data.player2 ? ` / ${data.player2}` : ""}
              </span>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors">
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={20} className="animate-spin text-muted-foreground" />
            </div>
          ) : !hasGiven && !editing ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-sm text-muted-foreground">Este jugador no ha indicado su disponibilidad.</p>
              {data && (
                <p className="text-xs text-muted-foreground">
                  {data.tournamentDays && baseline.length === 0
                    ? "El torneo no tiene horario definido."
                    : data.tournamentDays
                      ? `Para el horario cuenta como disponible todo el día.${canEdit ? " Puedes meterla con «Editar disponibilidad»." : ""}`
                      : data.days.length === 0 && "El torneo no tiene horario definido, o la disponibilidad está vacía."}
                </p>
              )}
            </div>
          ) : editing ? (
            /* ── Modo edición ── */
            baseline.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                Este torneo no tiene días de horario configurados.
              </p>
            ) : (
              days.map((day, idx) => (
                <div key={day.dayId} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">{day.label}</p>
                    <button
                      onClick={() => toggleFullDay(idx)}
                      className={`flex items-center gap-1.5 text-[10px] px-2 py-1 rounded-full border transition-colors ${
                        day.fullAvailability
                          ? "bg-green-400/10 border-green-400/30 text-green-400"
                          : "bg-secondary border-border text-muted-foreground hover:border-primary hover:text-foreground"
                      }`}
                    >
                      {day.fullAvailability && <Check size={10} />}
                      Disponible todo el día
                    </button>
                  </div>

                  {!day.fullAvailability && (
                    <div className="flex flex-wrap gap-1.5">
                      {day.allSlots.map((slot) => {
                        const unavail = day.unavailableSlots.has(slot);
                        return (
                          <button
                            key={slot}
                            onClick={() => toggleSlot(idx, slot)}
                            title={unavail ? "No disponible — click para marcar disponible" : "Disponible — click para bloquear"}
                            className={`text-xs sm:text-[11px] font-mono min-w-[52px] px-2.5 py-2 sm:px-2 sm:py-1 rounded border transition-colors ${
                              unavail
                                ? "bg-destructive/10 border-destructive/30 text-destructive hover:bg-destructive/20"
                                : "bg-green-400/10 border-green-400/20 text-green-400 hover:bg-green-400/20"
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )
          ) : (
            /* ── Modo lectura: todas las jornadas, las no dadas como «Sin indicar» ── */
            baseline.map((day) => {
              const unavailable   = day.unavailableSlots;
              const allUnavail    = !day.fullAvailability && day.allSlots.every((s: string) => unavailable.has(s));
              if (!day.given)
                return (
                  <div key={day.dayId} className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">{day.label}</p>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border">
                      Sin indicar
                    </span>
                  </div>
                );
              return (
                <div key={day.dayId} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">{day.label}</p>
                    {day.fullAvailability ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-400/10 text-green-400 border border-green-400/20">
                        Disponible todo el día
                      </span>
                    ) : allUnavail ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20">
                        No disponible
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-yellow-400/10 text-yellow-400 border border-yellow-400/20">
                        Disponibilidad parcial
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {day.allSlots.map((slot: string) => {
                      const isUnavail = !day.fullAvailability && unavailable.has(slot);
                      return (
                        <span
                          key={slot}
                          className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                            isUnavail
                              ? "bg-destructive/10 border-destructive/30 text-destructive/70"
                              : "bg-green-400/10 border-green-400/20 text-green-400"
                          }`}
                        >
                          {slot}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border flex items-center justify-between shrink-0">
          {!editing ? (
            <>
              {canEdit && (
                <button
                  onClick={() => { setEditing(true); setDays(baseline); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary-soft border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
                >
                  <CalendarDays size={12} />
                  Editar disponibilidad
                </button>
              )}
              <button onClick={onClose} className="ml-auto px-4 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground transition-colors">
                Cerrar
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setEditing(false)}
                className="px-4 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => saveMut.mutate()}
                disabled={saveMut.isPending || !hasUnsavedChanges}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold transition-colors"
              >
                {saveMut.isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                Guardar
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
