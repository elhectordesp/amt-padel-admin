/**
 * El ámbito del tema (lib/ui-scope.ts): «a» mientras hay una pantalla del
 * diseño nuevo montada, para el Toaster y la barra de navegación.
 */
import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { enterUiScopeA, useUiScope } from "@/lib/ui-scope";

describe("useUiScope", () => {
  it("sin pantalla A, el tema actual; al montarse una, «a»; al desmontarse, vuelve", () => {
    const { result } = renderHook(() => useUiScope());
    expect(result.current).toBe("current");

    let leave = () => {};
    act(() => { leave = enterUiScopeA(); });
    expect(result.current).toBe("a");

    act(() => leave());
    expect(result.current).toBe("current");
  });

  it("al navegar, si el armazón nuevo se monta antes de que se desmonte el anterior, sigue en «a»", () => {
    const { result } = renderHook(() => useUiScope());
    let leaveOld = () => {};
    let leaveNew = () => {};
    act(() => { leaveOld = enterUiScopeA(); });
    act(() => { leaveNew = enterUiScopeA(); });
    act(() => leaveOld());
    expect(result.current).toBe("a");
    act(() => leaveNew());
    expect(result.current).toBe("current");
  });

  it("desmarcar dos veces no descuenta de más", () => {
    const { result } = renderHook(() => useUiScope());
    let leaveOne = () => {};
    let leaveOther = () => {};
    act(() => { leaveOne = enterUiScopeA(); });
    act(() => { leaveOther = enterUiScopeA(); });
    act(() => { leaveOne(); leaveOne(); });
    expect(result.current).toBe("a");
    act(() => leaveOther());
    expect(result.current).toBe("current");
  });

  it("el servidor pinta siempre el tema actual (la hidratación no cambia; el armazón lo marca después)", () => {
    function Probe() {
      return <p>{useUiScope()}</p>;
    }
    const leave = enterUiScopeA();
    expect(renderToString(<Probe />)).toBe("<p>current</p>");
    leave();
  });
});
