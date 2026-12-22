"use client";

import { useState } from "react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";

/** Palabra que hay que escribir para reestructurar con partidos de grupos ya jugados. */
export const RESTRUCTURE_WORD = "REESTRUCTURAR";

/** Cuántos grupos se ofrecen al reestructurar, y las parejas mínimas por grupo. */
const GROUP_OPTIONS = [3, 4, 5, 6, 7, 8] as const;
const MIN_PAIRS_PER_GROUP = 3;

/**
 * «Reestructurar grupos»: cambiar cuántos hay y repartir las parejas de nuevo.
 * Con partidos de grupos ya jugados borra sus resultados, y se pide escribir
 * «REESTRUCTURAR» para confirmarlo. La fase eliminatoria no se toca.
 */
export function RestructureGroupsDialog({
  categoryLabel,
  totalPairs,
  currentGroups,
  playedInGroups,
  pending,
  onClose,
  onConfirm,
}: {
  categoryLabel: string;
  totalPairs: number;
  currentGroups: number;
  /** Partidos de grupos con resultado. */
  playedInGroups: number;
  pending: boolean;
  onClose: () => void;
  onConfirm: (numGroups: number, force: boolean) => void;
}) {
  const [numGroups, setNumGroups] = useState<number>(currentGroups >= 1 && currentGroups <= 16 ? currentGroups : 3);
  const [typed, setTyped] = useState("");
  const requiresForce = playedInGroups > 0;
  const confirmOk = !requiresForce || typed === RESTRUCTURE_WORD;
  const sizesValid = numGroups >= 1 && numGroups <= 16 && totalPairs >= numGroups * MIN_PAIRS_PER_GROUP;

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Reestructurar grupos"
      description={`${categoryLabel} · ${totalPairs} parejas confirmadas`}
      busy={pending}
      footer={
        <ModalFooter
          secondary={<Button variant="secondary" disabled={pending} onClick={onClose}>Cancelar</Button>}
          primary={
            <Button
              variant={requiresForce ? "danger" : "primary"}
              loading={pending}
              disabled={!confirmOk || !sizesValid || numGroups === currentGroups}
              onClick={() => onConfirm(numGroups, requiresForce)}
            >
              Reestructurar
            </Button>
          }
        />
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-sm font-medium text-foreground">Nuevo número de grupos</p>
          <Segmented<string>
            label="Número de grupos"
            value={String(numGroups)}
            onValueChange={(v) => setNumGroups(Number(v))}
            items={GROUP_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Ahora hay {currentGroups}. Mínimo {MIN_PAIRS_PER_GROUP} parejas por grupo
            {GROUP_OPTIONS.some((n) => totalPairs < n * MIN_PAIRS_PER_GROUP) && `: con ${totalPairs} parejas, hasta ${Math.floor(totalPairs / MIN_PAIRS_PER_GROUP)} grupos`}.
            El reparto es en serpiente por SPA si el torneo usa semillas, y al azar si no.
          </p>
        </div>

        {requiresForce && (
          <Banner tone="danger" blocking title="Se borrarán resultados">
            Hay {playedInGroups} {playedInGroups === 1 ? "partido jugado" : "partidos jugados"} en la fase de grupos y reestructurar
            los borra para siempre. La fase eliminatoria no se toca.
            <div className="mt-2">
              <Field label={`Escribe ${RESTRUCTURE_WORD} para confirmar`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={RESTRUCTURE_WORD} autoComplete="off" />
              </Field>
            </div>
          </Banner>
        )}

        {!sizesValid && (
          <p role="alert" className="text-sm text-warning">
            No se pueden repartir {totalPairs} parejas en {numGroups} grupos (mínimo {MIN_PAIRS_PER_GROUP} por grupo).
          </p>
        )}
      </div>
    </Modal>
  );
}

/** «Renombrar grupo»: el nombre nuevo en una ventana (antes, el `prompt()` del navegador). */
export function RenameGroupDialog({
  currentName,
  pending,
  onClose,
  onConfirm,
}: {
  currentName: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: (name: string) => void;
}) {
  const [name, setName] = useState(currentName);
  const trimmed = name.trim();
  const submit = () => {
    if (trimmed && trimmed !== currentName) onConfirm(trimmed);
  };
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Renombrar ${currentName}`}
      size="sm"
      busy={pending}
      footer={
        <ModalFooter
          secondary={<Button variant="secondary" disabled={pending} onClick={onClose}>Cancelar</Button>}
          primary={
            <Button variant="primary" loading={pending} disabled={!trimmed || trimmed === currentName} onClick={submit}>
              Renombrar
            </Button>
          }
        />
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Nombre del grupo">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>
      </form>
    </Modal>
  );
}
