/**
 * <UiCopySync />: cuando /auth/me trae otro ajuste del diseño nuevo que el de
 * la copia del aparato (se cambió desde otro aparato), la corrige sin recargar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import Cookies from "js-cookie";
import { enterUiScopeA } from "@/lib/ui-scope";
import type { UiARoute } from "@/lib/ui-routes";

const meMock = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: meMock.data }) }));

// `table` monta otra tabla de rutas A para cada caso; sin ella, la de verdad
const uiRoutes = vi.hoisted(() => ({ table: undefined as readonly UiARoute[] | undefined }));
vi.mock("@/lib/ui-routes", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ui-routes")>();
  return {
    ...real,
    servedInAByCopy: (pathname: string) => real.servedInAByCopy(pathname, uiRoutes.table ?? real.UI_A_ROUTES),
  };
});

import { UiCopySync } from "@/components/ui-copy-sync";

const R1_WINDOW: readonly UiARoute[] = [{ path: "/dashboard", block: "R1", state: "window", roles: ["club"] }];

beforeEach(() => {
  meMock.data = undefined;
  uiRoutes.table = undefined;
  Cookies.remove("amt_ui");
});

describe("UiCopySync", () => {
  it("la cuenta dice NEW y el aparato no tenía copia → la escribe", () => {
    meMock.data = { id: "u1", name: "Héctor", panelDesign: "NEW" };
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBe("a");
  });

  it("la cuenta dice CURRENT y el aparato tenía la copia → la borra", () => {
    Cookies.set("amt_ui", "a");
    meMock.data = { id: "u1", name: "Héctor", panelDesign: "CURRENT" };
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBeUndefined();
  });

  it("un back sin el campo (la cuenta no participa) → la borra", () => {
    Cookies.set("amt_ui", "a");
    meMock.data = { id: "u1", name: "Héctor" };
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBeUndefined();
  });

  it("mientras no se sabe quién es, no la toca", () => {
    Cookies.set("amt_ui", "a");
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBe("a");
  });

  it("si /auth/me cambia con la pantalla abierta, la sigue sin recargar y no pinta nada", () => {
    meMock.data = { id: "u1", name: "Héctor", panelDesign: "NEW" };
    const { container, rerender } = render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBe("a");

    meMock.data = { id: "u1", name: "Héctor", panelDesign: "CURRENT" };
    rerender(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBeUndefined();
    expect(container).toBeEmptyDOMElement();
  });
});

describe("UiCopySync con la pantalla pintada en A", () => {
  let reload: ReturnType<typeof vi.fn>;
  let leaveA: () => void;

  beforeEach(() => {
    reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/dashboard", reload });
    leaveA = enterUiScopeA();
  });

  afterEach(() => {
    leaveA();
    vi.unstubAllGlobals();
  });

  it("en una ruta en ventana (A solo por la copia) y la cuenta ya no está en NEW → borra la copia y recarga", () => {
    uiRoutes.table = R1_WINDOW;
    Cookies.set("amt_ui", "a");
    meMock.data = { id: "u1", name: "Héctor", panelDesign: "CURRENT" };
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBeUndefined();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("en /dashboard, que ya es A para todos, la cuenta sin NEW → borra la copia, pero no recarga", () => {
    Cookies.set("amt_ui", "a");
    meMock.data = { id: "u1", name: "Héctor", panelDesign: "CURRENT" };
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBeUndefined();
    expect(reload).not.toHaveBeenCalled();
  });

  it("en una ruta en ventana con la cuenta en NEW → no recarga", () => {
    uiRoutes.table = R1_WINDOW;
    meMock.data = { id: "u1", name: "Héctor", panelDesign: "NEW" };
    render(<UiCopySync />);
    expect(reload).not.toHaveBeenCalled();
  });

  it("en una ruta que es A de por sí (el catálogo) → no recarga, aunque la cuenta no participe", () => {
    vi.stubGlobal("location", { ...window.location, pathname: "/catalogo-ui", reload });
    meMock.data = { id: "u1", name: "Héctor", panelDesign: null };
    render(<UiCopySync />);
    expect(reload).not.toHaveBeenCalled();
  });

  it("mientras no se sabe quién es → ni toca la copia ni recarga", () => {
    Cookies.set("amt_ui", "a");
    render(<UiCopySync />);
    expect(Cookies.get("amt_ui")).toBe("a");
    expect(reload).not.toHaveBeenCalled();
  });
});
