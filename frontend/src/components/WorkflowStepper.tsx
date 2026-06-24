import type { CycleStatus } from '../types/billing'

interface Step {
  number: number
  label: string
  changed: boolean
  badge: 'agent' | 'hitl' | 'auto' | 'same'
  description: string
  futureDescription: string
}

const STEPS: Step[] = [
  { number: 1, label: 'Time & Expense Capture', changed: false, badge: 'same',
    description: 'Staff log time and expenses in SAP',
    futureDescription: 'Unchanged — SAP remains system of record' },
  { number: 2, label: 'Draft Invoice Generated', changed: false, badge: 'agent',
    description: 'SAP batch generates draft invoice',
    futureDescription: 'Agent immediately ingests draft for pre-processing' },
  { number: 3, label: 'Backup Doc Collation', changed: true, badge: 'agent',
    description: 'Analyst manually pulls 30–80 docs from SharePoint',
    futureDescription: 'Document Agent retrieves and extracts all backup docs automatically' },
  { number: 4, label: 'Reconciliation', changed: true, badge: 'hitl',
    description: 'Analyst manually checks invoice vs transactions vs docs line-by-line',
    futureDescription: 'Reconciliation Agent performs two-way match; analyst reviews exceptions only' },
  { number: 5, label: 'Exception Triage', changed: true, badge: 'agent',
    description: 'Analyst investigates each anomaly from scratch each cycle',
    futureDescription: 'Exception Agent auto-resolves known types using knowledge store; novel cases escalated' },
  { number: 6, label: 'Send for First Review', changed: false, badge: 'agent',
    description: 'Analyst manually assembles and routes package via email',
    futureDescription: 'Agent auto-assembles and routes with structured exception summary' },
  { number: 7, label: 'PFA Review', changed: false, badge: 'hitl',
    description: 'Project Finance Analyst reviews manually',
    futureDescription: 'PFA receives structured package with pre-resolved items flagged' },
  { number: 8, label: 'Project Lead Review', changed: true, badge: 'hitl',
    description: 'PL instructions arrive on any channel, not captured centrally',
    futureDescription: 'Instruction Capture Agent writes all PL decisions to knowledge store' },
  { number: 9, label: 'SAP Adjustments', changed: true, badge: 'hitl',
    description: 'Analyst manually executes each adjustment, triggering full re-validation',
    futureDescription: 'Agent executes approved adjustments in one batched operation; analyst confirms first' },
  { number: 10, label: 'Release & Deliver', changed: false, badge: 'auto',
    description: 'Analyst releases invoice and archives package',
    futureDescription: 'Delivery Agent releases via correct channel with full audit trail' },
  { number: 11, label: 'Dispute & Lookback', changed: true, badge: 'auto',
    description: 'Analyst trawls emails, Teams, SAP notes to reconstruct decisions',
    futureDescription: 'Every decision logged to knowledge store — dispute response is a query, not a trawl' },
]

const STATUS_TO_ACTIVE: Record<CycleStatus, number> = {
  initializing: 0,
  processing_documents: 3,
  reconciling: 4,
  resolving_exceptions: 5,
  preparing_adjustments: 9,
  awaiting_approval: 9,
  complete: 11,
  error: 0,
}

const BADGE_CLASSES: Record<Step['badge'], string> = {
  agent: 'bg-purple-100 text-purple-800',
  hitl: 'bg-amber-100 text-amber-800',
  auto: 'bg-green-100 text-green-800',
  same: 'bg-gray-100 text-gray-600',
}

const BADGE_LABELS: Record<Step['badge'], string> = {
  agent: 'Agent',
  hitl: 'HITL',
  auto: 'Auto',
  same: 'No change',
}

interface Props {
  status: CycleStatus
  progress: number
}

export default function WorkflowStepper({ status, progress }: Props) {
  const activeStep = STATUS_TO_ACTIVE[status] ?? 0

  return (
    <div className="space-y-1">
      {STEPS.map((step) => {
        const isActive = step.number === activeStep
        const isDone = step.number < activeStep || status === 'complete'

        return (
          <div
            key={step.number}
            className={`flex gap-3 p-3 rounded-lg transition-colors ${
              step.changed ? 'border-l-4 border-meridian-teal' : 'border-l-4 border-gray-200'
            } ${isActive ? 'bg-meridian-teal-light' : 'bg-white'}`}
          >
            {/* Step number */}
            <div className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold ${
              isDone
                ? 'bg-meridian-teal text-white'
                : isActive
                ? 'bg-meridian-teal text-white ring-2 ring-meridian-teal ring-offset-2'
                : 'bg-gray-100 text-gray-500'
            }`}>
              {isDone ? '✓' : step.number}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-gray-900">{step.label}</span>
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${BADGE_CLASSES[step.badge]}`}>
                  {BADGE_LABELS[step.badge]}
                </span>
                {isActive && (
                  <span className="text-xs text-meridian-teal font-medium animate-pulse">
                    ● Running
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">
                {step.changed ? step.futureDescription : step.description}
              </p>
            </div>
          </div>
        )
      })}

      {/* Progress bar */}
      <div className="mt-3 px-1">
        <div className="flex justify-between text-xs text-gray-500 mb-1">
          <span>Pipeline progress</span>
          <span>{progress}%</span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-2">
          <div
            className="bg-meridian-teal h-2 rounded-full transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  )
}
