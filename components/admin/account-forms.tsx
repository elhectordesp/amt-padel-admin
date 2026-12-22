"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { toast } from "@/lib/toast";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { accountErrorMessage, changePassword, passwordProblem } from "@/lib/account";
import { PASSWORD_RULES_MESSAGE } from "@/lib/password-rules";

const EMPTY_PASSWORDS = { current: "", next: "", repeat: "" };

/**
 * Cambiar la contraseña sabiendo la actual (Mi perfil). Es una acción con su propio botón, no un
 * borrador del pie de «Guardar»: no cambia los datos de la cuenta.
 */
export function ChangePasswordForm() {
  const [form, setForm] = useState(EMPTY_PASSWORDS);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const nextProblem = passwordProblem(form.next)
    ?? (form.next === form.current ? "Tiene que ser distinta de la actual." : null);
  const repeatProblem = form.repeat !== form.next ? "No coincide con la nueva contraseña." : null;
  const valid = !!form.current && !nextProblem && !repeatProblem;

  const save = useMutation({
    mutationFn: () => changePassword(form.current, form.next),
    onSuccess: () => {
      setForm(EMPTY_PASSWORDS);
      setTouched(false);
      setError(null);
      toast.success("Contraseña cambiada. Se han cerrado tus sesiones en otros dispositivos.");
    },
    onError: (e: unknown) => setError(accountErrorMessage(e, "No se pudo cambiar la contraseña.")),
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (valid && !save.isPending) save.mutate();
  };
  const type = show ? "text" : "password";

  return (
    <form onSubmit={onSubmit} noValidate>
      <Card
        title="Cambiar contraseña"
        actions={
          <Button
            variant="ghost"
            size="sm"
            iconStart={show ? EyeOff : Eye}
            aria-pressed={show}
            onClick={() => setShow((s) => !s)}
          >
            {show ? "Ocultar" : "Mostrar"}
          </Button>
        }
        footer={
          <div className="flex justify-end">
            <Button type="submit" iconStart={KeyRound} loading={save.isPending} loadingLabel="Cambiando…">
              Cambiar contraseña
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Al cambiarla se cierran tus sesiones en otros navegadores y en la app; en este sigues dentro.
          </p>

          <div className="max-w-sm space-y-4">
            <Field label="Contraseña actual" error={touched && !form.current ? "Escribe tu contraseña actual." : undefined}>
              <Input
                type={type}
                value={form.current}
                autoComplete="current-password"
                onChange={(e) => setForm((f) => ({ ...f, current: e.target.value }))}
              />
            </Field>
            <Field
              label="Contraseña nueva"
              hint={touched && nextProblem ? undefined : `${PASSWORD_RULES_MESSAGE}.`}
              error={touched ? (nextProblem ?? undefined) : undefined}
            >
              <Input
                type={type}
                value={form.next}
                autoComplete="new-password"
                onChange={(e) => setForm((f) => ({ ...f, next: e.target.value }))}
              />
            </Field>
            <Field label="Repite la contraseña nueva" error={touched ? (repeatProblem ?? undefined) : undefined}>
              <Input
                type={type}
                value={form.repeat}
                autoComplete="new-password"
                onChange={(e) => setForm((f) => ({ ...f, repeat: e.target.value }))}
              />
            </Field>
          </div>

          {error && <Banner tone="danger">{error}</Banner>}
        </div>
      </Card>
    </form>
  );
}
