// One series over time, as columns. Every column that has a value carries it on its cap, so there is no value axis to
// read across; pointing at a column says more. The same figures are a table for screen readers. Time runs left to
// right in both languages.

export interface ChartColumn {
  key: string;
  /** Under the column: short ("Dec"). */
  tick: string;
  /** The full name of the point: "December 2026". */
  label: string;
  value: number;
  /** The value on the cap: short. */
  cap: string;
  /** What pointing at the column says, after its name. */
  detail: string;
}

interface ColumnChartProps {
  /** Names the chart and its table. */
  label: string;
  /** The heads of the table's two columns. */
  heads: readonly [string, string];
  columns: readonly ChartColumn[];
}

const PLOT_PX = 132;
const MIN_COLUMN_PX = 3;

export function ColumnChart({ label, heads, columns }: ColumnChartProps) {
  const most = Math.max(0, ...columns.map((column) => column.value));
  return (
    <div>
      <div aria-hidden="true" dir="ltr" className="flex items-end border-b border-line-strong pt-5" style={{ height: PLOT_PX + 20 }}>
        {columns.map((column) => (
          // The whole slot is the target, so that a low column is as easy to point at as a high one.
          <div key={column.key} className="group/column relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
            {column.value > 0 && (
              <>
                <span dir="auto" className="tabular mb-1 whitespace-nowrap text-2xs font-medium text-muted">{column.cap}</span>
                <span
                  className="block w-3/5 max-w-6 rounded-t-xs bg-chart transition-[filter] transition-ui group-hover/column:brightness-90"
                  style={{ height: Math.max(MIN_COLUMN_PX, (column.value / most) * (PLOT_PX - 20)) }}
                />
              </>
            )}
            <span dir="auto" className="pointer-events-none absolute bottom-full left-1/2 z-10 w-max max-w-48 -translate-x-1/2 rounded-control bg-fg px-2 py-1 text-center text-xs text-surface opacity-0 shadow-e2 transition-opacity transition-ui group-hover/column:opacity-100">
              <b className="block font-semibold">{column.detail}</b>{column.label}
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden="true" dir="ltr" className="flex pt-1.5">
        {columns.map((column) => <span key={column.key} className="min-w-0 flex-1 truncate text-center text-2xs text-subtle">{column.tick}</span>)}
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead><tr><th scope="col">{heads[0]}</th><th scope="col">{heads[1]}</th></tr></thead>
        <tbody>{columns.map((column) => <tr key={column.key}><th scope="row">{column.label}</th><td>{column.detail}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
