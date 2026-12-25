import type { ClubStaffRole } from "@/lib/club-permissions";
export type Gender             = "M" | "F";
// El de una CATEGORÍA, no el de una persona: Masculina, Femenina, Mixta,
// General y Junior (lib/category-gender.ts)
export type CategoryGender     = "M" | "F" | "MX" | "G" | "J";
export type SponsorScope       = "CIRCUIT" | "TOURNAMENT" | "REGIONAL";
export type CategoryLevel      = "1a" | "2a" | "3a" | "4a" | "5a" | "6a" | "iniciacion";
// Una liga es un torneo con fase de grupos larga y cuadro final; una rueda
// (americana o pozo), un día de rondas sobre pistas (el `kind` del back)
export type TournamentKind     = "TOURNAMENT" | "LEAGUE" | "RUEDA";
export type TournamentStatus   = "DRAFT" | "OPEN" | "DRAW" | "SCHEDULED" | "ONGOING" | "FINISHED" | "CANCELLED";
export type TournamentTier     = "PLATINUM" | "GOLD" | "SILVER" | "BRONZE";
export type RegistrationStatus = "PENDING" | "CONFIRMED" | "WAITLIST" | "CANCELLED";
export type RankingType        = "spa" | "circuit";
// Quién ve la lista de inscritos de un torneo: todos, solo los inscritos, o
// nadie (salvo lo suyo) hasta el día de inicio
export type ParticipantsVisibility = "PUBLIC" | "REGISTERED_ONLY" | "HIDDEN_UNTIL_START";
// Cómo se juega un partido y qué marcador vale (el enum `ScoringFormat` del
// back; sus textos y reglas, en lib/scoring-format.ts)
export type ScoringFormat = "BEST_OF_3" | "BEST_OF_2_SUPERTB" | "ONE_SET" | "ONE_SET_GOLDEN_GAME" | "PRO_SET_9" | "SHORT_SETS_SUPERTB";
// El de un ranking: el de una persona o, solo en el de circuito, el Mixto
// (lib/ranking-gender.ts)
export type RankingGender      = Gender | "MX";

export interface AdminStats {
  activeTournaments: number;
  /** Ligas en marcha (falta con un back anterior a las ligas). */
  activeLeagues?:    number;
  /** Jugadores distintos con una inscripción viva en torneos de la temporada. */
  registeredPlayers: number;
  /** Partidos por jugar programados para hoy (el día de España). */
  scheduledMatches:  number;
  /** La temporada de `registeredPlayers` (falta con un back anterior). */
  season?:           number;
}

export interface TournamentCategory {
  id:               string;
  gender:           CategoryGender;
  level:            CategoryLevel;
  currentPhase:     string;
  currentPhaseLabel?: string;
  totalSpots:       number;
  // En parejas (una pareja en dos filas espejo cuenta una vez)
  /** Las que ocupan plaza (pendientes y confirmadas): con ellas se llena la categoría. */
  occupiedCount:    number;
  /** Las confirmadas: las que entran en el cuadro. */
  confirmedCount:   number;
  /** Las que esperan plaza. */
  waitlistCount:    number;
  myTeamRegistered: boolean;
  price?:           number;
  minPairs?:        number;
  maxPairs?:        number;
  scoringFormat?:   ScoringFormat;
  roundFormats?:        Record<string, string> | null;
  prizeChampion?:       string;
  prizeRunnerUp?:       string;
  prizeConsolation?:    string;
  hasConsolation?:      boolean;
  format?:              string | null;
  schedulePublishedAt?: string | null;
}

export interface TournamentScheduleDay {
  id:                      string;
  label:                   string;
  // Medianoche UTC del día (dateOnlyKey); null en jornadas antiguas sin fecha
  // y en los días de una liga
  date?:                   string | null;
  // Solo en ligas: día de la semana (1 = lunes … 7 = domingo); el `label` es «Lunes»
  weekday?:                number | null;
  slots:                   string[];
  maxUnavailableHours:     number;
  isFinal?:                boolean;
}

export interface AvailabilityRestrictions {
  maxUnavailableTotalHours: number;
  days: { dayId: string; maxUnavailableHours: number }[];
}

export interface Club {
  id:                   string;
  name:                 string;
  city:                 string;
  province?:            string | null;
  autonomousCommunity?: string | null;
  address?:             string | null;
  phone?:               string | null;
  website?:             string | null;
  instagram?:           string | null;
  // Handle o URL; no vienen con un back anterior
  facebook?:            string | null;
  tiktok?:              string | null;
  logoUrl?:             string | null;
  contactEmail?:        string | null;
  isAmtPartner?:        boolean;
  active?:              boolean;
  // Cuándo lo desactivó AMT (null: no lo está). No viene con un back anterior
  deactivatedAt?:       string | null;
  // Su estado, calculado por el back (no se deduce aquí). No viene con un back anterior
  status?:              "active" | "pending" | "deactivated";
  // Aún con el nombre o la ciudad de relleno del alta rápida (lo calcula el back)
  pendingSetup?:        boolean;
  // false: el único propietario borró su cuenta y el club no tiene a quién se le pueda pedir nada (lo calcula el back)
  hasOwner?:            boolean;
  tournamentCount?:     number;
  lat?:                 number | null;
  lng?:                 number | null;
  // Zona horaria IANA del club: la heredan sus torneos. No viene con un back anterior
  timezone?:            string;
  // Módulo «Cuentas» (cobro por partes, socios del Bizum, precios especiales): lo enciende AMT. No viene con un back anterior
  accountsEnabled?:     boolean;
  // Socios y tesorería (fase 3 de Cuentas): la enciende AMT sobre «Cuentas». No viene con un back anterior
  treasuryEnabled?:     boolean;
}

/** Datos fiscales del club: solo para su gestoría (AMT no emite facturas). */
export interface ClubFiscal {
  legalName:     string | null;
  taxId:         string | null;
  fiscalAddress: string | null;
}

/** Plan del club con AMT (sin las notas internas de AMT). */
export interface ClubAmtPlan {
  bookingPlan:            "FREE" | "SUBSCRIPTION" | "COMMISSION" | "CUSTOM";
  bookingMonthlyFeeCents: number | null;
  /** Fracción de 0 a 1 (0,05 = 5 %) */
  bookingCommissionRate:  number | null;
  /** Último día pagado, «YYYY-MM-DD» */
  feePaidUntil:           string | null;
  overdue:                boolean;
}

/** El plan con las notas internas de AMT: solo lo lee AMT, para su formulario. */
export interface ClubAmtPlanInternal extends ClubAmtPlan {
  bookingBillingNotes: string | null;
}

/** Lo que guarda AMT: los cuatro campos del plan (cuota en céntimos, comisión de 0 a 1). */
export interface UpdateClubAmtPlanPayload {
  bookingPlan:            ClubAmtPlan["bookingPlan"];
  bookingMonthlyFeeCents: number | null;
  bookingCommissionRate:  number | null;
  bookingBillingNotes:    string | null;
}

/** Por qué está ocupada una pista (además de las reservas). */
export type CourtBlockKind = "MAINTENANCE" | "CLASS" | "TOURNAMENT" | "LEAGUE" | "EVENT" | "OTHER";

export interface CourtBlock {
  id:        string;
  courtId:   string;
  kind?:     CourtBlockKind; // no viene con un back anterior: «Otro»
  startDate: string;       // "YYYY-MM-DD"
  endDate:   string;       // "YYYY-MM-DD"
  startTime?: string | null; // "HH:MM"
  endTime?:   string | null;
  reason?:    string | null;
  /** Solo si es la pista de una clase de la escuela: no se borra desde los bloqueos. */
  schoolSessionId?: string | null;
  /** Lo mismo, si es la pista de una clase privada de la escuela. */
  schoolPrivateClassId?: string | null;
  createdAt:  string;
}

/**
 * Lo que un bloqueo manual taparía: va en `details` del 409
 * COURT_BLOCK_HAS_CONFLICTS al crearlo sin `force`.
 */
export interface CourtBlockConflicts {
  bookings: { id: string; shortCode: string; startsAt: string; endsAt: string }[];
  matches:  { id: string; label: string; startsAt: string; endsAt: string; tournamentId: string | null }[];
}

/**
 * Tipo de lo que ocupa una pista: el de un bloqueo o «RUEDA», que no es un bloqueo
 * (no se crea a mano): una rueda ocupa sus pistas de su inicio a su fin mientras no termina.
 */
export type CourtOccupationKind = CourtBlockKind | "RUEDA";

/** Lo que ocupa una pista en un tramo: un bloqueo del club, un partido de torneo o una rueda. */
export interface CourtOccupation {
  kind:         CourtOccupationKind;
  courtId:      string;
  startsAt:     string; // ISO
  endsAt:       string; // ISO
  label:        string; // motivo del bloqueo, o «Torneo · ronda»
  source:       "BLOCK" | "MATCH";
  refId:        string;
  tournamentId?: string; // solo en partidos
}

export interface Court {
  id:        string;
  clubId:    string;
  name:      string;
  isIndoor:  boolean;
  isCentral: boolean;
  order:     number;
  active:    boolean;
  /**
   * Bloqueos de la pista. El listado del club trae solo los que acaban hoy o
   * después (`GET /admin/clubs/:id/courts?from=&to=` pide otro rango): la
   * lista completa de una pista, en `courts.blocks.list`.
   */
  blocks?:   CourtBlock[];
  // Atributos del módulo Reservas (Sprint 1)
  type?:             "SINGLES" | "DOUBLES";
  wallType?:         "GLASS" | "WALL" | null;
  allowOpenMatches?: boolean;
}

export interface TournamentCourt {
  id:          string;
  tournamentId: string;
  courtId:     string;
  court:       Court;
}

export interface Tournament {
  id:          string;
  name:        string;
  startDate:   string;
  endDate:     string;
  club:        Club;
  prize?:       string;
  status:       TournamentStatus;
  /** Falta con un back anterior a las ligas: entonces, un torneo. */
  kind?:        TournamentKind;
  /** Fin de la fase de grupos (solo ligas). */
  groupsEndDate?: string | null;
  tier?:       TournamentTier;   // DB enum — usado por el admin
  spaTier?:    string;            // Clave SPA traducida — usado por la app móvil
  categories:  TournamentCategory[];
  schedule?:                  TournamentScheduleDay[];
  maxUnavailableTotalHours?:  number;
  hasShirts?:                 boolean;
  useSeeding?: boolean;
  // Ninguna inscripción pasa a confirmada sin que paguen sus jugadores (el
  // cobro, a mano). No viene de un back anterior a B4
  requirePaymentToConfirm?: boolean;
  imageUrl?:   string;
  format?:     string;
  scoringSystem?: string;
  registrationDeadline?: string;
  // Zona horaria IANA del torneo: la de sus horas (jornadas, partidos, cierre).
  // No viene con un back anterior: entonces, Europe/Madrid (tournamentTimeZone)
  timezone?:   string;
  courts?:     string[];
  matchDuration?: number;
  elimMatchDuration?: number | null;
  maxMatchesPerPlayerPerDay?: number | null;
  season?:     number;
  // «Sobre el torneo» y normas, texto plano. Estos cinco no vienen de un back anterior a B5-1
  description?: string | null;
  rules?:       string | null;
  participantsVisibility?: ParticipantsVisibility;
  // El jugador y el público ven el club donde verían la pista
  showClubInsteadOfCourt?: boolean;
  // Días tras el último del torneo para quitarlo del listado de la app (null: nunca)
  hideFromAppAfterDays?:   number | null;
  /** Solo en una rueda (`GET /admin/tournaments/:id`): sus reglas y sus pistas en orden. */
  ruedaConfig?: RuedaConfig | null;
}

// ── Ruedas (americana y pozo) ────────────────────────────────────────────────
// Los enums del back (`RuedaFormat`, `RuedaScoring`, `RuedaRanking` y
// `RuedaRoundsMode`); sus textos y reglas, en lib/utils/rueda.ts

export type RuedaFormat      = "AMERICANA" | "POZO";
export type RuedaScoring     = "TIMED_GAMES" | "POINTS_TO" | "GAMES_TO";
export type RuedaRanking     = "SCORE" | "WINS_THEN_SCORE" | "FINAL_COURT";
export type RuedaRoundsMode  = "AUTO" | "MANUAL";

/** Las reglas de una rueda (la `config` de su vista). */
export interface RuedaRules {
  format:        RuedaFormat;
  scoring:       RuedaScoring;
  /** 1-99 con puntos o juegos a N; null con juegos por tiempo. */
  scoringTarget: number | null;
  /** Solo en la americana. */
  allowDraw:     boolean;
  ranking:       RuedaRanking;
  roundsMode:    RuedaRoundsMode;
}

/** Lo que el detalle del torneo trae de una rueda: sus reglas y las pistas del club en orden (1 = la de arriba). */
export interface RuedaConfig extends RuedaRules {
  courtIds: string[];
}

/** Las reglas de una rueda al crearla: lo que no se dice, lo pone el back (juegos por tiempo, por puntuación, rondas automáticas). */
export interface CreateRuedaPayload {
  format:         RuedaFormat;
  scoring?:       RuedaScoring;
  scoringTarget?: number;
  allowDraw?:     boolean;
  ranking?:       RuedaRanking;
  roundsMode?:    RuedaRoundsMode;
  /** Las pistas del club en orden, al menos una. */
  courtIds:       string[];
}

/** La fase de la rueda en su vista: antes de empezar, jugándose o terminada. */
export type RuedaPhase = "REGISTRATION" | "RUEDA" | "FINISHED";

/**
 * Una pareja de la rueda: las vivas (pendientes y confirmadas) y las que ya
 * juegan algún partido (una rueda cancelada tiene partidos de inscripciones
 * canceladas); `solo`, sin compañero todavía. La lista de espera no sale.
 */
export interface RuedaPair {
  registrationId: string;
  status:         RegistrationStatus;
  solo:           boolean;
  players:        { id: string; name: string }[];
}

/** Un partido de una ronda: cada pareja, por su inscripción. */
export interface RuedaMatch {
  id:            string;
  courtId:       string;
  /** Posición de la pista en el orden de la rueda (1 = la de arriba). */
  courtPosition: number;
  team1:         string;
  team2:         string;
  score1:        number | null;
  score2:        number | null;
  winner:        1 | 2 | null;
  status:        string;
}

export interface RuedaRound {
  round:    number;
  startsAt: string;
  matches:  RuedaMatch[];
  /** Las parejas que descansan en la ronda. */
  resting:  string[];
}

export interface RuedaStanding {
  /** Null si ninguna pareja ha terminado un partido; las empatadas comparten puesto (1-2-2-4). */
  position:      number | null;
  registrationId: string;
  played:        number;
  wins:          number;
  draws:         number;
  losses:        number;
  scoreFor:      number;
  scoreAgainst:  number;
  diff:          number;
  /** La pista en que acaba (pozo); null si descansa o espera. */
  finalCourt:    number | null;
}

/** Lo que impide empezar la rueda (`RUEDA_SOLOS_PENDING`, `RUEDA_PENDING_REGISTRATIONS`, `RUEDA_NOT_ENOUGH_PAIRS` o `RUEDA_NO_COURTS`). */
export interface RuedaStartBlocker {
  code:             string;
  message:          string;
  registrationIds?: string[];
}

/** Un partido de una ronda puesta a mano (o la ronda 1 al empezar): la pista y sus dos parejas, por inscripción. */
export interface RuedaRoundMatchInput {
  courtId:         string;
  registrationIds: [string, string];
}

/** La vista de la rueda (`GET /admin/tournaments/:id/rueda`): con ella se repinta la ficha entera. */
export interface RuedaView {
  config:       RuedaRules;
  phase:        RuedaPhase;
  roundMinutes: number;
  maxRounds:    number;
  /** En orden. `active: false`: una pista que el club dio de baja (no se usa al empezar). */
  courts:       { courtId: string; name: string; position: number; active: boolean }[];
  pairs:        RuedaPair[];
  rounds:       RuedaRound[];
  /** En el pozo, la cola de espera en orden; si no, vacía. */
  queue:        string[];
  standings:    RuedaStanding[];
  start:        { canStart: boolean; blockers: RuedaStartBlocker[] };
}

/**
 * Opciones de torneo de un club (`GET/PUT /admin/clubs/:clubId/tournament-config`):
 * los valores con los que el asistente de «Nuevo torneo» empieza cada torneo
 * del club. Un club sin guardar recibe los de siempre (los del asistente).
 */
export interface ClubTournamentConfig {
  id:                       string;
  clubId:                   string;
  format:                   string;
  matchDuration:            number;
  // Cómo se juega cada partido: el de las categorías de los torneos nuevos
  scoringFormat:            ScoringFormat;
  hasShirts:                boolean;
  useSeeding:               boolean;
  requirePaymentToConfirm:  boolean;
  // De cada categoría nueva: € por pareja y plazas
  categoryPrice:            number;
  categorySpots:            number;
  // Tramo de las jornadas que se generan («HH:mm»)
  dayStartTime:             string;
  dayEndTime:               string;
  maxUnavailableTotalHours: number;
  description:              string | null;
  rules:                    string | null;
  participantsVisibility:   ParticipantsVisibility;
  showClubInsteadOfCourt:   boolean;
  hideFromAppAfterDays:     number | null;
}

/** El PUT es parcial: solo lo que se manda cambia. */
export type UpdateClubTournamentConfigPayload = Partial<Omit<ClubTournamentConfig, "id" | "clubId">>;

/**
 * Un jugador en la API pública (`GET /players/:id/profile`, sin sesión): solo
 * nombre, categoría, SPA y puesto en el ranking, lo que cubre la política de
 * privacidad (decisión del 28-10). Ni foto, ni bio, ni ciudad, ni partidos.
 */
export interface PublicPlayer {
  id:            string;
  name:          string;
  level:         CategoryLevel | null;
  spa?:          { spaPoints: number | string; spaLevel?: CategoryLevel | null } | null;
  /** Su puesto en el circuito de la temporada (null si no está clasificado). */
  globalRank?:   number | null;
  categoryRank?: number | null;
}

/** Un torneo borrado (borrado lógico), para restaurarlo (`GET /admin/deleted-tournaments`). */
export interface DeletedTournament {
  id:        string;
  name:      string;
  status:    TournamentStatus;
  kind?:     TournamentKind;
  startDate: string;
  endDate:   string;
  deletedAt: string;
  club:      { id: string; name: string };
}

/**
 * Una cuenta que borró un admin y aún conserva el nombre, para anonimizarla a
 * petición de la persona (`GET /admin/players/deleted`). Sin email ni teléfono:
 * al borrarla se quitaron. El último torneo sirve para distinguir homónimos.
 */
export interface DeletedPlayer {
  id:             string;
  name:           string;
  deletedAt:      string;
  lastTournament: { name: string; startDate: string } | null;
}

export interface SpaProfile {
  spaPoints:      number;
  spaLevel:       CategoryLevel;
  spaProgression: number;
  spaReliability: number;
  spaMatches:     number;
  isCalibrating:  boolean;
}

export interface SpaConfig {
  starting_spa:        number;
  calibration_matches: number;
  k_factors: {
    calibrating: number;
    settling:    number;
    stable:      number;
  };
  round_multipliers: {
    groups:       number;
    r16:          number;
    quarterfinal: number;
    semifinal:    number;
    final:        number;
  };
  tier_multipliers: {
    BRONZE:   number;
    SILVER:   number;
    GOLD:     number;
    PLATINUM: number;
    // aliases internos usados por el motor SPA
    open:     number;
    silver:   number;
    gold:     number;
    platinum: number;
  };
  circuit_base_points: {
    winner:       number;
    finalist:     number;
    semifinal:    number;
    quarterfinal: number;
    r16:          number;
    groups:       number;
  };
  thresholds: Record<CategoryLevel, [number, number]>;
}

export interface AdminRegistrationUser {
  name:          string;
  /** Contacto del jugador: no viene para quien no ve los datos privados de las inscripciones (Resultados). */
  email?:        string;
  phone?:        string | null;
  /** Tal cual: null si no lo tiene en su ficha. Solo en el listado. */
  gender?:       Gender | null;
  categoryLevel?: string | null;
  spaPoints?:    number | null;
}

/** El pago de un jugador (se cobra por jugador, no por pareja). */
export interface PlayerPayment {
  paid:           boolean;
  paymentMethod?: string | null;
  /** Solo con Bizum y el módulo Cuentas: el socio a cuyo móvil llegó; null, la cuenta del club. */
  bizumPartnerId?: string | null;
  paidAt?:        string | null;
  /** Lo cobrado a este jugador, en céntimos. */
  paidAmountCents?: number | null;
  paymentNote?:   string | null;
}

/**
 * Guarda de cobro de UN jugador de una inscripción: su cobro tal como se veía. Si ya no
 * es ése (otro aparato cobró, deshizo o corrigió), el back responde 409 PAYMENT_CHANGED
 * y no toca nada. Cobrarle es `{ paid: false }` («solo si sigue sin cobrar»); corregir o
 * quitar un cobro, ese cobro con los valores tal como los dio el listado: el método, la
 * fecha (`paidAt`, ISO exacto) y el importe (`null` si no se apuntó) van siempre, también
 * con `null`; el receptor del Bizum, solo si el listado lo trae (`null`: el móvil del club).
 */
export type ExpectedRegistrationPayment =
  | { paid: false }
  | {
      paid:            true;
      method:          string | null;
      paidAt:          string | null;
      amountCents:     number | null;
      bizumPartnerId?: string | null;
    };

export interface AdminRegistration {
  id:             string;
  tournamentId:   string;
  categoryId:     string;
  userId:         string;
  partnerId?:     string | null;
  user:           AdminRegistrationUser;
  partner?:       AdminRegistrationUser | null;
  category:       { gender: string; level: string; price: number };
  status:         RegistrationStatus;
  // El pago del titular (userId) y el del compañero (`partnerPayment`): no vienen para quien
  // no ve los datos privados de las inscripciones (Resultados); sin ellos no se sabe quién ha pagado
  paid?:          boolean;
  paymentMethod?: string | null;
  bizumPartnerId?: string | null;
  paidAt?:        string | null;
  paidAmountCents?: number | null;
  paymentNote?:   string | null;
  /** El del compañero, ya resuelto por el back (null sin pareja). Solo en el listado. */
  partnerPayment?: PlayerPayment | null;
  /** Si la pareja ha dado su disponibilidad. Solo en el listado. */
  hasAvailability?: boolean;
  enrolledByAdmin?: boolean;
  createdAt:      string;
  /** Cuándo entró en la lista de espera (su puesto en la cola). */
  waitlistedAt?:  string | null;
  /**
   * La invitación a ser la pareja, mientras no la acepta: `partnerId` sigue
   * a null hasta entonces. Solo en el listado; no vienen de un back anterior.
   */
  invitedPartnerId?: string | null;
  partnerInvitedAt?: string | null;
  invitedPartner?:   { name: string } | null;
}

export interface Player {
  id:             string;
  name:           string;
  spa?:           SpaProfile;
  firstName?:     string;
  lastName?:      string;
  email?:         string | null;
  phone?:         string | null;
  city?:          string | null;
  partner?:       string;
  partnerId?:     string | null;
  bio?:           string | null;
  photoUrl?:      string | null;
  gender:         Gender;
  /**
   * false: no tiene el género en su ficha (`gender` sale 'M' igualmente) y no
   * juega masculina, femenina ni mixta. Lo mandan la lista y la ficha de
   * /admin/players: el género se lee con playerGender (lib/constants.ts).
   */
  hasGender?:     boolean;
  // null: sin categoría asignada (nunca se toma una por defecto)
  level:          CategoryLevel | null;
  played:         number;
  wins:           number;
  points:         number;
  trend:          "up" | "down" | "stable";
  isMe?:          boolean;
  status?:        "active" | "inactive" | "suspended";
  createdAt?:     string;
  globalRank?:    number;
  // null: sin categoría, no tiene puesto en ninguna
  categoryRank?:  number | null;
  matches?:       PlayerMatch[];
  managedByAdmin?:   boolean;
  invitedAt?:        string | null;
  // invite_expired: se le invitó pero el enlace ya caducó (hay que reenviarlo)
  activationStatus?: "pending_invite" | "invited" | "invite_expired" | "active";
}

export interface AdminEnrollTeamPayload {
  categoryId:   string;
  player1Id:    string;
  player2Id?:   string;
  noPartner?:   boolean;
  status?:      "PENDING" | "CONFIRMED";
  /** La API lo admite, pero el panel ya no lo manda: marca pagado sin método ni importe y no entra en la caja. Se cobra con `payPair`. */
  paid?:        boolean;
  forceEnroll?: boolean;
  /** No avisar a los jugadores (copias de inscripciones que ya existen en otro sistema). */
  skipPlayerNotices?: boolean;
}

export interface AdminEnrollResult {
  registration1:  AdminRegistration;
  /** Siempre null: la pareja va en una sola fila (antes, la fila espejo del compañero). */
  registration2:  null;
  status:         string;
  movedToWaitlist: boolean;
}

export interface CreatePlayerPayload {
  firstName:     string;
  lastName:      string;
  gender:        Gender;
  email?:        string;
  phone?:        string;
  city?:         string;
  categoryLevel?: CategoryLevel;
  position?:     "reves" | "drive" | "indiferente";
  hand?:         "diestro" | "zurdo" | "ambidiestro";
  playsMasc?:    boolean;
  playsFem?:     boolean;
  bio?:          string;
  /** Cliente del club sin cuenta del que sale el jugador: el back los une en una sola transacción. */
  fromCustomerId?: string;
}

export interface UpdatePlayerPayload {
  firstName?:    string;
  lastName?:     string;
  gender?:       Gender;
  // null: lo borra
  email?:        string | null;
  phone?:        string | null;
  city?:         string | null;
  // null: le quita la categoría («Sin asignar»)
  categoryLevel?: CategoryLevel | null;
  position?:     "reves" | "drive" | "indiferente";
  hand?:         "diestro" | "zurdo" | "ambidiestro";
  playsMasc?:    boolean;
  playsFem?:     boolean;
  bio?:          string | null;
}

/**
 * Dónde ya no encaja un jugador tras cambiarle el género desde su ficha: una
 * inscripción viva suya (titular o pareja) en una masculina, femenina o mixta
 * de un torneo sin terminar, o una invitación pendiente. La devuelve el back
 * en `genderConflicts` al guardar «Editar datos» y, con las del torneo (el
 * titular o la pareja que no encajan, también sin género), al restaurar un
 * torneo borrado.
 */
export interface GenderConflict {
  registrationId: string;
  tournamentId:   string;
  tournamentName: string;
  /** La categoría ya nombrada por el back («3ª Masculina»). */
  categoryLabel:  string;
  /** Lo que no encaja es una invitación pendiente (ya no se podrá aceptar), no la inscripción. */
  invitation:     boolean;
}

export interface PlayerMatch {
  id:         string;
  date:       string | null;
  // Zona del torneo del partido: su fecha se enseña en ella. No viene con
  // un back anterior (entonces, Madrid)
  timezone?:  string | null;
  tournament: string;
  category:   string;
  isWinner:   boolean;
  team1:      string[];
  team2:      string[];
  sets1:      number[];
  sets2:      number[];
}

export interface MatchResult {
  id:            string;
  tournament:    string;
  tournamentId?: string;
  categoryId?:   string;
  phase:         string;
  /** null mientras el partido no tiene fecha ni pista (p. ej. una ronda del cuadro aún por jugar). */
  date:          string | null;
  court:         string | null;
  team1:         string[];
  team2:         string[];
  isResult:      boolean;
  isWalkover?:   boolean;
  sets1?:        number[];
  sets2?:        number[];
  winner?:       "team1" | "team2";
  referee?:      string;
  scoringFormat?: ScoringFormat;
  /** El del back, en mayúsculas (SCHEDULED, ONGOING, FINISHED…). Para saber si tiene resultado, isMatchFinished. */
  status:      string;
  /** Nombre del grupo («Grupo A»), en los partidos de grupos. */
  group?:      string | null;
  /** Ronda del partido; en una liga, su jornada (1, 2, 3…). */
  round?:      number | null;
  /** Los jugadores del partido (con el equipo, 1 o 2). */
  players?:    { userId: string; team: number }[];
}

/** Una jornada del torneo, con sus franjas. `date` puede faltar. */
export interface ScheduleDay {
  dayId:    string;
  label:    string;
  date:     string | null;
  allSlots: string[];
}

/** La disponibilidad que una pareja ha dado para una jornada. */
export interface GivenAvailabilityDay extends ScheduleDay {
  fullAvailability:  boolean;
  unavailableSlots?: string[];
}

/** GET /admin/registrations/:id/availability. */
export interface RegistrationAvailability {
  player1: string;
  player2: string | null;
  /** Lo que ha dado la pareja. */
  days: GivenAvailabilityDay[];
  /** Todas las jornadas del torneo (back #65; antes no venía). */
  tournamentDays?: ScheduleDay[];
}

export interface AdminAlert {
  id:      string;
  type:    "match" | "player" | "registration" | "payment" | "system";
  message: string;
  href?:   string;
}

/**
 * Finanzas de las inscripciones del periodo. Con las parejas confirmadas: el
 * devengado (`registrations`/`total`: precio por pareja, paguen o no), lo
 * cobrado (`collected`: la mitad del precio por jugador que ha pagado) y lo
 * pendiente de cobro (`outstanding`). Los importes llevan el IVA incluido.
 * Los campos opcionales faltan con un back anterior.
 */
export interface FinanceStats {
  period: "month" | "year";
  /** El IVA incluido en los precios (0.21). */
  vatRate?: number;
  revenue: {
    registrations: number;
    sponsorships:  number;
    merchandise:   number;
    total:         number;
    collected?:    number;
    outstanding?:  number;
    withoutVat?:   number;
    vatAmount?:    number;
  };
  costs: {
    operational: number;
    total:       number;
    /** Base y cuota de los gastos (negativas, como `total`). */
    withoutVat?: number;
    vatAmount?:  number;
  };
  profit: {
    gross:     number;
    net:       number;
    vatAmount: number;
  };
  chart: { month: string; revenue: number; profit: number }[];
  /**
   * `id`: el del torneo. `registrations`: parejas confirmadas (el precio es
   * por pareja). `revenue`: lo devengado; `collected` y `outstanding`: lo
   * cobrado y lo pendiente de cobro.
   */
  byTournament?: {
    id: string;
    name: string;
    revenue: number;
    registrations: number;
    collected?: number;
    outstanding?: number;
  }[];
}

export interface CategoryChange {
  id:        string;
  date:      string;
  // null: no tenía categoría / se la quitaron
  from:      CategoryLevel | null;
  to:        CategoryLevel | null;
  reason:    string;
  adminName: string;
}

export interface GrowthStats {
  season:               number;
  weeklyRegistrations:  { week: string; count: number }[];
  conversion: {
    confirmed: number;
    total:     number;
    rate:      number;
  };
  cancellationRate: number;
  players: {
    total:         number;
    newThisSeason: number;
    newPct:        number;
  };
  highDemandCategories: {
    tournamentName: string;
    gender:         string;
    level:          string;
    totalSpots:     number;
    // En parejas: las que ocupan plaza más las que esperan, y las que pasan del aforo
    registered:     number;
    overflow:       number;
  }[];
}

export interface ActivityItem {
  id:      string;
  type:    "registration" | "result" | "player" | "tournament" | "payment";
  message: string;
  href?:   string;
  time:    string;
}

export interface Sponsor {
  id:                   string;
  name:                 string;
  imageUrl?:            string | null;
  websiteUrl?:          string | null;
  tagline?:             string | null;
  scope:                SponsorScope;
  tournamentId?:        string | null;
  autonomousCommunity?: string | null;
  displayOrder:         number;
  active:               boolean;
  clickCount:           number;
  validFrom?:           string | null;
  validUntil?:          string | null;
  createdAt:            string;
  tournament?:          { id: string; name: string } | null;
}

// Form types for creating a tournament
export interface CreateTournamentPayload {
  name:        string;
  clubId:      string;
  imageUrl?:   string;
  startDate:   string;
  endDate:     string;
  /** Sin él, un torneo. Una liga exige `groupsEndDate`; una rueda, `rueda` (y empieza y acaba el mismo día, con hora). */
  kind?:       TournamentKind;
  groupsEndDate?: string;
  /** Solo en una rueda: sus reglas y sus pistas en orden. */
  rueda?:      CreateRuedaPayload;
  prize?:      string;
  tier:        TournamentTier;
  format?:     string;
  scoringSystem?: string;
  registrationDeadline?: string;
  // Zona IANA del torneo; sin ella, el back pone la de su club
  timezone?:   string;
  hasShirts?:  boolean;
  useSeeding?: boolean;
  requirePaymentToConfirm?: boolean;
  matchDuration?: number;
  maxMatchesPerPlayerPerDay?: number | null;
  maxUnavailableTotalHours?:  number;
  description?: string;
  rules?:       string;
  participantsVisibility?: ParticipantsVisibility;
  showClubInsteadOfCourt?: boolean;
  hideFromAppAfterDays?:   number | null;
  categories:  {
    gender:          CategoryGender;
    level:           CategoryLevel;
    totalSpots:      number;
    price:           number;
    scoringFormat?:  ScoringFormat;
    prizeChampion?:   string;
    prizeRunnerUp?:   string;
    prizeConsolation?:string;
    hasConsolation?:  boolean;
  }[];
  /** Un torneo, un día por fecha; una liga, un día por día de la semana. */
  schedule?: ScheduleDayPayload[];
}

/** Un día de juego que se manda al back: con `date` (torneo) o con `weekday` (liga). */
export interface ScheduleDayPayload {
  date?:    string;
  /** Solo ligas: 1 = lunes … 7 = domingo; sin `date`. */
  weekday?: number;
  type?:    string;
  isFinal?: boolean;
  maxUnavailableSlots?: number;
  blocks: {
    start: string;
    end:   string;
  }[];
}

// ── AppConfig sections ────────────────────────────────────────────────────────

export interface AppConfigGeneral {
  circuitName:        string;
  supportWhatsapp:    string;
  contactEmail:       string;
  reglamentoUrl:      string;
  privacyPolicyUrl:   string;
  announcementBanner: { enabled: boolean; text: string; type: "info" | "warning" | "error" };
  maintenanceMode:    { enabled: boolean; message: string };
}

export interface AppConfigCircuit {
  bestNResults:          number;
  allowDoubleCategory:   boolean;
  tiebreaker:            "wins" | "points" | "head2head";
  rankingFreezeDate:     string | null;
  showCurrentSeasonOnly: boolean;
}

export interface AppConfigSeason {
  currentSeason: number;
  startDate:     string;
  endDate:       string;
  status:        "ACTIVE" | "CLOSED";
}

export interface AppConfigEmail {
  fromName:                       string;
  replyTo:                        string;
  enableRegistrationConfirmation: boolean;
  enableResultNotification:       boolean;
  enableCategoryChange:           boolean;
  enableInviteEmail:              boolean;
  enablePasswordReset:            boolean;
  enableWelcomeEmail:             boolean;
}

export interface AppConfigPush {
  enableMatchScheduled:        boolean;
  enableResultRecorded:        boolean;
  enableTournamentPublished:   boolean;
  enableMatchReminder:         boolean;
  enableRegistrationConfirmed: boolean;
  enableCategoryChange:        boolean;
}

export interface FaqEntry {
  q: string;
  a: string;
}

export interface FaqCategory {
  category: string;
  faqs:     FaqEntry[];
}

export interface AppConfigFaqs {
  categories: FaqCategory[];
}

export interface AppConfigAll {
  general:            AppConfigGeneral;
  circuit:            AppConfigCircuit;
  season:             AppConfigSeason;
  email:              AppConfigEmail;
  push:               AppConfigPush;
  faqs:               AppConfigFaqs;
}

export interface AdminMember {
  id:             string;
  name:           string;
  email:          string;
  role:           "ADMIN" | "SUPERADMIN";
  createdAt:      string;
  // Aún no ha puesto su contraseña: volver a invitarle le reenvía el enlace
  pendingActivation?: boolean;
}

/** Un admin de un club (cuenta CLUB), en la sección Administradores del club. */
export interface ClubAdminAccount {
  id:        string;
  name:      string;
  email:     string | null;
  createdAt: string;
}

/**
 * Invitación sin aceptar a administrar un club. Su estado lo calcula el back:
 * `pending` mientras el enlace vale, `expired` cuando ya no.
 */
export interface ClubAdminInvitation {
  id:        string;
  email:     string;
  createdAt: string;
  expiresAt: string;
  status:    "pending" | "expired";
  // Quién la mandó (null: ya no está)
  invitedBy: { id: string; name: string } | null;
}

/** GET /admin/clubs/:clubId/admins (solo AMT). */
export interface ClubAdmins {
  admins:      ClubAdminAccount[];
  invitations: ClubAdminInvitation[];
}

/** Un miembro del equipo de un club (GET /admin/clubs/:clubId/staff). */
export interface ClubStaffMember {
  userId:    string;
  name:      string;
  email:     string | null;
  roles:     ClubStaffRole[];
  createdAt: string;
}

/** Invitación al equipo de un club sin aceptar. */
export interface ClubStaffInvitation {
  id:        string;
  email:     string;
  roles:     ClubStaffRole[];
  expiresAt: string;
  createdAt: string;
}

export interface ClubStaff {
  members:     ClubStaffMember[];
  invitations: ClubStaffInvitation[];
}

export type SupportStatus = "NEW" | "READ" | "RESOLVED";

export interface AuditLogEntry {
  id:          string;
  adminName:   string;
  action:      string;
  // La acción en español («reenvió la invitación a»); no viene con un back anterior
  actionLabel?: string;
  resource:    string;
  resourceId?: string | null;
  details?:    Record<string, unknown> | null;
  oldValue?:   Record<string, unknown> | null;
  newValue?:   Record<string, unknown> | null;
  createdAt:   string;
}

export interface PlayerRegistrationEntry {
  id:           string;
  tournamentId: string;
  tournament:   string;
  startDate:    string;
  endDate:      string;
  tier?:        TournamentTier | null;
  categoryId:   string;
  gender:       string;
  level:        string;
  price:        number;
  status:       RegistrationStatus;
  paid:         boolean;
  createdAt:    string;
}

export interface SupportMessage {
  id:        string;
  subject:   string;
  message:   string;
  status:    SupportStatus;
  createdAt: string;
  user: {
    id:         string;
    // Nombre y apellidos: un back anterior solo mandaba `name`, que el back
    // manda siempre (User.name es obligatorio)
    firstName?: string | null;
    lastName?:  string | null;
    name:       string;
    // Puede no tener email (cuenta creada por el admin)
    email:      string | null;
  };
}
