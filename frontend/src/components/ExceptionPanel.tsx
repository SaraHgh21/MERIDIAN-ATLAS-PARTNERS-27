import { useState } from 'react'
import type { BillingException } from '../types/billing'
import { useResolveException } from '../hooks/useBillingCycle'

const TYPE_LABELS: Record<string, string> = {
  amount_mismatch: 'Amount Mismatch',
  non_reimbursable: 'Non-Reimbursable',
  over_cap: 'Over Cap',
  missing_doc: 'Missing Document',
  currency_conversion: 'FX Conversion',
  hold_release: 'Hold Release',
  markup_required: 'Markup Required',
  mis_coded: 'Mis-coded Time',
  unknown: 'Unknown',
}

const SOURCE_BADGES: Record<string, string> = {
  contract: 'bg-blue-100 text-blue-800',
  pm_instruction: 'bg-purple-100 text-purple-800',
  prior_exception: 'bg-teal-100 text-teal-800',
  hitl: 'bg-gray-100 text-gray-700',
}

interface ExceptionCardProps {
  exc: BillingException
  cycleId: string
  selected: boolean
  onSelect: () => void
}

function ExceptionCard({ exc, cycleId, selected, onSelect }: ExceptionCardProps) {
  const [resolution, setResolution] = useState('')
  const resolver = useResolveException(cycleId)

  const handleResolve = () => {
    if (!resolution.trim()) return
    resolver.mutate({ exceptionId: exc.exception_id, resolution })
    setResolution('')
  }

  return (
    <div
      className={`border rounded-lg p-3 cursor-pointer transition-colors ${
        exc.auto_resolved && !exc.requires_hitl
          ? 'border-green-200 bg-green-50 opacity-75'
          : exc.requires_hitl
          ? 'border-amber-300 bg-amber-50'
          : 'border-gray-200 bg-white'
      } ${selected ? 'ring-2 ring-meridian-teal' : ''}`}
      onClick={onSelect}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-gray-900">
              {TYPE_LABELS[exc.exception_type] ?? exc.exception_type}
            </span>
            {exc.auto_resolved && !exc.requires_hitl && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-800 font-medium">
                Auto-resolved
              </span>
            )}
            {exc.requires_hitl && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                HITL Required
              </span>
            )}
          </div>
          <p className="text-xs text-gray-600 mt-1 line-clamp-2">{exc.description}</p>
          {exc.transaction_ids.length > 0 && (
            <p className="text-xs text-gray-400 mt-1">
              TX: {exc.transaction_ids.slice(0, 2).join(', ')}
              {exc.transaction_ids.length > 2 && ` +${exc.transaction_ids.length - 2} more`}
            </p>
          )}
        </div>

        {/* Confidence bar */}
        <div className="flex-shrink-0 text-right">
          <div className="text-xs text-gray-500">{Math.round(exc.confidence * 100)}%</div>
          <div className="w-16 bg-gray-100 rounded-full h-1.5 mt-1">
            <div
              className={`h-1.5 rounded-full ${
                exc.confidence > 0.8 ? 'bg-green-500' : exc.confidence > 0.5 ? 'bg-amber-400' : 'bg-red-400'
              }`}
              style={{ width: `${exc.confidence * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Resolution */}
      {exc.resolution && (
        <div className="mt-2 pt-2 border-t border-gray-100">
          <p className="text-xs text-gray-700">{exc.resolution}</p>
          {exc.resolution_source && (
            <span className={`inline-flex mt-1 px-1.5 py-0.5 rounded text-xs font-medium ${
              SOURCE_BADGES[exc.resolution_source] ?? 'bg-gray-100 text-gray-600'
            }`}>
              {exc.resolution_source.replace('_', ' ')}
            </span>
          )}
        </div>
      )}

      {/* HITL resolution form */}
      {exc.requires_hitl && selected && (
        <div className="mt-3 pt-3 border-t border-amber-200" onClick={(e) => e.stopPropagation()}>
          <textarea
            className="w-full text-xs border border-gray-300 rounded p-2 resize-none focus:outline-none focus:ring-1 focus:ring-meridian-teal"
            rows={3}
            placeholder="Enter your resolution decision..."
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
          />
          <button
            className="mt-2 px-3 py-1.5 text-xs font-medium bg-meridian-teal text-white rounded hover:bg-teal-700 disabled:opacity-50"
            onClick={handleResolve}
            disabled={!resolution.trim() || resolver.isPending}
          >
            {resolver.isPending ? 'Saving...' : 'Submit Resolution'}
          </button>
        </div>
      )}
    </div>
  )
}

interface Props {
  exceptions: BillingException[]
  cycleId: string
}

export default function ExceptionPanel({ exceptions, cycleId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  if (exceptions.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-400">
        No exceptions found yet
      </div>
    )
  }

  const pending = exceptions.filter((e) => e.requires_hitl)
  const resolved = exceptions.filter((e) => !e.requires_hitl)

  return (
    <div className="space-y-4">
      <div className="flex gap-4 text-sm">
        <span className="text-amber-700 font-medium">{pending.length} pending HITL</span>
        <span className="text-green-700 font-medium">{resolved.length} auto-resolved</span>
      </div>

      {pending.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            Requires Human Review
          </h3>
          <div className="space-y-2">
            {pending.map((exc) => (
              <ExceptionCard
                key={exc.exception_id}
                exc={exc}
                cycleId={cycleId}
                selected={selectedId === exc.exception_id}
                onSelect={() => setSelectedId(exc.exception_id === selectedId ? null : exc.exception_id)}
              />
            ))}
          </div>
        </div>
      )}

      {resolved.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            Auto-Resolved
          </h3>
          <div className="space-y-2">
            {resolved.map((exc) => (
              <ExceptionCard
                key={exc.exception_id}
                exc={exc}
                cycleId={cycleId}
                selected={false}
                onSelect={() => {}}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
