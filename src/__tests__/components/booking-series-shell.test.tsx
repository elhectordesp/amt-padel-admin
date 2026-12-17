/**
 * Marco de los diálogos de una reserva fija, reescrito sobre `Modal` (R2a E2,
 * pieza 10): misma API (`title`, `subtitle`, `onClose`, `busy`, `wide`,
 * `footer`), las mismas clases en el tema actual (cabecera con el icono de la
 * fija, cuerpo que se desplaza y pie fijo) y ahora foco atrapado, Escape y
 * pulsar fuera para cerrar salvo mientras trabaja. En A, la ventana de todas.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SeriesDialogShell } from "@/components/admin/booking-series-shell";
import { Button } from "@/components/ui/button";
import { tabAndStayInside } from "../focus-trap";

function Harness({ busy = false, wide = false, onClose = vi.fn() }: { busy?: boolean; wide?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Ver</button>
      {open && (
        <SeriesDialogShell
          title="Reserva fija"
          subtitle="Hugo · martes 19:00"
          busy={busy}
          wide={wide}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          footer={
            <>
              <Button variant="secondary" size="sm">
                Atrás
              </Button>
              <Button size="sm">Crear 2 reservas</Button>
            </>
          }
        >
          <p>Las fechas</p>
        </SeriesDialogShell>
      )}
    </>
  );
}

async function openHarness(props: Parameters<typeof Harness>[0] = {}, { inA = false } = {}) {
  const user = userEvent.setup();
  render(inA ? <div data-ui="a"><Harness {...props} /></div> : <Harness {...props} />);
  await user.click(screen.getByRole("button", { name: "Ver" }));
  return { user, dialog: await screen.findByRole("dialog", { name: "Reserva fija" }) };
}

const classes = (el: Element) => el.className.split(" ");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SeriesDialogShell — mismo aspecto en el tema actual", () => {
  it("el marco: columna con alto máximo, sin relleno propio, y estrecho o, con wide, ancho", async () => {
    const { dialog } = await openHarness();
    expect(classes(dialog)).toEqual(
      expect.arrayContaining(["relative", "flex", "max-h-[90vh]", "w-full", "flex-col", "rounded-xl", "border", "border-border", "bg-card", "shadow-2xl", "max-w-md"]),
    );
    expect(classes(dialog)).not.toContain("p-5");
  });

  it("wide pasa a la anchura grande (max-w-2xl)", async () => {
    const { dialog } = await openHarness({ wide: true });
    expect(classes(dialog)).toContain("max-w-2xl");
    expect(classes(dialog)).not.toContain("max-w-md");
  });

  it("la cabecera: borde abajo, el icono de la fija, el título en 14/600 con el subtítulo, y el cierre", async () => {
    const { dialog } = await openHarness();
    const title = within(dialog).getByRole("heading", { name: "Reserva fija" });
    expect(classes(title)).toEqual(["text-sm", "font-semibold", "text-foreground"]);
    expect(dialog).toHaveAccessibleDescription("Hugo · martes 19:00");
    expect(classes(screen.getByText("Hugo · martes 19:00"))).toEqual(["text-xs", "text-muted-foreground"]);

    const close = within(dialog).getByRole("button", { name: "Cerrar" });
    expect(classes(close)).toEqual(expect.arrayContaining(["rounded-md", "p-1.5", "hover:bg-secondary", "max-[1024px]:p-3"]));
    const header = close.parentElement!;
    expect(classes(header)).toEqual(expect.arrayContaining(["shrink-0", "border-b", "border-border", "px-5", "py-4"]));
    expect(header.querySelector("svg.lucide-repeat")).toHaveClass("h-5", "w-5", "text-[#D4AF37]");
  });

  it("el cuerpo se desplaza y el pie, con sus botones a la derecha, queda fijo", async () => {
    const { dialog } = await openHarness();
    const body = screen.getByText("Las fechas").parentElement!;
    expect(classes(body)).toEqual(expect.arrayContaining(["min-h-0", "flex-1", "space-y-3", "overflow-y-auto", "p-5"]));
    const buttons = within(dialog).getByRole("button", { name: "Crear 2 reservas" }).parentElement!;
    expect(classes(buttons)).toEqual(["flex", "items-center", "justify-end", "gap-2"]);
    expect(classes(buttons.parentElement!)).toEqual(["shrink-0", "border-t", "border-border", "px-5", "py-4"]);
  });
});

describe("SeriesDialogShell — comportamiento", () => {
  it("al abrir, el foco va a la ventana y el tabulador no sale", async () => {
    const { user, dialog } = await openHarness();
    expect(dialog).toHaveFocus();
    const opener = screen.getByRole("button", { name: "Ver", hidden: true });
    for (let i = 0; i < 6; i++) {
      await tabAndStayInside(user, dialog.parentElement!);
      expect(document.activeElement).not.toBe(opener);
    }
  });

  it("Escape la cierra y el foco vuelve a lo que la abrió", async () => {
    const onClose = vi.fn();
    const { user } = await openHarness({ onClose });
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Ver" })).toHaveFocus());
  });

  it("pulsar fuera y «Cerrar» la cierran", async () => {
    const onClose = vi.fn();
    const { user } = await openHarness({ onClose });
    await user.click(screen.getByRole("presentation"));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Ver" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("mientras trabaja (busy), ni Escape ni pulsar fuera la cierran, y «Cerrar» está apagado", async () => {
    const onClose = vi.fn();
    const { user, dialog } = await openHarness({ onClose, busy: true });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("presentation"));
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("SeriesDialogShell — en el tema A", () => {
  it("es la ventana de todas: sin el icono dorado ni el marco de antes, y el pie a la derecha", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: fine)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { dialog } = await openHarness({}, { inA: true });
    expect(dialog.querySelector("svg.lucide-repeat")).toBeNull();
    expect(classes(dialog)).toContain("ui-a:bg-surface");
    const header = within(dialog).getByRole("button", { name: "Cerrar" }).parentElement!;
    expect(classes(header)).toContain("ui-a:px-5");
    expect(classes(header)).not.toContain("border-b");
    const buttons = within(dialog).getByRole("button", { name: "Crear 2 reservas" }).parentElement!;
    expect(classes(buttons)).toEqual(expect.arrayContaining(["flex", "justify-end", "gap-2"]));
  });
});
