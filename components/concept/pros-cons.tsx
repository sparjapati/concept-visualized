/** Strengths and weaknesses side by side: one line each, or lists. */
export function ProsCons({
  pros,
  cons,
  prosLabel = "Pros",
  consLabel = "Cons",
}: {
  pros: React.ReactNode;
  cons: React.ReactNode;
  prosLabel?: string;
  consLabel?: string;
}) {
  return (
    <dl className="grid gap-3 text-sm leading-6 sm:grid-cols-2">
      <div className="rounded-xl border border-l-4 border-l-flow-success p-3">
        <dt className="font-medium text-flow-success">{prosLabel}</dt>
        <dd className="text-muted-foreground">{pros}</dd>
      </div>
      <div className="rounded-xl border border-l-4 border-l-flow-failure p-3">
        <dt className="font-medium text-flow-failure">{consLabel}</dt>
        <dd className="text-muted-foreground">{cons}</dd>
      </div>
    </dl>
  );
}
