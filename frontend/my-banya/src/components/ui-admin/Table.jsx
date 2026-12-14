function Table({ columns, children, className = '' }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            {columns.map((col) => (
              <th key={col.key || col} className={`px-3 py-2 ${col.className || ''}`}>
                {col.label || col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Tr({ onClick, className = '', children }) {
  return (
    <tr
      onClick={onClick}
      className={`${onClick ? 'cursor-pointer hover:bg-gray-50' : ''} ${className}`}
    >
      {children}
    </tr>
  );
}

export function Td({ className = '', children, ...rest }) {
  return (
    <td className={`px-3 py-2.5 align-middle ${className}`} {...rest}>
      {children}
    </td>
  );
}

export default Table;
