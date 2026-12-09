/**
 * La copia en el aparato del ajuste «diseño nuevo» (cookie amt_ui), con la
 * cookie de verdad de jsdom: es lo que lee el middleware.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Cookies from "js-cookie";
import { clearUiCopy, setUiCopy } from "../../../lib/ui-copy";

describe("setUiCopy / clearUiCopy", () => {
  beforeEach(() => Cookies.remove("amt_ui"));
  afterEach(() => vi.restoreAllMocks());

  it("NEW → amt_ui=a, con los atributos del token (7 días, sameSite strict)", () => {
    const set = vi.spyOn(Cookies, "set");
    setUiCopy("NEW");
    expect(Cookies.get("amt_ui")).toBe("a");
    expect(set).toHaveBeenCalledWith("amt_ui", "a", { expires: 7, sameSite: "strict", secure: false });
  });

  it.each([["CURRENT"], [null], [undefined]] as const)("%s → sin copia (la borra si la había)", (design) => {
    Cookies.set("amt_ui", "a");
    setUiCopy(design);
    expect(Cookies.get("amt_ui")).toBeUndefined();
  });

  it("clearUiCopy la borra", () => {
    Cookies.set("amt_ui", "a");
    clearUiCopy();
    expect(Cookies.get("amt_ui")).toBeUndefined();
  });
});
