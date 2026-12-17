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
import { acceptClubInvite } from "@/lib/auth";

const schema = z
  .object({
    name: z
      .string()
      .min(2, "Introduce tu nombre")
      .max(100, "Máximo 100 caracteres"),
    password: z
      .string()
      .regex(
        /^(?=.*[A-Z])(?=.*\d).{8,}$/,
        "Mínimo 8 caracteres, una mayúscula y un número",
      ),
    confirm: z.string().min(1, "Confirma la contraseña"),
  })
  .refine((d) => d.password === d.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });
type FormData = z.infer<typeof schema>;

/** Lo que cuenta el lateral (desde 1024 px) a quien activa la cuenta de su club. */
const ASIDE: AuthAside = {
  heading: "Panel de administración del club",
  items: [
    "Gestiona los torneos de tu club",
    "Controla inscripciones y pagos",
    "Introduce resultados en tiempo real",
    "Estadísticas de tus competiciones",
    "Auditoría completa de cambios",
  ],
};

export function AcceptInvitationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [showPass, setShowPass] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      await acceptClubInvite(token, data.name, data.password);
      toast.success("¡Cuenta activada! Redirigiendo al panel…");
      router.replace("/dashboard");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error al aceptar la invitación";
      setApiError(msg);
      toast.error(msg);
    }
  };

  // Sin token en la URL: invitación rota o accedida directamente.
  if (!token) {
    return (
      <AuthFrame>
        <div className="space-y-4">
          <AuthHeading title="Enlace inválido" />
          <p className="text-sm text-muted-foreground">
            Esta página solo se abre desde el enlace de invitación que recibes por email. Si el enlace ya no
            funciona, pide al equipo de AMT que te reenvíe la invitación.
          </p>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame aside={ASIDE}>
      <div className="space-y-6">
        <AuthHeading title="Activa tu cuenta">
          Completa tu nombre y elige una contraseña para entrar al panel de tu club.
        </AuthHeading>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Tu nombre" error={errors.name?.message}>
            <Input {...register("name")} type="text" placeholder="Nombre y apellidos" autoComplete="name" />
          </Field>

          <Field label="Contraseña" error={errors.password?.message}>
            <PasswordInput
              {...register("password")}
              shown={showPass}
              onToggle={() => setShowPass(!showPass)}
              placeholder="••••••••••"
              autoComplete="new-password"
            />
          </Field>

          <Field label="Confirmar contraseña" error={errors.confirm?.message}>
            <Input
              {...register("confirm")}
              type={showPass ? "text" : "password"}
              placeholder="••••••••••"
              autoComplete="new-password"
            />
          </Field>

          {apiError && <Banner tone="danger">{apiError}</Banner>}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            loadingLabel="Activando..."
            className="w-full"
          >
            Activar mi cuenta
          </Button>
        </form>
      </div>
    </AuthFrame>
  );
}
