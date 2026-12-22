/**
 * Aviso al salir con cambios sin guardar (R2b E1, API de R4 E0): `beforeunload`,
 * la captura de los enlaces en `document` y el «atrás» (`popstate`), con la
 * ventana «Tienes cambios sin guardar. ¿Salir?».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { askBeforeLeaving, useLeaveGuard } from "@/lib/use-leave-guard";

const SENTINEL = "amtLeaveGuard";

function Screen({ dirty, message }: { dirty: boolean; message?: string }) {
  const leaveGuard = useLeaveGuard(dirty, message);
  return (
    <div>
      <a href="/pantalla-de-ejemplo?q=ana#lista">Clientes</a>
      <a href="/pantalla-de-ejemplo" target="_blank">Clientes en otra pestaña</a>
      <a href="/otra-pantalla" download>Descargar</a>
      <a href="#abajo">Ir abajo</a>
      <a href="https://ejemplo.com/fuera">Otro sitio</a>
      <a href="/otra-pantalla">Ajustes</a>
      <button type="button">Guardar</button>
      {leaveGuard}
    </div>
  );
}

/**
 * Pulsa un enlace y dice si el aviso lo paró (`preventDefault`). El oyente de
 * después impide que jsdom intente navegar de verdad.
 */
function clickAndReport(el: Element, init: MouseEventInit = {}) {
  let stopped = false;
  const spy = (e: Event) => {
    stopped = e.defaultPrevented;
    e.preventDefault();
  };
  document.addEventListener("click", spy, true);
  fireEvent.click(el, init);
  document.removeEventListener("click", spy, true);
  return stopped;
}

const modalTitle = () => screen.queryByText("Tienes cambios sin guardar. ¿Salir?");

beforeEach(() => {
  push.mockReset();
  window.history.replaceState(null, "", "/mi-club/reservas");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useLeaveGuard · recargar o cerrar", () => {
  it("con cambios, beforeunload pide confirmación", () => {
    render(<Screen dirty />);
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it("sin cambios, no", () => {
    render(<Screen dirty={false} />);
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("al guardar (dirty vuelve a false) deja de pedirla", () => {
    const { rerender } = render(<Screen dirty />);
    rerender(<Screen dirty={false} />);
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("al desmontar la pantalla, deja de pedirla", () => {
    const { unmount } = render(<Screen dirty />);
    unmount();
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
});

describe("useLeaveGuard · enlaces", () => {
  it("con cambios, un enlace de la aplicación no navega y abre la ventana", () => {
    render(<Screen dirty />);
    expect(modalTitle()).not.toBeInTheDocument();
    expect(clickAndReport(screen.getByRole("link", { name: "Clientes" }))).toBe(true);
    expect(modalTitle()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Seguir editando" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salir sin guardar" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("el clic no llega a los manejadores de React: un <Link> no navega", () => {
    const onReactClick = vi.fn();
    render(
      <>
        <a href="/otra-pantalla" onClick={onReactClick}>
          Con onClick
        </a>
        <Screen dirty />
      </>,
    );
    clickAndReport(screen.getByRole("link", { name: "Con onClick" }));
    expect(onReactClick).not.toHaveBeenCalled();
  });

  it("sin cambios, el enlace sigue su camino", () => {
    render(<Screen dirty={false} />);
    expect(clickAndReport(screen.getByRole("link", { name: "Clientes" }))).toBe(false);
    expect(modalTitle()).not.toBeInTheDocument();
  });

  it.each([
    ["se abre en otra pestaña (target=_blank)", () => screen.getByRole("link", { name: "Clientes en otra pestaña" }), {}],
    ["es una descarga", () => screen.getByRole("link", { name: "Descargar" }), {}],
    ["solo cambia el # de la misma página", () => screen.getByRole("link", { name: "Ir abajo" }), {}],
    ["lleva a otro sitio (ahí actúa beforeunload)", () => screen.getByRole("link", { name: "Otro sitio" }), {}],
    ["se pulsa con Ctrl", () => screen.getByRole("link", { name: "Ajustes" }), { ctrlKey: true }],
    ["se pulsa con Cmd", () => screen.getByRole("link", { name: "Ajustes" }), { metaKey: true }],
    ["se pulsa con el botón del medio", () => screen.getByRole("link", { name: "Ajustes" }), { button: 1 }],
  ])("no lo para si %s", (_caso, link, init) => {
    render(<Screen dirty />);
    expect(clickAndReport(link(), init)).toBe(false);
    expect(modalTitle()).not.toBeInTheDocument();
  });

  it("un clic que no es de un enlace no abre nada", () => {
    render(<Screen dirty />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(modalTitle()).not.toBeInTheDocument();
  });

  it("«Seguir editando» cierra la ventana y se queda", async () => {
    render(<Screen dirty />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    await userEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(modalTitle()).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("Escape también cierra la ventana sin salir", async () => {
    render(<Screen dirty />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(modalTitle()).not.toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();
  });

  it("el foco abre en «Seguir editando», la opción segura", async () => {
    render(<Screen dirty />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Seguir editando" })).toHaveFocus());
  });

  it("«Salir sin guardar» va adonde se iba, con su consulta y su ancla, y quita la entrada de historia que metió", async () => {
    render(<Screen dirty />);
    expect(window.history.state?.[SENTINEL]).toBe(true);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    await userEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/pantalla-de-ejemplo?q=ana#lista"));
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.history.state?.[SENTINEL]).toBeFalsy();
    expect(modalTitle()).not.toBeInTheDocument();
  });

  it("al salir, el aviso del navegador ya no vuelve a pararlo", async () => {
    render(<Screen dirty />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    await userEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("el texto del aviso: el que se pasa, o uno general", () => {
    const { rerender } = render(<Screen dirty message="La asistencia de hoy no se ha guardado." />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    expect(screen.getByText("La asistencia de hoy no se ha guardado.")).toBeInTheDocument();
    rerender(<Screen dirty={false} />);
    rerender(<Screen dirty />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    expect(screen.getByText("Si sales ahora, los cambios que no hayas guardado se perderán.")).toBeInTheDocument();
  });

  it("si se guarda con la ventana abierta, se cierra y no reaparece al volver a editar", () => {
    const { rerender } = render(<Screen dirty />);
    clickAndReport(screen.getByRole("link", { name: "Clientes" }));
    expect(modalTitle()).toBeInTheDocument();
    rerender(<Screen dirty={false} />);
    expect(modalTitle()).not.toBeInTheDocument();
    rerender(<Screen dirty />);
    expect(modalTitle()).not.toBeInTheDocument();
  });
});

describe("askBeforeLeaving · navegaciones del código", () => {
  it("con cambios no navega: abre la ventana y dice que ya pregunta ella", () => {
    render(<Screen dirty />);
    let asked = false;
    act(() => {
      asked = askBeforeLeaving("/mi-club/clientes/k1");
    });
    expect(asked).toBe(true);
    expect(modalTitle()).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("«Salir sin guardar» va adonde se iba; «Seguir editando» se queda", async () => {
    render(<Screen dirty />);
    act(() => {
      askBeforeLeaving("/mi-club/clientes/k1?x=1");
    });
    await userEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(modalTitle()).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();

    act(() => {
      askBeforeLeaving("/mi-club/clientes/k1?x=1");
    });
    await userEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/mi-club/clientes/k1?x=1"));
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("sin cambios, al desmontar la pantalla o tras guardar, no pregunta: navega quien llama", () => {
    expect(askBeforeLeaving("/mi-club/clientes/k1")).toBe(false);
    const clean = render(<Screen dirty={false} />);
    expect(askBeforeLeaving("/mi-club/clientes/k1")).toBe(false);
    clean.rerender(<Screen dirty />);
    clean.rerender(<Screen dirty={false} />);
    expect(askBeforeLeaving("/mi-club/clientes/k1")).toBe(false);
    clean.rerender(<Screen dirty />);
    clean.unmount();
    expect(askBeforeLeaving("/mi-club/clientes/k1")).toBe(false);
    expect(modalTitle()).not.toBeInTheDocument();
  });

  it("la pantalla en la que ya se está, y otro sitio, no preguntan", () => {
    render(<Screen dirty />);
    expect(askBeforeLeaving("/mi-club/reservas")).toBe(false);
    expect(askBeforeLeaving("https://ejemplo.com/fuera")).toBe(false);
    expect(modalTitle()).not.toBeInTheDocument();
  });
});

describe("useLeaveGuard · «atrás» del navegador", () => {
  it("con cambios mete una entrada de historia de la misma dirección; sin cambios, no", () => {
    const length = window.history.length;
    const { rerender } = render(<Screen dirty={false} />);
    expect(window.history.length).toBe(length);
    rerender(<Screen dirty />);
    expect(window.history.length).toBe(length + 1);
    expect(window.history.state?.[SENTINEL]).toBe(true);
    expect(window.location.pathname).toBe("/mi-club/reservas");
  });

  it("no mete otra si ya está arriba (efectos repetidos, o volver a editar)", () => {
    const { rerender } = render(<Screen dirty />);
    const length = window.history.length;
    rerender(<Screen dirty={false} />);
    rerender(<Screen dirty />);
    expect(window.history.length).toBe(length);
  });

  it("«atrás» abre la ventana en vez de salir; «Seguir editando» repone la entrada", async () => {
    render(<Screen dirty />);
    act(() => window.history.back());
    await waitFor(() => expect(modalTitle()).toBeInTheDocument());
    expect(window.history.state?.[SENTINEL]).toBeFalsy();
    await userEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(modalTitle()).not.toBeInTheDocument();
    expect(window.history.state?.[SENTINEL]).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });

  it("«Salir sin guardar» tras un «atrás» sigue hacia atrás, y no vuelve a preguntar", async () => {
    const back = vi.spyOn(window.history, "back");
    render(<Screen dirty />);
    act(() => window.history.back());
    await waitFor(() => expect(modalTitle()).toBeInTheDocument());
    back.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    expect(back).toHaveBeenCalledTimes(1);
    // El «atrás» de ahora no es una pregunta nueva
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(modalTitle()).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("sin cambios, «atrás» no pregunta", async () => {
    render(<Screen dirty={false} />);
    window.history.pushState(null, "", "/mi-club/reservas/otra");
    act(() => window.history.back());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(modalTitle()).not.toBeInTheDocument();
  });
});
