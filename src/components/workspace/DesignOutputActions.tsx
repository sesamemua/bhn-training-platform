import { ReviewOutputActions } from "./ReviewOutputActions";

export function DesignOutputActions({ id, round }: { id: string; round: number }) {
  const url = `/api/workspace/design-review/${encodeURIComponent(id)}/output?round=${round}`;
  return <ReviewOutputActions key={url} tool={{ kind: "pdf", url, round }} />;
}
