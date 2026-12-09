import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Tooltip } from "@/components/ui/tooltip"

/*
 * Dos columnas por variante y tamaño (spec §4.1, revisión C3): las clases sin
 * prefijo son las de hoy y se ven igual en el tema actual; lo que lleva `ui-a:`
 * solo actúa dentro de `[data-ui="a"]`. Las variantes y tamaños de hoy quedan
 * como alias hasta R5.
 */

/** Lo que cambia en A, en el `--primary` relleno (principal y su alias `default`). */
const A_PRIMARY = "ui-a:font-semibold ui-a:hover:bg-primary-hover"
/** Secundario de A: blanco con borde de control (y su alias `outline`). */
const OUTLINE =
  "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50 ui-a:border-control ui-a:bg-surface ui-a:text-foreground ui-a:hover:bg-surface-muted ui-a:aria-expanded:bg-surface-muted"
/** Tamaño medio: `md` y su alias `default`. */
const MD =
  "h-8 max-[1024px]:h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 ui-a:h-(--control-h) ui-a:px-3 ui-a:[&_svg:not([class*='size-'])]:size-[18px]"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 ui-a:focus-visible:ring-0 ui-a:focus-visible:border-transparent ui-a:disabled:opacity-100 ui-a:disabled:border-disabled-border ui-a:disabled:bg-disabled ui-a:disabled:text-disabled-foreground ui-a:aria-disabled:border-disabled-border ui-a:aria-disabled:bg-disabled ui-a:aria-disabled:text-disabled-foreground",
  {
    variants: {
      variant: {
        /** La acción principal. */
        primary: `bg-primary text-primary-foreground [a]:hover:bg-primary/80 ${A_PRIMARY}`,
        /** Acciones normales. */
        secondary: OUTLINE,
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        /** Rojo relleno: solo para la acción de una confirmación (principio 5). */
        danger:
          "bg-destructive text-white hover:bg-destructive/80 ui-a:font-semibold ui-a:hover:bg-danger-hover",
        /** En A, siempre subrayado: en tinta no se distingue del texto. */
        link: "text-primary underline-offset-4 hover:underline ui-a:underline ui-a:hover:decoration-2",
        /** @deprecated Alias de `primary`; se borra en R5. */
        default: `bg-primary text-primary-foreground [a]:hover:bg-primary/80 ${A_PRIMARY}`,
        /** @deprecated Alias de `secondary`; se borra en R5. */
        outline: OUTLINE,
        /** @deprecated Rojo suave, como hoy; en A, `danger-soft`. Se borra en R5. */
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40 ui-a:bg-danger-soft ui-a:text-danger",
      },
      size: {
        xs: "h-6 max-[1024px]:h-11 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3 ui-a:h-(--control-h-xs) ui-a:gap-1.5 ui-a:rounded-lg ui-a:px-2.5 ui-a:text-sm ui-a:[&_svg:not([class*='size-'])]:size-4",
        sm: "h-7 max-[1024px]:h-11 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5 ui-a:h-(--control-h-sm) ui-a:gap-1.5 ui-a:rounded-lg ui-a:text-sm ui-a:[&_svg:not([class*='size-'])]:size-4",
        md: MD,
        lg: "h-9 max-[1024px]:h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 ui-a:h-(--control-h-lg) ui-a:px-4 ui-a:text-base ui-a:font-semibold ui-a:[&_svg:not([class*='size-'])]:size-5",
        /** @deprecated Alias de `md`; se borra en R5. */
        default: MD,
        /** @deprecated Botón de icono `md` en A; se borra en R5. */
        icon: "size-8 max-[1024px]:size-11 ui-a:size-(--control-h)",
        /** @deprecated 24 px en el tema actual (8 usos en Cuentas y Escuela); botón de icono `sm` en A. Se borra en R5. */
        "icon-xs":
          "size-6 max-[1024px]:size-11 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3 ui-a:size-(--control-h-sm) ui-a:rounded-lg ui-a:[&_svg:not([class*='size-'])]:size-4",
        /** @deprecated Botón de icono `sm` en A; se borra en R5. */
        "icon-sm":
          "size-7 max-[1024px]:size-11 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg ui-a:size-(--control-h-sm) ui-a:rounded-lg",
        /** @deprecated Botón de icono `lg` en A; se borra en R5. */
        "icon-lg": "size-9 max-[1024px]:size-11 ui-a:size-(--control-h-lg)",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** Mientras trabaja: el spinner sustituye al icono inicial, `aria-busy` y no responde a la pulsación. */
    loading?: boolean
    /** Texto mientras trabaja («Cobrando…»); sin él, se mantiene el de siempre. */
    loadingLabel?: string
    iconStart?: LucideIcon
    iconEnd?: LucideIcon
  }

/** Ocupado: ni se repite la acción ni se envía el formulario. */
function ignoreWhileLoading(event: React.MouseEvent<HTMLElement>) {
  event.preventDefault()
}

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  loadingLabel,
  iconStart: IconStart,
  iconEnd: IconEnd,
  children,
  onClick,
  ...props
}: ButtonProps) {
  // Sin icono ni carga, el contenido es exactamente el de hoy
  const decorated = loading || IconStart || IconEnd
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      aria-busy={loading || undefined}
      onClick={loading ? ignoreWhileLoading : onClick}
      {...props}
    >
      {decorated ? (
        <>
          {loading ? (
            <Loader2 data-icon="inline-start" aria-hidden className="size-4 animate-spin" />
          ) : (
            IconStart && <IconStart data-icon="inline-start" aria-hidden />
          )}
          {loading && loadingLabel ? loadingLabel : children}
          {IconEnd && <IconEnd data-icon="inline-end" aria-hidden />}
        </>
      ) : (
        children
      )}
    </ButtonPrimitive>
  )
}

const ICON_BUTTON_SIZE = { sm: "icon-sm", md: "icon", lg: "icon-lg" } as const

type IconButtonProps = Omit<
  ButtonProps,
  "children" | "size" | "iconStart" | "iconEnd" | "loadingLabel" | "aria-label"
> & {
  /** Nombre accesible obligatorio («Más acciones de Sergio Mora»); sale también como tooltip con ratón. */
  label: string
  icon: LucideIcon
  size?: keyof typeof ICON_BUTTON_SIZE
}

/** Botón cuadrado de solo icono: lado `--control-h-sm`, `--control-h` o `--control-h-lg` en A. */
function IconButton({ label, icon: Icon, size = "md", variant = "ghost", loading = false, ...props }: IconButtonProps) {
  return (
    <Tooltip label={label}>
      <Button
        aria-label={label}
        variant={variant}
        size={ICON_BUTTON_SIZE[size]}
        loading={loading}
        {...props}
      >
        {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Icon aria-hidden />}
      </Button>
    </Tooltip>
  )
}

export { Button, IconButton, buttonVariants }
export type { ButtonProps, IconButtonProps }
