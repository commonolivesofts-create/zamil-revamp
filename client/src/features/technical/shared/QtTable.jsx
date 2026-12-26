// A read-only table of the drawer and the print sheet: { title, columns, rows }.
// A '#' column holds the row numbers.
const numberClass = (column) => (column === '#' ? 'zrv-qt-table__n' : undefined)

export function QtTable({ table }) {
  return (
    <div className="zrv-qt-tablewrap">
      <table className="zrv-qt-table">
        <caption>{table.title}</caption>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col" className={numberClass(column)}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, position) => (
                <td key={position} className={numberClass(table.columns[position])}>
                  {cell || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
