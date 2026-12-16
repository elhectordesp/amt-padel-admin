import { TournamentFormEdit } from "@/components/admin/torneo-a/tournament-form-edit";

/**
 * «Editar liga» en el diseño nuevo (R3 E4): la misma pantalla que «Editar
 * torneo», que lee el tipo del propio torneo.
 */
export default async function EditarLigaAPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TournamentFormEdit id={id} />;
}
