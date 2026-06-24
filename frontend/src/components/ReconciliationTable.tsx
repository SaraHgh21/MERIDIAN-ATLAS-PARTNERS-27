import { useState } from 'react'
import type { ReconciliationReport } from '../types/billing'

const STATUS_BADGE: Record<string, string> = {
  matched: 'bg-green-100 text-green-800',
  mismatch: 'bg-red-100 text-red-700',
  missing_doc: 'bg-amber-100 text-amber-800',
  non_reimbursable: 'bg-red-100 text-red-700',
  over_cap: 'bg-orange-100 text-orange-800',
  missing_tx: 'bg-gray-100 text-gray-600',
}

const STATUS_LABEL: Record<string, string> = {
  matched: 'Matched',
  mismatch: 'Mismatch',
  missing_doc: 'Missing Doc',
  non_reimbursable: 'Non-Reimbursable',
  over_cap: 'Over Cap',
  missing_tx: 'Missing TX',
}

type SortKey = 'status' | 'sap_amount' | 'confidence'

interface Props {
  report: ReconciliationReport
}

export default function ReconciliationTable({ report }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('status')
  const [filterStatus, setFilterStatus] = useState<string>('all')

  const filtered = report.items.filter(
    (item) => filterStatus === 'all' || item.status === filterStatus,
  )

  const sorted = [...filtered].sort((a, b) => {
    if (sortKey === 'status') return a.status.localeCompare(b.status)
    if (sortKey === 'sap_amount') return b.sap_amount - a.sap_amount
    return b.confidence - a.confidence
  })

  return (
    <div className="space-y-3">
      {/* Summary row */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total', value: report.total_items, color: 'text-gray-900' },
          { label: 'Matched', value: report.matched, color: 'text-green-700' },
          { label: 'Flagged', value: report.mismatched, color: 'text-red-700' },
          { label: 'Missing Docs', value: report.missing_docs, color: 'text-amber-700' },
        ].map((s) => (
          <div key={s.label} className="bg-gray-50 rounded-lg p-3 text-center">
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-xs text-gray-500 mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Summary text */}
      {report.summary && (
        <div className="bg-blue-50 rounded-lg p-3 text-xs text-blue-900 leading-relaxed">
          {report.summary}
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        {['all', 'matched', 'mismatch', 'missing_doc', 'non_reimbursable', 'over_cap'].map((s) => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`px-2.5 py-1 text-xs rounded-full transition-colors ${
              filterStatus === s
                ? 'bg-meridian-teal text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {s === 'all' ? 'All' : STATUS_LABEL[s]}
          </button>
        ))}
        <select
          className="ml-auto text-xs border border-gray-200 rounded px-2 py-1"
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
        >
          <option value="status">Sort by Status</option>
          <option value="sap_amount">Sort by Amount</option>
          <option value="confidence">Sort by Confidence</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-3 py-2 font-medium text-gray-600">Transaction</th>
              <th className="text-left px-3 py-2 font-medium text-gray-600">Description</th>
              <th className="text-right px-3 py-2 font-medium text-gray-600">SAP Amount</th>
              <th className="text-right px-3 py-2 font-medium text-gray-600">Doc Amount</th>
              <th className="text-left px-3 py-2 font-medium text-gray-600">Doc ID</th>
              <th className="text-center px-3 py-2 font-medium text-gray-600">Status</th>
              <th className="text-center px-3 py-2 font-medium text-gray-600">Conf.</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((item, i) => (
              <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-3 py-2 font-mono text-gray-700">{item.transaction_id}</td>
                <td className="px-3 py-2 text-gray-600 max-w-xs truncate" title={item.description}>
                  {item.description}
                </td>
                <td className="px-3 py-2 text-right font-mono">${item.sap_amount.toFixed(2)}</td>
                <td className="px-3 py-2 text-right font-mono text-gray-500">
                  {item.doc_amount != null ? `$${item.doc_amount.toFixed(2)}` : '—'}
                </td>
                <td className="px-3 py-2 font-mono text-gray-500">{item.doc_id ?? '—'}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${STATUS_BADGE[item.status] ?? 'bg-gray-100 text-gray-600'}`}>
                    {STATUS_LABEL[item.status] ?? item.status}
                  </span>
                </td>
                <td className="px-3 py-2 text-center">
                  <div className="flex items-center justify-center gap-1">
                    <div className="w-8 bg-gray-100 rounded-full h-1">
                      <div
                        className={`h-1 rounded-full ${item.confidence > 0.8 ? 'bg-green-500' : item.confidence > 0.5 ? 'bg-amber-400' : 'bg-red-400'}`}
                        style={{ width: `${item.confidence * 100}%` }}
                      />
                    </div>
                    <span className="text-gray-500">{Math.round(item.confidence * 100)}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <div className="text-center py-8 text-sm text-gray-400">No items match filter</div>
        )}
      </div>

      {/* Notes for flagged items */}
      {sorted.filter((i) => i.notes && i.status !== 'matched').length > 0 && (
        <div className="space-y-1">
          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Agent Notes</h4>
          {sorted
            .filter((i) => i.notes && i.status !== 'matched')
            .map((item, i) => (
              <div key={i} className="bg-gray-50 rounded p-2 text-xs text-gray-700">
                <span className="font-mono text-gray-500">{item.transaction_id}: </span>
                {item.notes}
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
