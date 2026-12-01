import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type DataTableRow = { key: string; cells: React.ReactNode[] };

/**
 * A plain reference table (headers across the top, one row per item) for facts that don't need
 * a decision layout. Cells wrap; the first column is the row's heading. Scrolls sideways on
 * narrow screens rather than squashing.
 */
export function DataTable({ columns, rows, caption }: { columns: React.ReactNode[]; rows: DataTableRow[]; caption?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        {caption && <caption className="sr-only">{caption}</caption>}
        <TableHeader className="bg-muted/50">
          <TableRow>
            {columns.map((column, i) => (
              <TableHead key={i} className="whitespace-normal">
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key} className="hover:bg-transparent">
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <TableHead key={i} scope="row" className="h-auto py-2 align-top font-medium whitespace-normal text-foreground">
                    {cell}
                  </TableHead>
                ) : (
                  <TableCell key={i} className="align-top whitespace-normal">
                    {cell}
                  </TableCell>
                ),
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
