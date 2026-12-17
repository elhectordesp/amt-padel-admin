/**
 * Botón y botón de icono (spec §4.1): variantes y tamaños, la API (carga,
 * iconos, enlaces) y el botón de icono con su nombre y su tooltip.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoreHorizontal, Plus, ChevronRight } from "lucide-react";
import { Button, IconButton, buttonVariants } from "@/components/ui/button";

const renderedClasses = (props: React.ComponentProps<typeof Button>) => {
  const { unmount } = render(<Button {...props}>Botón</Button>);
  const classes = screen.getByRole("button", { name: "Botón" }).className.split(" ");
  unmount();
  return classes;
};

describe("Button — base", () => {
  it("un solo aro de foco: anula el ring del botón", () => {
    expect(renderedClasses({})).toEqual(
      expect.arrayContaining(["focus-visible:ring-0", "focus-visible:border-transparent"]),
    );
  });

  it("deshabilitado se pinta con los tokens de deshabilitado, sin transparencia", () => {
    const classes = renderedClasses({});
    expect(classes).toEqual(
      expect.arrayContaining(["disabled:bg-disabled", "disabled:text-disabled-foreground", "aria-disabled:bg-disabled"]),
    );
    expect(classes).not.toContain("disabled:opacity-50");
  });

  it("sin variante ni tamaño es primary · md", () => {
    expect(renderedClasses({})).toEqual(renderedClasses({ variant: "primary", size: "md" }));
  });

  it("un className de la pantalla se mezcla y gana al del tamaño", () => {
    const classes = renderedClasses({ size: "sm", className: "w-full h-9" });
    expect(classes).toEqual(expect.arrayContaining(["w-full", "h-9"]));
    expect(classes).not.toContain("h-(--control-h-sm)");
  });
});

describe("Button — tamaños", () => {
  it("las alturas salen de los tokens de densidad", () => {
    expect(renderedClasses({ size: "xs" })).toContain("h-(--control-h-xs)");
    expect(renderedClasses({ size: "sm" })).toContain("h-(--control-h-sm)");
    expect(renderedClasses({ size: "md" })).toContain("h-(--control-h)");
    expect(renderedClasses({ size: "lg" })).toContain("h-(--control-h-lg)");
  });

  it("los cuadrados de icono miden lo que sm, md y lg de alto", () => {
    expect(renderedClasses({ size: "icon-sm" })).toContain("size-(--control-h-sm)");
    expect(renderedClasses({ size: "icon-md" })).toContain("size-(--control-h)");
    expect(renderedClasses({ size: "icon-lg" })).toContain("size-(--control-h-lg)");
  });

  it("lg lleva letra grande y seminegrita", () => {
    expect(renderedClasses({ size: "lg" })).toEqual(expect.arrayContaining(["text-base", "font-semibold"]));
  });
});

describe("Button — variantes", () => {
  it("primary es el relleno de tinta, en seminegrita", () => {
    expect(renderedClasses({ variant: "primary" })).toEqual(
      expect.arrayContaining(["bg-primary", "font-semibold", "hover:bg-primary-hover"]),
    );
  });

  it("secondary es blanco con borde de control", () => {
    expect(renderedClasses({ variant: "secondary" })).toEqual(
      expect.arrayContaining(["bg-surface", "border-control", "hover:bg-surface-muted"]),
    );
  });

  it("danger es rojo relleno (solo para la acción de una confirmación)", () => {
    expect(renderedClasses({ variant: "danger" })).toEqual(
      expect.arrayContaining(["bg-destructive", "text-white", "font-semibold", "hover:bg-danger-hover"]),
    );
  });

  it("link va siempre subrayado", () => {
    expect(renderedClasses({ variant: "link" })).toContain("underline");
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
    expect(link).toHaveClass("h-(--control-h-sm)", "bg-surface");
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
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("size-(--control-h-sm)");
    rerender(<IconButton label="Más" icon={MoreHorizontal} size="md" />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("size-(--control-h)");
    rerender(<IconButton label="Más" icon={MoreHorizontal} size="lg" />);
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("size-(--control-h-lg)");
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
    expect(screen.getByRole("button", { name: "Más" })).toHaveClass("bg-surface");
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
