"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { MenuItem } from "@/components/ui/menu";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { categoryLabel } from "@/lib/category-gender";
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import { pairNames } from "@/lib/utils/registration-cancel";
import { registrationPaymentChips, registrationStatusChip } from "@/lib/utils/registration-chips";
import { pendingInviteLabel, type PairRegistration, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { correctLockedText, type RegistrationClock } from "@/lib/utils/registration-payment";
import { registrationRowPlan, type RowAction } from "@/lib/utils/registration-row-plan";
import type { AdminRegistration } from "@/types";

/** Lo que la fila puede pedir; quien la monta (la tabla) decide cómo se hace. */
export interface RegistrationRowHandlers {
  onCollect: (reg: AdminRegistration) => void;
  onCorrect: (reg: AdminRegistration, player: PaymentPlayer) => void;
  /** «Confirmar», «Mover a espera» y las dos «Reactivar…»: un cambio de estado de la pareja. */
  onStatus: (pair: PairRegistration, status: "CONFIRMED" | "WAITLIST") => void;
  onReplacePartner: (reg: AdminRegistration) => void;
  onMoveCategory: (pair: PairRegistration) => void;
  onAvailability: (registrationId: string) => void;
  onCancel: (pair: PairRegistration) => void;
}

/**
 * Una fila de la tabla de inscripciones de A (R3 E2): Pareja (`PersonName` ×2,
 * con la invitación pendiente), Categoría, Estado (chip), Cobro (un chip por
 * jugador, con su nombre) y la acción: una principal según el estado
 * («Cobrar a Pedro García», «Confirmar») y el resto en «⋯». Lo que se ofrece lo
 * decide `registrationRowPlan` según los permisos de quien mira; sin permiso, no
 * se pinta (de un cobro de otro día, sin el área `accounts`, dice por qué no). La
 * casilla de elegir solo sale si la tabla deja elegir; la columna Cobro, solo si
 * quien mira ve los cobros (`showPayment`): sin ellos, los chips dirían «Sin
 * cobrar» a quien el back no ha mandado el dato.
 */
export function RegistrationRow({
  pair,
  waitPosition,
  can,
  clock,
  perPlayer,
  showPayment,
  locked = false,
  severalCategories,
  selectColumn = false,
  selectable,
  selected,
  onToggle,
  busy,
  extraItems = [],
  ...handlers
}: {
  pair: PairRegistration;
  /** Su puesto en la cola de espera de la categoría (1 = la siguiente en subir). */
  waitPosition?: number;
  can: (area: ClubArea, level?: AccessLevel) => boolean;
  /** La zona del club y el reloj, para saber si un cobro es de hoy. */
  clock: RegistrationClock;
  perPlayer: boolean;
  /** La tabla lleva la columna Cobro: quien mira ve los cobros de los jugadores. */
  showPayment: boolean;
  /** Las inscripciones ya no cambian (una rueda empezada): solo se cobra. */
  locked?: boolean;
  severalCategories: boolean;
  /** La tabla tiene la columna de casillas: una fila que no se puede elegir deja su hueco vacío. */
  selectColumn?: boolean;
  /** Esta fila lleva su casilla (necesita `selectColumn` o, si no se indica, basta con ella). */
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
  /** Cambiando de estado: ni la principal ni «⋯» repiten nada. */
  busy: boolean;
  /** Lo que añade quien monta la tabla (E5: «Separar»), antes de lo destructivo. */
  extraItems?: readonly MenuItem[];
} & RegistrationRowHandlers) {
  const reg = pair.primary;
  const names = pairNames(reg);
  const plan = registrationRowPlan({ reg, status: pair.status, can, clock, perPlayer, locked, severalCategories });
  const status = registrationStatusChip(pair.status, waitPosition);
  const invite = pendingInviteLabel(reg);

  const run = (action: RowAction) => {
    switch (action.id) {
      case "collect": return handlers.onCollect(reg);
      case "confirm": return handlers.onStatus(pair, "CONFIRMED");
      case "reactivate": return handlers.onStatus(pair, "CONFIRMED");
      case "waitlist": return handlers.onStatus(pair, "WAITLIST");
      case "reactivateWaitlist": return handlers.onStatus(pair, "WAITLIST");
      case "partner": return handlers.onReplacePartner(reg);
      case "category": return handlers.onMoveCategory(pair);
      case "availability": return handlers.onAvailability(reg.id);
      case "correct": return action.player && handlers.onCorrect(reg, action.player);
      case "cancel": return handlers.onCancel(pair);
    }
  };

  const items: MenuItem[] = [
    ...plan.menu
      .filter((a) => a.id !== "cancel")
      .map((a) => ({ label: a.label, disabled: busy && a.id !== "availability", onSelect: () => run(a) })),
    ...extraItems,
    ...plan.menu
      .filter((a) => a.id === "cancel")
      .map((a) => ({ label: a.label, danger: true, disabled: busy, onSelect: () => run(a) })),
  ];

  // Los nombres de las acciones que no dicen de quién son: la fila de al lado dice lo mismo
  const primaryName =
    plan.primary?.id === "collect" && plan.primary.label === "Cobrar pareja"
      ? `Cobrar pareja de ${names}`
      : plan.primary?.id === "confirm"
        ? `Confirmar la inscripción de ${names}`
        : plan.primary?.label;

  return (
    <Table.Row selected={selected}>
      {(selectColumn || selectable) && (
        <Table.Cell>
          {selectable && (
            <Checkbox label={<span className="sr-only">{`Elegir a ${names}`}</span>} checked={selected} onCheckedChange={onToggle} />
          )}
        </Table.Cell>
      )}
      <Table.Cell>
        <div className="space-y-0.5">
          {/* Uno debajo del otro: `PersonName` va en línea y, si caben, saldrían pegados */}
          <PersonName person={{ name: reg.user.name }} className="flex" />
          {reg.partner?.name ? (
            <PersonName person={{ name: reg.partner.name }} className="flex" />
          ) : (
            <p className="text-sm text-muted-foreground italic">{perPlayer ? "Suelto" : "Sin pareja"}</p>
          )}
          {invite && <p className="text-xs text-warning">{invite}</p>}
        </div>
      </Table.Cell>
      <Table.Cell>{categoryLabel(reg.category)}</Table.Cell>
      <Table.Cell>
        <StatusChip tone={status.tone}>{status.label}</StatusChip>
      </Table.Cell>
      {showPayment && (
        <Table.Cell>
          <ul aria-label={`Cobro de ${names}`} className="flex flex-wrap gap-1">
            {registrationPaymentChips(reg).map((chip, i) => (
              <li key={`${i}-${chip.label}`}>
                <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
              </li>
            ))}
          </ul>
          {plan.lockedNames.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{correctLockedText(plan.lockedNames)}</p>
          )}
        </Table.Cell>
      )}
      <Table.Cell>
        <RowActions
          menuLabel={`Más acciones de ${names}`}
          items={items}
          primary={
            plan.primary && (
              <Button size="sm" aria-label={primaryName} disabled={busy} onClick={() => run(plan.primary!)}>
                {plan.primary.label}
              </Button>
            )
          }
        />
      </Table.Cell>
    </Table.Row>
  );
}
