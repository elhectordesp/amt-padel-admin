import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";

/** Lo que tarda una pantalla en llegar, con su forma (spec §4.16). */
export default function PanelLoading() {
  return (
    <PageContainer>
      <div className="space-y-4">
        <Skeleton variant="block" />
        <Skeleton variant="table" />
      </div>
    </PageContainer>
  );
}
