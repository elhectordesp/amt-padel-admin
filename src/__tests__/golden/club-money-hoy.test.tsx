/**
 * Dorados del dinero común de R2b, columna «hoy» (E2): las filas de
 * `club-money-rows.ts` fijaron lo que mandaban las pantallas del tema actual
 * antes de reescribirlas. Ya no queda ninguna de esas pantallas: la Caja, el
 * cierre, «Vender» y la lista de ventas (E3 y E7) y la ficha del cliente con sus
 * deudas y bonos (E8) son de A, y sus filas se hacen en `caja.test.tsx`,
 * `venta.test.tsx` y `ficha-cliente.test.tsx` comparando con la columna `hoy`.
 * Aquí quedan las comprobaciones de los datos de las filas.
 */
import { describe, it, expect } from "vitest";
import { ROWS } from "./club-money-rows";

describe("Dorados del dinero común: las filas que hoy no existen", () => {
  it("son solo el «Deshacer» y lo que hoy no ofrece el botón, y cada una dice en `a` lo que tiene que pasar", () => {
    const missing = ROWS.filter((row) => row.hoy === null);
    expect(missing.map((row) => `${row.group} · ${row.name}`)).toEqual([
      "Deudas · deshacer desde el aviso (lote con expected)",
      "Deudas · deshacer desde la ficha (lote de 1)",
      "Deudas · recepción, cobro de ayer: sin «Deshacer el cobro»",
      "Bonos · deshacer desde el aviso",
      "Ventas · «Deshacer» (motivo fijo)",
    ]);
    for (const row of missing) {
      expect(row.a, row.name).toBeDefined();
      expect(row.a?.calls, row.name).toBeDefined();
      expect(row.a?.refresh, row.name).toBeDefined();
      expect(row.a?.toasts, row.name).toBeDefined();
    }
  });

  it("todas las diferencias de A llevan su porqué", () => {
    for (const row of ROWS) if (row.a) expect(row.a.why.length, row.name).toBeGreaterThan(20);
  });

  it("los nombres de las filas no se repiten dentro de un grupo", () => {
    const names = ROWS.map((row) => `${row.group} · ${row.name}`);
    expect(new Set(names).size).toBe(names.length);
  });
});
