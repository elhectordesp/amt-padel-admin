/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Las inscripciones de una rueda repartidas como las lleva la ficha, y la
 * propuesta de parejas al azar: todos aparecen una vez, la mixta junta a un
 * jugador con una jugadora y retocar cambia a dos de sitio sin perder a nadie.
 */
import { describe, it, expect } from "vitest";
import {
  findInProposal,
  joinedMessage,
  pairedRegistrations,
  pendingJoined,
  proposeRandomPairs,
  soloRegistrations,
  swapInProposal,
  waitlistRegistrations,
  type PairingProposal,
} from "../../../lib/utils/rueda-pairing";

const reg = (id: string, over: Record<string, unknown> = {}): any => ({
  id, status: "CONFIRMED", partnerId: null, createdAt: "2026-12-01T10:00:00Z", waitlistedAt: null, ...over,
});

/** Un generador que repite una secuencia: la propuesta, determinista. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

const everyone = (p: PairingProposal) => [...p.pairs.flat(), ...p.left].sort();

describe("reparto de las inscripciones de la rueda", () => {
  const regs = [
    reg("par", { partnerId: "u2" }),
    reg("solo", { status: "PENDING" }),
    reg("espera-2", { status: "WAITLIST", createdAt: "2026-12-01T12:00:00Z" }),
    reg("espera-1", { status: "WAITLIST", createdAt: "2026-12-01T11:00:00Z" }),
    reg("anulada", { status: "CANCELLED" }),
    reg("solo-anulado", { status: "CANCELLED", partnerId: null }),
  ];

  it("las parejas y los sueltos son las inscripciones vivas, con y sin compañero", () => {
    expect(pairedRegistrations(regs).map((r) => r.id)).toEqual(["par"]);
    expect(soloRegistrations(regs).map((r) => r.id)).toEqual(["solo"]);
  });

  it("la lista de espera va aparte, en el orden en que sube", () => {
    expect(waitlistRegistrations(regs).map((r) => r.id)).toEqual(["espera-1", "espera-2"]);
  });

  it("una suelta en espera no se puede juntar (el back la rechaza): no está entre los sueltos", () => {
    expect(soloRegistrations([reg("e", { status: "WAITLIST" })])).toEqual([]);
  });
});

describe("juntar: qué parejas quedan pendientes", () => {
  const pair = (registrationId: string, status: string, solo = false): any => ({ registrationId, status, solo, players: [] });

  it("cuenta las parejas juntadas que la vista devuelve pendientes, venga la inscripción que sea de las dos", () => {
    const view = { pairs: [pair("a", "CONFIRMED"), pair("d", "PENDING"), pair("z", "PENDING")] };
    // a-b queda confirmada; c-d sobrevive la d, pendiente; z no se ha juntado ahora
    expect(pendingJoined(view, [["a", "b"], ["c", "d"]])).toBe(1);
    expect(pendingJoined(view, [["a", "b"]])).toBe(0);
  });

  it("un suelto pendiente que no se ha juntado no cuenta", () => {
    expect(pendingJoined({ pairs: [pair("a", "PENDING", true)] }, [["a", "b"]])).toBe(0);
  });

  it("el aviso: a secas si todas quedan confirmadas; si no, dice cuántas quedan pendientes y por qué", () => {
    expect(joinedMessage(1, 0)).toBe("Pareja formada");
    expect(joinedMessage(3, 0)).toBe("3 parejas formadas");
    expect(joinedMessage(1, 1)).toMatch(/^Pareja formada, pero queda pendiente\. Una pareja se confirma sola solo si los dos estaban confirmados/);
    expect(joinedMessage(2, 2)).toMatch(/^2 parejas formadas, pero quedan pendientes\./);
    expect(joinedMessage(3, 1)).toMatch(/^3 parejas formadas; 1 queda pendiente\./);
    expect(joinedMessage(3, 2)).toMatch(/^3 parejas formadas; 2 quedan pendientes\./);
  });
});

describe("proposeRandomPairs", () => {
  const ids = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id }));

  it("junta a todos de dos en dos y nadie se repite", () => {
    const p = proposeRandomPairs(ids, { random: sequence(0.1, 0.7, 0.4, 0.9, 0.2) });
    expect(p.pairs).toHaveLength(3);
    expect(p.left).toEqual([]);
    expect(everyone(p)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("con un número impar, uno se queda sin pareja", () => {
    const p = proposeRandomPairs(ids.slice(0, 5), { random: sequence(0.3, 0.6, 0.1) });
    expect(p.pairs).toHaveLength(2);
    expect(p.left).toHaveLength(1);
    expect(everyone(p)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("es al azar: otro generador, otro reparto", () => {
    const one = proposeRandomPairs(ids, { random: () => 0 });
    const other = proposeRandomPairs(ids, { random: () => 0.999 });
    expect(one.pairs).not.toEqual(other.pairs);
  });

  it("con uno solo, no hay pareja", () => {
    expect(proposeRandomPairs([{ id: "a" }])).toEqual({ pairs: [], left: ["a"] });
    expect(proposeRandomPairs([])).toEqual({ pairs: [], left: [] });
  });

  describe("mixta", () => {
    const players = [
      { id: "m1", gender: "M" as const }, { id: "m2", gender: "M" as const }, { id: "m3", gender: "M" as const },
      { id: "f1", gender: "F" as const }, { id: "f2", gender: "F" as const },
      { id: "x", gender: null },
    ];

    it("cada pareja es un jugador y una jugadora; sobran los del género que sobra y quien no tiene el suyo", () => {
      const p = proposeRandomPairs(players, { mixed: true, random: sequence(0.2, 0.8, 0.5) });
      expect(p.pairs).toHaveLength(2);
      for (const [a, b] of p.pairs) {
        expect(a.startsWith("m")).toBe(true);
        expect(b.startsWith("f")).toBe(true);
      }
      expect(p.left).toHaveLength(2);
      expect(p.left).toContain("x");
      expect(everyone(p)).toEqual(players.map((x) => x.id).sort());
    });
  });
});

describe("swapInProposal: retocar la propuesta", () => {
  const proposal: PairingProposal = { pairs: [["a", "b"], ["c", "d"]], left: ["e"] };

  it("pone a alguien en un sitio y al que estaba, donde estaba él (entre dos parejas)", () => {
    const next = swapInProposal(proposal, { kind: "pair", pair: 0, side: 1 }, "c");
    expect(next).toEqual({ pairs: [["a", "c"], ["b", "d"]], left: ["e"] });
  });

  it("también con quien se queda sin pareja", () => {
    const next = swapInProposal(proposal, { kind: "pair", pair: 1, side: 0 }, "e");
    expect(next).toEqual({ pairs: [["a", "b"], ["e", "d"]], left: ["c"] });
    expect(swapInProposal(proposal, { kind: "left", index: 0 }, "a")).toEqual({ pairs: [["e", "b"], ["c", "d"]], left: ["a"] });
  });

  it("dentro de la misma pareja, cambian de lado", () => {
    expect(swapInProposal(proposal, { kind: "pair", pair: 0, side: 0 }, "b").pairs[0]).toEqual(["b", "a"]);
  });

  it("no pierde ni repite a nadie y no toca la propuesta de antes", () => {
    const next = swapInProposal(proposal, { kind: "pair", pair: 0, side: 0 }, "d");
    expect(everyone(next)).toEqual(everyone(proposal));
    expect(proposal).toEqual({ pairs: [["a", "b"], ["c", "d"]], left: ["e"] });
  });

  it("elegir al que ya está o a quien no está en la propuesta no cambia nada", () => {
    expect(swapInProposal(proposal, { kind: "pair", pair: 0, side: 0 }, "a")).toBe(proposal);
    expect(swapInProposal(proposal, { kind: "pair", pair: 0, side: 0 }, "zzz")).toBe(proposal);
  });

  it("findInProposal dice dónde está cada uno", () => {
    expect(findInProposal(proposal, "d")).toEqual({ kind: "pair", pair: 1, side: 1 });
    expect(findInProposal(proposal, "e")).toEqual({ kind: "left", index: 0 });
    expect(findInProposal(proposal, "q")).toBeNull();
  });
});
