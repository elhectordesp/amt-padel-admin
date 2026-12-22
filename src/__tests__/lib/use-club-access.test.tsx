/**
 * useClubAccess: lo que puede la sesión en su club y si ya se sabe (`known`).
 * Sin saberlo, `can` sigue diciendo que sí (decide el back); el menú del tema A
 * mira `known` para no enseñar nada por área antes de tiempo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

const state = vi.hoisted(() => ({ role: "club" as string | null, me: undefined as unknown }));
vi.mock("@/lib/use-role", () => ({ useRole: () => ({ role: state.role, clubId: "c1" }) }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: state.me }) }));

import { useClubAccess } from "@/lib/use-club-access";

const COACH = { id: "u1", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Helike", roles: ["COACH"] }] };

beforeEach(() => {
  state.role = "club";
  state.me = undefined;
});

describe("useClubAccess", () => {
  it("equipo de un club sin la cuenta aún (o si /auth/me falla): no se sabe, y `can` deja decidir al back", () => {
    const { result } = renderHook(() => useClubAccess());
    expect(result.current.known).toBe(false);
    expect(result.current.roles).toBeNull();
    expect(result.current.can("cash")).toBe(true);
  });

  it("con la cuenta, sus roles: un entrenador no lee la caja", () => {
    state.me = COACH;
    const { result } = renderHook(() => useClubAccess());
    expect(result.current.known).toBe(true);
    expect(result.current.roles).toEqual(["COACH"]);
    expect(result.current.can("cash")).toBe(false);
    expect(result.current.can("bookings")).toBe(true);
  });

  it("AMT en modo soporte: la cuenta llega sin roles del club y lo puede todo", () => {
    state.me = { id: "u2", activeClubId: null, clubs: [], supportClubId: "c1" };
    const { result } = renderHook(() => useClubAccess());
    expect(result.current.known).toBe(true);
    expect(result.current.can("cash", "write")).toBe(true);
  });

  it("antes de leer el rol de la sesión (el primer pintado de cada componente) no se sabe nada, aunque la cuenta ya esté en la caché", () => {
    state.role = null;
    state.me = COACH;
    const { result } = renderHook(() => useClubAccess());
    expect(result.current.known).toBe(false);
    state.role = "admin";
    expect(renderHook(() => useClubAccess()).result.current.known).toBe(true);
  });

  it("AMT fuera de soporte: se sabe sin esperar a la cuenta", () => {
    state.role = "admin";
    const { result } = renderHook(() => useClubAccess());
    expect(result.current.known).toBe(true);
    expect(result.current.can("accounts", "write")).toBe(true);
  });
});
