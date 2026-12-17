"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, Circle, Smartphone } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthFrame, AuthHeading, PasswordInput } from "@/components/shell/auth-frame";
import { cn } from "@/lib/utils";
import { resetPassword } from "@/lib/auth";
import { appResetUrl, isMobileDevice, readAccountLink, type AccountLink } from "@/lib/account-link";
import { PASSWORD_REGEX, PASSWORD_RULES, PASSWORD_RULES_MESSAGE } from "@/lib/password-rules";

const schema = z
  .object({
    password: z.string().regex(PASSWORD_REGEX, PASSWORD_RULES_MESSAGE),
    confirm: z.string().min(1, "Confirma la contraseña"),
  })
  .refine((d) => d.password === d.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });
type FormData = z.infer<typeof schema>;

// El enlace se lee una vez por carga: luego se quita de la barra de
// direcciones (ver abajo) y una segunda lectura ya no lo encontraría.
let linkFromUrl: AccountLink | null | undefined;
function readLinkOnce(): AccountLink | null {
  if (linkFromUrl === undefined) {
    linkFromUrl = readAccountLink(window.location.hash, window.location.search);
  }
  return linkFromUrl;
}

const noSubscription = () => () => {};
const isMobileNow = () => isMobileDevice(navigator.userAgent, navigator.maxTouchPoints);

/**
 * Página del enlace de los emails de restablecer la contraseña y de activar
 * la cuenta: la contraseña se cambia aquí con el mismo endpoint que usa la
 * app. En el móvil ofrece además un botón para hacerlo en la app; no la abre
 * sola: sin la app instalada Safari da un error, y el navegador de un correo
 * en Android acaba en ERR_UNKNOWN_URL_SCHEME y, al volver, ya no hay token.
 */
export function ResetPasswordForm() {
  // undefined: aún sin leer (en el servidor y al hidratar)
  const link = useSyncExternalStore(noSubscription, readLinkOnce, () => undefined);
  const isMobile = useSyncExternalStore(noSubscription, isMobileNow, () => false);

  const [showPass, setShowPass] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // El token fuera de la barra de direcciones y del historial: así no se
  // comparte al copiar la URL ni acaba en los avisos de errores
  useEffect(() => {
    if (link) window.history.replaceState(null, "", window.location.pathname);
  }, [link]);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });
  const password = useWatch({ control, name: "password" }) ?? "";

  // Aún sin leer el enlace (servidor y primer pintado): el marco, sin decir nada
  if (link === undefined) {
    return (
      <AuthFrame>
        <Skeleton variant="block" />
      </AuthFrame>
    );
  }

  if (link === null) {
    return (
      <AuthFrame>
        <div className="space-y-4">
          <AuthHeading title="Enlace no válido" />
          <p className="text-sm text-muted-foreground">
            Esta página se abre desde el enlace del email. Si no funciona, pide uno nuevo desde la app o desde el
            acceso al panel con «¿Olvidaste tu contraseña?».
          </p>
          <p className="text-sm text-muted-foreground">
            Si has recargado la página, vuelve a abrir el enlace del email (sigue valiendo si no lo has usado).
          </p>
        </div>
      </AuthFrame>
    );
  }

  if (done) {
    return (
      <AuthFrame>
        <div className="space-y-4">
          <span className="flex size-12 items-center justify-center rounded-full bg-success-soft">
            <Check aria-hidden className="size-6 text-success" />
          </span>
          <AuthHeading title={link.activate ? "Cuenta activada" : "Contraseña cambiada"}>
            Ya puedes entrar en la app AMT Pádel con tu email y tu nueva contraseña.
          </AuthHeading>
          {isMobile && (
            <a
              href="amtpadel://"
              data-slot="button"
              className={cn(buttonVariants({ variant: "primary", size: "lg" }), "w-full")}
            >
              <Smartphone aria-hidden /> Abrir la app
            </a>
          )}
          <p className="text-sm text-muted-foreground">
            ¿Gestionas un club o el circuito?{" "}
            <Link href="/login" className="font-medium text-foreground underline underline-offset-2">
              Entra en el panel
            </Link>
          </p>
        </div>
      </AuthFrame>
    );
  }

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      await resetPassword(link.token, data.password, { activate: link.activate });
      setDone(true);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : "No se pudo cambiar la contraseña. Inténtalo de nuevo.");
    }
  };

  return (
    <AuthFrame>
      <div className="space-y-6">
        <AuthHeading title={link.activate ? "Activa tu cuenta" : "Nueva contraseña"}>
          {link.activate
            ? "Elige una contraseña para entrar en AMT Pádel."
            : "Elige una contraseña nueva para tu cuenta de AMT Pádel."}
        </AuthHeading>

        {isMobile && (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <p className="text-sm text-muted-foreground">¿Tienes la app instalada en este móvil? Puedes hacerlo desde ella:</p>
            <a
              href={appResetUrl(link)}
              data-slot="button"
              className={cn(buttonVariants({ variant: "secondary", size: "md" }), "w-full")}
            >
              <Smartphone aria-hidden /> Abrir en la app
            </a>
            <p className="text-sm text-muted-foreground">Si no la tienes, cámbiala aquí abajo.</p>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <Field label="Contraseña nueva" error={errors.password?.message}>
              <PasswordInput
                {...register("password")}
                shown={showPass}
                onToggle={() => setShowPass(!showPass)}
                autoComplete="new-password"
              />
            </Field>
            {/* Las reglas, a la vista desde el principio y marcadas al cumplirse */}
            <ul className="space-y-1" aria-label="Requisitos de la contraseña">
              {PASSWORD_RULES.map((rule) => {
                const ok = rule.test(password);
                return (
                  <li
                    key={rule.id}
                    className={`flex items-center gap-2 text-sm ${ok ? "text-success" : "text-muted-foreground"}`}
                  >
                    {ok ? <Check size={14} aria-hidden /> : <Circle size={14} aria-hidden />}
                    <span>
                      {rule.label}
                      <span className="sr-only">{ok ? " (cumplido)" : " (pendiente)"}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <Field label="Repite la contraseña" error={errors.confirm?.message}>
            <Input {...register("confirm")} type={showPass ? "text" : "password"} autoComplete="new-password" />
          </Field>

          {apiError && <Banner tone="danger">{apiError}</Banner>}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            loadingLabel="Guardando…"
            className="w-full"
          >
            {link.activate ? "Activar mi cuenta" : "Cambiar contraseña"}
          </Button>
        </form>
      </div>
    </AuthFrame>
  );
}
