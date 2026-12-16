"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { schoolQK, schoolService } from "@/lib/services/school";
import { schoolBillingService } from "@/lib/services/school-billing";
import { toast } from "@/lib/toast";
import { SCHOOL_BIO_MAX } from "@/lib/utils/school";
import { centsToFieldText, checkRate } from "@/lib/utils/school-money";
import type { SchoolCoach } from "@/types/school";

function CoachCard({ clubId, coach, canWrite }: { clubId: string; coach: SchoolCoach; canWrite: boolean }) {
  const qc = useQueryClient();
  const [bio, setBio] = useState(coach.coachBio ?? "");
  const dirty = bio.trim() !== (coach.coachBio ?? "");
  const [rate, setRate] = useState(centsToFieldText(coach.privateClassRateCents));
  const checkedRate = checkRate(rate);
  const rateDirty = rate.trim() !== centsToFieldText(coach.privateClassRateCents);

  const save = useMutation({
    mutationFn: () => schoolService.coaches.update(clubId, coach.staffId, bio.trim() || null),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: schoolQK.coaches(clubId) });
      toast.success("Perfil del entrenador guardado");
    },
    onError: (err: unknown) => toast.error(schoolErrorText(err)),
  });

  const saveRate = useMutation({
    mutationFn: () => {
      if (!checkedRate.ok) throw new Error(checkedRate.message);
      return schoolBillingService.coachRate.update(clubId, coach.staffId, checkedRate.value);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: schoolQK.coaches(clubId) });
      toast.success("Tarifa de clase privada guardada");
    },
    onError: (err: unknown) => toast.error(schoolErrorText(err)),
  });

  return (
    <li>
      <Card className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-base font-semibold">{coach.name}</span>
          <span className="text-xs text-muted-foreground">
            {coach.groups.length === 0 ? (
              "Sin grupos"
            ) : (
              <>
                {coach.groups.length === 1 ? "Grupo: " : "Grupos: "}
                {coach.groups.map((g, i) => (
                  <span key={g.id}>
                    {i > 0 && ", "}
                    <Link href={`/mi-club/escuela/grupos/${g.id}`} className="font-medium text-foreground underline-offset-2 hover:underline">
                      {g.name}
                    </Link>
                  </span>
                ))}
              </>
            )}
          </span>
        </div>

        <Field label="Perfil" optional>
          <Textarea
            rows={3}
            maxLength={SCHOOL_BIO_MAX}
            value={bio}
            readOnly={!canWrite}
            onChange={(e) => setBio(e.target.value)}
            placeholder={canWrite ? "Experiencia, titulación, a quién se dirige…" : "Sin perfil"}
          />
        </Field>
        {canWrite && (
          <div className="flex justify-end">
            <Button disabled={!dirty} loading={save.isPending} loadingLabel="Guardando…" onClick={() => save.mutate()}>
              Guardar perfil
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-x-3">
          <div className="w-full sm:w-72">
            <Field
              label="Tarifa de clase privada"
              optional
              hint="€ por hora: el precio total de la clase. Al crear una clase privada se propone a cada alumno por las horas de la clase, repartida entre los alumnos."
            >
              <Input
                type="text"
                inputMode="decimal"
                value={rate}
                readOnly={!canWrite}
                onChange={(e) => setRate(e.target.value)}
                placeholder={canWrite ? "Vacío: sin tarifa" : "Sin tarifa"}
              />
            </Field>
          </div>
          {canWrite && (
            <Button
              disabled={!rateDirty}
              loading={saveRate.isPending}
              loadingLabel="Guardando…"
              onClick={() => {
                if (!checkedRate.ok) {
                  toast.error(checkedRate.message);
                  return;
                }
                saveRate.mutate();
              }}
            >
              Guardar tarifa
            </Button>
          )}
        </div>
      </Card>
    </li>
  );
}

/**
 * Los entrenadores de la escuela en A (R4 E1): el equipo del club con el rol de
 * entrenador, los grupos que lleva cada uno, su perfil (bio) y su tarifa de clase
 * privada. Quién es entrenador se decide en Equipo.
 */
export function Coaches({ clubId, canWrite }: { clubId: string; canWrite: boolean }) {
  const coaches = useQuery({
    queryKey: schoolQK.coaches(clubId),
    queryFn: () => schoolService.coaches.list(clubId),
  });

  if (coaches.isLoading) return <Skeleton variant="table" rows={3} />;
  if (coaches.isError) return <ErrorState onRetry={() => void coaches.refetch()} />;
  const list = coaches.data ?? [];

  return (
    <section aria-label="Entrenadores" className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Las personas del equipo con el rol de entrenador. Para añadir a alguien, dale ese rol desde Equipo.
      </p>
      {list.length === 0 ? (
        <Card>
          <EmptyState kind="first-use" icon={GraduationCap} title="Aún no hay nadie con el rol de entrenador en el equipo" />
        </Card>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            // La clave incluye la bio y la tarifa guardadas: al refrescar, los campos se reinician con lo guardado
            <CoachCard key={`${c.staffId}:${c.coachBio ?? ""}:${c.privateClassRateCents ?? ""}`} clubId={clubId} coach={c} canWrite={canWrite} />
          ))}
        </ul>
      )}
    </section>
  );
}
