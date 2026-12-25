"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserX } from "lucide-react";
import { Section } from "@/components/admin/clientes-a/customer-read-only";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isOwnerOrManager } from "@/lib/club-permissions";
import { clubCustomersQK, clubCustomersService } from "@/lib/services/club-customers";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";

/** Lo que se teclea para confirmar que se anonimiza al cliente (no se deshace). */
const ANONYMIZE_WORD = "ANONIMIZAR";

/**
 * «Privacidad» y anonimizar (RGPD) en la ficha del cliente (R2b E8): borra para
 * siempre sus datos personales y conserva sus reservas, cobros, bonos, cuotas y
 * asistencia. Es una acción al momento y sin vuelta atrás, fuera del formulario,
 * y pide teclear la palabra exacta. Anonimizar no tiene área propia: solo
 * propietario y gestor (el back lo cierra igual), y un cliente ya anonimizado no
 * la ofrece. Sin permiso, ni la sección sale.
 */
export function CustomerPrivacy({
  clubId,
  customerId,
  anonymized,
  hasAccount,
}: {
  clubId: string;
  customerId: string;
  anonymized: boolean;
  /** Tiene cuenta en la app: anonimizar no la borra (la borra la persona o AMT, que anonimiza también la ficha). */
  hasAccount: boolean;
}) {
  const qc = useQueryClient();
  const { roles } = useClubAccess();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");

  const close = () => {
    setOpen(false);
    setWord("");
  };
  const anonymize = useMutation({
    mutationFn: () => clubCustomersService.anonymize(clubId, customerId),
    onSuccess: () => {
      toast.success("Cliente anonimizado");
      close();
      void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!isOwnerOrManager(roles) || anonymized) return null;
  return (
    <>
      <Section title="Privacidad">
        <p className="text-sm text-muted-foreground">
          Anonimizar borra para siempre los datos personales de este cliente (nombre, contacto, fecha de nacimiento, tutor, notas y
          etiquetas) y conserva sus reservas, cobros, bonos, cuotas y asistencia.
        </p>
        <Button variant="secondary" size="md" iconStart={UserX} onClick={() => setOpen(true)}>
          Anonimizar cliente
        </Button>
      </Section>

      <ConfirmModal
        open={open}
        title="Anonimizar cliente"
        description="Se borran para siempre su nombre, contacto, fecha de nacimiento, tutor, notas y etiquetas. No se puede deshacer. Se conservan sus reservas, cobros, bonos, cuotas y asistencia."
        confirmLabel="Anonimizar"
        danger
        loading={anonymize.isPending}
        confirmDisabled={word.trim() !== ANONYMIZE_WORD}
        onClose={() => {
          if (!anonymize.isPending) close();
        }}
        onConfirm={() => anonymize.mutate()}
      >
        {hasAccount && (
          <p className="text-sm">
            Tiene cuenta en AMT Pádel y esto no la borra: solo la separa de la ficha. Si también quiere borrar la cuenta, puede
            hacerlo desde la app o pedírselo a AMT.
          </p>
        )}
        <Field label={`Para confirmar, escribe ${ANONYMIZE_WORD}`}>
          <Input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
        </Field>
      </ConfirmModal>
    </>
  );
}
