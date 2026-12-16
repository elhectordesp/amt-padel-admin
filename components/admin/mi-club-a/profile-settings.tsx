"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ChangePasswordForm } from "@/components/admin/account-forms";
import { ErrorState } from "@/components/admin/error-state";
import { SettingsPage } from "@/components/shell/settings-nav";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import {
  MY_PROFILE_QUERY_KEY,
  accountErrorMessage, getMyProfile, initialProfileForm, profileProblems, updateMyProfile,
  type ProfileField,
} from "@/lib/account";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { ME_QUERY_KEY, roleLabel, useMe } from "@/lib/use-me";

const TITLE = "Mi perfil";

type ProfileDraft = Record<ProfileField, string>;

/**
 * /perfil en el diseño nuevo (R5 E1, T4): la cuenta de quien entra (club o AMT): sus datos, con un
 * solo «Guardar» en el pie fijo y aviso al salir con cambios, y cambiar la contraseña, que es una
 * acción aparte con su propio botón. El email y el rol se ven pero no se cambian aquí.
 */
export function ProfileSettings() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const query = useQuery({ queryKey: MY_PROFILE_QUERY_KEY, queryFn: getMyProfile });
  const profile = query.data;

  // Lo escrito encima de lo guardado (sin borrador: nada tocado)
  const initial = profile ? initialProfileForm(profile) : null;
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const form = draft ?? initial;
  const [touched, setTouched] = useState(false);

  const problems = form ? profileProblems(form) : {};
  const dirty =
    !!form && !!initial && (Object.keys(initial) as ProfileField[]).some((k) => form[k].trim() !== initial[k].trim());
  const leaveGuard = useLeaveGuard(dirty);

  const save = useMutation({
    mutationFn: () =>
      updateMyProfile({
        firstName: form!.firstName.trim(),
        lastName: form!.lastName.trim(),
        // Vaciarlo lo borra
        phone: form!.phone.trim() || null,
      }),
    onSuccess: async () => {
      toast.success("Datos guardados");
      // Se espera a lo guardado antes de soltar el borrador: no hay un parpadeo con lo viejo.
      // El nombre de la cabecera sale de la otra consulta
      await Promise.all([
        qc.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: ME_QUERY_KEY }),
      ]);
      setDraft(null);
      setTouched(false);
    },
    onError: (e: unknown) => toast.error(accountErrorMessage(e, "No se pudieron guardar los datos.")),
  });

  const set = (k: ProfileField, v: string) => form && setDraft({ ...form, [k]: v });
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || save.isPending) return;
    setTouched(true);
    if (Object.keys(problems).length === 0) save.mutate();
  };

  return (
    <SettingsPage title={TITLE}>
      <div className="space-y-4">
        {query.isLoading ? (
          <Skeleton variant="block" />
        ) : query.isError || !profile || !form ? (
          <ErrorState message="No se pudieron cargar tus datos." onRetry={() => void query.refetch()} />
        ) : (
          <form id="perfil-form" noValidate onSubmit={onSubmit}>
            <Card title="Datos de la cuenta">
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombre" error={touched ? problems.firstName : undefined}>
                    <Input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} autoComplete="given-name" />
                  </Field>
                  <Field label="Apellidos" optional error={touched ? problems.lastName : undefined}>
                    <Input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} autoComplete="family-name" />
                  </Field>
                  <Field label="Teléfono" optional error={touched ? problems.phone : undefined}>
                    <Input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => set("phone", e.target.value)}
                      placeholder="+34 600 000 000"
                      autoComplete="tel"
                    />
                  </Field>
                  <Field label="Email" hint="Es con el que entras; no se cambia desde aquí.">
                    <Input value={profile.email ?? ""} disabled readOnly />
                  </Field>
                </div>
                {me?.role && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    Rol:
                    <StatusChip tone="neutral" icon={null}>
                      {roleLabel(me.role)}
                    </StatusChip>
                  </p>
                )}
              </div>
            </Card>
          </form>
        )}

        <ChangePasswordForm />

        <ActionBar
          visible={dirty}
          status="Hay cambios sin guardar en tus datos"
          secondary={
            <Button
              variant="secondary"
              size="md"
              disabled={save.isPending}
              onClick={() => {
                setDraft(null);
                setTouched(false);
              }}
            >
              Descartar
            </Button>
          }
          primary={
            <Button type="submit" form="perfil-form" size="lg" loading={save.isPending} loadingLabel="Guardando…">
              Guardar
            </Button>
          }
        />
      </div>
      {leaveGuard}
    </SettingsPage>
  );
}
