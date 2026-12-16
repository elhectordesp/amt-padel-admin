"use client";

/**
 * Descuento de socios del club (el mismo ajuste que «Socios» en Configuración
 * de reservas): un porcentaje que se resta al reservar a los clientes marcados
 * como socios. No se suma a las ofertas: en cada hueco gana el mayor.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ErrorState } from "@/components/admin/error-state";
import { errorText } from "@/components/admin/price-seasons-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";

export function MemberDiscountSection({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const canWrite = useClubAccess().can("settings", "write");
  const config = useQuery({
    queryKey: bookingsQK.config(clubId),
    queryFn: () => bookingsService.config.get(clubId),
  });
  const saved = config.data?.memberDiscountPercent;
  // Lo escrito encima de lo guardado (sin borrador: lo guardado)
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? (saved !== undefined ? String(saved) : "");

  const percent = /^\d{1,3}$/.test(value.trim()) ? Number(value) : null;
  const valid = percent !== null && percent <= 100;

  const save = useMutation({
    mutationFn: () => bookingsService.config.update(clubId, { memberDiscountPercent: percent! }),
    onSuccess: async () => {
      toast.success("Descuento de socios guardado");
      await qc.invalidateQueries({ queryKey: bookingsQK.config(clubId) });
      setDraft(null);
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  return (
    <section aria-labelledby="descuento-socios-titulo">
      <Card title={<span id="descuento-socios-titulo">Descuento de socios</span>}>
        <p className="mb-3 text-sm text-muted-foreground">
          Los clientes marcados como socios pagan este porcentaje menos en todas sus reservas. No se suma a las ofertas:
          en cada hueco se aplica el mayor de los dos. 0 = sin descuento.
        </p>
        {config.isLoading ? (
          <Skeleton variant="block" />
        ) : config.isError ? (
          <ErrorState message="No se pudo cargar el descuento de socios" onRetry={() => void config.refetch()} />
        ) : (
          <div className="flex max-w-xs flex-col items-start gap-3">
            <Field
              label="Descuento para socios (%)"
              error={!valid ? "Un número entero de 0 a 100" : undefined}
              className="w-full"
            >
              <Input
                type="text"
                inputMode="numeric"
                value={value}
                disabled={!canWrite}
                onChange={(e) => setDraft(e.target.value)}
              />
            </Field>
            {canWrite && (
              <Button
                variant="secondary"
                size="md"
                disabled={!valid || percent === saved || save.isPending}
                loading={save.isPending}
                loadingLabel="Guardando…"
                onClick={() => save.mutate()}
              >
                Aplicar
              </Button>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
