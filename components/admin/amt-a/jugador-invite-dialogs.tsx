"use client";

import { useMutation } from "@tanstack/react-query";
import { Download, MessageCircle, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { Player } from "@/types";

export interface InviteQr {
  url:  string;
  name: string;
}

/**
 * «Compartir invitación»: el enlace de activación por WhatsApp o en un código QR.
 * Solo vale el último enlace (B-M-02): antes, generar uno anulaba el anterior sin avisar.
 */
export function JugadorShareDialog({
  player, onClose, onQr,
}: { player: Player; onClose: () => void; onQr: (qr: InviteQr) => void }) {
  const inviteLink = useMutation({
    mutationFn: (via: "whatsapp" | "qr") =>
      adminService.players.getInviteLink(player.id).then((data) => ({ ...data, via })),
    onSuccess: ({ url, name, via }) => {
      onClose();
      if (via === "whatsapp") {
        const text = encodeURIComponent(
          `¡Hola ${name}! Te invitamos a unirte a la app AMT Pádel. Activa tu cuenta aquí: ${url}`,
        );
        window.open(`https://wa.me/?text=${text}`, "_blank");
      } else {
        onQr({ url, name });
      }
    },
    onError: (err: Error) => toast.error(err.message ?? "Error al generar el enlace"),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Compartir invitación"
      description={player.name}
      size="sm"
      busy={inviteLink.isPending}
    >
      <div className="space-y-3">
        {player.activationStatus === "invited" && (
          <Banner tone="warning">
            Se crea un enlace nuevo: el de la invitación que se le envió por email deja de valer.
          </Banner>
        )}
        <div className="grid gap-2">
          <Button
            variant="secondary"
            size="md"
            iconStart={MessageCircle}
            loading={inviteLink.isPending && inviteLink.variables === "whatsapp"}
            disabled={inviteLink.isPending}
            onClick={() => inviteLink.mutate("whatsapp")}
          >
            Enviar por WhatsApp
          </Button>
          <Button
            variant="secondary"
            size="md"
            iconStart={QrCode}
            loading={inviteLink.isPending && inviteLink.variables === "qr"}
            disabled={inviteLink.isPending}
            onClick={() => inviteLink.mutate("qr")}
          >
            Mostrar código QR
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** El código QR de activación, descargable en PNG. */
export function JugadorQrDialog({ qr, onClose }: { qr: InviteQr; onClose: () => void }) {
  function downloadQr() {
    const canvas = document.getElementById("invite-qr") as HTMLCanvasElement | null;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `invitacion-${qr.name ?? "jugador"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Código QR de activación"
      description={qr.name}
      size="sm"
      footer={
        <Button variant="secondary" size="md" iconStart={Download} onClick={downloadQr} className="w-full">
          Descargar PNG
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex justify-center rounded-lg border border-border bg-white p-4">
          <QRCodeCanvas
            id="invite-qr"
            value={qr.url}
            size={200}
            level="M"
            imageSettings={{ src: "/icon.png", height: 36, width: 36, excavate: true }}
          />
        </div>
        <p className="text-center text-sm text-muted-foreground">
          El jugador escanea este código con la cámara del móvil para activar su cuenta.
          Válido 7 días. Los enlaces anteriores (también el del email) ya no valen.
        </p>
      </div>
    </Modal>
  );
}
