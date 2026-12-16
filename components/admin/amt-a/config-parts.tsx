"use client";

import { useEffect, useState } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { useLeaveGuard } from "@/lib/use-leave-guard";

/**
 * Piezas comunes de las secciones de Configuración (T4): lo que antes eran los
 * `Section`, `FieldRow`, `Soon`, `SaveBar` y el guardián de salir con cambios de
 * `configuracion/page.tsx`.
 */

/**
 * El borrador de una sección: copia editable de lo que devuelve el servidor, sin
 * tocar lo guardado hasta pulsar «Guardar». Mientras no se edita, se ve lo del
 * servidor; `reset` vuelve a copiarlo. Sucio si el borrador y lo guardado difieren.
 */
export function useSectionDraft<T>(data: T | undefined) {
  const [local, setLocal] = useState<T | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (data && !local) setLocal(structuredClone(data)); }, [data, local]);

  const cfg = local ?? data;
  const dirty = !!local && !!data && JSON.stringify(local) !== JSON.stringify(data);
  const set = <K extends keyof T>(key: K, value: T[K]) =>
    setLocal((prev) => (prev ? { ...prev, [key]: value } : prev));
  return { cfg, local, dirty, set, setLocal, reset: () => setLocal(null) };
}

/** Un bloque de la sección: su título, para qué sirve y los campos. */
export function ConfigBlock({
  title, description, children,
}: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card title={title} padding="lg">
      {description && <p className="-mt-2 mb-4 text-sm text-muted-foreground">{description}</p>}
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

/** Un número con su etiqueta y, a su derecha, la unidad. */
export function NumberField({
  label, value, onChange, step = 1, min, suffix,
}: { label: string; value: number; onChange: (value: number) => void; step?: number; min?: number; suffix?: string }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          inputMode="decimal"
          value={value}
          step={step}
          min={min}
          onChange={(e) => onChange(Number(e.target.value))}
          className="max-w-32 text-right"
        />
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </div>
    </Field>
  );
}

/**
 * Ajustes que se guardaban pero nadie aplicaba (D10, P2-12): se ven, sin poder
 * tocarlos, con «Próximamente». Cuando el servidor o la app los use, se sacan de aquí.
 */
export function ComingSoon({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <StatusChip tone="neutral">Próximamente</StatusChip>
        {note ?? "Todavía no tiene efecto: cambiarlo no cambia nada en la app ni en el panel."}
      </p>
      <fieldset disabled aria-disabled className="min-w-0 space-y-4 opacity-60">
        {children}
      </fieldset>
    </div>
  );
}

/** Lo que se ve mientras llega la sección. */
export function ConfigSkeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} variant="block" />
      ))}
    </div>
  );
}

/**
 * El único «Guardar» de la sección, en el pie fijo, y el aviso al salir con cambios
 * (`useLeaveGuard`): cambiar de sección, ir a otra pantalla, recargar o volver atrás.
 */
export function ConfigSaveBar({
  dirty, saving, onSave, onDiscard,
}: { dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void }) {
  const leaveGuard = useLeaveGuard(dirty, "Tienes cambios sin guardar en esta sección de la configuración. Si sales ahora, se perderán.");
  return (
    <>
      <ActionBar
        visible={dirty}
        className="mt-6"
        status="Hay cambios sin guardar"
        secondary={
          <Button type="button" variant="secondary" size="md" disabled={saving} onClick={onDiscard}>
            Descartar
          </Button>
        }
        primary={
          <Button type="button" size="lg" variant="primary" loading={saving} loadingLabel="Guardando…" onClick={onSave}>
            Guardar cambios
          </Button>
        }
      />
      {leaveGuard}
    </>
  );
}
