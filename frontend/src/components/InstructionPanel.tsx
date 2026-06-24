import type { InstructionRule } from '../types/billing'
import { useInstructions } from '../hooks/useBillingCycle'

interface InstructionPanelProps {
  cycleId: string
}

const RULE_TYPE_LABEL: Record<string, string> = {
  expense_grouping: 'Grouping',
  expense_policy: 'Policy',
  override: 'Override',
  exclusion: 'Exclusion',
  billing_rule: 'Billing Rule',
}

const RULE_TYPE_COLOR: Record<string, string> = {
  expense_grouping: 'bg-blue-100 text-blue-800',
  expense_policy: 'bg-purple-100 text-purple-800',
  override: 'bg-amber-100 text-amber-800',
  exclusion: 'bg-red-100 text-red-800',
  billing_rule: 'bg-teal-100 text-teal-800',
}

const APPLIES_COLOR: Record<string, string> = {
  meals: 'text-orange-600',
  lodging: 'text-blue-600',
  labour: 'text-purple-600',
  subcontractor: 'text-teal-600',
  expenses: 'text-gray-600',
  all: 'text-gray-500',
}

function RuleCard({ rule }: { rule: InstructionRule }) {
  const typeColor = RULE_TYPE_COLOR[rule.rule_type] ?? 'bg-gray-100 text-gray-700'
  const applyColor = APPLIES_COLOR[rule.applies_to] ?? 'text-gray-500'

  return (
    <div className={`rounded-lg border p-3 ${rule.recurring ? 'border-teal-200 bg-teal-50' : 'border-amber-200 bg-amber-50'}`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${typeColor}`}>
            {RULE_TYPE_LABEL[rule.rule_type] ?? rule.rule_type}
          </span>
          <span className={`text-xs font-medium ${applyColor}`}>
            {rule.applies_to}
          </span>
        </div>
        <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-medium ${
          rule.recurring
            ? 'bg-teal-600 text-white'
            : 'bg-amber-500 text-white'
        }`}>
          {rule.recurring ? 'Standing' : 'One-off'}
        </span>
      </div>
      <p className="text-sm text-gray-800 leading-snug">{rule.rule_text}</p>
      <div className="mt-2 text-xs text-gray-400">
        Source: {rule.source_channel} · {rule.source_date}
      </div>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-3">
      {[...Array(5)].map((_, i) => <div key={i} className="bg-gray-100 rounded-lg h-20" />)}
    </div>
  )
}

export default function InstructionPanel({ cycleId }: InstructionPanelProps) {
  const { data: rules, isLoading, error } = useInstructions(cycleId)

  if (isLoading) return <Skeleton />
  if (error || !rules) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-gray-400">
        Instructions available once processing completes
      </div>
    )
  }

  const standing = rules.filter((r) => r.recurring)
  const oneoff = rules.filter((r) => !r.recurring)

  return (
    <div className="space-y-5">
      {/* Summary banner */}
      <div className="bg-teal-50 border border-teal-200 rounded-xl p-4">
        <div className="text-sm font-semibold text-teal-900 mb-1">
          Knowledge store updated — {rules.length} instructions captured
        </div>
        <div className="text-xs text-teal-700">
          <span className="font-medium">{standing.length} standing rules</span> will auto-apply on every future cycle.{' '}
          <span className="font-medium">{oneoff.length} one-off overrides</span> applied to this cycle only.
          Instructions are sourced from PM emails — no manual encoding required.
        </div>
      </div>

      {/* Standing rules */}
      {standing.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-teal-500 inline-block" />
            Standing Rules — apply every cycle ({standing.length})
          </h3>
          <div className="space-y-2">
            {standing.map((r) => <RuleCard key={r.rule_id} rule={r} />)}
          </div>
        </div>
      )}

      {/* One-off overrides */}
      {oneoff.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
            One-off Overrides — this cycle only ({oneoff.length})
          </h3>
          <div className="space-y-2">
            {oneoff.map((r) => <RuleCard key={r.rule_id} rule={r} />)}
          </div>
        </div>
      )}

      <div className="text-xs text-gray-400 pt-1">
        Standing rules are indexed to the RAG knowledge store and will surface during future
        exception resolution without analyst re-entry. This is how HITL volume compounds downward
        over successive billing cycles.
      </div>
    </div>
  )
}
