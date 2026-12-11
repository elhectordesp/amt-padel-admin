/**
 * useAppPathname: con la reescritura a la versión A, el servidor ve
 * /ui-a/dashboard y el navegador /dashboard. El gancho da lo mismo en los dos
 * lados, y así la hidratación no falla (spec R1 §2.9, «El pathname en A»).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { usePathname } from "next/navigation";

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { useAppPathname } from "@/lib/use-app-pathname";

beforeEach(() => {
  nav.pathname = "/dashboard";
});

describe("useAppPathname", () => {
  it.each([
    ["/ui-a/dashboard", "/dashboard"],
    ["/dashboard", "/dashboard"],
    ["/ui-a/mi-club/reservas", "/mi-club/reservas"],
    ["/caja", "/caja"],
  ])("%s → %s", (pathname, expected) => {
    nav.pathname = pathname;
    const { result } = renderHook(() => useAppPathname());
    expect(result.current).toBe(expected);
  });
});

/** Pinta en el servidor con la ruta de destino e hidrata con la URL visible. */
async function hydrationErrors(Component: () => React.ReactNode): Promise<unknown[]> {
  nav.pathname = "/ui-a/dashboard";
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(<Component />);
  nav.pathname = "/dashboard";
  const errors: unknown[] = [];
  await act(async () => {
    hydrateRoot(container, <Component />, { onRecoverableError: (error) => errors.push(error) });
  });
  container.remove();
  return errors;
}

describe("hidratación con la reescritura", () => {
  it("con useAppPathname, lo que pintó el servidor coincide con el navegador: sin errores", async () => {
    function Where() {
      return <p>{useAppPathname()}</p>;
    }
    expect(await hydrationErrors(Where)).toEqual([]);
  });

  // La prueba de que el test de arriba mira algo: con usePathname a secas, falla
  it("con usePathname a secas, la hidratación falla (el error que evita el gancho)", async () => {
    function WhereRaw() {
      return <p>{usePathname()}</p>;
    }
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await hydrationErrors(WhereRaw)).length).toBeGreaterThan(0);
    consoleError.mockRestore();
  });
});
