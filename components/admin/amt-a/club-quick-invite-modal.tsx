"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";

/**
 * Onboarding rápido de un club: AMT introduce solo el email del admin del club,
 * el backend crea un club «por configurar» (inactivo) y envía la invitación. El
 * admin del club completará los datos al entrar.
 */
export function ClubQuickInviteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const [email, setEmail] = useState("");

  const invite = useMutation({
    mutationFn: (e: string) => adminService.clubs.quickInvite(e),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-clubs"] });
      toast.success("Invitación enviada. Recibirá un email para activar.");
      setEmail("");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast.error("Introduce un email válido");
      return;
    }
    invite.mutate(trimmed);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Invitar admin de club nuevo"
      size="md"
      busy={invite.isPending}
      dirty={email.trim() !== ""}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={invite.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={formId} variant="primary" iconStart={Send} loading={invite.isPending}>
              Enviar invitación
            </Button>
          }
        />
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Crearemos un club «por configurar» (oculto en la app) y enviaremos una invitación. El propio admin del club
          rellenará nombre, ciudad y demás datos al entrar por primera vez.
        </p>
        <Field label="Email del admin">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@suclub.com"
            autoComplete="email"
          />
        </Field>
      </form>
    </Modal>
  );
}
