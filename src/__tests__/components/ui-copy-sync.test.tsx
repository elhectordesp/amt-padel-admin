/**
 * <UiCopySync />: cuando /auth/me trae otro ajuste del diseño nuevo que el de
 * la copia del aparato (se cambió desde otro aparato), la corrige sin recargar.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import Cookies from "js-cookie";

const meMock = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: meMock.data }) }));

import { UiCopySync } from "@/components/ui-copy-sync";

beforeEach(() => {
  meMock.data = undefined;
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
