"use client";

import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { CustomerAsPlayerForm } from "@/components/admin/inscripciones-a/customer-as-player-form";
import { MissingGenderField } from "@/components/admin/inscripciones-a/missing-gender-field";
import { createPlayerFromDraft, type CreatedPlayerOption } from "@/lib/enroll-player";
import { invitationNotice } from "@/lib/player-invite";
import { searchPeopleForEnrollment, type EnrollOption } from "@/lib/person-search";
import { searchGendersFor } from "@/lib/category-gender";
import { playerGender } from "@/lib/constants";
import { toast } from "@/lib/toast";
import { useRole } from "@/lib/use-role";
import { enrollGenderHint, selectedPlayerNotice } from "@/lib/utils/registration-enroll";
import type { Gender } from "@/types";

/** Quién ya está inscrito donde se inscribe, y si es una rueda (el motivo habla de «esta rueda»). */
export interface EnrolledScope {
  ids: ReadonlySet<string>;
  isRueda: boolean;
}

/** El género que cuenta de la persona elegida: el del jugador; un cliente sin app aún no tiene. */
export function optionGender(option: EnrollOption | null): Gender | null {
  return option?.kind === "player" ? playerGender(option.player) : null;
}

/**
 * Elegir a quien se inscribe (o a la nueva pareja): el selector de persona de
 * A con el adaptador de inscripciones. Lo que el selector no sabe lo pone esta
 * pieza, debajo del campo:
 *
 * - **Ya inscrito, menor sin consentimiento** salen desactivados en la lista, con su motivo (`disabledReason`).
 * - **Una de las dos búsquedas falló** (jugadores o clientes): se ve la otra con el aviso.
 * - **Alta rápida** dentro del selector: nombre y apellidos, género obligatorio y teléfono.
 * - **Un cliente sin app** se da de alta como jugador antes de inscribirlo (`CustomerAsPlayerForm`).
 * - **AMT, y no un club, puede abrir la ficha del jugador** (`canEditPlayer`: el rol `admin`; un club, o el primer
 *   pintado sin el rol leído, no): se le dice dónde ponerle el género a quien falte en la lista y que puede enviar desde su ficha la
 *   invitación que no salió al dar de alta a alguien.
 * - **El género** (categoría con regla, y en la mixta el del otro de la pareja): el aviso de quien no puede jugarla, y si es porque
 *   no lo tiene en su ficha, el campo para ponérselo allí mismo.
 */
export function EnrollPersonField({
  label,
  value,
  onChange,
  required = false,
  error,
  clubId,
  canCustomers,
  categoryGender,
  otherGender,
  enrolled,
  excludeIds,
  goal,
  id,
}: {
  label: string;
  value: EnrollOption | null;
  onChange: (value: EnrollOption | null) => void;
  required?: boolean;
  /** Lo que falta, escrito por quien valida la hoja. */
  error?: string;
  /** El club del torneo: sus clientes sin app salen junto a los jugadores. */
  clubId?: string | null;
  /** Quien busca puede escribir en los clientes del club (darlos de alta como jugador lo exige el back). */
  canCustomers: boolean;
  /** El género de la categoría elegida; sin categoría aún, ninguno (se busca sin regla). */
  categoryGender?: string;
  /** El género del otro de la pareja, si ya está elegido: en la mixta se busca el contrario. */
  otherGender: Gender | null;
  enrolled: EnrolledScope;
  /** No salen: el otro jugador de la pareja. */
  excludeIds?: ReadonlySet<string>;
  /** Para qué se busca: inscribirlo o buscarle pareja (cambia el texto del aviso de género). */
  goal: "enroll" | "partner";
  id?: string;
}) {
  const qc = useQueryClient();
  // Solo AMT ve la ficha del jugador y la Configuración donde se apaga el envío: un club no, y mientras
  // no se sabe el rol (`null`, el primer pintado) tampoco se le enseña lo de AMT
  const canEditPlayer = useRole().role === "admin";
  const [partialFailure, setPartialFailure] = useState<string | null>(null);

  const genders = useMemo(
    () => (categoryGender ? searchGendersFor(categoryGender, otherGender) : null),
    [categoryGender, otherGender],
  );

  const search = useCallback(
    (q: string) => {
      setPartialFailure(null);
      return searchPeopleForEnrollment({
        q, genders, clubId, canCustomers, enrolled, excludeIds, onPartialFailure: setPartialFailure,
      });
    },
    [genders, clubId, canCustomers, enrolled, excludeIds],
  );

  const quickCreate = useMemo(
    () => ({
      fields: ["phone", "gender"] as const,
      onCreate: async (draft: Parameters<typeof createPlayerFromDraft>[0]) => {
        const created = await createPlayerFromDraft(draft);
        qc.invalidateQueries({ queryKey: ["admin", "players"] });
        announceInvitation(created, canEditPlayer);
        return created.option;
      },
    }),
    [qc, canEditPlayer],
  );

  const pick = (next: PersonPickerValue<EnrollOption>) => {
    setPartialFailure(null);
    // Sin «usar sin ficha»: el selector solo da una opción o nada
    onChange(next && next.kind !== "free" ? next : null);
  };

  const hint = value ? null : enrollGenderHint(categoryGender, otherGender, { canEditPlayer });
  const notice = value?.kind === "player" ? selectedPlayerNotice(value.player, categoryGender, otherGender, goal) : null;

  return (
    <div data-slot="enroll-person" className="space-y-2">
      <PersonPicker<EnrollOption>
        id={id}
        label={label}
        value={value}
        onChange={pick}
        required={required}
        search={search}
        quickCreate={quickCreate}
        placeholder="Nombre o teléfono"
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {partialFailure && !value && <Banner tone="warning">{`${partialFailure}: se ven solo los otros resultados.`}</Banner>}
      {value?.kind === "customer" && (
        <CustomerAsPlayerForm
          customer={value.customer}
          onCreated={(created) => {
            announceInvitation(created, canEditPlayer);
            onChange(created.option);
          }}
        />
      )}
      {notice && <Banner tone="warning">{notice.text}</Banner>}
      {notice?.rejection === "unknown" && value?.kind === "player" && (
        <MissingGenderField
          playerId={value.id}
          playerName={value.name}
          onSet={(gender) => onChange({ ...value, player: { ...value.player, gender, hasGender: true } })}
        />
      )}
    </div>
  );
}

/** Si no le ha llegado la invitación, decirlo: el club no ve el ajuste de AMT que la apaga. */
function announceInvitation({ option, invitation }: CreatedPlayerOption, canEditPlayer: boolean): void {
  const notice = invitationNotice(invitation, { fromPlayerPage: canEditPlayer });
  if (notice?.kind === "warning") toast.warning(`${option.name}: ${notice.text}`);
}
