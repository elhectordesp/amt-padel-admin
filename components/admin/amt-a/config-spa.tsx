"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { SpaConfig } from "@/types";
import { ConfigBlock, ConfigSaveBar, ConfigSkeleton, NumberField, useSectionDraft } from "./config-parts";

const QUERY_KEY = ["spa-config"];

/** Configuración › SPA: cómo se mueven los puntos, y recalcular el ranking entero. */
export function ConfigSpa() {
  const qc = useQueryClient();
  const [showRecalcModal, setShowRecalcModal] = useState(false);
  const [recalcStartedAt, setRecalcStartedAt] = useState<number | null>(null);
  const [recalcElapsed, setRecalcElapsed] = useState(0);

  // Los segundos que lleva, sin llamar a Date.now() al pintar
  useEffect(() => {
    if (recalcStartedAt == null) return;
    const tick = () => setRecalcElapsed(Math.round((Date.now() - recalcStartedAt) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [recalcStartedAt]);

  const query = useQuery({ queryKey: QUERY_KEY, queryFn: adminService.spa.config });
  const { cfg, local, dirty, setLocal, reset } = useSectionDraft<SpaConfig>(query.data);

  const save = useMutation({
    mutationFn: () => adminService.spa.updateConfig(local!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success("Configuración SPA guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const recalculate = useMutation({
    mutationFn: adminService.spa.recalculate,
    onSuccess: () => {
      toast.success("Recalculación iniciada — puede tardar varios minutos");
      setShowRecalcModal(false);
      setRecalcStartedAt(Date.now());
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setNested = (key: keyof SpaConfig, subKey: string, val: number) =>
    setLocal((p) => (p ? { ...p, [key]: { ...(p[key] as Record<string, number>), [subKey]: val } } : p));

  if (query.isError) return <ErrorState title="No se pudo cargar la configuración SPA" onRetry={() => void query.refetch()} />;
  if (!cfg || !cfg.k_factors) return <ConfigSkeleton />;

  return (
    <div className="space-y-4">
      <ConfigBlock title="K-factors: volatilidad" description="Cuántos puntos SPA se mueven por partido según el historial del jugador.">
        <p className="text-sm text-muted-foreground">K mayor = cambios más bruscos. Recomendado: calibrando 32, asentando 16, estable 8.</p>
        <NumberField label="Calibrando (menos partidos que los de calibración)" value={cfg.k_factors.calibrating} onChange={(v) => setNested("k_factors", "calibrating", v)} min={1} />
        <NumberField label="Asentando (fiabilidad menor del 60 %)" value={cfg.k_factors.settling} onChange={(v) => setNested("k_factors", "settling", v)} min={1} />
        <NumberField label="Estable (fiabilidad del 60 % o más)" value={cfg.k_factors.stable} onChange={(v) => setNested("k_factors", "stable", v)} min={1} />
      </ConfigBlock>

      <ConfigBlock title="Multiplicadores por nivel del circuito">
        <NumberField label="Open" value={cfg.tier_multipliers.open} onChange={(v) => setNested("tier_multipliers", "open", v)} step={0.1} min={0.1} />
        <NumberField label="Silver" value={cfg.tier_multipliers.silver} onChange={(v) => setNested("tier_multipliers", "silver", v)} step={0.1} min={0.1} />
        <NumberField label="Gold" value={cfg.tier_multipliers.gold} onChange={(v) => setNested("tier_multipliers", "gold", v)} step={0.1} min={0.1} />
      </ConfigBlock>

      <ConfigBlock title="Multiplicadores por ronda">
        <NumberField label="Fase de grupos" value={cfg.round_multipliers.groups} onChange={(v) => setNested("round_multipliers", "groups", v)} step={0.05} min={0.1} />
        <NumberField label="Octavos / previas" value={cfg.round_multipliers.r16} onChange={(v) => setNested("round_multipliers", "r16", v)} step={0.05} min={0.1} />
        <NumberField label="Cuartos de final" value={cfg.round_multipliers.quarterfinal} onChange={(v) => setNested("round_multipliers", "quarterfinal", v)} step={0.05} min={0.1} />
        <NumberField label="Semifinal" value={cfg.round_multipliers.semifinal} onChange={(v) => setNested("round_multipliers", "semifinal", v)} step={0.05} min={0.1} />
        <NumberField label="Final" value={cfg.round_multipliers.final} onChange={(v) => setNested("round_multipliers", "final", v)} step={0.05} min={0.1} />
      </ConfigBlock>

      <ConfigBlock title="Puntos de circuito base">
        <NumberField label="Ganador" value={cfg.circuit_base_points.winner} onChange={(v) => setNested("circuit_base_points", "winner", v)} min={0} />
        <NumberField label="Finalista" value={cfg.circuit_base_points.finalist} onChange={(v) => setNested("circuit_base_points", "finalist", v)} min={0} />
        <NumberField label="Semifinal" value={cfg.circuit_base_points.semifinal} onChange={(v) => setNested("circuit_base_points", "semifinal", v)} min={0} />
        <NumberField label="Cuartos" value={cfg.circuit_base_points.quarterfinal} onChange={(v) => setNested("circuit_base_points", "quarterfinal", v)} min={0} />
        <NumberField label="Octavos" value={cfg.circuit_base_points.r16} onChange={(v) => setNested("circuit_base_points", "r16", v)} min={0} />
        <NumberField label="Fase de grupos" value={cfg.circuit_base_points.groups} onChange={(v) => setNested("circuit_base_points", "groups", v)} min={0} />
      </ConfigBlock>

      <ConfigBlock title="Parámetros generales">
        <NumberField label="SPA inicial (jugadores nuevos)" value={cfg.starting_spa} onChange={(v) => setLocal((p) => (p ? { ...p, starting_spa: v } : p))} min={0} />
        <NumberField label="Partidos para la calibración completa" value={cfg.calibration_matches} onChange={(v) => setLocal((p) => (p ? { ...p, calibration_matches: v } : p))} min={1} suffix="partidos" />
      </ConfigBlock>

      <ConfigBlock title="Umbrales de categoría SPA" description="Define el rango [mín, máx] de puntos SPA de cada categoría. Tras modificarlos, recalcula.">
        {(Object.entries(cfg.thresholds) as [string, [number, number]][]).map(([level, [min, max]]) => {
          const label = level === "iniciacion" ? "Iniciación" : level.replace("a", "ª");
          return (
            <div key={level} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border pb-4 last:border-0 last:pb-0">
              <span className="w-24 text-sm font-medium">{label}</span>
              <Input
                type="number"
                inputMode="numeric"
                aria-label={`${label}: mínimo`}
                value={min}
                min={0}
                onChange={(e) =>
                  setLocal((p) => (p ? { ...p, thresholds: { ...p.thresholds, [level]: [Number(e.target.value), max] as [number, number] } } : p))
                }
                className="w-24 text-right"
              />
              <span aria-hidden className="text-sm text-muted-foreground">—</span>
              <Input
                type="number"
                inputMode="numeric"
                aria-label={`${label}: máximo`}
                value={max}
                min={0}
                onChange={(e) =>
                  setLocal((p) => (p ? { ...p, thresholds: { ...p.thresholds, [level]: [min, Number(e.target.value)] as [number, number] } } : p))
                }
                className="w-24 text-right"
              />
              <span className="text-sm text-muted-foreground">SPA</span>
            </div>
          );
        })}
      </ConfigBlock>

      <Card title="Recalcular SPA" padding="lg">
        <p className="mb-4 max-w-xl text-sm text-muted-foreground">
          Recalcula los puntos SPA de todos los jugadores desde el historial de partidos, con la configuración actual. No se puede deshacer.
        </p>
        <Button
          variant="secondary"
          size="md"
          iconStart={RefreshCw}
          loading={recalculate.isPending}
          disabled={recalcStartedAt !== null}
          onClick={() => setShowRecalcModal(true)}
        >
          {recalcStartedAt ? "Recalculando…" : "Recalcular todo"}
        </Button>
      </Card>

      {recalcStartedAt && (
        <Banner
          tone="warning"
          title="Recalculación SPA en marcha"
          action={
            <Button variant="ghost" size="sm" onClick={() => setRecalcStartedAt(null)}>
              Ocultar
            </Button>
          }
        >
          Iniciada hace {recalcElapsed} s. Puede tardar varios minutos. Puedes cerrar esta página: el cálculo continúa en el servidor.
        </Banner>
      )}

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={reset} />

      <ConfirmModal
        open={showRecalcModal}
        title="¿Recalcular todo el SPA?"
        description="Se recalcularán los puntos SPA de TODOS los jugadores. No se puede deshacer."
        confirmLabel="Recalcular todo"
        danger
        loading={recalculate.isPending}
        onClose={() => setShowRecalcModal(false)}
        onConfirm={() => recalculate.mutate()}
      />
    </div>
  );
}
