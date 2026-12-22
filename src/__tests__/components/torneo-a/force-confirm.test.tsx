/**
 * `useForceConfirm`: el «Confirma para…» del back preguntado en un diálogo del panel. `onCancel`
 * es de quien necesita esperar la respuesta (el diálogo de programar un partido de liga): se
 * llama al cerrar sin confirmar y no tras confirmar. Sin `onCancel`, cerrar no hace nada más
 * (lo que han visto siempre los otros sitios que lo usan).
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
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

/** Dos partidos arrastrados seguidos que piden confirmar: la segunda pregunta llega con la primera sin responder. */
function Replacing({ first, second, retrySecond }: { first: () => void; second: () => void; retrySecond: () => void }) {
  const force = useForceConfirm();
  const askFirst = () => force.ask("Confirma para la primera.", vi.fn(), { onCancel: first });
  const askSecond = () => force.ask("Confirma para la segunda.", retrySecond, { confirmLabel: "Seguir", onCancel: second });
  return (
    <>
      <button type="button" onClick={askFirst}>Primera</button>
      <button type="button" onClick={askSecond}>Segunda</button>
      <button type="button" onClick={() => { askFirst(); askSecond(); }}>Las dos a la vez</button>
      {force.dialog}
    </>
  );
}

describe("useForceConfirm: una pregunta que pisa a otra sin responder", () => {
  function setup() {
    const first = vi.fn();
    const second = vi.fn();
    const retrySecond = vi.fn();
    const view = renderA(<Replacing first={first} second={second} retrySecond={retrySecond} />);
    return { ...view, first, second, retrySecond };
  }

  it("la primera se da por no confirmada (su onCancel, una vez) y la que se ve y se confirma es la segunda", async () => {
    const { user, first, second, retrySecond } = setup();
    await user.click(screen.getByRole("button", { name: "Primera" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Confirma para la primera.");

    // El diálogo deja el fondo inerte: la segunda pregunta llega por otro lado (otro arrastre en curso)
    fireEvent.click(screen.getByText("Segunda"));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Confirma para la segunda.");

    await user.click(within(dialog).getByRole("button", { name: "Seguir" }));
    expect(retrySecond).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("dos preguntas antes de volver a pintar: también se cancela la primera, y cerrar la segunda llama solo a la suya", async () => {
    const { user, first, second } = setup();
    await user.click(screen.getByRole("button", { name: "Las dos a la vez" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Confirma para la segunda.");
    expect(first).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole("button", { name: "Volver" }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it("una pregunta ya respondida no se cancela al preguntar otra vez", async () => {
    const { user, first, second } = setup();
    await user.click(screen.getByRole("button", { name: "Primera" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Volver" }));
    expect(first).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Segunda" }));
    await screen.findByRole("alertdialog");
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });
});
