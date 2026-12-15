"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { Combobox } from "@base-ui/react/combobox"
import { Loader2, Plus, Search } from "lucide-react"

import { cn } from "@/lib/utils"
import { GENDER_LABEL } from "@/lib/constants"
import { formatCount } from "@/lib/format"
import type { Gender } from "@/types"
import { CustomerNoContactNotice } from "@/components/admin/customer-no-contact-notice"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PersonName } from "@/components/ui/person-name"
import { Select } from "@/components/ui/select"
import { StatusChip } from "@/components/ui/status-chip"
import { uiAContainerOf, type PortalContainer } from "@/components/ui/ui-portal"

/**
 * Lo que el selector necesita saber de una persona. `PersonOption` (lib/person.ts)
 * lo cumple tal cual; el selector es genérico sobre esta forma para devolver, al
 * elegir, el mismo objeto que dio el adaptador, con lo que lleve de más (el
 * cliente o el jugador de la búsqueda).
 */
export interface PickerPerson {
  id: string
  kind: "customer" | "player"
  name: string
  phone?: string | null
  email?: string | null
  /** De baja (cliente archivado). */
  inactive?: boolean
  hasApp?: boolean
  minor?: boolean
  member?: boolean
  /** Por qué no se puede elegir; sin él, se puede (`getDisabledReason` manda sobre él). */
  disabledReason?: string | null
}

/** Quien se usa sin ficha (`allowFreeText`): solo un nombre. */
export interface FreePerson {
  kind: "free"
  name: string
}

export type PersonPickerValue<T extends PickerPerson> = T | FreePerson | null

export type QuickCreateField = "phone" | "gender" | "birthDate"

/** Lo que se escribe al dar de alta; solo vienen los campos que el contexto pide. */
export interface QuickCreateDraft {
  name: string
  phone?: string
  gender?: Gender
  /** AAAA-MM-DD */
  birthDate?: string
}

export interface QuickCreate<T extends PickerPerson> {
  /** Los campos de más que pide el contexto; el nombre siempre. El género, si se pide, es obligatorio. */
  fields: readonly QuickCreateField[]
  onCreate: (draft: QuickCreateDraft) => Promise<T>
  /**
   * Quién podría ser ya esta persona. Se pregunta antes de crear: si devuelve a
   * alguien, el alta espera a que se elija a uno de ellos o se confirme que no
   * es ninguno. El componente no llama al back, así que quien conoce el club lo
   * trae (`customerQuickCreate`).
   */
  findDuplicates?: (draft: QuickCreateDraft) => Promise<T[]>
}

export interface PersonPickerProps<T extends PickerPerson> {
  /** El nombre del campo según el contexto: «Cliente», «Jugador 1», «Alumno». */
  label: string
  value: PersonPickerValue<T>
  onChange: (value: PersonPickerValue<T>) => void
  required?: boolean
  /** El adaptador de búsqueda: el componente no llama al back. Pone el tope de resultados. */
  search: (q: string) => Promise<T[]>
  /** El motivo por el que alguien no se puede elegir; sin esta función, `person.disabledReason`. */
  getDisabledReason?: (person: T) => string | null | undefined
  quickCreate: QuickCreate<T> | false
  /** Permite «Usar "Juan" sin ficha» (ventas de productos). */
  allowFreeText?: boolean
  placeholder?: string
  id?: string
  className?: string
}

const MIN_QUERY = 2
const DEBOUNCE_MS = 250
/** Lo escrito que parece un teléfono: en el alta va al teléfono, no al nombre. */
const PHONE_LIKE = /^[\d\s+()-]+$/

const KIND_LABEL: Record<PickerPerson["kind"], string> = {
  customer: "Clientes del club",
  player: "Jugadores con app",
}
const KIND_ORDER: readonly PickerPerson["kind"][] = ["customer", "player"]

const isFree = (v: PickerPerson | FreePerson): v is FreePerson => v.kind === "free"

/** El valor de `phone` y de `email` que cuenta: el texto, sin vacíos. */
const hasText = (v: string | null | undefined) => !!v && v.trim() !== ""

/* ------------------------------------------------------------------ */
/* Búsqueda                                                            */
/* ------------------------------------------------------------------ */

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}

interface SearchDone<T> {
  key: string
  results: T[]
  failed: boolean
}

/**
 * Lanza la búsqueda del adaptador con `q` (ya sin prisas de teclado). Una
 * respuesta que llega tarde, de otro texto, se descarta. Mientras llega la
 * nueva se siguen viendo los resultados de la anterior; un fallo se dice, no
 * se disfraza de «nadie».
 */
function usePersonSearch<T>(search: (q: string) => Promise<T[]>, q: string) {
  const searchRef = useRef(search)
  useEffect(() => {
    searchRef.current = search
  })
  const [attempt, setAttempt] = useState(0)
  const [done, setDone] = useState<SearchDone<T> | null>(null)
  const active = q.length >= MIN_QUERY
  const key = `${attempt}:${q}`

  useEffect(() => {
    if (!active) return
    let stale = false
    searchRef.current(q).then(
      (results) => {
        if (!stale) setDone({ key, results, failed: false })
      },
      () => {
        if (!stale) setDone({ key, results: [], failed: true })
      }
    )
    return () => {
      stale = true
    }
  }, [active, q, key])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const answered = active && done?.key === key
  return {
    status: !active ? ("idle" as const) : !answered ? ("loading" as const) : done.failed ? ("error" as const) : ("ready" as const),
    results: done?.results ?? [],
    retry,
  }
}

/* ------------------------------------------------------------------ */
/* Filas de la lista                                                   */
/* ------------------------------------------------------------------ */

type Row<T extends PickerPerson> =
  | { type: "person"; key: string; person: T }
  | { type: "create"; key: "create"; label: string }
  | { type: "free"; key: "free"; label: string; name: string }
  | { type: "retry"; key: "retry"; label: string }

interface RowGroup<T extends PickerPerson> {
  value: string
  label: string | null
  items: Row<T>[]
}

/** Las personas por tipo (con su rótulo solo si llegan dos tipos) y, al final, las acciones. */
function buildGroups<T extends PickerPerson>(results: readonly T[], actions: Row<T>[]): RowGroup<T>[] {
  const kinds = KIND_ORDER.filter((kind) => results.some((p) => p.kind === kind))
  const groups: RowGroup<T>[] = kinds.map((kind) => ({
    value: kind,
    label: kinds.length > 1 ? KIND_LABEL[kind] : null,
    items: results.filter((p) => p.kind === kind).map((person) => ({ type: "person", key: `${kind}:${person.id}`, person })),
  }))
  if (actions.length > 0) groups.push({ value: "actions", label: null, items: actions })
  return groups
}

const rowLabel = (row: Row<PickerPerson>) => (row.type === "person" ? row.person.name : row.label)

const ITEM_CLASS =
  "flex min-h-(--control-h) cursor-default items-center gap-2 rounded-md px-3 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:cursor-not-allowed data-disabled:opacity-70 [&_svg]:size-4 [&_svg]:shrink-0"
const STATUS_CLASS = "flex min-h-(--control-h) items-center gap-2 px-3 text-sm text-muted-foreground"

/* ------------------------------------------------------------------ */
/* La búsqueda con su lista                                            */
/* ------------------------------------------------------------------ */

interface SearchBoxProps<T extends PickerPerson> {
  label: string
  required: boolean
  inputId: string
  placeholder: string
  autoFocus: boolean
  /** Lo que ya estaba escrito (al volver del alta): con eso, la lista sale abierta. */
  initialQuery: string
  search: (q: string) => Promise<T[]>
  getDisabledReason: (person: T) => string | null | undefined
  canCreate: boolean
  allowFreeText: boolean
  onPick: (person: T) => void
  onFree: (name: string) => void
  onCreate: (typed: string) => void
}

function SearchBox<T extends PickerPerson>({
  label,
  required,
  inputId,
  placeholder,
  autoFocus,
  initialQuery,
  search,
  getDisabledReason,
  canCreate,
  allowFreeText,
  onPick,
  onFree,
  onCreate,
}: SearchBoxProps<T>) {
  const [query, setQuery] = useState(initialQuery)
  const [open, setOpen] = useState(initialQuery.trim().length >= MIN_QUERY)
  const [container, setContainer] = useState<PortalContainer>(null)
  const trimmed = query.trim()
  const debounced = useDebounced(trimmed, DEBOUNCE_MS)
  const { status: searched, results, retry } = usePersonSearch(search, debounced)
  const canSearch = trimmed.length >= MIN_QUERY
  // Hasta que no pasa la pausa del teclado, lo que se ve es de un texto anterior
  const status = !canSearch ? "idle" : debounced !== trimmed ? "loading" : searched
  const listOpen = open && canSearch

  // El tema A pinta la lista dentro de su contenedor, para heredar sus tokens
  const anchorRef = useCallback((node: HTMLDivElement | null) => {
    if (node) setContainer(uiAContainerOf(node))
  }, [])

  const groups = useMemo(() => {
    const actions: Row<T>[] = []
    if (status === "error") actions.push({ type: "retry", key: "retry", label: "Reintentar" })
    if (canCreate) actions.push({ type: "create", key: "create", label: `Dar de alta a "${trimmed}"` })
    if (allowFreeText) actions.push({ type: "free", key: "free", label: `Usar "${trimmed}" sin ficha`, name: trimmed })
    return buildGroups(results, actions)
  }, [results, status, canCreate, allowFreeText, trimmed])

  // «Reintentar» es una fila más (con el teclado se llega), pero no debe cerrar la lista
  const lastPickRef = useRef<Row<T> | null>(null)

  function handleValueChange(row: Row<T> | null) {
    lastPickRef.current = row
    if (!row) return
    if (row.type === "person") onPick(row.person)
    else if (row.type === "create") onCreate(trimmed)
    else if (row.type === "free") onFree(row.name)
    else retry()
  }

  function handleOpenChange(next: boolean, details: Combobox.Root.ChangeEventDetails) {
    const retrying = lastPickRef.current?.type === "retry" && details.reason === "item-press"
    lastPickRef.current = null
    if (!next && retrying) {
      details.cancel()
      return
    }
    setOpen(next)
  }

  /**
   * Intro con la lista abierta y nada resaltado elige a la primera persona que
   * se puede elegir; si todavía no hay (o no es de lo escrito), no hace nada. En
   * ningún caso envía el formulario que contiene el selector: la lista manda.
   */
  function handleEnter(event: React.KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler?: () => void }) {
    // El selector marca la fila resaltada en el campo: si la hay, Intro es suya
    if (event.key !== "Enter" || !listOpen || event.nativeEvent.isComposing || event.currentTarget.getAttribute("aria-activedescendant")) return
    event.preventDefault()
    event.preventBaseUIHandler?.()
    if (status !== "ready") return
    const first = results.find((person) => !getDisabledReason(person))
    if (first) onPick(first)
  }

  const live =
    !listOpen ? "" : status === "loading" ? "Buscando…" : status === "error" ? "No se pudo buscar" : results.length === 0 ? `Nadie con "${trimmed}"` : formatCount(results.length, "resultado", "resultados")

  return (
    <Combobox.Root<Row<T>>
      items={groups}
      filter={null}
      value={null}
      onValueChange={handleValueChange}
      inputValue={query}
      onInputValueChange={(next, details) => {
        // Al elegir, el selector escribiría la fila en el campo: aquí se queda lo que se buscaba
        if (details.reason !== "item-press") setQuery(next)
      }}
      open={listOpen}
      onOpenChange={handleOpenChange}
      itemToStringLabel={rowLabel}
      isItemEqualToValue={(a, b) => a.key === b.key}
    >
      <Field label={label} optional={!required} id={inputId}>
        <div ref={anchorRef} className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 z-1 size-4 -translate-y-1/2 text-muted-foreground" />
          <Combobox.Input
            render={<Input id={inputId} autoFocus={autoFocus} placeholder={placeholder} className="pl-9" />}
            aria-required={required || undefined}
            spellCheck={false}
            onKeyDown={handleEnter}
          />
        </div>
      </Field>
      <p role="status" aria-live="polite" className="sr-only">
        {live}
      </p>
      <Combobox.Portal container={container}>
        <Combobox.Positioner sideOffset={4} collisionPadding={8} className="z-60 outline-none">
          <Combobox.Popup className="max-h-[min(var(--available-height),20rem)] w-(--anchor-width) overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-e2 outline-none">
            {status === "loading" && results.length === 0 && (
              <div className={STATUS_CLASS}>
                <Loader2 aria-hidden className="size-4 animate-spin" />
                Buscando…
              </div>
            )}
            {status === "ready" && results.length === 0 && <div className={STATUS_CLASS}>{`Nadie con "${trimmed}"`}</div>}
            {status === "error" && <div className={cn(STATUS_CLASS, "text-danger")}>No se pudo buscar</div>}
            <Combobox.List>
              {(group: RowGroup<T>) => (
                <Combobox.Group key={group.value} items={group.items}>
                  {group.label && (
                    <Combobox.GroupLabel className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{group.label}</Combobox.GroupLabel>
                  )}
                  <Combobox.Collection>
                    {(row: Row<T>) => {
                      if (row.type === "person") {
                        const reason = getDisabledReason(row.person)
                        return (
                          <Combobox.Item key={row.key} value={row} disabled={!!reason} className={ITEM_CLASS}>
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <PersonName person={row.person} secondary="phone" />
                              {reason && <span className="text-xs text-muted-foreground">{reason}</span>}
                            </span>
                          </Combobox.Item>
                        )
                      }
                      return (
                        <Combobox.Item key={row.key} value={row} className={cn(ITEM_CLASS, row.type !== "retry" && "text-primary-strong")}>
                          {row.type === "create" && <Plus aria-hidden />}
                          {row.label}
                        </Combobox.Item>
                      )
                    }}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}

/* ------------------------------------------------------------------ */
/* El alta rápida                                                      */
/* ------------------------------------------------------------------ */

const GENDER_OPTIONS = (Object.keys(GENDER_LABEL) as Gender[]).map((value) => ({ value, label: GENDER_LABEL[value].full }))

interface QuickCreatePanelProps<T extends PickerPerson> {
  label: string
  typed: string
  quickCreate: QuickCreate<T>
  getDisabledReason: (person: T) => string | null | undefined
  onCreated: (person: T) => void
  onPickExisting: (person: T) => void
  onBack: () => void
}

/**
 * El alta dentro del propio selector, sin otra ventana: el nombre con lo que se
 * escribió, los campos del contexto y, antes de crear, el aviso de los parecidos.
 * No es un `<form>`: el selector vive dentro de los formularios de las ventanas.
 */
function QuickCreatePanel<T extends PickerPerson>({
  label,
  typed,
  quickCreate,
  getDisabledReason,
  onCreated,
  onPickExisting,
  onBack,
}: QuickCreatePanelProps<T>) {
  const { fields, onCreate, findDuplicates } = quickCreate
  const asksPhone = fields.includes("phone")
  const typedIsPhone = asksPhone && PHONE_LIKE.test(typed)
  const [name, setName] = useState(typedIsPhone ? "" : typed)
  const [phone, setPhone] = useState(typedIsPhone ? typed : "")
  const [gender, setGender] = useState<Gender | "">("")
  const [birthDate, setBirthDate] = useState("")
  const [duplicates, setDuplicates] = useState<T[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nameId = useId()
  const groupId = useId()

  const trimmedName = name.trim()
  const draft: QuickCreateDraft = {
    name: trimmedName,
    ...(asksPhone && phone.trim() ? { phone: phone.trim() } : {}),
    ...(fields.includes("gender") && gender ? { gender } : {}),
    ...(fields.includes("birthDate") && birthDate ? { birthDate } : {}),
  }

  async function create() {
    setBusy(true)
    try {
      onCreated(await onCreate(draft))
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo dar de alta")
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    setError(null)
    if (!trimmedName) return setError("Escribe el nombre")
    if (fields.includes("gender") && !gender) return setError("Elige el género")
    if (!findDuplicates) return create()
    setBusy(true)
    let similar: T[]
    try {
      similar = await findDuplicates(draft)
    } catch {
      // Sin la comprobación no se da de alta: es la única barrera contra los duplicados
      setBusy(false)
      return setError("No se pudo comprobar si ya está en el club. Inténtalo de nuevo.")
    }
    setBusy(false)
    if (similar.length > 0) setDuplicates(similar)
    else await create()
  }

  const edited = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value)
    // El aviso valía para lo que se había escrito
    setDuplicates(null)
    setError(null)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      // Cierra el alta, no la ventana que la contiene
      e.stopPropagation()
      onBack()
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement && !busy && !duplicates) {
      e.preventDefault()
      void submit()
    }
  }

  return (
    <div
      role="group"
      aria-labelledby={groupId}
      data-slot="person-picker-create"
      onKeyDown={onKeyDown}
      className="space-y-3 rounded-lg border border-control bg-surface p-3"
    >
      <p id={groupId} className="text-sm font-medium text-foreground">
        {`Dar de alta · ${label}`}
      </p>
      <Field label="Nombre" id={nameId}>
        <Input
          value={name}
          onChange={edited(setName)}
          maxLength={120}
          autoComplete="off"
          autoCapitalize="words"
          autoFocus={!name || !asksPhone}
        />
      </Field>
      {asksPhone && (
        <Field label="Teléfono" optional>
          <Input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={edited(setPhone)} maxLength={30} autoFocus={!!name} />
        </Field>
      )}
      {fields.includes("gender") && (
        <Field label="Género">
          <Select
            placeholder="Elige…"
            value={gender}
            onChange={(e) => {
              setGender(e.target.value as Gender)
              setError(null)
            }}
            options={GENDER_OPTIONS}
          />
        </Field>
      )}
      {fields.includes("birthDate") && <DateField label="Fecha de nacimiento (opcional)" value={birthDate} onChange={setBirthDate} />}
      {asksPhone && trimmedName && !phone.trim() && <CustomerNoContactNotice />}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {duplicates ? (
        <div className="space-y-2 rounded-lg bg-warning-soft p-3">
          <p role="alert" className="text-sm font-medium text-foreground">
            {duplicates.length === 1
              ? "Ya hay una persona parecida. ¿Es ella?"
              : `Ya hay ${duplicates.length} personas parecidas. ¿Es alguna de ellas?`}
          </p>
          <ul className="space-y-1.5">
            {duplicates.map((person) => {
              const reason = getDisabledReason(person)
              return (
                <li key={`${person.kind}:${person.id}`}>
                  <button
                    type="button"
                    disabled={!!reason}
                    onClick={() => onPickExisting(person)}
                    className="flex min-h-(--control-h) w-full flex-col items-start gap-0.5 rounded-lg border border-control bg-surface px-3 py-1.5 text-left pointer-fine:hover:bg-muted disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    <PersonName person={person} secondary="phone" />
                    {reason && <span className="text-xs text-muted-foreground">{reason}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setDuplicates(null)} disabled={busy}>
              Volver
            </Button>
            <Button variant="primary" onClick={() => void create()} loading={busy}>
              {`No, dar de alta a "${trimmedName}"`}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onBack} disabled={busy}>
            Volver a buscar
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={busy}>
            Dar de alta
          </Button>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* La persona elegida                                                  */
/* ------------------------------------------------------------------ */

function PickedPerson({
  label,
  value,
  autoFocus,
  onChange,
}: {
  label: string
  value: PickerPerson | FreePerson
  /** Acaba de elegirse a alguien: el foco sigue en el selector, en «Cambiar», y no se pierde con la lista. */
  autoFocus: boolean
  onChange: () => void
}) {
  const labelId = useId()
  const free = isFree(value)
  // Un cliente sin app ni teléfono ni email: el club no podrá escribirle
  const noContact = !free && value.kind === "customer" && !value.hasApp && !hasText(value.phone) && !hasText(value.email)
  return (
    <div className="space-y-1.5">
      <span id={labelId} className="block text-sm font-medium text-foreground">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex items-center justify-between gap-3 rounded-lg border border-control bg-surface px-3 py-2"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <PersonName person={value} secondary="phone" />
          {free && <StatusChip tone="neutral">Sin ficha</StatusChip>}
        </span>
        <Button variant="secondary" size="sm" aria-label={`Cambiar ${label}`} autoFocus={autoFocus} onClick={onChange}>
          Cambiar
        </Button>
      </div>
      {noContact && <CustomerNoContactNotice />}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* El selector                                                         */
/* ------------------------------------------------------------------ */

/**
 * Selector de persona (spec §4.17): elegir a un cliente, un jugador o un alumno
 * en cualquier contexto, con el mismo comportamiento.
 *
 * - **Buscar:** a partir de 2 letras, tras 250 ms sin escribir, con lo que
 *   devuelva el adaptador `search`. Las personas salen con su teléfono y sus
 *   etiquetas, en grupos si llegan dos tipos; la que no se puede elegir lleva
 *   escrito el motivo. Las flechas recorren la lista, Intro elige y Escape la
 *   cierra sin cerrar la ventana que la contiene.
 * - **Dar de alta:** la última fila de la lista, con `quickCreate`. El alta se
 *   hace en el mismo sitio y, antes de crear, avisa de quién se parece.
 * - **Sin ficha:** con `allowFreeText`, solo el nombre.
 * - **Elegida:** una ficha corta con «Cambiar».
 *
 * `T` es lo que devuelve el adaptador: `onChange` recibe ese mismo objeto.
 */
export function PersonPicker<T extends PickerPerson>({
  label,
  value,
  onChange,
  required = false,
  search,
  getDisabledReason,
  quickCreate,
  allowFreeText = false,
  placeholder = "Nombre o teléfono",
  id,
  className,
}: PersonPickerProps<T>) {
  const autoId = useId()
  const inputId = id ?? autoId
  // El foco se mueve solo tras una acción de quien lo usa: a «Cambiar» al elegir, al campo al volver a buscar.
  // Al pintar el selector por primera vez, no se mueve
  const [focusSearch, setFocusSearch] = useState(false)
  const [focusCard, setFocusCard] = useState(false)
  const [creating, setCreating] = useState<string | null>(null)
  // Lo que se había escrito al ir al alta: al volver a buscar sigue ahí
  const [typed, setTyped] = useState("")

  const reasonOf = useCallback(
    (person: T) => (getDisabledReason ? getDisabledReason(person) : person.disabledReason) || null,
    [getDisabledReason]
  )

  const choose = (next: PersonPickerValue<T>) => {
    setFocusCard(true)
    setCreating(null)
    setTyped("")
    onChange(next)
  }

  let body: React.ReactNode
  if (value) {
    body = (
      <PickedPerson
        label={label}
        value={value}
        autoFocus={focusCard}
        onChange={() => {
          setFocusSearch(true)
          setFocusCard(false)
          onChange(null)
        }}
      />
    )
  } else if (creating !== null && quickCreate) {
    body = (
      <QuickCreatePanel
        label={label}
        typed={creating}
        quickCreate={quickCreate}
        getDisabledReason={reasonOf}
        onCreated={choose}
        onPickExisting={choose}
        onBack={() => {
          setFocusSearch(true)
          setCreating(null)
        }}
      />
    )
  } else {
    body = (
      <SearchBox
        label={label}
        required={required}
        inputId={inputId}
        placeholder={placeholder}
        autoFocus={focusSearch}
        initialQuery={typed}
        search={search}
        getDisabledReason={reasonOf}
        canCreate={quickCreate !== false}
        allowFreeText={allowFreeText}
        onPick={choose}
        onFree={(name) => choose({ kind: "free", name })}
        onCreate={(text) => {
          setTyped(text)
          setCreating(text)
        }}
      />
    )
  }
  return (
    <div data-slot="person-picker" className={className}>
      {body}
    </div>
  )
}
