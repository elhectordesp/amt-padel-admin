import {
  useFormState,
  type FieldValues,
  type Path,
  type PathValue,
  type UseFormReturn,
} from "react-hook-form";

/**
 * Valida el formulario de un paso del asistente de «Nuevo torneo» / «Nueva
 * liga» (R3 E4). Va por `handleSubmit` y no por `trigger`: tras un fallo, el
 * formulario queda como enviado y cada campo se revalida al corregirlo, así el
 * error se va en el momento (con `trigger` se iba al volver a pulsar
 * «Siguiente»).
 */
export async function stepIsValid<T extends FieldValues>(form: UseFormReturn<T>): Promise<boolean> {
  let valid = false;
  await form.handleSubmit(() => {
    valid = true;
  })();
  return valid;
}

/**
 * Cambia un campo que no va con `register`. Tras un «Siguiente» con fallos se
 * revalida al momento (y `deps`, los campos que dependen de él), como los
 * demás campos del paso.
 */
export function useFieldChange<T extends FieldValues>(form: UseFormReturn<T>) {
  const { isSubmitted } = useFormState({ control: form.control });
  return <P extends Path<T>>(name: P, value: PathValue<T, P>, deps?: Path<T>[]) => {
    form.setValue(name, value, { shouldDirty: true, shouldValidate: isSubmitted });
    if (isSubmitted && deps) void form.trigger(deps);
  };
}
