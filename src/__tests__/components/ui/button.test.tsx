/**
 * Botón y botón de icono (spec §4.1). Lo principal es el test de clases: en el
 * tema actual, cada variante y tamaño de hoy da exactamente las clases de
 * `components/ui/button.tsx` en e371b1e; todo lo añadido lleva `ui-a:`, que
 * fuera del tema A no hace nada. Después, la API nueva: carga, iconos, enlaces
 * y el botón de icono con su nombre y su tooltip.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoreHorizontal, Plus, ChevronRight } from "lucide-react";
import { Button, IconButton, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// ── Clases de e371b1e (copiadas tal cual de components/ui/button.tsx) ────────
const OLD_BASE =
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";
const OLD_VARIANT = {
  default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
  outline:
    "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
  ghost:
    "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
  destructive:
    "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
  link: "text-primary underline-offset-4 hover:underline",
} as const;
const OLD_SIZE = {
  default: "h-8 max-[1024px]:h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
  xs: "h-6 max-[1024px]:h-11 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
  sm: "h-7 max-[1024px]:h-11 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
  lg: "h-9 max-[1024px]:h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
  icon: "size-8 max-[1024px]:size-11",
  "icon-xs":
    "size-6 max-[1024px]:size-11 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
  "icon-sm": "size-7 max-[1024px]:size-11 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
  "icon-lg": "size-9 max-[1024px]:size-11",
} as const;

type OldVariant = keyof typeof OLD_VARIANT;
type OldSize = keyof typeof OLD_SIZE;

/** Lo que pintaba el botón de e371b1e: `cn(buttonVariants(...))`. */
const oldClasses = (variant: OldVariant, size: OldSize) =>
  cn(OLD_BASE, OLD_VARIANT[variant], OLD_SIZE[size]).split(" ");

const renderedClasses = (props: React.ComponentProps<typeof Button>) => {
  const { unmount } = render(<Button {...props}>Botón</Button>);
  const classes = screen.getByRole("button", { name: "Botón" }).className.split(" ");
  unmount();
  return classes;
};

const currentTheme = (classes: string[]) => classes.filter((c) => !c.startsWith("ui-a:"));
const themeA = (classes: string[]) => classes.filter((c) => c.startsWith("ui-a:"));

describe("Button — en el tema actual, las clases de hoy (e371b1e)", () => {
  const variants = Object.keys(OLD_VARIANT) as OldVariant[];
  const sizes = Object.keys(OLD_SIZE) as OldSize[];

  for (const variant of variants) {
    for (const size of sizes) {
      it(`${variant} · ${size}`, () => {
        expect(currentTheme(renderedClasses({ variant, size }))).toEqual(oldClasses(variant, size));
      });
    }
  }

  it("sin variante ni tamaño, el de siempre (default · default)", () => {
    expect(currentTheme(renderedClasses({}))).toEqual(oldClasses("default", "default"));
  });

  it("icon-xs sigue midiendo 24 px (size-6) y destructive sigue siendo rojo suave", () => {
    expect(renderedClasses({ size: "icon-xs" })).toContain("size-6");
    const destructive = renderedClasses({ variant: "destructive" });
    expect(destructive).toEqual(expect.arrayContaining(["bg-destructive/10", "text-destructive"]));
    expect(destructive).not.toContain("bg-destructive");
  });

  it("un className de la pantalla se sigue mezclando igual que antes", () => {
    const classes = currentTheme(renderedClasses({ variant: "outline", size: "sm", className: "w-full h-9" }));
    expect(classes).toEqual(cn(OLD_BASE, OLD_VARIANT.outline, OLD_SIZE.sm, "w-full h-9").split(" "));
  });
});

describe("Button — en el tema A (clases ui-a:)", () => {
  it("un solo aro de foco: anula el ring del botón", () => {
    expect(themeA(renderedClasses({}))).toEqual(
      expect.arrayContaining(["ui-a:focus-visible:ring-0", "ui-a:focus-visible:border-transparent"]),
    );
  });

  it("las alturas salen de los tokens de densidad", () => {
    expect(renderedClasses({ size: "xs" })).toContain("ui-a:h-(--control-h-xs)");
    expect(renderedClasses({ size: "sm" })).toContain("ui-a:h-(--control-h-sm)");
    expect(renderedClasses({ size: "md" })).toContain("ui-a:h-(--control-h)");
    expect(renderedClasses({ size: "default" })).toContain("ui-a:h-(--control-h)");
    expect(renderedClasses({ size: "lg" })).toContain("ui-a:h-(--control-h-lg)");
    expect(renderedClasses({ size: "icon-xs" })).toContain("ui-a:size-(--control-h-sm)");
    expect(renderedClasses({ size: "icon-sm" })).toContain("ui-a:size-(--control-h-sm)");
    expect(renderedClasses({ size: "icon" })).toContain("ui-a:size-(--control-h)");
    expect(renderedClasses({ size: "icon-lg" })).toContain("ui-a:size-(--control-h-lg)");
  });

  it("los alias se comportan como su equivalente nuevo", () => {
    expect(renderedClasses({ variant: "outline" })).toContain("ui-a:bg-surface");
    expect(renderedClasses({ variant: "outline" })).toContain("ui-a:border-control");
    expect(renderedClasses({ variant: "destructive" })).toEqual(
      expect.arrayContaining(["ui-a:bg-danger-soft", "ui-a:text-danger"]),
    );
    expect(renderedClasses({ variant: "default" })).toContain("ui-a:hover:bg-primary-hover");
  });

  it("deshabilitado se pinta con los tokens de deshabilitado, sin transparencia", () => {
    expect(renderedClasses({})).toEqual(
      expect.arrayContaining(["ui-a:disabled:opacity-100", "ui-a:disabled:bg-disabled", "ui-a:aria-disabled:bg-disabled"]),
    );
  });
});

describe("Button — variantes y tamaños nuevos", () => {
  it("primary y md son las de default; secondary, la de outline", () => {
    expect(renderedClasses({ variant: "primary", size: "md" })).toEqual(
      renderedClasses({ variant: "default", size: "default" }),
    );
    expect(renderedClasses({ variant: "secondary" })).toEqual(renderedClasses({ variant: "outline" }));
  });

  it("danger es rojo relleno (solo para la acción de una confirmación)", () => {
    expect(renderedClasses({ variant: "danger" })).toEqual(
      expect.arrayContaining(["bg-destructive", "text-white", "ui-a:hover:bg-danger-hover"]),
    );
  });

  it("link en A va siempre subrayado", () => {
    expect(renderedClasses({ variant: "link" })).toContain("ui-a:underline");
  });
});

describe("Button — API", () => {
  it("sin iconos ni carga, el contenido es exactamente el que se le pasa", () => {
    render(<Button>Guardar</Button>);
    const button = screen.getByRole("button", { name: "Guardar" });
    expect(button.innerHTML).toBe("Guardar");
    expect(button).not.toHaveAttribute("aria-busy");
  });

  it("iconStart e iconEnd se pintan a los lados, ocultos a los lectores", () => {
    render(
      <Button iconStart={Plus} iconEnd={ChevronRight}>
        Nueva reserva
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Nueva reserva" });
    const icons = button.querySelectorAll("svg");
    expect(icons).toHaveLength(2);
    expect(icons[0]).toHaveAttribute("data-icon", "inline-start");
    expect(icons[1]).toHaveAttribute("data-icon", "inline-end");
    icons.forEach((icon) => expect(icon).toHaveAttribute("aria-hidden", "true"));
  });

  it("cargando: aria-busy, el spinner en lugar del icono inicial, loadingLabel y no responde", async () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingLabel="Cobrando…" iconStart={Plus} onClick={onClick}>
        Cobrar 20,00 €
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Cobrando…" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.querySelectorAll("svg")).toHaveLength(1);
    expect(button.querySelector("svg")).toHaveClass("animate-spin");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("cargando sin loadingLabel mantiene su texto, y dentro de un formulario no lo envía", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading>
          Guardar
        </Button>
      </form>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sin cargar, la pulsación llega", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Guardar</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("un enlace con aspecto de botón es un enlace de verdad (buttonVariants sobre <a>)", () => {
    render(
      <a href="/mi-club/reservas/calendario" className={buttonVariants({ variant: "secondary", size: "sm" })}>
        Abrir calendario
      </a>,
    );
    const link = screen.getByRole("link", { name: "Abrir calendario" });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/calendario");
    expect(link).toHaveClass("ui-a:h-(--control-h-sm)", "ui-a:bg-surface");
  });
});

describe("IconButton", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("su nombre es la etiqueta, y el icono no se lee", () => {
    render(<IconButton label="Más acciones de Sergio Mora" icon={MoreHorizontal} />);
    const button = screen.getByRole("button", { name: "Más acciones de Sergio Mora" });
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("los tamaños sm, md y lg son los botones de icono sm, md y lg", () => {
    const { rerender } = render(<IconButton label="Más" icon={MoreHorizontal} size="sm" />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("size-7", "ui-a:size-(--control-h-sm)");
    rerender(<IconButton label="Más" icon={MoreHorizontal} size="md" />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("size-8", "ui-a:size-(--control-h)");
    rerender(<IconButton label="Más" icon={MoreHorizontal} size="lg" />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("size-9", "ui-a:size-(--control-h-lg)");
  });

  // Revisión de E2: pintaba dos, el de Button y otro en lugar del icono
  it("cargando, un solo spinner en lugar del icono, y no responde", async () => {
    const onClick = vi.fn();
    render(<IconButton label="Actualizar" icon={MoreHorizontal} loading onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Actualizar" });
    expect(button).toHaveAttribute("aria-busy", "true");
    const icons = button.querySelectorAll("svg");
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveClass("animate-spin");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("por defecto es ghost, y admite otra variante", () => {
    const { rerender } = render(<IconButton label="Más" icon={MoreHorizontal} />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("hover:bg-muted");
    rerender(<IconButton label="Más" icon={MoreHorizontal} variant="secondary" />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("ui-a:bg-surface");
  });

  it("con el ratón encima, la etiqueta sale como tooltip a los 400 ms", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<IconButton label="Más acciones de la caja" icon={MoreHorizontal} />);
    await user.hover(screen.getByRole("button", { name: "Más acciones de la caja" }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByText("Más acciones de la caja")).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(await screen.findByText("Más acciones de la caja")).toBeInTheDocument();
  });
});
