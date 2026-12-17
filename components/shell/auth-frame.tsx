"use client";

import { useEffect } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { enterUiScopeA } from "@/lib/ui-scope";

/** «AMT» en Playfair y tinta, con la raya dorada de 24×2 px (decorativa): la marca del menú lateral. */
function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex flex-col items-start gap-1.5", className)}>
      <span className="font-(family-name:--font-playfair) text-[22px] leading-7 font-semibold tracking-[0.2em] text-foreground">
        AMT
      </span>
      <span aria-hidden className="h-0.5 w-6 bg-(--nav-active-mark)" />
    </span>
  );
}

/** Lo que cuenta el lateral de una página de acceso (desde 1024 px): un título y sus puntos. */
export interface AuthAside {
  heading: string;
  items: readonly string[];
}

/**
 * El marco de las páginas de acceso (`/login`, `/restablecer`,
 * `/aceptar-invitacion`, `/invitacion-equipo` y `/elegir-club`) en el tema A:
 * `data-ui="a"`, el fondo de A y el contenido en una tarjeta de A, sin el
 * armazón del panel (no hay sesión, ni menú, ni barra superior). Mientras está
 * montado, el `<Toaster>` y la barra de navegación de `Providers` también van en
 * A (`enterUiScopeA`), y la ventana de búsqueda del tema actual no se monta.
 *
 * Con `aside`, desde 1024 px un lateral cuenta para qué sirve el panel; por
 * debajo, la marca va sobre la tarjeta.
 */
export function AuthFrame({
  aside,
  width = "form",
  children,
}: {
  aside?: AuthAside;
  /** `wide`: la lista de clubes de `/elegir-club`. */
  width?: "form" | "wide";
  children: React.ReactNode;
}) {
  useEffect(() => enterUiScopeA(), []);

  return (
    <div data-ui="a" data-slot="auth-frame" className="flex min-h-dvh bg-background text-foreground">
      {aside && (
        <aside className="hidden w-[420px] shrink-0 flex-col justify-between border-r border-border bg-surface p-10 lg:flex">
          <div>
            <Brand />
            <p className="mt-8 text-sm font-semibold text-muted-foreground">{aside.heading}</p>
          </div>
          <ul className="space-y-4">
            {aside.items.map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm text-muted-foreground">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--nav-active-mark)" />
                {item}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">© AMT Be The Best 2026</p>
        </aside>
      )}
      <main className="flex min-w-0 flex-1 items-center justify-center p-4 sm:p-6">
        <div className={cn("w-full space-y-6", width === "wide" ? "max-w-[480px]" : "max-w-[420px]")}>
          <Brand className={cn("items-center", aside && "lg:hidden")} />
          <Card padding="lg">{children}</Card>
        </div>
      </main>
    </div>
  );
}

/** El título de la página de acceso y, debajo, lo que se espera de quien llega. */
export function AuthHeading({
  title,
  children,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <h1 className="text-2xl font-bold tracking-[-0.015em] text-foreground">{title}</h1>
      {children && <p className="mt-1 text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

/**
 * Campo de contraseña con su «Mostrar contraseña» dentro. Quien lo usa guarda si
 * se ve (`shown`), para que dos campos (contraseña y su repetición) cambien a la
 * vez; el resto de props son las de `Input` (también `register()` de react-hook-form).
 */
export function PasswordInput({
  shown,
  onToggle,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & { shown: boolean; onToggle: () => void }) {
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className={cn("pr-11", className)} />
      <IconButton
        label={shown ? "Ocultar contraseña" : "Mostrar contraseña"}
        icon={shown ? EyeOff : Eye}
        size="sm"
        onClick={onToggle}
        className="absolute top-1/2 right-1 -translate-y-1/2"
      />
    </div>
  );
}
