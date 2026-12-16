"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Users } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented, type SegmentedItem } from "@/components/ui/segmented";
import { Select, type SelectOption } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORY_LABEL } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { clubCustomersQK, clubCustomersService } from "@/lib/services/club-customers";
import {
  CLUB_MESSAGE_BODY_MAX,
  CLUB_MESSAGE_TITLE_MAX,
  clubMessagesQK,
  clubMessagesService,
  type ClubMessagePreview,
} from "@/lib/services/club-messages";
import { toast } from "@/lib/toast";
import { charCount } from "@/lib/utils/char-count";
import { buildSegment } from "@/lib/utils/club-messages";
import type { CategoryLevel } from "@/types";

const LEVELS = Object.keys(CATEGORY_LABEL) as CategoryLevel[];

type MemberFilter = "all" | "members";

const MEMBER_ITEMS: readonly SegmentedItem<MemberFilter>[] = [
  { value: "all", label: "Todos los clientes" },
  { value: "members", label: "Solo socios" },
];

/** «Otro número de días…»: se escribe el número, entre 1 y 3650 (lo que valida el back). */
const INACTIVE_OTHER = "other";
const INACTIVE_OPTIONS: readonly SelectOption[] = [
  { value: "", label: "Sin este filtro" },
  { value: "15", label: "15 días" },
  { value: "30", label: "30 días" },
  { value: "60", label: "60 días" },
  { value: "90", label: "90 días" },
  { value: "180", label: "180 días" },
  { value: "365", label: "1 año (365 días)" },
  { value: INACTIVE_OTHER, label: "Otro número de días…" },
];

const toggle = (list: string[], value: string) =>
  list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

/** El título de un grupo de casillas: va en su `legend`, para que el lector de pantalla lo anuncie. */
const LEGEND = "mb-2 p-0 text-sm font-medium text-foreground";

/** El contador «12/80» del título, como el del `Textarea`: contado como el back. */
function counter(value: string, max: number) {
  return <span className="block text-right tabular-nums">{charCount(value)}/{max}</span>;
}

/**
 * El formulario de un mensaje del club a sus clientes (R2b E4, T4): título,
 * texto, canales y a quién. Nada se envía sin ver antes a cuántos llega: el
 * recuento solo vale para los filtros con que se pidió, y «Enviar» pide una
 * confirmación que dice cuántos son y que no se puede retirar. Si el envío falla,
 * la confirmación sigue abierta con lo que dice el back.
 */
export function MessageForm({ clubId, onSent }: { clubId: string; onSent: () => void }) {
  const qc = useQueryClient();
  const headingId = useId();
  const statusId = useId();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sendPush, setSendPush] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [member, setMember] = useState<MemberFilter>("all");
  const [tags, setTags] = useState<string[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [inactive, setInactive] = useState("");
  const [inactiveText, setInactiveText] = useState("");
  const [preview, setPreview] = useState<{ key: string; data: ClubMessagePreview } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const inactiveNumber = Number(inactive === INACTIVE_OTHER ? inactiveText : inactive);
  const inactiveOn = inactive !== "";
  const inactiveValid = Number.isInteger(inactiveNumber) && inactiveNumber >= 1 && inactiveNumber <= 3650;
  const segment = buildSegment({
    members: member === "members",
    tags,
    levels,
    inactiveDays: inactiveOn && inactiveValid ? inactiveNumber : null,
  });
  const segmentKey = JSON.stringify(segment);
  // El recuento solo vale para los filtros con que se pidió
  const currentPreview = preview && preview.key === segmentKey ? preview.data : null;

  const tagsQuery = useQuery({
    queryKey: clubCustomersQK.tags(clubId),
    queryFn: () => clubCustomersService.tags(clubId),
  });

  const previewMutation = useMutation({
    mutationFn: () => clubMessagesService.preview(clubId, segment),
    onSuccess: (data) => setPreview({ key: segmentKey, data }),
    onError: (e: Error) => toast.error(e.message),
  });

  const send = useMutation({
    mutationFn: () =>
      clubMessagesService.send(clubId, {
        title: title.trim(),
        body: body.trim(),
        sendPush,
        sendEmail,
        segment,
      }),
    onSuccess: (sent) => {
      toast.success(`Mensaje enviado a ${formatCount(sent.recipientCount, "cliente", "clientes")}`);
      setTitle("");
      setBody("");
      setPreview(null);
      setConfirming(false);
      onSent();
      void qc.invalidateQueries({ queryKey: clubMessagesQK.all(clubId) });
    },
  });

  const titleOk = title.trim() !== "" && charCount(title.trim()) <= CLUB_MESSAGE_TITLE_MAX;
  const bodyOk = body.trim() !== "" && charCount(body.trim()) <= CLUB_MESSAGE_BODY_MAX;
  const channelOk = sendPush || sendEmail;
  const filtersOk = !inactiveOn || inactiveValid;
  // Con el recuento a la vista, alguien tiene que poder recibirlo por el canal elegido
  const reachable = currentPreview
    ? (sendPush ? currentPreview.withPush : 0) + (sendEmail ? currentPreview.withEmail : 0)
    : 0;
  const canSend = titleOk && bodyOk && channelOk && filtersOk && !!currentPreview && reachable > 0 && !send.isPending;

  const channels = [sendPush && "como notificación en la app", sendEmail && "por email"].filter(Boolean).join(" y ");

  return (
    <section aria-labelledby={headingId} className="max-w-[720px]">
      <h2 id={headingId} className="text-lg font-semibold text-foreground">
        Nuevo mensaje a tus clientes
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        Avisa de un cierre, un torneo o una liga. Llega como notificación en la app a quien la tiene y como email; cada
        email lleva un enlace para darse de baja.
      </p>

      <Card padding="lg" className="space-y-6">
        <fieldset className="flex min-w-0 flex-col gap-4">
          <legend className="mb-3 p-0 text-base font-semibold text-foreground">Mensaje</legend>
          <Field label="Título" hint={counter(title.trim(), CLUB_MESSAGE_TITLE_MAX)}>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={CLUB_MESSAGE_TITLE_MAX}
              placeholder="Ej.: Cerramos el sábado por el torneo"
            />
          </Field>
          <Field label="Texto">
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={CLUB_MESSAGE_BODY_MAX}
              rows={5}
              placeholder="Ej.: El sábado las pistas estarán ocupadas por el torneo. Volvemos a abrir el domingo a las 9:00."
            />
          </Field>
          <fieldset className="min-w-0">
            <legend className={LEGEND}>Por dónde se manda</legend>
            <div className="flex flex-wrap gap-x-6">
              <Checkbox label="Notificación en la app" checked={sendPush} onCheckedChange={setSendPush} />
              <Checkbox label="Email" checked={sendEmail} onCheckedChange={setSendEmail} />
            </div>
            {!channelOk && <p className="mt-1 text-sm text-danger">Elige al menos un canal.</p>}
          </fieldset>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-5 border-t border-border pt-6">
          <legend className="mb-1 p-0 text-base font-semibold text-foreground">A quién</legend>
          <p className="text-sm text-muted-foreground">Todos los filtros a la vez; sin filtros, a todos los clientes.</p>

          <fieldset className="min-w-0">
            <legend className={LEGEND}>Socios</legend>
            <Segmented label="Filtrar por socios" value={member} onValueChange={setMember} items={MEMBER_ITEMS} />
          </fieldset>

          <fieldset className="min-w-0">
            <legend className={LEGEND}>Etiquetas (los que tengan alguna)</legend>
            {tagsQuery.isError ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-danger">No se pudieron cargar las etiquetas.</p>
                <Button variant="secondary" size="sm" onClick={() => void tagsQuery.refetch()}>
                  Reintentar
                </Button>
              </div>
            ) : tagsQuery.isLoading ? (
              <Skeleton variant="line" className="max-w-48" />
            ) : (tagsQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no has puesto etiquetas a tus clientes.</p>
            ) : (
              <div className="flex flex-wrap gap-x-6">
                {(tagsQuery.data ?? []).map((t) => (
                  <Checkbox key={t} label={t} checked={tags.includes(t)} onCheckedChange={() => setTags((list) => toggle(list, t))} />
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="min-w-0">
            <legend className={LEGEND}>Nivel del jugador (solo los que tienen la app)</legend>
            <div className="flex flex-wrap gap-x-6">
              {LEVELS.map((l) => (
                <Checkbox key={l} label={CATEGORY_LABEL[l]} checked={levels.includes(l)} onCheckedChange={() => setLevels((list) => toggle(list, l))} />
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sin reservar en los últimos">
              <Select value={inactive} onChange={(e) => setInactive(e.target.value)} options={INACTIVE_OPTIONS} />
            </Field>
            {inactive === INACTIVE_OTHER && (
              <Field label="Número de días" error={!inactiveValid ? "Entre 1 y 3650 días." : undefined}>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  inputMode="numeric"
                  value={inactiveText}
                  onChange={(e) => setInactiveText(e.target.value)}
                />
              </Field>
            )}
          </div>
        </fieldset>

        <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div id={statusId} aria-live="polite" className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground">
            <Users aria-hidden className="mt-0.5 size-4 shrink-0" />
            {previewMutation.isPending ? (
              "Contando clientes…"
            ) : currentPreview ? (
              currentPreview.recipients === 0 ? (
                "Nadie cumple estos filtros."
              ) : (
                <span>
                  Llegará a <strong className="text-foreground">{formatCount(currentPreview.recipients, "cliente", "clientes")}</strong>:{" "}
                  {formatCount(currentPreview.withPush, "con la app", "con la app")} y{" "}
                  {formatCount(currentPreview.withEmail, "con email", "con email")}.
                  {channelOk && reachable === 0 && " Por los canales elegidos no llega a nadie."}
                  {(currentPreview.withoutContact ?? 0) > 0 && (
                    <span className="block text-warning">
                      {formatCount(currentPreview.withoutContact!, "cliente", "clientes")} sin app ni email: no recibirán nada.
                    </span>
                  )}
                  {(currentPreview.viaGuardian ?? 0) > 0 && (
                    <span className="block">
                      {formatCount(currentPreview.viaGuardian!, "menor de 14", "menores de 14")}: el mensaje va por email a su tutor.
                    </span>
                  )}
                  {(currentPreview.excluded ?? 0) > 0 && (
                    <span className="block">
                      {formatCount(currentPreview.excluded!, "cliente queda", "clientes quedan")} fuera: de baja o menor de 14 sin consentimiento del tutor.
                    </span>
                  )}
                </span>
              )
            ) : (
              "Pulsa «Ver a cuántos llega» antes de enviar."
            )}
          </div>
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
            <Button
              variant="secondary"
              size="md"
              iconStart={Users}
              loading={previewMutation.isPending}
              disabled={!filtersOk}
              onClick={() => previewMutation.mutate()}
            >
              Ver a cuántos llega
            </Button>
            <Button
              variant="primary"
              size="md"
              iconStart={Send}
              disabled={!canSend}
              aria-describedby={statusId}
              onClick={() => {
                // Un fallo de un envío anterior no se arrastra a la confirmación nueva
                send.reset();
                setConfirming(true);
              }}
            >
              Enviar
            </Button>
          </div>
        </div>
      </Card>

      <ConfirmModal
        open={confirming}
        title={`Enviar a ${formatCount(currentPreview?.recipients ?? 0, "cliente", "clientes")}`}
        description={`«${title.trim()}» se mandará ${channels}. No se puede retirar.`}
        confirmLabel="Enviar"
        focusCancel
        loading={send.isPending}
        onClose={() => {
          if (!send.isPending) setConfirming(false);
        }}
        onConfirm={() => send.mutate()}
      >
        {send.isError && <Banner tone="danger">{send.error.message}</Banner>}
      </ConfirmModal>
    </section>
  );
}
