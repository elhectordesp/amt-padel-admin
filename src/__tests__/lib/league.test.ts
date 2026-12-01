import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/torneos" as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { isLeaguePath, isRuedaPath, kindWord, tournamentsBase, useRouteKind } from "@/lib/league";

describe("league", () => {
  it("las rutas de /ligas son de liga; las de /torneos y el resto, no", () => {
    expect(isLeaguePath("/ligas")).toBe(true);
    expect(isLeaguePath("/ligas/nuevo")).toBe(true);
    expect(isLeaguePath("/ligas/l1/editar")).toBe(true);
    expect(isLeaguePath("/torneos")).toBe(false);
    expect(isLeaguePath("/ligaspublicas")).toBe(false);
    expect(isLeaguePath(null)).toBe(false);
  });

  it("las rutas de /ruedas son de rueda; las de /torneos, /ligas y el resto, no", () => {
    expect(isRuedaPath("/ruedas")).toBe(true);
    expect(isRuedaPath("/ruedas/nueva")).toBe(true);
    expect(isRuedaPath("/ruedas/r1")).toBe(true);
    expect(isRuedaPath("/torneos")).toBe(false);
    expect(isRuedaPath("/ligas/ruedas")).toBe(false);
    expect(isRuedaPath("/ruedasnuevas")).toBe(false);
    expect(isRuedaPath(undefined)).toBe(false);
  });

  it("raíz y palabra del tipo; sin tipo (back anterior), torneo", () => {
    expect(tournamentsBase("LEAGUE")).toBe("/ligas");
    expect(tournamentsBase("TOURNAMENT")).toBe("/torneos");
    expect(tournamentsBase(undefined)).toBe("/torneos");
    expect(kindWord("LEAGUE")).toBe("liga");
    expect(kindWord(undefined)).toBe("torneo");
  });

  it("una rueda cuelga de /ruedas y se llama «rueda»", () => {
    expect(tournamentsBase("RUEDA")).toBe("/ruedas");
    expect(kindWord("RUEDA")).toBe("rueda");
  });

  it("la ruta decide el tipo de las pantallas compartidas: /ruedas es una rueda, /ligas una liga, el resto un torneo", () => {
    const kindAt = (pathname: string | null) => {
      nav.pathname = pathname;
      return renderHook(() => useRouteKind()).result.current;
    };
    expect(kindAt("/ruedas")).toBe("RUEDA");
    expect(kindAt("/ruedas/nueva")).toBe("RUEDA");
    expect(kindAt("/ligas")).toBe("LEAGUE");
    expect(kindAt("/ligas/nuevo")).toBe("LEAGUE");
    expect(kindAt("/torneos")).toBe("TOURNAMENT");
    expect(kindAt(null)).toBe("TOURNAMENT");
  });
});
