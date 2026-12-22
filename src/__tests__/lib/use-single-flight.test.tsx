/**
 * `useSingleFlight`: una sola petición a la vez por clave (doble toque = 1
 * petición); al acabar, bien o mal, la clave queda libre.
 */
import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSingleFlight } from "@/lib/use-single-flight";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useSingleFlight", () => {
  it("la misma clave mientras sigue en marcha: una sola petición y la misma promesa", async () => {
    const { result } = renderHook(() => useSingleFlight());
    const d = deferred<string>();
    const request = vi.fn(() => d.promise);

    const a = result.current("k", request);
    const b = result.current("k", request);
    expect(request).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);

    d.resolve("ok");
    expect(await a).toBe("ok");
    expect(await b).toBe("ok");
  });

  it("claves distintas no se pisan: cada una pide lo suyo", async () => {
    const { result } = renderHook(() => useSingleFlight());
    const request = vi.fn(async () => "x");
    await Promise.all([result.current("a", request), result.current("b", request)]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("al acabar bien, la clave queda libre", async () => {
    const { result } = renderHook(() => useSingleFlight());
    const request = vi.fn(async () => "x");
    await result.current("k", request);
    await result.current("k", request);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("al acabar con error, la clave queda libre y el error llega a los dos que la pidieron", async () => {
    const { result } = renderHook(() => useSingleFlight());
    const d = deferred<string>();
    const boom = new Error("boom");
    const request = vi.fn(() => d.promise);

    const a = result.current("k", request);
    const b = result.current("k", request);
    d.reject(boom);
    await expect(a).rejects.toBe(boom);
    await expect(b).rejects.toBe(boom);

    const retry = vi.fn(async () => "otra vez");
    expect(await result.current("k", retry)).toBe("otra vez");
    expect(request).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("un fallo síncrono antes de pedir sale como rechazo y no deja la clave ocupada", async () => {
    const { result } = renderHook(() => useSingleFlight());
    const boom = new Error("antes de pedir");
    await expect(
      result.current("k", () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    const request = vi.fn(async () => "ok");
    expect(await result.current("k", request)).toBe("ok");
  });

  it("la función que devuelve es estable entre renders", () => {
    const { result, rerender } = renderHook(() => useSingleFlight());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
