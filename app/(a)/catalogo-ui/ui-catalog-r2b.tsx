"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PhoneInput, Textarea } from "@/components/ui/input";
import { PersonName, personLabel, type PersonNameData } from "@/components/ui/person-name";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { useLeaveGuard } from "@/lib/use-leave-guard";

/*
 * Las piezas de R2b (entrega E1): interruptor, pestañas de contenido, texto de
 * varias líneas, teléfono, etiqueta de persona completa y pie de acciones con el
 * aviso al salir. Los datos son de ejemplo (fixtures, como los de los tests): no
 * salen de ninguna petición.
 */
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

const ALL_TAGS_PERSON: PersonNameData = {
  name: "Ana López",
  phone: "699000111",
  inactive: true,
  hasApp: false,
  minor: true,
  member: true,
};

const PEOPLE: readonly PersonNameData[] = [
  { name: "Sergio Mora", phone: "612345678", hasApp: true, member: true },
  { name: "Beatriz Cañas Ortega", phone: "634567890", hasApp: false },
  { name: "Rodri", phone: "600111222", inactive: true },
  { name: "Lucía Pérez", hasApp: false, minor: true },
  ALL_TAGS_PERSON,
];

const TABS = [
  { value: "dia", label: "Caja del día" },
  { value: "deudas", label: "Sin cobrar", count: 3 },
  { value: "cierre", label: "Cierre" },
] as const;

const MANY_TABS = [
  { value: "resumen", label: "Resumen" },
  { value: "cuadro", label: "Cuadro" },
  { value: "jornadas", label: "Jornadas" },
  { value: "calendario", label: "Calendario" },
  { value: "clasificacion", label: "Clasificación" },
  { value: "inscripciones", label: "Inscripciones", count: 12 },
  { value: "horarios", label: "Horarios" },
  { value: "mas", label: "Más" },
] as const;

type TabsView = (typeof TABS)[number]["value"];
type ManyTabsView = (typeof MANY_TABS)[number]["value"];

const SAVED_NOTE = "Prefiere pista cubierta.";

export function UiCatalogR2b() {
  const [autoNotice, setAutoNotice] = useState(true);
  const [tab, setTab] = useState<TabsView>("dia");
  const [manyTab, setManyTab] = useState<ManyTabsView>("resumen");
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [saved, setSaved] = useState(SAVED_NOTE);
  const [editing, setEditing] = useState(SAVED_NOTE);
  const dirty = editing !== saved;
  const leaveGuard = useLeaveGuard(dirty, "La nota de ejemplo no se ha guardado.");

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 pb-6 sm:px-6">
      <Section title="Interruptor">
        <p className="text-sm text-muted-foreground">
          Solo para ajustes que se aplican al momento. Con «Guardar», una casilla.
        </p>
        <div className="grid max-w-md gap-1">
          <Switch label="Avisar por email" checked={autoNotice} onCheckedChange={setAutoNotice} />
          <Switch label="Cobro anticipado" checked={false} onCheckedChange={() => {}} stateText />
          <Switch
            label="Recordatorio al jugador"
            description="Se manda 24 horas antes de la reserva"
            checked
            onCheckedChange={() => {}}
            stateText
          />
          <Switch label="Reservas fijas" checked disabled onCheckedChange={() => {}} />
          <Switch
            label="Cuentas del club"
            checked={false}
            disabledReason="Solo el responsable del club lo puede activar"
            onCheckedChange={() => {}}
          />
        </div>
      </Section>

      <Section title="Pestañas de contenido">
        <Tabs label="Caja" value={tab} onValueChange={setTab} items={TABS}>
          <Tabs.Panel value="dia">Movimientos del día: cobros, ventas y gastos de la caja.</Tabs.Panel>
          <Tabs.Panel value="deudas">Lo que está pendiente de cobrar, por persona.</Tabs.Panel>
          <Tabs.Panel value="cierre">Cuadrar y cerrar el día.</Tabs.Panel>
        </Tabs>
        <p className="text-sm text-muted-foreground">
          En una caja estrecha, la fila se desplaza en horizontal, difumina el borde que oculta pestañas y lleva la
          activa a la vista; con el dedo, sin barra.
        </p>
        <Tabs label="Secciones del torneo" value={manyTab} onValueChange={setManyTab} items={MANY_TABS} className="max-w-sm">
          {MANY_TABS.map((t) => (
            <Tabs.Panel key={t.value} value={t.value}>
              {t.label}
            </Tabs.Panel>
          ))}
        </Tabs>
      </Section>

      <Section title="Texto de varias líneas y teléfono">
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Nota" hint="Solo la ve el club" optional>
            <Textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Field label="Nota de la reserva" error="Es demasiado larga para el parte">
            <Textarea maxLength={20} value="Prefiere pista cubierta, sin sol" onChange={() => {}} />
          </Field>
          <Field label="Teléfono" hint="Para avisarle de cambios" optional>
            <PhoneInput value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="Teléfono del tutor" error="Pon al menos 9 cifras">
            <PhoneInput value="6001" onChange={() => {}} />
          </Field>
        </div>
      </Section>

      <Section title="Etiqueta de persona completa">
        <div className="grid gap-4 sm:grid-cols-2">
          {PEOPLE.map((p) => (
            <div key={p.name} className="space-y-1 rounded-lg border border-border p-3">
              <PersonName person={p} secondary="phone" />
              <p className="text-xs text-muted-foreground">
                En texto: {personLabel(p)} · en un selector: {personLabel(p, ["inactive", "hasApp", "minor"])}
              </p>
            </div>
          ))}
        </div>
        <div className="space-y-1 rounded-lg border border-border p-3">
          <PersonName person={ALL_TAGS_PERSON} show={["inactive", "minor"]} />
          <p className="text-xs text-muted-foreground">Con «show» de «inactive» y «minor»: solo «De baja» y «Menor».</p>
        </div>
      </Section>

      <Section title="Pie de acciones y aviso al salir">
        <p className="text-sm text-muted-foreground">
          Cambia la nota: el pie aparece abajo con el estado anunciado y, mientras haya cambios, recargar la página,
          el «atrás» del navegador o este enlace piden confirmación.
        </p>
        <Field label="Nota del cliente">
          <Textarea maxLength={200} value={editing} onChange={(e) => setEditing(e.target.value)} />
        </Field>
        <Link href="/mi-club/reservas/calendario" className="inline-block text-sm font-medium underline">
          Ir al calendario de reservas
        </Link>
        {leaveGuard}
      </Section>

      <ActionBar
        visible={dirty}
        status="1 cambio sin guardar"
        secondary={
          <Button variant="secondary" onClick={() => setEditing(saved)}>
            Descartar
          </Button>
        }
        primary={
          <Button size="lg" onClick={() => setSaved(editing)}>
            Guardar cambios
          </Button>
        }
      />
    </div>
  );
}
