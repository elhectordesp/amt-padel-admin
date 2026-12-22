"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ErrorState } from "@/components/admin/error-state";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useRole, isClub } from "@/lib/use-role";

const TITLE = "Normas";

const TEMPLATE = `# Normas del club

- Llegada con 10 min de antelación
- Calzado deportivo de pista obligatorio (sin huellas negras)
- Cancelación gratuita con al menos 12h de antelación
- Las pelotas son responsabilidad del jugador
- Prohibido fumar en las pistas
- Respeto a los demás jugadores y al personal del club`;

function errorMessage(err: unknown): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error"
  );
}

/**
 * /mi-club/reservas/normas en el diseño nuevo (R5 E1, T4): el reglamento del club, que el jugador
 * acepta al reservar por primera vez. Editor de markdown simple con vista previa; el texto es un
 * borrador con un solo «Guardar» en el pie fijo y aviso al salir con cambios. La misma petición
 * que antes (`rules.update`, con `null` si queda vacío): el back calcula la versión vigente y cada
 * reserva nueva guarda la suya.
 */
export function RulesSettings() {
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  // Quien solo lee las normas las ve tal como las leerán los jugadores: sin editor ni «Guardar»
  const canWrite = useClubAccess().can("settings", "write");
  const enabled = !!clubId && isClub(role);

  const query = useQuery({
    queryKey: bookingsQK.rules(clubId ?? ""),
    queryFn: () => bookingsService.rules.get(clubId!),
    enabled,
  });
  const saved = query.data ? (query.data.rulesMarkdown ?? "") : null;

  // Lo escrito encima de lo guardado (sin borrador: nada tocado)
  const [draft, setDraft] = useState<string | null>(null);
  const markdown = draft ?? saved ?? "";
  // Como se guarda: sin espacios en los extremos, y vacío es «sin normas»
  const dirty = canWrite && draft !== null && saved !== null && draft.trim() !== saved.trim();
  const leaveGuard = useLeaveGuard(dirty);
  const [pickedMode, setMode] = useState<"edit" | "preview">("edit");
  const mode = canWrite ? pickedMode : "preview";

  const save = useMutation({
    mutationFn: () => bookingsService.rules.update(clubId!, { rulesMarkdown: markdown.trim() || null }),
    onSuccess: async () => {
      toast.success("Normas guardadas");
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo
      await qc.invalidateQueries({ queryKey: bookingsQK.rules(clubId!) });
      setDraft(null);
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  return (
    <SettingsPage
      title={TITLE}
      subtitle="Los jugadores deberán aceptar estas normas la primera vez que reserven en tu club. Si actualizas el texto, los jugadores que ya aceptaron las anteriores NO tienen que volver a aceptar (el histórico queda guardado)."
    >
      <div className="space-y-4">
        {!canWrite && <Banner tone="info">Puedes leer las normas, pero tu rol no permite cambiarlas.</Banner>}

        {query.isLoading ? (
          <Skeleton variant="block" />
        ) : query.isError || saved === null ? (
          // Sin lo guardado no se enseña un editor vacío: un «Guardar» borraría las normas
          <ErrorState message="No se pudieron cargar las normas del club." onRetry={() => void query.refetch()} />
        ) : (
          <>
            {canWrite && (
              <Segmented
                label="Modo de las normas"
                value={mode}
                onValueChange={setMode}
                items={[
                  { value: "edit", label: "Editar" },
                  { value: "preview", label: "Vista previa" },
                ]}
              />
            )}
            {query.data?.version && <p className="text-sm text-muted-foreground">Normas publicadas y en vigor.</p>}

            {mode === "edit" ? (
              <div className="space-y-3">
                <Field
                  label="Texto de las normas"
                  hint="Admite # y ## para títulos, - para listas, **negrita** y *cursiva*."
                >
                  <Textarea
                    rows={20}
                    className="font-mono leading-relaxed"
                    value={markdown}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={TEMPLATE}
                  />
                </Field>
                {markdown === "" && (
                  <Button variant="secondary" size="sm" onClick={() => setDraft(TEMPLATE)}>
                    Insertar plantilla de ejemplo
                  </Button>
                )}
              </div>
            ) : (
              <Card padding="lg">
                <MarkdownPreview source={markdown} />
              </Card>
            )}
          </>
        )}

        <ActionBar
          visible={dirty}
          status="Hay cambios sin guardar en las normas"
          secondary={
            <Button variant="secondary" size="md" disabled={save.isPending} onClick={() => setDraft(null)}>
              Descartar
            </Button>
          }
          primary={
            <Button size="lg" loading={save.isPending} loadingLabel="Guardando…" onClick={() => save.mutate()}>
              Guardar
            </Button>
          }
        />
      </div>
      {leaveGuard}
    </SettingsPage>
  );
}

/**
 * Vista previa básica de markdown: # y ## de títulos, listas con «- », párrafos, **negrita** y
 * *cursiva*. Para algo más completo, integrar react-markdown en una iteración futura.
 */
function MarkdownPreview({ source }: { source: string }) {
  if (!source.trim()) {
    return <p className="text-muted-foreground">Sin normas definidas.</p>;
  }
  const lines = source.split("\n");
  const out: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  const flushList = () => {
    if (listBuffer.length === 0) return;
    out.push(
      <ul key={out.length} className="list-disc space-y-1 pl-5">
        {listBuffer.map((l, i) => (
          <li key={i} dangerouslySetInnerHTML={{ __html: renderInline(l) }} />
        ))}
      </ul>,
    );
    listBuffer = [];
  };
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("# ")) {
      flushList();
      out.push(
        <h2 key={out.length} className="text-xl font-semibold">
          {trimmed.slice(2)}
        </h2>,
      );
    } else if (trimmed.startsWith("## ")) {
      flushList();
      out.push(
        <h3 key={out.length} className="text-lg font-semibold">
          {trimmed.slice(3)}
        </h3>,
      );
    } else if (trimmed.startsWith("- ")) {
      listBuffer.push(trimmed.slice(2));
    } else if (trimmed === "") {
      flushList();
    } else {
      flushList();
      out.push(<p key={out.length} dangerouslySetInnerHTML={{ __html: renderInline(trimmed) }} />);
    }
  }
  flushList();
  return <div className="space-y-3 text-sm leading-relaxed">{out}</div>;
}

function renderInline(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
}
