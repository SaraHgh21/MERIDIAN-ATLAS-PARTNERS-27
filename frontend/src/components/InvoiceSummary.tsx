import type { AdjustmentManifest, BillingException } from '../types/billing'
import { useConfirmAdjustments } from '../hooks/useBillingCycle'

const ADJ_TYPE_LABEL: Record<string, string> = {
  exclude: 'Exclude',
  rate_override: 'Rate Override',
  split: 'Split',
  add_markup: 'Add Markup',
  fx_convert: 'FX Convert',
}

interface Props {
  manifest: AdjustmentManifest
  finalAmount: number | null
  exceptions: BillingException[]
  cycleId: string
  status: string
}

export default function InvoiceSummary({ manifest, finalAmount, exceptions, cycleId, status }: Props) {
  const confirm = useConfirmAdjustments(cycleId)
  const hitlPending = exceptions.filter((e) => e.requires_hitl).length
  const allConfirmed = manifest.adjustments.every((a) => a.approved)

  return (
    <div className="space-y-4">
      {/* Amount summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-gray-50 rounded-lg p-4 text-center">
          <div className="text-xs text-gray-500 mb-1">Original SAP Total</div>
          <div className="text-xl font-bold text-gray-900">
            ${manifest.total_original > 0 ? manifest.total_original.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '—'}
          </div>
        </div>
        <div className="bg-gray-50 rounded-lg p-4 text-center">
          <div className="text-xs text-gray-500 mb-1">Net Adjustments</div>
          <div className={`text-xl font-bold ${manifest.net_change < 0 ? 'text-red-600' : 'text-green-600'}`}>
            {manifest.net_change !== 0
              ? `${manifest.net_change < 0 ? '-' : '+'}$${Math.abs(manifest.net_change).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
              : '—'}
          </div>
        </div>
        <div className="bg-meridian-teal-light rounded-lg p-4 text-center border border-meridian-teal border-opacity-30">
          <div className="text-xs text-meridian-teal font-medium mb-1">Final Billable</div>
          <div className="text-xl font-bold text-gray-900">
            {finalAmount != null
              ? `$${finalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
              : '—'}
          </div>
        </div>
      </div>

      {/* HITL warning */}
      {hitlPending > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-center gap-2">
          <span className="text-amber-600 text-lg">⚠</span>
          <div>
            <p className="text-sm font-medium text-amber-800">
              {hitlPending} exception{hitlPending !== 1 ? 's' : ''} still require human review
            </p>
            <p className="text-xs text-amber-700">Resolve all exceptions before releasing the invoice</p>
          </div>
        </div>
      )}

      {/* Adjustments table */}
      <div>
        <h3 className="text-sm font-semibold text-gray-900 mb-2">
          Adjustment Manifest
          <span className="ml-2 text-xs font-normal text-gray-500">
            ({manifest.adjustments.length} item{manifest.adjustments.length !== 1 ? 's' : ''})
          </span>
        </h3>

        {manifest.adjustments.length === 0 ? (
          <div className="bg-gray-50 rounded-lg p-6 text-center text-sm text-gray-500">
            No adjustments prepared yet
          </div>
        ) : (
          <div className="rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left px-3 py-2 font-medium text-gray-600">ID</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-600">Transaction</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-600">Type</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-600">Reason</th>
                  <th className="text-center px-3 py-2 font-medium text-gray-600">Status</th>
                </tr>
              </thead>
              <tbody>
                {manifest.adjustments.map((adj) => (
                  <tr key={adj.adjustment_id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 font-mono text-gray-500">{adj.adjustment_id}</td>
                    <td className="px-3 py-2 font-mono text-gray-700">{adj.transaction_id}</td>
                    <td className="px-3 py-2">
                      <span className="px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded text-xs font-medium">
                        {ADJ_TYPE_LABEL[adj.adjustment_type] ?? adj.adjustment_type}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-600 max-w-xs truncate" title={adj.reason}>
                      {adj.reason}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {adj.approved ? (
                        <span className="px-1.5 py-0.5 bg-green-100 text-green-800 rounded text-xs font-medium">Approved</span>
                      ) : (
                        <span className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-xs font-medium">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex gap-3 justify-end pt-2">
        {!allConfirmed && manifest.adjustments.length > 0 && (
          <button
            onClick={() => confirm.mutate()}
            disabled={confirm.isPending || hitlPending > 0}
            className="px-4 py-2 text-sm font-medium bg-meridian-teal text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {confirm.isPending ? 'Confirming...' : 'Confirm All Adjustments'}
          </button>
        )}
        <button
          disabled={hitlPending > 0 || !allConfirmed || status !== 'complete'}
          className="px-4 py-2 text-sm font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Release Invoice
        </button>
      </div>
    </div>
  )
}
