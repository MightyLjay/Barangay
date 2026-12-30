import { useTranslation } from 'react-i18next';
import { TABLE_HEAD } from '../components/formStyles';
import { formatCount } from '../lib/format';
import './numbers.css';

/** What a table of numbers needs side by side, in the longer of the two languages. */
const WIDTHS = {
  many: 'numbers-many', // five or six columns
  few: 'numbers-few', // up to three
};

/**
 * Numbers by barangay or by need. Where the columns don't fit (every phone, and a narrow card on a
 * laptop), a row becomes its name with every number and what it counts written under it, so no
 * number hides behind a sideways swipe. numbers.css says where that is; paper keeps the columns.
 */
export function NumbersTable<Key extends string>({
  labelledBy,
  rowHead,
  columns,
  rows,
  dense = false,
}: {
  labelledBy: string;
  rowHead: string;
  columns: readonly (readonly [Key, string])[];
  rows: {
    id: string | number;
    name: string;
    values: Record<NoInfer<Key>, number>;
    strong?: NoInfer<Key>;
  }[];
  /** Less air between the rows, more on paper: the report. */
  dense?: boolean;
}) {
  const { i18n } = useTranslation();
  const pad = dense ? 'py-2 print:py-1' : 'py-3';
  return (
    <div className="@container">
      <table
        aria-labelledby={labelledBy}
        className={`w-full border-collapse text-base ${columns.length > 3 ? WIDTHS.many : WIDTHS.few}`}
      >
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="py-2 pr-3 font-normal print:py-1 print:pr-0">
              {rowHead}
            </th>
            {columns.map(([key, label]) => (
              <th
                key={key}
                scope="col"
                className="py-2 pl-3 text-right font-normal print:py-1 print:pl-2"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={`border-b border-rule ${dense ? '' : 'last:border-0'}`}>
              <th scope="row" className={`${pad} pr-3 text-left font-semibold print:pr-0`}>
                {row.name}
              </th>
              {columns.map(([key, label]) => (
                <td key={key} className={`${pad} pl-3 text-right tabular-nums print:pl-2`}>
                  <span
                    className={
                      row.strong === key ? 'text-xl leading-none font-bold' : 'numbers-value'
                    }
                  >
                    {formatCount(row.values[key], i18n.language)}
                  </span>{' '}
                  {/* The column's head already says it to a screen reader. */}
                  <span aria-hidden="true" className="numbers-label">
                    {label}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
