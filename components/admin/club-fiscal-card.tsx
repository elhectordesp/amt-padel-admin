"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import type { ClubFiscal } from "@/types";

export type FiscalForm = { legalName: string; taxId: string; fiscalAddress: string };

const toForm = (fiscal: ClubFiscal): FiscalForm => ({
  legalName: fiscal.legalName ?? "",
  taxId: fiscal.taxId ?? "",
  fiscalAddress: fiscal.fiscalAddress ?? "",
});

const FISCAL_KEYS = ["legalName", "taxId", "fiscalAddress"] as const;

/**
 * Los datos fiscales de un club y lo que se lleva escrito encima: razón social, NIF y
 * dirección fiscal. Los usa «Datos del club», que los guarda con su único «Guardar»
 * (`save`, que no hace nada si no hay cambios). Solo los ven y cambian quienes tienen
 * el rol de propietario o gestor (y AMT): el NIF puede ser de una persona. Son datos para
 * la gestoría del club, no para facturar con AMT; no salen en la app ni en las pantallas
 * públicas.
 */
export function useClubFiscalDraft(clubId: string, enabled: boolean) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["club-fiscal", clubId],
    queryFn: () => adminService.clubs.fiscal(clubId),
    staleTime: 30_000,
    enabled,
  });

  // Lo que el usuario ha tecleado; mientras no toca nada, lo guardado
  const [edited, setEdited] = useState<FiscalForm | null>(null);
  const saved = query.data ? toForm(query.data) : null;
  const form = edited ?? saved;
  const changes = form && saved ? FISCAL_KEYS.filter((key) => form[key] !== saved[key]).length : 0;

  const mutation = useMutation({
    mutationFn: (f: FiscalForm) =>
      adminService.clubs.updateFiscal(clubId, {
        legalName: f.legalName.trim() || null,
        taxId: f.taxId.trim() || null,
        fiscalAddress: f.fiscalAddress.trim() || null,
      }),
    onSuccess: (updated) => {
      qc.setQueryData(["club-fiscal", clubId], updated);
      setEdited(null);
      toast.success("Datos fiscales guardados");
    },
  });

  return {
    form,
    changes,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    isSaving: mutation.isPending,
    set: (patch: Partial<FiscalForm>) => form && setEdited({ ...form, ...patch }),
    discard: () => setEdited(null),
    /** Manda lo escrito; el fallo lo recoge quien llama (`onError`). */
    save: (onError: (e: Error) => void) => {
      if (form && changes > 0) mutation.mutate(form, { onError });
    },
  };
}

/** La tarjeta de «Datos fiscales»: los campos del borrador, que se guarda con el «Guardar» de la página. */
export function ClubFiscalCard({
  draft,
  disabled = false,
}: {
  draft: ReturnType<typeof useClubFiscalDraft>;
  disabled?: boolean;
}) {
  const { form, set } = draft;
  return (
    <Card title="Datos fiscales" padding="lg">
      <p className="mb-4 text-sm text-muted-foreground">Solo para tu gestoría: AMT no emite facturas.</p>

      {draft.isLoading && <Skeleton variant="block" />}
      {draft.isError && (
        <ErrorState message="No se pudieron cargar los datos fiscales." onRetry={() => void draft.refetch()} />
      )}

      {form && (
        <fieldset disabled={disabled} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <Field label="Razón social" optional>
            <Input value={form.legalName} onChange={(e) => set({ legalName: e.target.value })} maxLength={200} />
          </Field>
          <Field label="NIF / CIF" optional>
            <Input value={form.taxId} onChange={(e) => set({ taxId: e.target.value })} maxLength={30} />
          </Field>
          <Field label="Dirección fiscal" optional className="sm:col-span-2">
            <Input value={form.fiscalAddress} onChange={(e) => set({ fiscalAddress: e.target.value })} maxLength={500} />
          </Field>
        </fieldset>
      )}
    </Card>
  );
}
