"use client";

import { CourtsManager } from "@/components/admin/courts-manager";
import { Modal } from "@/components/ui/modal";
import type { Club } from "@/types";

/** Las pistas de un club, vistas por AMT desde Clubes (ventana sobre `CourtsManager`). */
export function ClubCourtsModal({ club, onClose }: { club: Club; onClose: () => void }) {
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={`Pistas — ${club.name}`} size="md">
      <CourtsManager clubId={club.id} />
    </Modal>
  );
}
