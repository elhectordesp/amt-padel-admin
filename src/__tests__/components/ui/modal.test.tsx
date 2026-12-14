/**
 * Ventana base (spec §4.14): diálogo modal con nombre, foco a la propia ventana
 * (en A y con ratón, al primer campo o a `initialFocus`), tabulador atrapado,
 * Escape, pulsar fuera solo sin cambios ni ocupada, «¿Descartar los cambios?»
 * con `dirty`, el foco vuelve a quien la abrió (o a `finalFocus`) y, dentro del
 * tema A, el portal va a su contenedor.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useRef, useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { tabAndStayInside } from "../../focus-trap";

function Harness({
  onOpenChange = vi.fn(),
  busy = false,
  dirty = false,
  withField = true,
  variant,
  removeOpenerOnOpen = false,
}: {
  onOpenChange?: (open: boolean) => void;
  busy?: boolean;
  dirty?: boolean;
  withField?: boolean;
  variant?: "dialog" | "panel" | "search";
  removeOpenerOnOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const fallbackRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      {!(removeOpenerOnOpen && open) && <button onClick={() => setOpen(true)}>Abrir</button>}
      <button ref={fallbackRef}>Otro sitio</button>
      <Modal
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          setOpen(next);
        }}
        title="Nueva cuota"
        description="Se cobra el día 1 de cada mes"
        busy={busy}
        dirty={dirty}
        variant={variant}
        finalFocus={fallbackRef}
        footer={
          <ModalFooter
            secondary={<Button variant="secondary">Cancelar</Button>}
            primary={<Button>Guardar</Button>}
          />
        }
      >
        <p>Texto de la ventana</p>
        {withField && <input aria-label="Importe" />}
      </Modal>
    </>
  );
}

async function openHarness(props: Parameters<typeof Harness>[0] = {}, { inA = false } = {}) {
  const user = userEvent.setup();
  render(inA ? <div data-ui="a"><Harness {...props} /></div> : <Harness {...props} />);
  await user.click(screen.getByRole("button", { name: "Abrir" }));
  const dialog = await screen.findByRole("dialog", { name: "Nueva cuota" });
  return { user, dialog };
}

/**
 * El aparato (jsdom no trae matchMedia): el puntero principal, `fine` con ratón y
 * `coarse` con el dedo, y si la pantalla es de móvil (menos de 640 px).
 */
function stubScreen({ pointer, narrow = false }: { pointer: "fine" | "coarse"; narrow?: boolean }) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === `(pointer: ${pointer})` || (narrow && query === "(max-width: 639px)"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function stubPointer(pointer: "fine" | "coarse") {
  stubScreen({ pointer });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Una ventana con un campo y `initialFocus` en un botón que va después. */
function WithInitialFocus() {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <Modal open onOpenChange={vi.fn()} title="Con foco" initialFocus={ref}>
      <input aria-label="Nombre" />
      <button ref={ref}>Aquí</button>
    </Modal>
  );
}

describe("Modal", () => {
  it("es un diálogo modal con nombre (el título), descripción y pie", async () => {
    const { dialog } = await openHarness();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Se cobra el día 1 de cada mes");
    expect(within(dialog).getByRole("heading", { level: 2, name: "Nueva cuota" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
  });

  it("cerrada no pinta nada en su sitio", () => {
    const { container } = render(
      <Modal open={false} onOpenChange={vi.fn()} title="Nada">
        <p>Oculto</p>
      </Modal>,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // Cambio (revisión de E2): antes iba al primer campo, y en el móvil sacaba el
  // teclado y tapaba media pantalla nada más abrir. En el tema actual, siempre a la ventana.
  it("en el tema actual, al abrir el foco va a la propia ventana, no al primer campo", async () => {
    const { dialog } = await openHarness();
    expect(dialog).toHaveFocus();
    expect(screen.getByLabelText("Importe")).not.toHaveFocus();
  });

  it("sin campos, el foco va a la propia ventana", async () => {
    const { dialog } = await openHarness({ withField: false });
    expect(dialog).toHaveFocus();
  });

  it("en el tema actual, initialFocus tampoco saca el foco de la ventana", async () => {
    render(<WithInitialFocus />);
    expect(await screen.findByRole("dialog", { name: "Con foco" })).toHaveFocus();
  });

  it("el tabulador no sale de la ventana, ni hacia delante ni hacia atrás", async () => {
    const { user, dialog } = await openHarness();
    // La capa de la ventana: el diálogo y las guardas de base-ui que devuelven el foco dentro
    const layer = dialog.parentElement!;
    const outside = [
      screen.getByRole("button", { name: "Abrir", hidden: true }),
      screen.getByRole("button", { name: "Otro sitio", hidden: true }),
    ];
    const visited = new Set<Element | null>();
    for (const shift of [false, true]) {
      for (let i = 0; i < 10; i++) {
        await tabAndStayInside(user, layer, shift);
        expect(outside).not.toContain(document.activeElement);
        visited.add(document.activeElement);
      }
    }
    // Recorre de verdad lo de dentro: el campo, los botones del pie y «Cerrar»
    for (const name of ["Cerrar", "Cancelar", "Guardar"]) {
      expect(visited).toContain(within(dialog).getByRole("button", { name }));
    }
  });

  it("lo de fuera queda inerte para los lectores de pantalla", async () => {
    await openHarness();
    expect(screen.queryByRole("button", { name: "Abrir" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir", hidden: true })).toBeInTheDocument();
  });

  it("Escape la cierra y el foco vuelve al botón que la abrió", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange });
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Abrir" })).toHaveFocus());
  });

  it("«Cerrar» la cierra", async () => {
    const onOpenChange = vi.fn();
    const { user, dialog } = await openHarness({ onOpenChange });
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("pulsar fuera la cierra si no hay cambios ni está ocupada", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange });
    await user.click(screen.getByRole("presentation"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("ocupada (busy), ni Escape, ni pulsar fuera, ni «Cerrar» la cierran", async () => {
    const onOpenChange = vi.fn();
    const { user, dialog } = await openHarness({ onOpenChange, busy: true });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("presentation"));
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeDisabled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Nueva cuota" })).toBeInTheDocument();
  });

  it("con cambios (dirty), pulsar fuera no la cierra", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange, dirty: true });
    await user.click(screen.getByRole("presentation"));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("con cambios, Escape pregunta antes; «Volver» sigue editando y «Descartar cambios» cierra", async () => {
    const onOpenChange = vi.fn();
    const { user } = await openHarness({ onOpenChange, dirty: true });
    // Estaba escribiendo en el campo (al abrir, el foco está en la ventana)
    await user.click(screen.getByLabelText("Importe"));

    await user.keyboard("{Escape}");
    const ask = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" });
    expect(within(ask).getByRole("button", { name: "Volver" })).toHaveFocus();
    await user.click(within(ask).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onOpenChange).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText("Importe")).toHaveFocus());

    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    const again = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" });
    await user.click(within(again).getByRole("button", { name: "Descartar cambios" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("si lo que la abrió ya no existe, el foco va a finalFocus", async () => {
    const { user } = await openHarness({ removeOpenerOnOpen: true });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Otro sitio" })).toHaveFocus());
  });

  it("dentro del tema A, la ventana se monta en su contenedor; fuera, en <body>", async () => {
    stubPointer("fine");
    render(
      <div data-ui="a" data-testid="tema-a">
        <Modal open onOpenChange={vi.fn()} title="En A">
          <p>Hola</p>
        </Modal>
      </div>,
    );
    const dialog = await screen.findByRole("dialog", { name: "En A" });
    expect(screen.getByTestId("tema-a").contains(dialog)).toBe(true);
  });

  it("fuera del tema A se monta en <body>, fuera del árbol de la pantalla", async () => {
    const { container } = render(
      <Modal open onOpenChange={vi.fn()} title="Actual">
        <p>Hola</p>
      </Modal>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Actual" });
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
  });

  it("las variantes panel y search se marcan en la ventana", async () => {
    await openHarness({ variant: "search" });
    expect(screen.getByRole("dialog", { name: "Nueva cuota" })).toHaveAttribute("data-variant", "search");
  });
});

// Revisión de E2: en el tema A, el foco va a un campo solo con ratón; con el
// dedo se queda en la ventana para no sacar el teclado al abrir
describe("Modal — foco al abrir en el tema A", () => {
  it("con ratón, el foco va al primer campo", async () => {
    stubPointer("fine");
    const { dialog } = await openHarness({}, { inA: true });
    const field = within(dialog).getByLabelText("Importe");
    expect(field).toHaveFocus();
  });

  it("con ratón, initialFocus manda sobre el primer campo", async () => {
    stubPointer("fine");
    render(
      <div data-ui="a">
        <WithInitialFocus />
      </div>,
    );
    expect(await screen.findByRole("button", { name: "Aquí" })).toHaveFocus();
  });

  it("con ratón y sin campos, el foco va a la propia ventana", async () => {
    stubPointer("fine");
    const { dialog } = await openHarness({ withField: false }, { inA: true });
    expect(dialog).toHaveFocus();
  });

  it("con el dedo, el foco va a la propia ventana, no al primer campo", async () => {
    stubPointer("coarse");
    const { dialog } = await openHarness({}, { inA: true });
    expect(dialog).toHaveFocus();
    expect(within(dialog).getByLabelText("Importe")).not.toHaveFocus();
  });

  it("con el dedo, initialFocus tampoco saca el foco de la ventana", async () => {
    stubPointer("coarse");
    render(
      <div data-ui="a">
        <WithInitialFocus />
      </div>,
    );
    expect(await screen.findByRole("dialog", { name: "Con foco" })).toHaveFocus();
  });

  it("la búsqueda va a su campo también con el dedo (se abre para escribir)", async () => {
    stubPointer("coarse");
    const { dialog } = await openHarness({ variant: "search" }, { inA: true });
    expect(within(dialog).getByLabelText("Importe")).toHaveFocus();
  });

  it("sin matchMedia (no se sabe el puntero) se trata como táctil: el foco va a la ventana", async () => {
    vi.stubGlobal("matchMedia", undefined);
    const { dialog } = await openHarness({}, { inA: true });
    expect(dialog).toHaveFocus();
  });

  it("con el dedo, el tabulador sigue sin salir de la ventana", async () => {
    stubPointer("coarse");
    const { user, dialog } = await openHarness({}, { inA: true });
    // En A el botón lleva él mismo aria-hidden (es hermano del portal) y se queda sin nombre accesible
    const outside = screen.getByText("Abrir");
    for (let i = 0; i < 6; i++) {
      await tabAndStayInside(user, dialog.parentElement!);
      expect(document.activeElement).not.toBe(outside);
    }
  });
});

// R2a E2: las ventanas hechas a mano pasan a Modal sin cambiar de aspecto en el tema actual
describe("Modal — currentTheme, el aspecto de antes en el tema actual", () => {
  const OLD_LOOK = {
    icon: <svg data-testid="icono-de-antes" />,
    classNames: {
      popup: "relative flex max-h-[90vh] flex-col rounded-xl bg-card",
      header: "flex border-b px-5 py-4",
      title: "text-sm font-semibold",
      description: "text-xs text-muted-foreground",
      close: "rounded-md p-1.5 max-[1024px]:p-3",
      closeIcon: "h-4 w-4",
      body: "min-h-0 flex-1 space-y-3 p-5",
      footer: "shrink-0 border-t px-5 py-4",
    },
  };

  function OldLook() {
    return (
      <Modal open onOpenChange={vi.fn()} title="Reserva fija" description="Revisa las fechas" currentTheme={OLD_LOOK} footer={<button>Crear</button>}>
        <p>Cuerpo</p>
      </Modal>
    );
  }

  it("en el tema actual, sus clases sustituyen a las de cada parte (la anchura sigue siendo la de size) y el icono va delante del título", async () => {
    render(<OldLook />);
    const dialog = await screen.findByRole("dialog", { name: "Reserva fija" });
    expect(dialog.className).toBe("relative flex max-h-[90vh] flex-col rounded-xl bg-card max-w-md");
    expect(within(dialog).getByRole("heading").className).toBe("text-sm font-semibold");
    expect(screen.getByText("Revisa las fechas").className).toBe("text-xs text-muted-foreground");
    const close = within(dialog).getByRole("button", { name: "Cerrar" });
    expect(close.className).toBe("rounded-md p-1.5 max-[1024px]:p-3");
    expect(close.querySelector("svg")!.getAttribute("class")).toContain("h-4 w-4");
    expect(screen.getByText("Cuerpo").parentElement!.className).toBe("min-h-0 flex-1 space-y-3 p-5");
    expect(within(dialog).getByRole("button", { name: "Crear" }).parentElement!.className).toBe("shrink-0 border-t px-5 py-4");
    const header = close.parentElement!;
    expect(header.className).toBe("flex border-b px-5 py-4");
    expect(within(header).getByTestId("icono-de-antes")).toBeInTheDocument();
  });

  it("en A no se usa: la ventana es la de todas, sin el icono", async () => {
    stubPointer("fine");
    render(
      <div data-ui="a">
        <OldLook />
      </div>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Reserva fija" });
    expect(dialog.className).toContain("ui-a:bg-surface");
    expect(dialog.className).not.toContain("max-h-[90vh] flex-col rounded-xl bg-card max-w-md");
    expect(within(dialog).getByRole("heading").className).toContain("ui-a:text-lg");
    expect(screen.queryByTestId("icono-de-antes")).not.toBeInTheDocument();
  });
});

// R2a E2: en el móvil (<640 px) y solo en A, `dialog` y `panel` salen de abajo
describe("Modal — hoja inferior en el móvil (tema A)", () => {
  const classes = (el: Element) => el.className.split(" ");

  it("a 390 px, `dialog` es hoja inferior: todo el ancho, arriba redondeada y como mucho el 90 % de lo que se ve", async () => {
    stubScreen({ pointer: "coarse", narrow: true });
    const { dialog } = await openHarness({}, { inA: true });
    expect(dialog).toHaveAttribute("data-variant", "dialog");
    expect(dialog).toHaveAttribute("data-sheet");
    expect(classes(dialog)).toEqual(
      expect.arrayContaining(["w-full", "rounded-t-xl", "max-h-[calc(var(--vv-height,100dvh)*0.9)]"]),
    );
    expect(classes(dialog)).not.toContain("max-w-md");
    // Pegada abajo, encima del teclado si está abierto
    expect(classes(dialog.parentElement!)).toEqual(expect.arrayContaining(["items-end", "bottom-[var(--vv-bottom,0px)]"]));
  });

  it("el pie con la acción principal queda fuera de lo que se desplaza: se ve siempre", async () => {
    stubScreen({ pointer: "coarse", narrow: true });
    const { dialog } = await openHarness({}, { inA: true });
    const scrolling = screen.getByText("Texto de la ventana").parentElement!;
    expect(classes(scrolling)).toEqual(expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto"]));
    const save = within(dialog).getByRole("button", { name: "Guardar" });
    expect(scrolling.contains(save)).toBe(false);
  });

  it("`panel` también es hoja inferior, de alto fijo del 90 % de lo que se ve", async () => {
    stubScreen({ pointer: "coarse", narrow: true });
    const { dialog } = await openHarness({ variant: "panel" }, { inA: true });
    expect(dialog).toHaveAttribute("data-variant", "panel");
    expect(dialog).toHaveAttribute("data-sheet");
    expect(classes(dialog)).toEqual(expect.arrayContaining(["rounded-t-xl", "h-[calc(var(--vv-height,100dvh)*0.9)]"]));
    expect(classes(dialog)).not.toContain("h-dvh");
  });

  it("`search` sigue a pantalla completa, sin hoja", async () => {
    stubScreen({ pointer: "coarse", narrow: true });
    const { dialog } = await openHarness({ variant: "search" }, { inA: true });
    expect(dialog).not.toHaveAttribute("data-sheet");
    expect(classes(dialog)).toContain("max-sm:h-dvh");
  });

  it("en A con pantalla ancha, la ventana sigue centrada", async () => {
    stubScreen({ pointer: "fine" });
    const { dialog } = await openHarness({}, { inA: true });
    expect(dialog).not.toHaveAttribute("data-sheet");
    expect(classes(dialog)).toContain("max-w-md");
    expect(classes(dialog.parentElement!)).toContain("items-center");
  });

  it("en el tema actual, a 390 px nada cambia: las mismas clases que en una pantalla ancha", async () => {
    stubScreen({ pointer: "coarse" });
    const wide = await openHarness();
    const wideClasses = { popup: wide.dialog.className, viewport: wide.dialog.parentElement!.className };
    cleanup();

    stubScreen({ pointer: "coarse", narrow: true });
    const { dialog } = await openHarness();
    expect(dialog).not.toHaveAttribute("data-sheet");
    expect(dialog.className).toBe(wideClasses.popup);
    expect(dialog.parentElement!.className).toBe(wideClasses.viewport);
  });

  it("abierta como hoja, sigue a lo que se ve (--vv-height); al cerrarse lo deja", async () => {
    stubScreen({ pointer: "coarse", narrow: true });
    vi.stubGlobal("innerHeight", 844);
    vi.stubGlobal("visualViewport", Object.assign(new EventTarget(), { height: 508, offsetTop: 0 }));
    const { user } = await openHarness({}, { inA: true });
    expect(document.documentElement.style.getPropertyValue("--vv-height")).toBe("508px");
    expect(document.documentElement.style.getPropertyValue("--vv-bottom")).toBe("336px");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.documentElement.style.getPropertyValue("--vv-height")).toBe("");
  });

  it("en el tema actual no toca --vv-height aunque sea un móvil", async () => {
    stubScreen({ pointer: "coarse", narrow: true });
    vi.stubGlobal("visualViewport", Object.assign(new EventTarget(), { height: 508, offsetTop: 0 }));
    await openHarness();
    expect(document.documentElement.style.getPropertyValue("--vv-height")).toBe("");
  });
});
