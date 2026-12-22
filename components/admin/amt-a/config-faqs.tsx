"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircleQuestion, Plus, Trash2, X } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { AppConfigFaqs, FaqCategory, FaqEntry } from "@/types";
import { ConfigSaveBar, ConfigSkeleton } from "./config-parts";

const QUERY_KEY = ["config", "faqs"];

/** Configuración › Preguntas frecuentes: las categorías y preguntas que ve el jugador en la app. */
export function ConfigFaqs() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => adminService.config.getSection("faqs") as Promise<AppConfigFaqs>,
  });
  const data = query.data;

  const [cats, setCats] = useState<FaqCategory[]>([]);
  const [dirty, setDirty] = useState(false);

  // Cada versión nueva de lo guardado (la primera, o tras guardar) sustituye al borrador:
  // se ajusta durante el render, en vez de en un efecto que pinta antes lo viejo.
  const [seen, setSeen] = useState<AppConfigFaqs | undefined>(undefined);
  if (data && data !== seen) {
    setSeen(data);
    setCats(data.categories ?? []);
    setDirty(false);
  }

  const save = useMutation({
    mutationFn: () => adminService.config.updateFaqs({ categories: cats }),
    onSuccess: () => {
      toast.success("Preguntas frecuentes guardadas");
      setDirty(false);
      qc.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const update = (updated: FaqCategory[]) => {
    setCats(updated);
    setDirty(true);
  };
  const discard = () => {
    setCats(data?.categories ?? []);
    setDirty(false);
  };

  const addCategory = () => update([...cats, { category: "Nueva categoría", faqs: [] }]);
  const removeCategory = (ci: number) => update(cats.filter((_, i) => i !== ci));
  const updateCategoryName = (ci: number, name: string) =>
    update(cats.map((c, i) => (i === ci ? { ...c, category: name } : c)));
  const addFaq = (ci: number) =>
    update(cats.map((c, i) => (i === ci ? { ...c, faqs: [...c.faqs, { q: "", a: "" }] } : c)));
  const removeFaq = (ci: number, fi: number) =>
    update(cats.map((c, i) => (i === ci ? { ...c, faqs: c.faqs.filter((_, j) => j !== fi) } : c)));
  const updateFaq = (ci: number, fi: number, field: keyof FaqEntry, value: string) =>
    update(
      cats.map((c, i) =>
        i === ci ? { ...c, faqs: c.faqs.map((f, j) => (j === fi ? { ...f, [field]: value } : f)) } : c,
      ),
    );

  if (query.isError) return <ErrorState title="No se pudieron cargar las preguntas" onRetry={() => void query.refetch()} />;
  if (query.isLoading) return <ConfigSkeleton />;

  const total = cats.reduce((sum, c) => sum + c.faqs.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {total} preguntas en {cats.length} categorías · visibles en la app móvil
        </p>
        <Button variant="secondary" size="md" iconStart={Plus} onClick={addCategory}>
          Añadir categoría
        </Button>
      </div>

      {cats.map((cat, ci) => (
        <Card key={ci} padding="lg">
          <div className="flex items-end gap-2">
            <Field label="Nombre de la categoría" className="min-w-0 flex-1">
              <Input
                value={cat.category}
                onChange={(e) => updateCategoryName(ci, e.target.value)}
                placeholder="Nombre de la categoría"
              />
            </Field>
            <IconButton
              label={`Eliminar la categoría ${cat.category || ci + 1}`}
              icon={Trash2}
              onClick={() => removeCategory(ci)}
            />
          </div>

          <div className="mt-4 divide-y divide-border">
            {cat.faqs.map((faq, fi) => (
              <div key={fi} className="space-y-3 py-4 first:pt-0">
                <div className="flex items-end gap-2">
                  <Field label={`Pregunta ${fi + 1}`} className="min-w-0 flex-1">
                    <Input value={faq.q} onChange={(e) => updateFaq(ci, fi, "q", e.target.value)} placeholder="Pregunta…" />
                  </Field>
                  <IconButton
                    label={`Quitar la pregunta ${fi + 1} de ${cat.category || `la categoría ${ci + 1}`}`}
                    icon={X}
                    onClick={() => removeFaq(ci, fi)}
                  />
                </div>
                <Field label={`Respuesta ${fi + 1}`}>
                  <Textarea rows={2} value={faq.a} onChange={(e) => updateFaq(ci, fi, "a", e.target.value)} placeholder="Respuesta…" />
                </Field>
              </div>
            ))}
          </div>

          <div className="mt-2 border-t border-border pt-3">
            <Button variant="ghost" size="sm" iconStart={Plus} onClick={() => addFaq(ci)}>
              Añadir pregunta
            </Button>
          </div>
        </Card>
      ))}

      {cats.length === 0 && (
        <EmptyState
          kind="first-use"
          icon={MessageCircleQuestion}
          title="Sin categorías"
          description="Pulsa «Añadir categoría» para empezar."
        />
      )}

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={discard} />
    </div>
  );
}
