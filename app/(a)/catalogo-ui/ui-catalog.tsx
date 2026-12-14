"use client";

import { useId, useState } from "react";
import { CalendarDays, ExternalLink, MoreHorizontal, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, SearchInput } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Menu } from "@/components/ui/menu";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { SchoolDialog } from "@/components/admin/school-dialog";
import { STATUS_TONES } from "@/lib/status";
import { toast } from "@/lib/toast";
import { UiCatalogR2a } from "./ui-catalog-r2a";
import { R2aCobroRejillaSections } from "./ui-catalog-r2a-cobro-rejilla";

/*
 * Los datos de este catálogo son de ejemplo (fixtures, como los de los tests):
 * sirven para ver cada pieza y no salen de ninguna petición.
 */
const VARIANTS = ["primary", "secondary", "ghost", "danger", "link"] as const;
const SIZES = ["xs", "sm", "md", "lg"] as const;

const BOOKINGS = [
  { id: "b1", time: "18:00", holder: "Sergio Mora", court: "Pista 1 · cubierta", amount: "20,00 €", paid: true },
  { id: "b2", time: "19:30", holder: "Beatriz Cañas Ortega", court: "Pista 2", amount: "24,00 €", paid: false },
  { id: "b3", time: "21:00", holder: "Pedro García", court: "Pista 3 · cubierta", amount: "1.101,00 €", paid: false },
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

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

type OpenWindow =
  | null
  | "dialog"
  | "panel"
  | "search"
  | "dirty"
  | "confirm"
  | "confirm-danger"
  | "confirm-money"
  | "school";

export function UiCatalog() {
  const [search, setSearch] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [open, setOpen] = useState<OpenWindow>(null);
  const [busy, setBusy] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  const close = () => setOpen(null);
  const rows = BOOKINGS.filter((b) => b.holder.toLowerCase().includes(tableSearch.trim().toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-6 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-[-0.015em]">Catálogo de componentes</h1>
        <p className="text-sm text-muted-foreground">
          Las piezas de R1 con sus variantes y estados. Solo fuera de producción.
        </p>
      </div>

      <Section title="Botones">
        {VARIANTS.map((variant) => (
          <Row key={variant}>
            {SIZES.map((size) => (
              <Button key={size} variant={variant} size={size}>
                {variant} {size}
              </Button>
            ))}
          </Row>
        ))}
        <Row>
          <Button iconStart={Plus}>Nueva reserva</Button>
          <Button variant="secondary" iconStart={CalendarDays}>
            Abrir calendario
          </Button>
          <Button variant="secondary" iconEnd={ExternalLink}>
            Ver ficha
          </Button>
          <Button loading loadingLabel="Cobrando…" iconStart={Wallet}>
            Cobrar 20,00 €
          </Button>
          <Button disabled>Deshabilitado</Button>
          <Button variant="secondary" aria-disabled="true">
            Con aria-disabled
          </Button>
        </Row>
        <Row>
          <IconButton label="Más acciones de Sergio Mora" icon={MoreHorizontal} size="sm" />
          <IconButton label="Editar la reserva de Sergio Mora" icon={Pencil} size="md" />
          <IconButton label="Borrar la reserva de Sergio Mora" icon={Trash2} size="lg" variant="secondary" />
        </Row>
        <p className="text-sm text-muted-foreground">
          Alias del tema actual (hasta R5): <code>default</code>, <code>outline</code>, <code>destructive</code> y los
          tamaños <code>icon-*</code>.
        </p>
        <Row>
          <Button>default</Button>
          <Button variant="outline">outline</Button>
          <Button variant="destructive">destructive</Button>
          <Button variant="outline" size="icon-xs" aria-label="icon-xs">
            <Pencil />
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="icon-sm">
            <Pencil />
          </Button>
          <Button variant="outline" size="icon" aria-label="icon">
            <Pencil />
          </Button>
          <Button variant="outline" size="icon-lg" aria-label="icon-lg">
            <Pencil />
          </Button>
        </Row>
      </Section>

      <Section title="Campos">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium">
            <span>Nombre</span>
            <Input placeholder="Sergio Mora" />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Teléfono (con error)</span>
            <Input type="tel" inputMode="tel" autoComplete="tel" defaultValue="61234" aria-invalid="true" />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Deshabilitado</span>
            <Input disabled defaultValue="No se puede cambiar" />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Solo lectura</span>
            <Input readOnly defaultValue="Club Pádel Ribera" />
          </label>
        </div>
        <SearchInput label="Buscar clientes" placeholder="Nombre, teléfono o email" value={search} onValueChange={setSearch} />
      </Section>

      <Section title="Chips de estado">
        {(["sm", "md"] as const).map((size) => (
          <Row key={size}>
            {STATUS_TONES.map((tone) => (
              <StatusChip key={tone} tone={tone} size={size}>
                {tone}
              </StatusChip>
            ))}
          </Row>
        ))}
        <Row>
          <StatusChip tone="success">Cobrada</StatusChip>
          <StatusChip tone="warning">Sin cobrar · 20,00 €</StatusChip>
          <StatusChip tone="info">En espera · 1.ª</StatusChip>
          <StatusChip tone="neutral">Cancelada</StatusChip>
        </Row>
      </Section>

      <Section title="Avisos">
        <Banner tone="info">Las reservas de la app se abren el lunes.</Banner>
        <Banner tone="success" title="Caja cerrada a las 22:42 · cuadra" />
        {bannerVisible && (
          <Banner
            tone="warning"
            title="Caja cerrada a las 22:42"
            action={
              <Button size="sm" variant="secondary">
                Reabrir
              </Button>
            }
            onDismiss={() => setBannerVisible(false)}
          >
            Faltan 2,50 € en efectivo (esperado 357,00 €, contado 354,50 €).
          </Banner>
        )}
        <Banner tone="danger" title="No se ha podido guardar">
          Vuelve a intentarlo y, si sigue sin funcionar, avisa a AMT.
        </Banner>
        <Banner tone="neutral">Modo soporte: estás viendo el club como su propietario.</Banner>
        <Row>
          <Button variant="secondary" onClick={() => toast.success("Reserva creada")}>
            Aviso correcto
          </Button>
          <Button variant="secondary" onClick={() => toast.error("No se ha podido cobrar la reserva")}>
            Aviso de error (10 s)
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.error("La caja de ayer sigue abierta: ciérrala para cobrar", { persist: true })}
          >
            Error que pide una acción
          </Button>
        </Row>
      </Section>

      <Section title="Tarjeta y KPI">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Reservas de hoy" value="12" />
          <Stat label="Ocupación de hoy" value="64 %" hint="9 h de 14 h abiertas" />
          <Stat
            label="Sin cobrar de días ya jugados"
            value="3"
            hint="Hasta ayer"
            href="/mi-club/reservas/bookings?sinpagar=1&vista=historial"
          />
          <Stat label="Total del día" value="357,00 €" tone="primary" />
          <Stat label="Cargando" value="—" loading />
        </div>
        <Card
          title="Próximas clases"
          actions={
            <Button size="sm" variant="secondary">
              Ver todas
            </Button>
          }
          footer={<p className="text-sm text-muted-foreground">Actualizado hace 1 min</p>}
        >
          <p className="text-sm">Iniciación · martes 18:00 · 6 alumnos</p>
        </Card>
      </Section>

      <Section title="Tabla">
        <SearchInput label="Buscar reservas por titular" value={tableSearch} onValueChange={setTableSearch} />
        {rows.length === 0 ? (
          <div className="rounded-lg border border-border bg-card">
            <EmptyState
              kind="no-results"
              title={`Ninguna reserva coincide con «${tableSearch}»`}
              action={
                <Button variant="secondary" size="sm" onClick={() => setTableSearch("")}>
                  Quitar filtros
                </Button>
              }
            />
          </div>
        ) : (
          <Table label="Próximas reservas" title="Próximas reservas">
            <Table.Head>
              <Table.Col>Hora</Table.Col>
              <Table.Col primary>Titular</Table.Col>
              <Table.Col priority={2}>Pista</Table.Col>
              <Table.Col numeric>Importe</Table.Col>
              <Table.Col status>Cobro</Table.Col>
              <Table.Col actions>Acciones</Table.Col>
            </Table.Head>
            {rows.map((b) => (
              <Table.Row key={b.id}>
                <Table.Cell>{b.time}</Table.Cell>
                <Table.Cell>
                  <Table.Link href={`/mi-club/reservas/bookings/${b.id}`}>{b.holder}</Table.Link>
                  <span className="block text-xs text-muted-foreground lg:hidden">{b.court}</span>
                </Table.Cell>
                <Table.Cell>{b.court}</Table.Cell>
                <Table.Cell>{b.amount}</Table.Cell>
                <Table.Cell>
                  {b.paid ? (
                    <StatusChip tone="success">Cobrada</StatusChip>
                  ) : (
                    <StatusChip tone="warning">Sin cobrar</StatusChip>
                  )}
                </Table.Cell>
                <Table.Cell>
                  <Button size="sm" variant="secondary">
                    {b.paid ? "Ver" : `Cobrar a ${b.holder.split(" ")[0]}`}
                  </Button>
                  <Menu
                    trigger={<IconButton label={`Más acciones de ${b.holder}`} icon={MoreHorizontal} size="sm" />}
                    items={[
                      { label: "Cambiar de hora", icon: Pencil },
                      { label: "Abrir ficha", href: `/mi-club/reservas/bookings/${b.id}` },
                      { label: "Cancelar reserva", icon: Trash2, danger: true, onSelect: () => setOpen("confirm-danger") },
                    ]}
                  />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table>
        )}
      </Section>

      <Section title="Vacío, error y carga">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-card">
            <EmptyState
              kind="first-use"
              title="Aún no hay reservas fijas"
              description="Las fijas se repiten cada semana a la misma hora."
              action={<Button iconStart={Plus}>Nueva reserva fija</Button>}
            />
          </div>
          <div className="rounded-lg border border-border bg-card">
            <ErrorState onRetry={() => toast.success("Reintentando")} />
          </div>
        </div>
        <Skeleton variant="line" />
        <Skeleton variant="block" />
        <Skeleton variant="table" rows={3} />
      </Section>

      <Section title="Menú">
        <Row>
          <Menu
            trigger={<IconButton label="Más acciones de la caja" icon={MoreHorizontal} variant="secondary" />}
            items={[
              { label: "Borrar el día", icon: Trash2, danger: true, onSelect: () => setOpen("confirm-danger") },
              { label: "Imprimir", icon: CalendarDays },
              { label: "Ir a Cuentas", href: "/cuentas" },
              { label: "Exportar (sin permiso)", disabled: true },
            ]}
          />
          <span className="text-sm text-muted-foreground">Lo destructivo se ordena solo al final, tras un separador.</span>
        </Row>
      </Section>

      <Section title="Ventanas">
        <Row>
          <Button variant="secondary" onClick={() => setOpen("dialog")}>
            Ventana
          </Button>
          <Button variant="secondary" onClick={() => setOpen("panel")}>
            Panel lateral
          </Button>
          <Button variant="secondary" onClick={() => setOpen("search")}>
            Búsqueda
          </Button>
          <Button variant="secondary" onClick={() => setOpen("dirty")}>
            Con cambios sin guardar
          </Button>
          <Button variant="secondary" onClick={() => setOpen("confirm")}>
            Confirmación
          </Button>
          <Button variant="secondary" onClick={() => setOpen("confirm-danger")}>
            Confirmación irreversible
          </Button>
          <Button variant="secondary" onClick={() => setOpen("confirm-money")}>
            Confirmación con dinero
          </Button>
          <Button variant="secondary" onClick={() => setOpen("school")}>
            Ventana de escuela
          </Button>
        </Row>

        <Modal
          open={open === "dialog" || open === "dirty"}
          onOpenChange={(next) => !next && close()}
          title="Nueva cuota"
          description="Se cobra el día 1 de cada mes."
          dirty={open === "dirty"}
          busy={busy}
          footer={
            <ModalFooter
              secondary={
                <Button variant="secondary" onClick={close}>
                  Cancelar
                </Button>
              }
              primary={
                <Button loading={busy} loadingLabel="Guardando…" onClick={() => setBusy(true)}>
                  Guardar
                </Button>
              }
            />
          }
        >
          <label className="block space-y-1 text-sm font-medium">
            <span>Importe</span>
            <Input inputMode="decimal" defaultValue="45,00" />
          </label>
          {busy && (
            <Button variant="link" onClick={() => setBusy(false)}>
              Terminar de guardar
            </Button>
          )}
        </Modal>

        <Modal
          open={open === "panel"}
          onOpenChange={(next) => !next && close()}
          variant="panel"
          size="lg"
          title="Crear reserva"
          footer={<ModalFooter secondary={<Button variant="secondary" onClick={close}>Cancelar</Button>} primary={<Button>Crear reserva</Button>} />}
        >
          <label className="block space-y-1 text-sm font-medium">
            <span>Titular</span>
            <Input placeholder="Nombre del cliente" />
          </label>
        </Modal>

        <Modal open={open === "search"} onOpenChange={(next) => !next && close()} variant="search" title="Buscar">
          <SearchInput label="Buscar en el club" placeholder="Clientes, reservas…" value={search} onValueChange={setSearch} />
          <p className="text-sm text-muted-foreground">
            <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> abre esta búsqueda.
          </p>
        </Modal>

        <ConfirmModal
          open={open === "confirm"}
          title="¿Publicar el club al público?"
          description="Tu club aparecerá a todos los jugadores de la app."
          confirmLabel="Publicar el club"
          onClose={close}
          onConfirm={close}
        />
        <ConfirmModal
          open={open === "confirm-danger"}
          danger
          irreversible
          title="¿Borrar el día de caja?"
          description="Se borran los movimientos del lunes 7 de diciembre."
          consequences={["Se anulan 3 cobros (64,00 €)", "Se quita el Bizum de Beatriz Cañas Ortega (de baja)"]}
          confirmLabel="Borrar el día"
          onClose={close}
          onConfirm={close}
        />
        <ConfirmModal
          open={open === "confirm-money"}
          focusCancel
          title="¿Deshacer el cobro de la reserva?"
          description="Se quitarán 20,00 € del Bizum de Beatriz Cañas Ortega. Podrás volver a cobrarla."
          confirmLabel="Deshacer el cobro"
          onClose={close}
          onConfirm={close}
        />
        {open === "school" && (
          <SchoolDialog title="Asistencia del martes" onClose={close}>
            <label className="block space-y-1 text-sm">
              <span>Nota</span>
              <Input />
            </label>
          </SchoolDialog>
        )}
      </Section>

      <Section title="Piezas menores">
        <Row>
          <Kbd>Ctrl K</Kbd>
          <Avatar name="Sergio Mora" />
          <span className="text-sm">Sergio Mora</span>
          <Tooltip label="Abre el calendario del día">
            <Button variant="secondary" size="sm">
              Con ayuda al pasar el ratón
            </Button>
          </Tooltip>
        </Row>
      </Section>

      <UiCatalogR2a />
      <R2aCobroRejillaSections />

    </div>
  );
}
