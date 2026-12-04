export function ScanTable({ text }: { text: string }) {
  const rows = text.split('\n').map(row => row.split('\t'))
  return <div className="scan-table-scroll" tabIndex={0} role="region" aria-label="Table preview">
    <table><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody></table>
  </div>
}
