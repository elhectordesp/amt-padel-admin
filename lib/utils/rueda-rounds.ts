/**
 * Lo de las rondas de una rueda que no es de pantalla: el marcador (las mismas
 * reglas que el back, B3.3 del contrato), cuándo se puede editar una ronda
 * (B2.6), la ronda en borrador con la que se empieza o se edita (poner a cada
 * pareja en su pista y retocarla) y lo que el back hace solo al guardar un
 * resultado. El back vuelve a validar todo: aquí se evita ir y volver con lo
 * que ya se sabe que no vale.
 */

import type {
  RuedaMatch,
  RuedaPair,
  RuedaRound,
  RuedaRoundMatchInput,
  RuedaRules,
  RuedaView,
} from "@/types";

/** Clave de las mutaciones que escriben en una rueda: mientras haya una en curso, ninguna otra sale. */
export const ruedaWriteKey = (tournamentId: string) => ["rueda-write", tournamentId] as const;

// ── Parejas ──────────────────────────────────────────────────────────────────

/** El nombre de una pareja: sus jugadores, «Ana López / Bea Ruiz». */
export function ruedaPairName(pair: Pick<RuedaPair, "players">): string {
  return pair.players.map((p) => p.name).join(" / ");
}

/** Cómo se llama cada inscripción de la rueda; una desconocida, por su id. */
export function ruedaPairNamer(view: Pick<RuedaView, "pairs">): (registrationId: string) => string {
  const byId = new Map(view.pairs.map((p) => [p.registrationId, ruedaPairName(p)]));
  return (registrationId) => byId.get(registrationId) ?? registrationId;
}

/** Las parejas que pueden jugar: confirmadas y con compañero (las que el back admite en una ronda). */
export function playingPairIds(view: Pick<RuedaView, "pairs">): string[] {
  return view.pairs.filter((p) => p.status === "CONFIRMED" && !p.solo).map((p) => p.registrationId);
}

/** Las pistas que se usan, en su orden: las activas (el back no pone partidos en una dada de baja). */
export function activeCourtIds(view: Pick<RuedaView, "courts">): string[] {
  return view.courts.filter((c) => c.active).map((c) => c.courtId);
}

/** Las pistas que se usan al empezar: `min(pistas, parejas / 2)` (B2.5), las primeras del orden. */
export function courtsUsedAtStart(courts: number, pairs: number): number {
  return Math.min(courts, Math.floor(pairs / 2));
}

/**
 * El aviso de las pistas que no se usarán al empezar: con las parejas que hay
 * solo se usan `min(pistas, parejas / 2)` (las primeras del orden) y las demás
 * se quedan bloqueadas en el calendario toda la rueda, sin que se juegue en
 * ellas (las inscripciones ya no cambian al empezar). Null si se usan todas.
 */
export function unusedCourtsNotice(view: Pick<RuedaView, "courts" | "pairs">): string | null {
  const active = view.courts.filter((c) => c.active);
  const pairs = playingPairIds(view).length;
  const used = courtsUsedAtStart(active.length, pairs);
  const unused = active.slice(used);
  if (unused.length === 0) return null;
  const names = unused.map((c) => c.name).join(", ");
  const only = unused.length === 1;
  return `Con ${pairs} parejas solo se ${used === 1 ? "usa 1 pista" : `usan ${used} pistas`}: `
    + `${names} ${only ? "queda bloqueada" : "quedan bloqueadas"} en el calendario toda la rueda sin jugarse en ${only ? "ella" : "ellas"}. `
    + `Si no ${only ? "la quieres, quítala" : "las quieres, quítalas"} en «Pistas» antes de empezar.`;
}

// ── Marcador (B3.3) ──────────────────────────────────────────────────────────

/** Juegos máximos de un partido por tiempo: el punto de oro cuenta como un juego más. */
const MAX_TIMED_SCORE = 99;

type ScoreRules = Pick<RuedaRules, "scoring" | "scoringTarget" | "allowDraw">;

/** La unidad del marcador: «puntos» a N puntos y «juegos» en los otros dos. */
export function ruedaScoreUnit(rules: Pick<RuedaRules, "scoring">): "puntos" | "juegos" {
  return rules.scoring === "POINTS_TO" ? "puntos" : "juegos";
}

/** Cómo tiene que ser un marcador, con las mismas palabras que el back. */
export function ruedaScoreExpected(rules: ScoreRules): string {
  if (rules.scoring === "TIMED_GAMES") {
    return `juegos enteros de 0 a ${MAX_TIMED_SCORE}, ${
      rules.allowDraw ? "con empate admitido" : "sin empate (el punto de oro cuenta como un juego más)"
    }`;
  }
  const unit = ruedaScoreUnit(rules);
  return `una pareja con ${rules.scoringTarget} ${unit} y la otra con menos de ${rules.scoringTarget}`;
}

/** Lo que se teclea en una casilla: vacío (null), un entero de 0 en adelante o algo que no lo es (NaN). */
export function parseScoreInput(raw: string): number | null {
  const text = raw.trim();
  if (text === "") return null;
  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
}

export type ScoreCheck =
  | { ok: true; score1: number; score2: number; winner: 1 | 2 | null }
  | { ok: false; message: string };

/**
 * Comprueba el marcador tecleado con las reglas de la rueda (B3.3): juegos por
 * tiempo, enteros de 0 a 99 y el empate solo si se admite; a N puntos o juegos,
 * una pareja con N y la otra con menos. Lo que no vale dice cómo tiene que ser.
 */
export function validateRuedaScore(rules: ScoreRules, raw1: string, raw2: string): ScoreCheck {
  const score1 = parseScoreInput(raw1);
  const score2 = parseScoreInput(raw2);
  if (score1 === null || score2 === null) {
    return { ok: false, message: "Apunta el marcador de las dos parejas" };
  }
  const timed = rules.scoring === "TIMED_GAMES";
  if (!timed && (rules.scoringTarget === null || rules.scoringTarget < 1)) {
    return { ok: false, message: "La rueda no tiene objetivo de marcador: revisa sus ajustes" };
  }
  const invalid: ScoreCheck = {
    ok: false,
    message: `Marcador no válido (${raw1.trim()}-${raw2.trim()}): se espera ${ruedaScoreExpected(rules)}`,
  };
  if (Number.isNaN(score1) || Number.isNaN(score2)) return invalid;
  if (timed) {
    if (score1 > MAX_TIMED_SCORE || score2 > MAX_TIMED_SCORE) return invalid;
    if (score1 === score2 && !rules.allowDraw) return invalid;
  } else {
    const target = rules.scoringTarget as number;
    if (Math.max(score1, score2) !== target || Math.min(score1, score2) >= target) return invalid;
  }
  return { ok: true, score1, score2, winner: score1 === score2 ? null : score1 > score2 ? 1 : 2 };
}

// ── Rondas ───────────────────────────────────────────────────────────────────

/** Un partido con resultado: sus dos marcadores apuntados. */
export const matchHasResult = (m: Pick<RuedaMatch, "score1" | "score2">): boolean =>
  m.score1 !== null && m.score2 !== null;

export const roundHasResults = (r: RuedaRound): boolean => r.matches.some(matchHasResult);

/** La ronda con todos sus partidos jugados. */
export const roundIsComplete = (r: RuedaRound): boolean => r.matches.length > 0 && r.matches.every(matchHasResult);

/** La ronda que toca jugar: la primera sin completar, con la rueda en juego. */
export function currentRound(view: RuedaView): number | null {
  if (view.phase !== "RUEDA") return null;
  return view.rounds.find((r) => !roundIsComplete(r))?.round ?? null;
}

/**
 * Las rondas que salen abiertas al pintar la ficha: las sin completar cuya hora
 * ya ha llegado y, si no hay ninguna, la primera sin completar. Las completas
 * salen recogidas. La americana automática monta todas sus rondas al empezar:
 * abrir todas las incompletas enterraría la que toca. `now`, en milisegundos.
 */
export function roundsOpenOnLoad(rounds: readonly RuedaRound[], now: number): Set<number> {
  const incomplete = rounds.filter((r) => !roundIsComplete(r));
  const started = incomplete.filter((r) => Date.parse(r.startsAt) <= now);
  return new Set((started.length > 0 ? started : incomplete.slice(0, 1)).map((r) => r.round));
}

const lastRoundNumber = (view: Pick<RuedaView, "rounds">): number =>
  view.rounds.reduce((max, r) => Math.max(max, r.round), 0);

/**
 * Si se puede editar la ronda (B2.6): con la rueda en juego y sin resultados en
 * ella. Con las rondas automáticas, solo una ya montada y, en el pozo, solo la
 * última (las siguientes dependen de ella).
 */
export function canEditRound(view: RuedaView, round: RuedaRound): boolean {
  if (view.phase !== "RUEDA" || roundHasResults(round)) return false;
  if (view.config.roundsMode === "MANUAL") return true;
  return view.config.format !== "POZO" || round.round === lastRoundNumber(view);
}

/** La ronda siguiente que se puede montar a mano: solo con las rondas a mano y si cabe en el horario. */
export function nextManualRound(view: RuedaView): number | null {
  if (view.phase !== "RUEDA" || view.config.roundsMode !== "MANUAL") return null;
  const next = lastRoundNumber(view) + 1;
  return next <= view.maxRounds ? next : null;
}

/**
 * Si corregir o borrar un resultado de esa ronda hace que el back vuelva a
 * montar la siguiente: en el pozo automático la ronda siguiente depende de lo
 * que pasó en esta (si ya tiene resultados, el back lo rechaza).
 */
export function rebuildsNextRound(view: RuedaView, round: number): boolean {
  return view.config.format === "POZO"
    && view.config.roundsMode === "AUTO"
    && view.rounds.some((r) => r.round > round);
}

/** Los partidos de la rueda que aún no tienen resultado: los que terminar cancela. */
export function matchesWithoutResult(view: Pick<RuedaView, "rounds">): number {
  return view.rounds.reduce((n, r) => n + r.matches.filter((m) => !matchHasResult(m)).length, 0);
}

/**
 * Lo que dice el diálogo de terminar la rueda: qué pasa con los `unplayed`
 * partidos sin resultado (concuerda en singular y plural), que se puede reabrir
 * y que las pistas que queden sin jugar se liberan: pueden reservarse y, si
 * alguien lo hace, habrá que liberarlas antes de reabrir.
 */
export function finishRuedaMessage(unplayed: number): string {
  const matches = unplayed === 1
    ? "Hay 1 partido sin resultado: al terminar se cancela y deja de ocupar su pista."
    : unplayed > 1
      ? `Hay ${unplayed} partidos sin resultado: al terminar se cancelan y dejan de ocupar sus pistas.`
      : "Todos los partidos tienen resultado.";
  return `${matches} Podrás reabrir la rueda para corregirla, pero al terminar se liberan las pistas que queden sin jugar `
    + "y se pueden reservar: si alguien las reserva, habrá que liberarlas antes de reabrir.";
}

/**
 * Lo que el back hizo solo al guardar un resultado, para decírselo al
 * trabajador: terminó la rueda (se completó la última ronda) o montó la ronda
 * siguiente del pozo. Null si no cambió nada de eso.
 */
export function ruedaAutomaticEvent(prev: Pick<RuedaView, "phase" | "rounds">, next: Pick<RuedaView, "phase" | "rounds">): string | null {
  if (prev.phase === "RUEDA" && next.phase === "FINISHED") return "Rueda terminada: se ha completado la última ronda";
  if (next.rounds.length > prev.rounds.length) return `Ronda ${lastRoundNumber(next)} montada`;
  return null;
}

// ── La ronda en borrador ─────────────────────────────────────────────────────

/** Una pista de la ronda en borrador: sus dos parejas, por inscripción ("" si aún no hay). */
export interface DraftCourt {
  courtId: string;
  team1:   string;
  team2:   string;
}

/** La ronda que se está montando: una entrada por pista, en el orden de las pistas. */
export type RoundDraft = DraftCourt[];

/** Dónde está una pareja en el borrador: su pista (por posición) y su lado. */
export interface DraftSlot {
  court: number;
  side:  0 | 1;
}

const sideKey = (side: 0 | 1): "team1" | "team2" => (side === 0 ? "team1" : "team2");

/** Una ronda sin nadie puesto. */
export function emptyDraft(courtIds: readonly string[]): RoundDraft {
  return courtIds.map((courtId) => ({ courtId, team1: "", team2: "" }));
}

/**
 * Las pistas y parejas de una ronda ya montada, para editarla. Un partido en
 * una pista que ya no se usa no entra: sus parejas quedan sin poner y hay que
 * colocarlas.
 */
export function draftFromRound(courtIds: readonly string[], round: Pick<RuedaRound, "matches">): RoundDraft {
  return courtIds.map((courtId) => {
    const match = round.matches.find((m) => m.courtId === courtId);
    return { courtId, team1: match?.team1 ?? "", team2: match?.team2 ?? "" };
  });
}

/** Baraja una copia (Fisher-Yates); `random` da un número de 0 a 1 (sin incluir el 1). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * La ronda 1 del pozo al azar: las parejas barajadas, de dos en dos, en las
 * primeras pistas (`min(pistas, parejas / 2)`, B2.5); las demás esperan en la
 * cola.
 */
export function proposeFirstRound(
  courtIds: readonly string[],
  pairIds: readonly string[],
  random: () => number = Math.random,
): RoundDraft {
  const order = shuffled(pairIds, random);
  const used = courtsUsedAtStart(courtIds.length, pairIds.length);
  return courtIds.map((courtId, i) => ({
    courtId,
    team1: i < used ? order[2 * i] : "",
    team2: i < used ? order[2 * i + 1] : "",
  }));
}

/** Dónde está esa pareja en el borrador; null si no está puesta. */
export function findInDraft(draft: RoundDraft, id: string): DraftSlot | null {
  if (!id) return null;
  for (let court = 0; court < draft.length; court++) {
    for (const side of [0, 1] as const) {
      if (draft[court][sideKey(side)] === id) return { court, side };
    }
  }
  return null;
}

/**
 * Pone a `id` en un sitio del borrador ("" lo deja vacío). Si `id` ya estaba
 * puesta en otro sitio, las dos cambian de lugar; si estaba sin poner, la que
 * estaba en el sitio pasa a descansar. Así no se repite ninguna ni se pierde.
 */
export function placeInDraft(draft: RoundDraft, slot: DraftSlot, id: string): RoundDraft {
  const key = sideKey(slot.side);
  const current = draft[slot.court][key];
  if (current === id) return draft;
  const out = draft.map((c) => ({ ...c }));
  const from = findInDraft(draft, id);
  if (from) out[from.court][sideKey(from.side)] = current;
  out[slot.court][key] = id;
  return out;
}

/** Las parejas que no están en el borrador, en el orden de `pairIds`: descansan (o esperan en la cola). */
export function restingFromDraft(draft: RoundDraft, pairIds: readonly string[]): string[] {
  const placed = new Set(draft.flatMap((c) => [c.team1, c.team2]));
  return pairIds.filter((id) => !placed.has(id));
}

/** Los partidos que el back espera: las pistas con sus dos parejas (las vacías no juegan). */
export function draftMatches(draft: RoundDraft): RuedaRoundMatchInput[] {
  return draft
    .filter((c) => c.team1 && c.team2)
    .map((c) => ({ courtId: c.courtId, registrationIds: [c.team1, c.team2] }));
}

/**
 * Por qué no se puede guardar la ronda; null si se puede. Lo mismo que rechaza
 * el back (`RUEDA_ROUND_INVALID`): una pista con una sola pareja, una pareja
 * que ya no juega (anulada) o ningún partido.
 */
export function draftProblem(
  draft: RoundDraft,
  { valid, courtName, pairName }: {
    valid:     ReadonlySet<string>;
    courtName: (courtId: string) => string;
    pairName:  (registrationId: string) => string;
  },
): string | null {
  for (const court of draft) {
    if (!!court.team1 !== !!court.team2) return `La pista «${courtName(court.courtId)}» tiene una sola pareja: pon la otra o quítala`;
    for (const id of [court.team1, court.team2]) {
      if (id && !valid.has(id)) return `${pairName(id)} ya no juega: quítala de la ronda`;
    }
  }
  return draftMatches(draft).length === 0 ? "Pon al menos un partido" : null;
}
