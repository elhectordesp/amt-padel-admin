"use client";

import { useRef, useState } from "react";

/** La celda que ocupa una posición: la fila donde empieza y cuántas ocupa (una reserva de 90 min, 3). */
export interface GridSpan {
  row: number;
  span: number;
}

export interface GridPosition {
  row: number;
  col: number;
}

export interface GridNavigationOptions {
  rows: number;
  cols: number;
  /**
   * Qué celda cubre (row, col). Una reserva vive en la fila donde empieza; las
   * que tapa devuelven esa misma celda y no son enfocables.
   */
  cellAt: (row: number, col: number) => GridSpan;
  /** Filas que saltan Re Pág y Av Pág: 4 medias horas, dos horas (spec §4.22). */
  pageRows?: number;
  /** Dónde está la parada del tabulador al principio (p. ej. la franja de ahora). */
  initial?: GridPosition;
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/**
 * El teclado de la rejilla del calendario (spec §4.22, I3 §3): una sola parada
 * del tabulador (*roving tabindex*) en lugar de una por hueco.
 * - ← y →: otra pista a la misma hora. Se recuerda la hora: si al pasar se cae
 *   en una reserva que empezó antes, el siguiente paso sigue a esa hora.
 * - ↑ y ↓: media hora arriba o abajo; desde una reserva, ↓ va a la media hora
 *   siguiente a su final.
 * - Inicio y Fin: primera y última media hora. Re Pág y Av Pág: dos horas.
 * - Intro o Espacio son del botón de la celda (`BookingBlock` abre la reserva,
 *   `FreeSlot` crea): el hook no los toca, para que no se active dos veces.
 *
 * `cellProps(row, col)` va en el botón de cada celda que empieza en (row, col);
 * las que tapa una reserva no se pintan.
 */
export function useGridNavigation({ rows, cols, cellAt, pageRows = 4, initial }: GridNavigationOptions) {
  const start = initial ?? { row: 0, col: 0 };
  // La posición recordada: en estado para pintar la parada, y en un ref para
  // los manejadores, que la necesitan ya (el foco llega antes de volver a pintar)
  const [active, setActiveState] = useState<GridPosition>(start);
  const activeRef = useRef<GridPosition>(start);
  const elements = useRef(new Map<string, HTMLElement>());

  const setActive = (p: GridPosition) => {
    activeRef.current = p;
    setActiveState(p);
  };

  /** La posición dentro de la rejilla, aunque haya encogido (otra franja, menos pistas). */
  const inside = (p: GridPosition): GridPosition => ({
    row: clamp(p.row, 0, Math.max(rows - 1, 0)),
    col: clamp(p.col, 0, Math.max(cols - 1, 0)),
  });

  /** La hora recordada si cae en la celda (anchorRow, cellCol); si no, donde empieza. */
  const rememberedRow = (anchorRow: number, cellCol: number, span: number) => {
    const { row, col } = inside(activeRef.current);
    return col === cellCol && row >= anchorRow && row < anchorRow + span ? row : anchorRow;
  };

  const shown = inside(active);
  const activeAnchor = rows > 0 && cols > 0 ? cellAt(shown.row, shown.col).row : -1;

  const cellProps = (anchorRow: number, cellCol: number) => {
    const key = `${anchorRow}:${cellCol}`;
    return {
      tabIndex: anchorRow === activeAnchor && cellCol === shown.col ? 0 : -1,
      ref: (el: HTMLElement | null) => {
        if (el) elements.current.set(key, el);
        else elements.current.delete(key);
      },
      onFocus: () => {
        const { span } = cellAt(anchorRow, cellCol);
        setActive({ row: rememberedRow(anchorRow, cellCol, span), col: cellCol });
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        const { span } = cellAt(anchorRow, cellCol);
        const here = rememberedRow(anchorRow, cellCol, span);
        let next: GridPosition | null = null;
        switch (e.key) {
          case "ArrowLeft":
            if (cellCol > 0) next = { row: here, col: cellCol - 1 };
            break;
          case "ArrowRight":
            if (cellCol < cols - 1) next = { row: here, col: cellCol + 1 };
            break;
          case "ArrowUp":
            if (anchorRow > 0) next = { row: anchorRow - 1, col: cellCol };
            break;
          case "ArrowDown":
            if (anchorRow + span < rows) next = { row: anchorRow + span, col: cellCol };
            break;
          case "Home":
            next = { row: 0, col: cellCol };
            break;
          case "End":
            next = { row: rows - 1, col: cellCol };
            break;
          case "PageUp":
            next = { row: clamp(here - pageRows, 0, rows - 1), col: cellCol };
            break;
          case "PageDown":
            next = { row: clamp(here + pageRows, 0, rows - 1), col: cellCol };
            break;
          default:
            return;
        }
        // Las teclas de la rejilla no desplazan la página (ni la caja)
        e.preventDefault();
        if (!next) return;
        setActive(next);
        elements.current.get(`${cellAt(next.row, next.col).row}:${next.col}`)?.focus();
      },
    };
  };

  return { active: shown, cellProps };
}
