"use client";

import { useId, useState } from "react";
import { BookingBlock, FreeSlot, type BookingBlockKind, type BookingBlockPayment, type BookingBlockPlayers } from "@/components/ui/booking-block";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import { PaymentForm } from "@/components/admin/payment/payment-form";
import type { PaymentOutcome, PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { useGridNavigation, type GridSpan } from "@/lib/use-grid-navigation";
import { useMediaQuery } from "@/lib/use-media-query";
import { toast } from "@/lib/toast";

/*
 * Las piezas de R2a, E2 (formulario, ventana de cobro y rejilla del calendario).
 * Los datos son de ejemplo (fixtures, como los de los tests): no salen de
 * ninguna petición, y «cobrar» aquí solo espera un momento para enseñar la
 * ventana ocupada.
 */

const PARTNERS = [
  { id: "s1", name: "Miguel", active: true },
  { id: "s2", name: "Moisés", active: true },
  { id: "s3", name: "Beatriz (de baja)", active: false },
];

/** Un cobro de ejemplo: tarda un poco (la ventana ocupada) y sabe deshacerse. */
async function sampleCharge(values: PaymentValues): Promise<PaymentResult> {
  await new Promise((resolve) => setTimeout(resolve, 700));
  return {
    undo: async () => {
      toast(`Deshecho: ${values.method}`);
    },
  };
}

function showOutcome(outcome: PaymentOutcome) {
  toast(outcome.undo ? `${outcome.message} (con «Deshacer»)` : outcome.message);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function FormPieces() {
  const [amount, setAmount] = useState("20,00");
  const [court, setCourt] = useState("");
  const [onlyUnpaid, setOnlyUnpaid] = useState(true);
  const [method, setMethod] = useState<"CASH" | "CARD" | null>(null);
  const [view, setView] = useState("hoy");
  const [period, setPeriod] = useState("todo");
  return (
    <Section title="Campos y elección (R2a)">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Teléfono" hint="Para avisarle de cambios">
          <Input type="tel" inputMode="tel" autoComplete="tel" defaultValue="612 345 678" />
        </Field>
        <Field label="Nota" optional error="Escribe menos de 200 caracteres">
          <Input defaultValue="Trae su pala" />
        </Field>
        <Field label="Importe cobrado">
          <MoneyInput value={amount} onValueChange={(text) => setAmount(text)} />
        </Field>
        <Field label="Pista">
          <Select
            value={court}
            onChange={(e) => setCourt(e.target.value)}
            placeholder="Elige…"
            options={[
              { value: "p1", label: "Pista 1 · cubierta" },
              { value: "p2", label: "Pista 2" },
              { value: "p3", label: "Pista 3", disabled: true },
            ]}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-x-6">
        <Checkbox label="Solo sin cobrar" checked={onlyUnpaid} onCheckedChange={setOnlyUnpaid} />
        <Checkbox label="Seleccionar todo" checked={false} indeterminate onCheckedChange={() => {}} />
        <Checkbox label="Deshabilitada" checked disabled onCheckedChange={() => {}} />
      </div>
      <ChoiceCards
        label="Cobrada ahora"
        value={method}
        onValueChange={setMethod}
        options={[
          { value: "CASH", label: "Efectivo", hint: "Entra en la caja" },
          { value: "CARD", label: "Tarjeta" },
        ]}
        error={method ? undefined : "Elige cómo paga"}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Filtrar reservas"
          value={view}
          onValueChange={setView}
          items={[
            { value: "hoy", label: "Hoy" },
            { value: "proximas", label: "Próximas" },
            { value: "historico", label: "Histórico", count: 11 },
            { value: "todas", label: "Todas" },
          ]}
        />
        <Segmented
          label="Franja"
          value={period}
          onValueChange={setPeriod}
          items={[
            { value: "todo", label: "Todo" },
            { value: "manana", label: "Mañana" },
            { value: "tarde", label: "Tarde" },
          ]}
        />
      </div>
    </Section>
  );
}

function PaymentPieces() {
  const [dialog, setDialog] = useState(false);
  return (
    <Section title="Ventana de cobro (R2a)">
      <p className="text-sm text-muted-foreground">
        Camino rápido: tocar el método cobra el importe entero. Con Cuentas, en Bizum cobra elegir el móvil.
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
          <h3 className="text-sm font-semibold">Reserva entera, con Cuentas</h3>
          <PaymentForm
            payers={[{ id: "b1", name: "Carlos Fernández", amountCents: 2000 }]}
            methods={["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER", "VOUCHER"]}
            vouchers={[{ id: "v1", label: "Bono 10 pistas", hint: "Quedan 3" }]}
            bizumPartners={PARTNERS}
            subject="Reserva de Carlos Fernández"
            onSubmit={sampleCharge}
            onPaid={showOutcome}
          />
        </div>
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
          <h3 className="text-sm font-semibold">Lo que queda, por partes</h3>
          <PaymentForm
            payers={[
              { id: "p1", name: "Pedro García", amountCents: 1000 },
              { id: "p2", name: "Sergio Mora", amountCents: 1000 },
            ]}
            amountsEditable
            methods={["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER", "DEBT"]}
            subject="Reserva de Pedro García"
            notice={{ tone: "info", text: "La caja de hoy ya está cerrada: el cobro saldrá como cambio." }}
            onSubmit={sampleCharge}
            onPaid={showOutcome}
          />
        </div>
      </div>
      <Button variant="secondary" onClick={() => setDialog(true)}>
        Abrir la ventana de cobro
      </Button>
      <PaymentDialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Cobrar reserva"
        concept="Pista 2 · jue 3 dic, 10:00–11:30"
        payers={[{ id: "b2", name: "Beatriz Cañas Ortega", amountCents: 2400 }]}
        amountsEditable
        methods={["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER"]}
        bizumPartners={PARTNERS}
        subject="Reserva de Beatriz Cañas Ortega"
        onSubmit={sampleCharge}
        onPaid={showOutcome}
      />
    </Section>
  );
}

const COURTS = ["Pista 1", "Pista 2", "Pista 3", "Pista 4", "Pista 5"];
const FIRST_MINUTE = 8 * 60;
const ROWS = 28; // de 08:00 a 22:00, en medias horas
const DAY_LABEL = "jueves 3 de diciembre";
const hhmm = (row: number) => {
  const m = FIRST_MINUTE + row * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

interface SampleBlock {
  col: number;
  row: number;
  span: number;
  kind?: BookingBlockKind;
  title: string;
  payment?: BookingBlockPayment;
  origin?: string;
  players?: BookingBlockPlayers;
  fixed?: boolean;
  past?: boolean;
}

const BLOCKS: SampleBlock[] = [
  { col: 0, row: 0, span: 3, title: "Carlos Fernández Ruiz", payment: { state: "unpaid", amountCents: 2000 }, origin: "Por teléfono", players: { count: 0 }, past: true },
  { col: 0, row: 4, span: 2, kind: "class", title: "Clase · Iniciación adultos" },
  { col: 1, row: 1, span: 3, title: "Beatriz Cañas Ortega", payment: { state: "paid" }, origin: "App", players: { count: 4 }, fixed: true },
  { col: 1, row: 20, span: 3, title: "Pedro García", payment: { state: "partial", pendingCents: 1000 }, origin: "App", players: { count: 4 } },
  { col: 2, row: 2, span: 4, kind: "blocked", title: "Bloqueada · Mantenimiento" },
  { col: 2, row: 22, span: 3, kind: "event", title: "Rueda · Americana del sábado" },
  { col: 3, row: 4, span: 3, title: "Lucía Martín", payment: { state: "voucher" }, players: { count: 2, open: true, capacity: 4 } },
  { col: 4, row: 0, span: 2, title: "Sergio Mora", payment: { state: "paid" }, origin: "Por teléfono", past: true },
  { col: 4, row: 24, span: 3, title: "Moisés Navarro", payment: { state: "unpaid", amountCents: 2400 }, origin: "App", players: { count: 4 } },
];

const blockAt = (row: number, col: number) => BLOCKS.find((b) => b.col === col && row >= b.row && row < b.row + b.span);
const cellAt = (row: number, col: number): GridSpan => {
  const b = blockAt(row, col);
  return b ? { row: b.row, span: b.span } : { row, span: 1 };
};

/**
 * La rejilla del día (spec §4.22 y contrato de R2a, E2-9), como la hará E3:
 * una tabla `role="grid"` en su caja con desplazamiento interno, la columna de
 * horas fija a la izquierda, la fila de pistas fija arriba y, en el móvil,
 * 2,5 pistas a la vista con encaje por pista justo a la derecha de las horas
 * (`scroll-padding-left` = columna de horas). Ver la decisión en el commit.
 */
function GridPieces() {
  const fine = useMediaQuery("(pointer: fine)");
  const [selected, setSelected] = useState<string | null>(null);
  const [paying, setPaying] = useState<SampleBlock | null>(null);
  const nav = useGridNavigation({ rows: ROWS, cols: COURTS.length, cellAt });
  return (
    <Section title="Rejilla del calendario (R2a)">
      <div className="flex flex-wrap gap-2" aria-label="Estados del bloque">
        {[
          { label: "Normal", props: {} },
          { label: "Pasada", props: { past: true } },
          { label: "Cancelada", props: { cancelled: true } },
          { label: "Abierta", props: { selected: true } },
        ].map(({ label, props }) => (
          <div key={label} className="relative h-[72px] w-40">
            <BookingBlock court="Pista 1" start="10:00" end="11:30" title={`${label} · Carlos`} payment={{ state: "unpaid", amountCents: 2000 }} {...props} />
          </div>
        ))}
      </div>
      <div
        data-slot="booking-grid"
        className="h-[520px] overflow-auto overscroll-contain rounded-lg border border-border bg-surface [--court-w:max(130px,calc((100cqi-var(--hours-col-w))/var(--courts)))] [--grid-head-h:40px] [--hours-col-w:56px] [container-type:inline-size] [scroll-padding-left:var(--hours-col-w)] [scroll-padding-top:var(--grid-head-h)] [scroll-snap-type:x_mandatory] max-sm:[--court-w:calc((100cqi-var(--hours-col-w))/2.5)]"
        style={{ "--courts": COURTS.length } as React.CSSProperties}
      >
        <table
          role="grid"
          aria-label={`Reservas del ${DAY_LABEL}`}
          className="w-[calc(var(--hours-col-w)+var(--courts)*var(--court-w))] table-fixed border-separate border-spacing-0 text-sm"
        >
          <colgroup>
            <col className="w-(--hours-col-w)" />
            {COURTS.map((c) => (
              <col key={c} className="w-(--court-w)" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="sticky top-0 left-0 z-30 h-(--grid-head-h) border-b border-border bg-surface-muted px-2 text-left text-xs font-medium text-muted-foreground">
                Hora
              </th>
              {COURTS.map((c) => (
                <th
                  key={c}
                  scope="col"
                  data-court={c}
                  className="sticky top-0 z-20 h-(--grid-head-h) truncate border-b border-l border-border bg-surface-muted px-2 text-left font-semibold [scroll-snap-align:none_start]"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, row) => (
              <tr key={row}>
                <th
                  scope="row"
                  data-row={row}
                  className="sticky left-0 z-10 h-(--slot-h) border-t border-border bg-surface px-2 text-left align-top text-xs font-medium tabular-nums text-muted-foreground"
                >
                  {row % 2 === 0 ? hhmm(row) : <span className="sr-only">{hhmm(row)}</span>}
                </th>
                {COURTS.map((court, col) => {
                  const b = blockAt(row, col);
                  if (b && b.row !== row) return null; // la tapa la reserva de arriba
                  if (b) {
                    const key = `${col}-${row}`;
                    return (
                      <td key={court} rowSpan={b.span} className="relative border-t border-l border-border p-0 align-top">
                        <BookingBlock
                          {...nav.cellProps(row, col)}
                          kind={b.kind}
                          court={court}
                          start={hhmm(b.row)}
                          end={hhmm(b.row + b.span)}
                          title={b.title}
                          payment={b.payment}
                          origin={b.origin}
                          players={b.players}
                          showDetail={fine && b.span >= 2}
                          fixed={b.fixed}
                          past={b.past}
                          selected={selected === key}
                          onClick={() => {
                            setSelected(key);
                            if (b.payment?.state === "unpaid") setPaying(b);
                          }}
                        />
                      </td>
                    );
                  }
                  return (
                    <td key={court} className="border-t border-l border-border p-0">
                      <FreeSlot
                        {...nav.cellProps(row, col)}
                        court={court}
                        dayLabel={DAY_LABEL}
                        time={hhmm(row)}
                        onClick={() => toast(`Nueva reserva: ${court} a las ${hhmm(row)}`)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaymentDialog
        open={paying !== null}
        onClose={() => {
          setPaying(null);
          setSelected(null);
        }}
        title="Cobrar reserva"
        concept={paying ? `${COURTS[paying.col]} · jue 3 dic, ${hhmm(paying.row)}–${hhmm(paying.row + paying.span)}` : undefined}
        payers={paying ? [{ id: "x", name: paying.title, amountCents: paying.payment?.state === "unpaid" ? paying.payment.amountCents : 0 }] : []}
        methods={["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER"]}
        bizumPartners={PARTNERS}
        subject={paying ? `Reserva de ${paying.title}` : ""}
        onSubmit={sampleCharge}
        onPaid={showOutcome}
      />
    </Section>
  );
}

/** Las secciones de R2a, E2 (cobro y rejilla): van al final del catálogo. */
export function R2aCobroRejillaSections() {
  return (
    <>
      <FormPieces />
      <PaymentPieces />
      <GridPieces />
    </>
  );
}
