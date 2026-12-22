"use client";

import { useId, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { DayNavigator } from "@/components/ui/day-navigator";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { toast } from "@/lib/toast";

/*
 * Las piezas de R2a (entrega E2): hoja inferior, «Deshacer», fecha, etiqueta de
 * persona y tabla con selección y acciones de fila. Los datos son de ejemplo
 * (fixtures, como los de los tests): no salen de ninguna petición, y los
 * «Deshacer» de aquí no deshacen nada.
 */
const TODAY = "2026-12-03";

const BOOKINGS = [
  { id: "b1", code: "AB12", time: "18:00", holder: "Sergio Mora", paid: true },
  { id: "b2", code: "CD34", time: "19:30", holder: "Beatriz Cañas Ortega", paid: false },
  { id: "b3", code: "EF56", time: "21:00", holder: "Pedro García", paid: false },
] as const;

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

/** El «Deshacer» de ejemplo: tarda un poco y sale bien, o falla como un 409 del back. */
function exampleUndo(fails: boolean) {
  return () =>
    new Promise<void>((resolve, reject) =>
      setTimeout(
        () => (fails ? reject(new Error("Este cobro ha cambiado: otra persona lo ha tocado. Vuelve a abrir la reserva.")) : resolve()),
        800,
      ),
    );
}

export function UiCatalogR2a() {
  const [open, setOpen] = useState<null | "sheet" | "sheet-panel">(null);
  const [date, setDate] = useState(TODAY);
  const [day, setDay] = useState(TODAY);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const close = () => setOpen(null);
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <Section title="Ventana en el móvil (hoja inferior)">
        <p className="text-sm text-muted-foreground">
          Por debajo de 640 px, la ventana y el panel salen de abajo; con el teclado abierto se apoyan encima de él
          y el pie con la acción principal se sigue viendo.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setOpen("sheet")}>
            Ventana con campos
          </Button>
          <Button variant="secondary" onClick={() => setOpen("sheet-panel")}>
            Panel con campos
          </Button>
        </div>
        <Modal
          open={open === "sheet"}
          onOpenChange={(next) => !next && close()}
          title="Cobrar la reserva"
          description="Pista 2 · jue 3 dic, 19:30–21:00"
          footer={<ModalFooter secondary={<Button variant="secondary" onClick={close}>Cancelar</Button>} primary={<Button>Cobrar 24,00 €</Button>} />}
        >
          {["Importe", "Nota", "Referencia del Bizum", "Quién paga", "Otra nota"].map((label) => (
            <label key={label} className="block space-y-1 text-sm font-medium">
              <span>{label}</span>
              <Input />
            </label>
          ))}
        </Modal>
        <Modal
          open={open === "sheet-panel"}
          onOpenChange={(next) => !next && close()}
          variant="panel"
          size="lg"
          title="Nueva reserva"
          footer={<ModalFooter secondary={<Button variant="secondary" onClick={close}>Cancelar</Button>} primary={<Button>Crear reserva</Button>} />}
        >
          <label className="block space-y-1 text-sm font-medium">
            <span>Titular</span>
            <Input placeholder="Nombre del cliente" />
          </label>
        </Modal>
      </Section>

      <Section title="Deshacer desde el aviso">
        <p className="text-sm text-muted-foreground">
          «Deshacer» sirve 10 s desde que sale el aviso, aunque esté en pausa con el ratón encima.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              toast.undo({ message: "Cobrada en efectivo: 24,00 €", onUndo: exampleUndo(false), href: "/mi-club/reservas/bookings/b2" })
            }
          >
            Cobrar (deshacer sale bien)
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.undo({ message: "Cobrada por Bizum: 24,00 €", onUndo: exampleUndo(true), href: "/mi-club/reservas/bookings/b2" })
            }
          >
            Cobrar (deshacer falla)
          </Button>
        </div>
      </Section>

      <Section title="Fecha y navegador de días">
        <div className="grid gap-6 sm:grid-cols-2">
          <DateField label="Fecha" value={date} onChange={setDate} presets={["hoy", "mañana"]} today={TODAY} />
          <DateField label="Fecha de fin" value="2027-06-30" onChange={() => {}} min={TODAY} disabled />
        </div>
        <DayNavigator value={day} onChange={setDay} today={TODAY} label="Día del calendario" />
      </Section>

      <Section title="Etiqueta de persona">
        <div className="flex flex-wrap items-start gap-8">
          <PersonName person={{ name: "Sergio Mora", phone: "612345678", hasApp: true }} secondary="phone" />
          <PersonName person={{ name: "Beatriz Cañas Ortega", phone: "634567890", hasApp: false }} secondary="phone" />
          <PersonName person={{ name: "Pedro García", hasApp: false }} />
        </div>
      </Section>

      <Section title="Tabla con selección y acciones de fila">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setSelected(new Set(BOOKINGS.map((b) => b.id)))}>
            Seleccionar todas
          </Button>
          {selected.size > 0 && (
            <Button variant="danger" size="sm">
              Cancelar seleccionadas ({selected.size})
            </Button>
          )}
        </div>
        <Table label="Reservas del día">
          <Table.Head>
            <Table.Col select>Seleccionar</Table.Col>
            <Table.Col>Hora</Table.Col>
            <Table.Col primary>Titular</Table.Col>
            <Table.Col status>Cobro</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {BOOKINGS.map((b) => (
            <Table.Row key={b.id} selected={selected.has(b.id)}>
              <Table.Cell>
                <label className="inline-flex size-6 items-center justify-center pointer-coarse:size-11">
                  <input
                    type="checkbox"
                    aria-label={`Seleccionar la reserva ${b.code}`}
                    checked={selected.has(b.id)}
                    onChange={() => toggle(b.id)}
                    className="size-4 accent-primary"
                  />
                </label>
              </Table.Cell>
              <Table.Cell>{b.time}</Table.Cell>
              <Table.Cell>
                <Table.Link href={`/mi-club/reservas/bookings/${b.id}`}>{b.holder}</Table.Link>
              </Table.Cell>
              <Table.Cell>
                {b.paid ? <StatusChip tone="success">Cobrada</StatusChip> : <StatusChip tone="warning">Por cobrar</StatusChip>}
              </Table.Cell>
              <Table.Cell>
                <RowActions
                  primary={
                    b.paid ? undefined : (
                      <Button size="sm" variant="secondary">
                        {`Cobrar a ${b.holder}`}
                      </Button>
                    )
                  }
                  menuLabel={`Más acciones de ${b.holder}`}
                  items={[
                    { label: "Cambiar hora o pista", icon: Pencil },
                    { label: "Abrir ficha", href: `/mi-club/reservas/bookings/${b.id}` },
                    { label: "Cancelar reserva", icon: Trash2, danger: true },
                  ]}
                />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      </Section>
    </>
  );
}
