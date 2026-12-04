import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/base/table/table";
import { cx } from "@/utils/cx";

interface DataTableProps<T> {
  data: T[];
  columns: { key: keyof T; label: string }[];
  className?: string;
}

export function DataTable<T>({ data, columns, className }: DataTableProps<T>) {
  return (
    <Table
      aria-label="Data table"
      selectionMode="none"
      containerClassName={cx("rounded-xl border border-border-table", className)}
    >
      <TableHeader>
        {columns.map((col, colIdx) => (
          <TableColumn
            key={String(col.key)}
            id={String(col.key)}
            isRowHeader={colIdx === 0}
          >
            {col.label}
          </TableColumn>
        ))}
      </TableHeader>
      <TableBody>
        {data.map((row, rowIdx) => (
          <TableRow key={rowIdx} id={String(rowIdx)}>
            {columns.map((col) => (
              <TableCell key={String(col.key)}>{String(row[col.key])}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
