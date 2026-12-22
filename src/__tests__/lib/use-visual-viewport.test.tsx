/**
 * useVisualViewport (spec §4.14): con el teclado abierto, la hoja inferior sigue
 * a lo que se ve. Escribe `--vv-height` y `--vv-bottom` en `:root` con
 * `visualViewport`, al redimensionar y al desplazar, y los quita al acabar el
 * último que lo usa. Aquí, con un `visualViewport` falso.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useVisualViewport } from "@/lib/use-visual-viewport";

/** Un `visualViewport` de mentira: un EventTarget con alto y desplazamiento que se cambian a mano. */
function fakeViewport(height: number, offsetTop = 0) {
  return Object.assign(new EventTarget(), { height, offsetTop });
}

const root = () => document.documentElement.style;

let viewport: ReturnType<typeof fakeViewport>;

beforeEach(() => {
  // Un iPhone de 844 px de alto, sin teclado
  vi.stubGlobal("innerHeight", 844);
  viewport = fakeViewport(844);
  vi.stubGlobal("visualViewport", viewport);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useVisualViewport", () => {
  it("escribe el alto visible y lo tapado por abajo (0 sin teclado)", () => {
    const { unmount } = renderHook(() => useVisualViewport(true));
    expect(root().getPropertyValue("--vv-height")).toBe("844px");
    expect(root().getPropertyValue("--vv-bottom")).toBe("0px");
    unmount();
  });

  it("al abrirse el teclado (resize) y al desplazar (scroll), se ponen al día", () => {
    const { unmount } = renderHook(() => useVisualViewport(true));

    // El teclado tapa 336 px: se ven 508
    act(() => {
      viewport.height = 508;
      viewport.dispatchEvent(new Event("resize"));
    });
    expect(root().getPropertyValue("--vv-height")).toBe("508px");
    expect(root().getPropertyValue("--vv-bottom")).toBe("336px");

    // Safari desplaza lo visible 100 px hacia abajo: el teclado tapa 100 menos
    act(() => {
      viewport.offsetTop = 100;
      viewport.dispatchEvent(new Event("scroll"));
    });
    expect(root().getPropertyValue("--vv-bottom")).toBe("236px");
    unmount();
  });

  it("lo tapado nunca es negativo", () => {
    viewport.offsetTop = 50;
    const { unmount } = renderHook(() => useVisualViewport(true));
    expect(root().getPropertyValue("--vv-bottom")).toBe("0px");
    unmount();
  });

  it("al desmontarse las quita y deja de escuchar", () => {
    const { unmount } = renderHook(() => useVisualViewport(true));
    unmount();
    expect(root().getPropertyValue("--vv-height")).toBe("");
    expect(root().getPropertyValue("--vv-bottom")).toBe("");

    viewport.height = 400;
    viewport.dispatchEvent(new Event("resize"));
    expect(root().getPropertyValue("--vv-height")).toBe("");
  });

  it("con dos hojas abiertas, siguen hasta que se cierra la última", () => {
    const first = renderHook(() => useVisualViewport(true));
    const second = renderHook(() => useVisualViewport(true));
    first.unmount();
    expect(root().getPropertyValue("--vv-height")).toBe("844px");
    second.unmount();
    expect(root().getPropertyValue("--vv-height")).toBe("");
  });

  it("apagado no escribe nada, y al encenderse empieza", () => {
    const { rerender, unmount } = renderHook(({ on }) => useVisualViewport(on), { initialProps: { on: false } });
    expect(root().getPropertyValue("--vv-height")).toBe("");
    rerender({ on: true });
    expect(root().getPropertyValue("--vv-height")).toBe("844px");
    rerender({ on: false });
    expect(root().getPropertyValue("--vv-height")).toBe("");
    unmount();
  });

  it("sin visualViewport no escribe nada ni falla", () => {
    vi.stubGlobal("visualViewport", undefined);
    const { unmount } = renderHook(() => useVisualViewport(true));
    expect(root().getPropertyValue("--vv-height")).toBe("");
    unmount();
  });
});
