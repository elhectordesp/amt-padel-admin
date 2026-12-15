"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { RowActions } from "@/components/ui/row-actions";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { CATEGORY_GENDER_OPTIONS, categoryLabel } from "@/lib/category-gender";
import { CATEGORY_LABEL_SHORT, LEVELS, phaseLabel } from "@/lib/constants";
import { DEFAULT_SCORING_FORMAT, SCORING_FORMAT_OPTIONS } from "@/lib/scoring-format";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { categoryNumbersIssue } from "@/lib/utils/category-numbers";
import { isDeleteBlockedByPayments } from "@/lib/utils/delete-blocked";
import type { CategoryGender, CategoryLevel, ScoringFormat, Tournament, TournamentCategory } from "@/types";

interface AddForm { gender: CategoryGender; level: CategoryLevel; totalSpots: string; price: string; scoringFormat: ScoringFormat }
interface EditForm { totalSpots: string; price: string; scoringFormat: ScoringFormat }

const EMPTY_ADD: AddForm = { gender: "M", level: "3a", totalSpots: "16", price: "25", scoringFormat: DEFAULT_SCORING_FORMAT };

/** «16» → 16; vacío o con letras, NaN (el aviso de `categoryNumbersIssue` lo dice). */
const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/**
 * Las categorías del torneo o de la liga en Resumen (R3 E3): plazas, precio,
 * inscritas y ocupación de cada una, con «Añadir categoría», «Editar plazas y
 * precio» y «Eliminar» en ventanas de A (no en la propia fila). Las preguntas
 * que antes eran el `confirm()` del navegador («Confirma para…» al bajar las
 * plazas por debajo de las confirmadas) son un `ConfirmModal`.
 *
 * Borrar con cobros no se puede ni forzando: el mensaje del back sale en el
 * aviso que no se va solo de la ficha (`onDeleteBlocked`). Sin permiso de
 * escribir en torneos no sale ninguna acción.
 */
export function TournamentCategoriesCard({
  tournament,
  canEdit,
  onDeleteBlocked,
}: {
  tournament: Tournament;
  canEdit: boolean;
  onDeleteBlocked: (message: string) => void;
}) {
  const qc = useQueryClient();
  const id = tournament.id;
  const force = useForceConfirm();
  const [adding, setAdding] = useState(false);
  const [addForm, setAddForm] = useState<AddForm>(EMPTY_ADD);
  const [editing, setEditing] = useState<TournamentCategory | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ totalSpots: "", price: "", scoringFormat: DEFAULT_SCORING_FORMAT });
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TournamentCategory | null>(null);
  // Borrar una categoría con inscripciones o partidos: lo que dice el back que se borra con ella
  const [cascade, setCascade] = useState<{ catId: string; message: string } | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["tournament", id] });

  const addMut = useMutation({
    mutationFn: (data: { gender: CategoryGender; level: CategoryLevel; totalSpots: number; price: number; scoringFormat: ScoringFormat }) =>
      adminService.categories.add(id, data),
    onSuccess: () => {
      refresh();
      toast.success("Categoría añadida");
      setAdding(false);
      setAddForm(EMPTY_ADD);
    },
    onError: (err: Error) => setError(err.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ catId, data }: { catId: string; data: { totalSpots: number; price: number; scoringFormat?: ScoringFormat; force?: boolean } }) =>
      adminService.categories.update(id, catId, data),
    onSuccess: () => {
      refresh();
      toast.success("Categoría actualizada");
      setEditing(null);
    },
    onError: (err: Error, variables) => {
      // «Confirma para…»: se puede forzar (p. ej. bajar las plazas por debajo de las
      // parejas confirmadas deja sobrecupo) bajo el riesgo de quien lo hace
      const msg = err?.message ?? "";
      if (!variables.data.force && /Confirma para/i.test(msg)) {
        force.ask(msg, () => updateMut.mutate({ catId: variables.catId, data: { ...variables.data, force: true } }));
        return;
      }
      setError(msg || "No se pudo actualizar la categoría");
    },
  });

  const deleteMut = useMutation({
    mutationFn: ({ catId, force: forced }: { catId: string; force?: boolean }) => adminService.categories.remove(id, catId, forced),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ["matches", id] });
      qc.invalidateQueries({ queryKey: ["standings", id] });
      toast.success("Categoría eliminada");
      setDeleting(null);
      setCascade(null);
    },
    onError: (err: Error, variables) => {
      const msg = err?.message ?? "";
      // Con cobros no se borra, ni forzándola: se dice qué hacer, sin «Borrar todo»
      if (isDeleteBlockedByPayments(err)) {
        setDeleting(null);
        setCascade(null);
        onDeleteBlocked(msg);
        return;
      }
      // «Confirma para…»: la categoría tiene inscripciones o partidos; se pregunta qué se borra con ella
      if (!variables.force && /Confirma para/i.test(msg)) {
        setDeleting(null);
        setCascade({ catId: variables.catId, message: msg });
        return;
      }
      toast.error(msg || "No se pudo eliminar la categoría");
    },
  });

  const openAdd = () => {
    setError(null);
    setAddForm(EMPTY_ADD);
    setAdding(true);
  };
  const openEdit = (cat: TournamentCategory) => {
    setError(null);
    setEditForm({ totalSpots: String(cat.totalSpots), price: String(cat.price ?? 0), scoringFormat: cat.scoringFormat ?? DEFAULT_SCORING_FORMAT });
    setEditing(cat);
  };

  const submitAdd = () => {
    const numbers = { totalSpots: toNumber(addForm.totalSpots), price: toNumber(addForm.price) };
    const issue = categoryNumbersIssue(numbers);
    if (issue) return setError(issue);
    setError(null);
    addMut.mutate({ ...numbers, gender: addForm.gender, level: addForm.level, scoringFormat: addForm.scoringFormat });
  };
  const submitEdit = () => {
    if (!editing) return;
    const numbers = { totalSpots: toNumber(editForm.totalSpots), price: toNumber(editForm.price) };
    const issue = categoryNumbersIssue(numbers);
    if (issue) return setError(issue);
    setError(null);
    updateMut.mutate({ catId: editing.id, data: { ...numbers, scoringFormat: editForm.scoringFormat } });
  };

  return (
    <Card
      title="Categorías"
      padding="md"
      actions={
        canEdit ? (
          <Button variant="secondary" size="sm" iconStart={Plus} onClick={openAdd}>
            Añadir categoría
          </Button>
        ) : undefined
      }
    >
      <Table label="Categorías" className="border-0">
        <Table.Head>
          <Table.Col primary>Categoría</Table.Col>
          <Table.Col numeric>Plazas</Table.Col>
          <Table.Col numeric>Precio</Table.Col>
          <Table.Col>Inscritas</Table.Col>
          <Table.Col priority={2}>Fase</Table.Col>
          {canEdit && <Table.Col actions>Acciones</Table.Col>}
        </Table.Head>
        {tournament.categories.map((cat) => {
          const pct = cat.totalSpots > 0 ? Math.round((cat.occupiedCount / cat.totalSpots) * 100) : 0;
          return (
            <Table.Row key={cat.id}>
              <Table.Cell>
                <span className="font-semibold text-foreground">{categoryLabel(cat)}</span>
              </Table.Cell>
              <Table.Cell>{cat.totalSpots}</Table.Cell>
              <Table.Cell>{cat.price ?? 0} €</Table.Cell>
              <Table.Cell>
                {cat.occupiedCount} de {cat.totalSpots} · {pct} %
                {cat.waitlistCount > 0 && <span className="block text-xs text-muted-foreground">+{cat.waitlistCount} en espera</span>}
              </Table.Cell>
              <Table.Cell>{cat.currentPhaseLabel ?? phaseLabel(cat.currentPhase)}</Table.Cell>
              {canEdit && (
                <Table.Cell>
                  <RowActions
                    menuLabel={`Más acciones de ${categoryLabel(cat)}`}
                    items={[
                      { label: "Editar plazas y precio", onSelect: () => openEdit(cat) },
                      {
                        label: "Eliminar categoría",
                        danger: true,
                        // Con parejas confirmadas el back no la borra: se dice por qué en vez de ofrecerlo
                        disabled: cat.confirmedCount > 0,
                        onSelect: () => setDeleting(cat),
                      },
                    ]}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          );
        })}
      </Table>
      {canEdit && tournament.categories.some((c) => c.confirmedCount > 0) && (
        <p className="mt-2 text-xs text-muted-foreground">
          Una categoría con parejas confirmadas no se puede eliminar: cancela antes sus inscripciones.
        </p>
      )}

      <Modal
        open={adding}
        onOpenChange={(open) => !open && setAdding(false)}
        title="Añadir categoría"
        busy={addMut.isPending}
        footer={
          <ModalFooter
            secondary={<Button variant="secondary" onClick={() => setAdding(false)}>Cancelar</Button>}
            primary={<Button variant="primary" loading={addMut.isPending} onClick={submitAdd}>Añadir categoría</Button>}
          />
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Género">
            <Select
              value={addForm.gender}
              onChange={(e) => setAddForm((f) => ({ ...f, gender: e.target.value as CategoryGender }))}
              options={CATEGORY_GENDER_OPTIONS}
            />
          </Field>
          <Field label="Nivel">
            <Select
              value={addForm.level}
              onChange={(e) => setAddForm((f) => ({ ...f, level: e.target.value as CategoryLevel }))}
              options={LEVELS.map((l) => ({ value: l, label: CATEGORY_LABEL_SHORT[l] }))}
            />
          </Field>
          <Field label="Plazas (parejas)">
            <Input type="number" inputMode="numeric" min={1} step={1} value={addForm.totalSpots}
              onChange={(e) => setAddForm((f) => ({ ...f, totalSpots: e.target.value }))} />
          </Field>
          <Field label="Precio por pareja (€)">
            <Input type="number" inputMode="numeric" min={0} step={1} value={addForm.price}
              onChange={(e) => setAddForm((f) => ({ ...f, price: e.target.value }))} />
          </Field>
          <Field label="Formato de puntuación base" className="sm:col-span-2">
            <Select
              value={addForm.scoringFormat}
              onChange={(e) => setAddForm((f) => ({ ...f, scoringFormat: e.target.value as ScoringFormat }))}
              options={SCORING_FORMAT_OPTIONS}
            />
          </Field>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </Modal>

      <Modal
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing ? `Editar ${categoryLabel(editing)}` : "Editar categoría"}
        busy={updateMut.isPending}
        footer={
          <ModalFooter
            secondary={<Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button>}
            primary={<Button variant="primary" loading={updateMut.isPending} onClick={submitEdit}>Guardar</Button>}
          />
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Plazas (parejas)" hint={editing ? `Hay ${editing.occupiedCount} con plaza.` : undefined}>
            <Input type="number" inputMode="numeric" min={1} step={1} value={editForm.totalSpots}
              onChange={(e) => setEditForm((f) => ({ ...f, totalSpots: e.target.value }))} />
          </Field>
          <Field label="Precio por pareja (€)">
            <Input type="number" inputMode="numeric" min={0} step={1} value={editForm.price}
              onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))} />
          </Field>
          <Field label="Formato de puntuación base" className="sm:col-span-2">
            <Select
              value={editForm.scoringFormat}
              onChange={(e) => setEditForm((f) => ({ ...f, scoringFormat: e.target.value as ScoringFormat }))}
              options={SCORING_FORMAT_OPTIONS}
            />
          </Field>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </Modal>

      <ConfirmModal
        open={!!deleting}
        title="Eliminar categoría"
        description={
          deleting
            ? `¿Eliminar ${categoryLabel(deleting)}? Si ya tiene inscripciones o partidos, antes de borrar nada te diremos qué se elimina con ella.`
            : ""
        }
        confirmLabel="Eliminar categoría"
        danger
        irreversible
        loading={deleteMut.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMut.mutate({ catId: deleting.id })}
      />
      <ConfirmModal
        open={!!cascade}
        title="La categoría tiene datos"
        description={cascade?.message ?? ""}
        confirmLabel="Borrar todo"
        danger
        loading={deleteMut.isPending}
        onClose={() => setCascade(null)}
        // Se cierra al borrar (onSuccess): mientras, enseña la carga
        onConfirm={() => cascade && deleteMut.mutate({ catId: cascade.catId, force: true })}
      />
      {force.dialog}
    </Card>
  );
}
