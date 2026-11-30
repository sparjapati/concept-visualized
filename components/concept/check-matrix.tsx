import { Check, X } from "lucide-react";

export type CheckMatrixRow = {
  label: string;
  detail?: string;
  /** Small print under the detail, e.g. why the criterion matters. */
  note?: string;
  /** Keyed by option key: whether that option meets the criterion. */
  values: Record<string, boolean>;
};

/** Criteria down the side, options across the top, a tick or cross in each cell. */
export type CheckMatrixOption = { key: string; label: React.ReactNode };

export function CheckMatrix({
  criterion,
  options,
  rows,
}: {
  criterion: string;
  options: CheckMatrixOption[];
  rows: CheckMatrixRow[];
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="p-3 font-medium">{criterion}</th>
            {options.map((option) => (
              <th key={option.key} className="p-3 text-center font-medium">
                {option.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t align-top">
              <td className="p-3">
                <p className="font-medium">{row.label}</p>
                {row.detail && <p className="text-muted-foreground">{row.detail}</p>}
                {row.note && <p className="mt-1 text-xs text-muted-foreground">{row.note}</p>}
              </td>
              {options.map(({ key }) => {
                const met = row.values[key];
                return (
                  <td key={key} className="p-3 text-center">
                    {met ? (
                      <Check aria-label="yes" className="mx-auto size-5 text-flow-success" />
                    ) : (
                      <X aria-label="no" className="mx-auto size-5 text-flow-failure" />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
