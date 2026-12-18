/**
 * `useForceConfirm`: el «Confirma para…» del back preguntado en un diálogo del panel. `onCancel`
 * es de quien necesita esperar la respuesta (el diálogo de programar un partido de liga): se
 * llama al cerrar sin confirmar y no tras confirmar. Sin `onCancel`, cerrar no hace nada más
 * (lo que han visto siempre los otros sitios que lo usan).
 */
import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { renderA } from "../inscripciones-a/render-a";

function Harness({ retry, onCancel }: { retry: () => void; onCancel?: () => void }) {
  const force = useForceConfirm();
  return (
    <>
      <button
        type="button"
        onClick={() => force.ask("Confirma para seguir adelante.", retry, { confirmLabel: "Seguir", onCancel })}
      >
        Preguntar
      </button>
      <button type="button" onClick={() => force.ask("Confirma para seguir adelante.", retry, { confirmLabel: "Seguir" })}>
        Preguntar sin onCancel
      </button>
      {force.dialog}
    </>
  );
}

async function ask(onCancel?: () => void) {
  const retry = vi.fn();
  const view = renderA(<Harness retry={retry} onCancel={onCancel} />);
  await view.user.click(screen.getByRole("button", { name: "Preguntar" }));
  const dialog = await screen.findByRole("alertdialog");
  return { ...view, retry, dialog };
}

describe("useForceConfirm: onCancel", () => {
  it("confirmar repite la petición y no llama a onCancel", async () => {
    const onCancel = vi.fn();
    const { user, retry, dialog } = await ask(onCancel);
    expect(dialog).toHaveTextContent("Confirma para seguir adelante.");
    await user.click(within(dialog).getByRole("button", { name: "Seguir" }));

    expect(retry).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("«Volver» llama a onCancel una vez y no repite la petición", async () => {
    const onCancel = vi.fn();
    const { user, retry, dialog } = await ask(onCancel);
    await user.click(within(dialog).getByRole("button", { name: "Volver" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("la X y Escape también cierran sin confirmar", async () => {
    const onCancel = vi.fn();
    const { user, dialog } = await ask(onCancel);
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Preguntar" }));
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("sin onCancel, cerrar solo cierra: no repite nada", async () => {
    const { user, retry, dialog } = await ask();
    await user.click(within(dialog).getByRole("button", { name: "Volver" }));

    expect(retry).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("el onCancel de una pregunta no se arrastra a la siguiente", async () => {
    const onCancel = vi.fn();
    const { user, dialog } = await ask(onCancel);
    await user.click(within(dialog).getByRole("button", { name: "Seguir" }));
    expect(onCancel).not.toHaveBeenCalled();

    // La siguiente pregunta, sin onCancel: cerrarla no llama al de la anterior
    await user.click(screen.getByRole("button", { name: "Preguntar sin onCancel" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Volver" }));
    expect(onCancel).not.toHaveBeenCalled();
  });
});
