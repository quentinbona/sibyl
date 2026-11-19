import type { ReactNode } from 'react';

export interface DataTableColumn<Row> {
  key: string;
  label: string;
  render: (row: Row) => ReactNode;
}

interface DataTableProps<Row> {
  rows: Row[];
  columns: DataTableColumn<Row>[];
  getKey: (row: Row) => string;
  caption: string;
}

export function DataTable<Row>({ rows, columns, getKey, caption }: DataTableProps<Row>) {
  return <div className="table-wrap"><table>
    <caption>{caption}</caption>
    <thead><tr>{columns.map(column => <th key={column.key}>{column.label}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={getKey(row)}>{columns.map(column => <td key={column.key}>{column.render(row)}</td>)}</tr>)}</tbody>
  </table></div>;
}
