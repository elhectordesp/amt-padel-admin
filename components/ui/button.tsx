import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Tooltip } from "@/components/ui/tooltip"

/*
 * Variantes y tamaños del panel (spec §4.1). El alto y el relleno salen de los
 * tokens de densidad de `[data-ui="a"]` (`--control-h*`), que ya suben a 44 px
 * en pantallas táctiles. Un botón cuadrado de solo icono: `IconButton`.
 */

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-transparent focus-visible:ring-0 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:border-disabled-border disabled:bg-disabled disabled:text-disabled-foreground aria-disabled:border-disabled-border aria-disabled:bg-disabled aria-disabled:text-disabled-foreground aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** La acción principal. */
        primary: "bg-primary text-primary-foreground font-semibold hover:bg-primary-hover",
        /** Acciones normales: blanco con borde de control. */
        secondary:
          "border-control bg-surface text-foreground hover:bg-surface-muted aria-expanded:bg-surface-muted",
        ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        /** Rojo relleno: solo para la acción de una confirmación (principio 5). */
        danger: "bg-destructive text-white font-semibold hover:bg-danger-hover",
        /** Siempre subrayado: en tinta no se distingue del texto. */
        link: "text-primary underline underline-offset-4 hover:decoration-2",
      },
      size: {
        xs: "h-(--control-h-xs) gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        sm: "h-(--control-h-sm) gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        md: "h-(--control-h) gap-1.5 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-[18px]",
        lg: "h-(--control-h-lg) gap-1.5 px-4 text-base font-semibold has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-5",
        /** Cuadrados, solo icono: `icon-sm`, `icon-md` e `icon-lg` miden lo que `sm`, `md` y `lg` de alto. */
        "icon-sm": "size-(--control-h-sm)",
        "icon-md": "size-(--control-h)",
        "icon-lg": "size-(--control-h-lg)",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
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
  variant = "primary",
  size = "md",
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

const ICON_BUTTON_SIZE = { sm: "icon-sm", md: "icon-md", lg: "icon-lg" } as const

type IconButtonProps = Omit<
  ButtonProps,
  "children" | "size" | "iconStart" | "iconEnd" | "loadingLabel" | "aria-label"
> & {
  /** Nombre accesible obligatorio («Más acciones de Sergio Mora»); sale también como tooltip con ratón. */
  label: string
  icon: LucideIcon
  size?: keyof typeof ICON_BUTTON_SIZE
}

/** Botón cuadrado de solo icono: lado `--control-h-sm`, `--control-h` o `--control-h-lg`. */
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
        {/* Cargando, el spinner lo pone Button */}
        {!loading && <Icon aria-hidden />}
      </Button>
    </Tooltip>
  )
}

export { Button, IconButton, buttonVariants }
export type { ButtonProps, IconButtonProps }
