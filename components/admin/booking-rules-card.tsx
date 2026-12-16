/**
 * Tarjeta «Reglas de reserva» de la configuración de reservas del club:
 * «Reservas sin huecos» (flexible o estricto) y «Antelación con arrastre».
 * Solo afectan a lo que reserva un jugador desde la app; las reservas que
 * crea o mueve el club desde el panel no las sufren.
 */

"use client";

import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  DEFAULT_RULE_FROM,
  DEFAULT_RULE_TO,
  STRICT_EXAMPLE,
  advanceExample,
  type BookingRulesForm,
} from "@/lib/utils/booking-rules";

interface Props {
  value: BookingRulesForm;
  onChange: (patch: Partial<BookingRulesForm>) => void;
  /** Solo lectura: la casilla no se puede marcar (el modo y las horas los apaga el `fieldset` que lo contiene). */
  disabled?: boolean;
}

export function BookingRulesCard({ value, onChange, disabled = false }: Props) {
  const strictOn = value.strictModeEnabled;
  const advanceOn = value.advanceRuleEnabled;

  return (
    <Card title="Reglas de reserva">
      <p className="-mt-1 mb-4 text-sm text-muted-foreground">
        Valen para lo que reservan los jugadores desde la app. Las reservas que haces tú desde el panel no las tienen en
        cuenta.
      </p>

      <div className="space-y-6">
        {/* Reservas sin huecos */}
        <div className="space-y-3">
          <div>
            <h4 className="text-sm font-semibold">Reservas sin huecos</h4>
            <p className="mt-0.5 text-sm text-muted-foreground">
              En estricto, el jugador solo ve las horas que no dejan en la pista un hueco suelto más corto que la
              reserva mínima que ofrece.
            </p>
          </div>
          <Segmented
            label="Modo de reservas"
            value={strictOn ? "strict" : "flexible"}
            onValueChange={(mode) =>
              onChange(
                mode === "strict"
                  ? {
                      strictModeEnabled: true,
                      strictFrom: value.strictFrom ?? DEFAULT_RULE_FROM,
                      strictTo: value.strictTo ?? DEFAULT_RULE_TO,
                    }
                  : { strictModeEnabled: false },
              )
            }
            items={[
              { value: "flexible", label: "Flexible" },
              { value: "strict", label: "Estricto" },
            ]}
          />
          {strictOn && (
            <TimeRange
              label="Estricto para las reservas que empiezan"
              from={value.strictFrom}
              to={value.strictTo}
              onFrom={(v) => onChange({ strictFrom: v })}
              onTo={(v) => onChange({ strictTo: v })}
            />
          )}
          <p className="text-sm text-muted-foreground">Ejemplo: {STRICT_EXAMPLE}</p>
        </div>

        <hr className="border-border" />

        {/* Antelación con arrastre */}
        <div className="space-y-3">
          <div>
            <Checkbox
              label={<span className="font-semibold">Antelación con arrastre</span>}
              checked={advanceOn}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange({
                  advanceRuleEnabled: checked,
                  ...(checked
                    ? {
                        advanceRuleFrom: value.advanceRuleFrom ?? DEFAULT_RULE_FROM,
                        advanceRuleTo: value.advanceRuleTo ?? DEFAULT_RULE_TO,
                      }
                    : {}),
                })
              }
            />
            <p className="ml-[30px] text-sm text-muted-foreground">
              En las horas flojas, quien organiza un partido tiene que reservar con más antelación para dar tiempo a
              llenarlo. Los demás jugadores se apuntan hasta el último momento.
            </p>
          </div>
          {advanceOn && (
            <div className="space-y-3">
              <TimeRange
                label="Se aplica a las reservas que empiezan"
                from={value.advanceRuleFrom}
                to={value.advanceRuleTo}
                onFrom={(v) => onChange({ advanceRuleFrom: v })}
                onTo={(v) => onChange({ advanceRuleTo: v })}
              />
              <Field label="Antelación que se exige en esa franja (minutos)">
                <Input
                  type="number"
                  min={0}
                  max={2880}
                  inputMode="numeric"
                  className="w-28"
                  value={value.advanceRuleMinutes}
                  onChange={(e) => onChange({ advanceRuleMinutes: Number(e.target.value) })}
                />
              </Field>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Ejemplo: {advanceExample(value.advanceRuleFrom, value.advanceRuleMinutes)}
          </p>
        </div>
      </div>
    </Card>
  );
}

function TimeRange({
  label,
  from,
  to,
  onFrom,
  onTo,
}: {
  label: string;
  from: string | null;
  to: string | null;
  onFrom: (v: string | null) => void;
  onTo: (v: string | null) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-4">
        <Field label="Desde" className="w-36">
          <Input
            type="time"
            aria-label={`${label}: desde`}
            value={from ?? ""}
            onChange={(e) => onFrom(e.target.value || null)}
          />
        </Field>
        <Field label="Hasta" className="w-36">
          <Input
            type="time"
            aria-label={`${label}: hasta`}
            value={to ?? ""}
            onChange={(e) => onTo(e.target.value || null)}
          />
        </Field>
      </div>
    </fieldset>
  );
}
