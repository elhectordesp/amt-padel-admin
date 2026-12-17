"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AuthFrame, AuthHeading, PasswordInput, type AuthAside } from "@/components/shell/auth-frame";
import { toast } from "@/lib/toast";
import { useQueryClient } from "@tanstack/react-query";
import { CLUB_DEACTIVATED_MESSAGE, login } from "@/lib/auth";
import { LOGIN_REASON_CLUB_DEACTIVATED } from "@/lib/api";
import { LOGIN_REASON_NO_ACCESS, NO_ACCESS_MESSAGE } from "@/lib/session";
import { safeRedirectPath } from "@/lib/utils/safe-redirect";
import { ForgotPasswordForm } from "./forgot-password-form";

const schema = z.object({
  email:    z.string().email("Email inválido"),
  password: z.string().min(1, "Introduce tu contraseña"),
});
type FormData = z.infer<typeof schema>;

/** Lo que cuenta el lateral del acceso (desde 1024 px): qué hace el panel de gestión del club. */
const ASIDE: AuthAside = {
  heading: "Panel de administración",
  items: [
    "Reservas, calendario y reservas fijas",
    "Caja, cobros y cuentas del club",
    "Clientes, bonos y escuela",
    "Torneos, ligas y ruedas",
    "Un equipo con permisos para cada rol",
  ],
};

export function LoginForm() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const from         = safeRedirectPath(searchParams.get("from"));
  const queryClient  = useQueryClient();

  const [showPass, setShowPass] = useState(false);
  const [forgot,   setForgot]   = useState(false);
  // Si le echaron a mitad de sesión (AMT desactivó su club, o la cuenta ya
  // no tiene acceso al panel), se lo dice
  const [apiError, setApiError] = useState<string | null>(() => {
    const motivo = searchParams.get("motivo");
    if (motivo === LOGIN_REASON_CLUB_DEACTIVATED) return CLUB_DEACTIVATED_MESSAGE;
    if (motivo === LOGIN_REASON_NO_ACCESS) return NO_ACCESS_MESSAGE;
    return null;
  });

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      // Quien viene de un enlace de invitación al equipo puede no tener aún club
      const toInvitation = from.startsWith("/invitacion-equipo");
      const user = await login(data.email, data.password, { keepPlayerSession: toInvitation });
      // Nada de la cuenta anterior (p. ej. su rol en ["admin-me"])
      queryClient.clear();
      if (user?.needsClubChoice) router.replace("/elegir-club");
      else router.replace(from);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al iniciar sesión";
      setApiError(msg);
      toast.error(msg);
    }
  };

  return (
    <AuthFrame aside={ASIDE}>
      {forgot ? (
        <ForgotPasswordForm initialEmail={getValues("email") ?? ""} onBack={() => setForgot(false)} />
      ) : (
        <div className="space-y-6">
          <AuthHeading title="Bienvenido de vuelta">Inicia sesión para continuar</AuthHeading>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Field label="Email" error={errors.email?.message}>
              <Input {...register("email")} type="email" placeholder="tu@email.com" autoComplete="email" />
            </Field>

            <Field label="Contraseña" error={errors.password?.message}>
              <PasswordInput
                {...register("password")}
                shown={showPass}
                onToggle={() => setShowPass(!showPass)}
                placeholder="••••••••••"
                autoComplete="current-password"
              />
            </Field>

            {apiError && <Banner tone="danger">{apiError}</Banner>}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              loadingLabel="Iniciando sesión..."
              className="w-full"
            >
              Iniciar sesión
            </Button>

            <Button type="button" variant="link" onClick={() => setForgot(true)} className="w-full">
              ¿Olvidaste tu contraseña?
            </Button>
          </form>
        </div>
      )}
    </AuthFrame>
  );
}
