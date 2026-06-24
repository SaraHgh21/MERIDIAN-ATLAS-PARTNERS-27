import type { KpiMetrics } from '../types/billing'
import { useKpis } from '../hooks/useBillingCycle'

interface KpiDashboardProps {
  cycleId: string
}

const TARGET_EXTRACTION = 0.90
const TARGET_AUTO_RESOLUTION = 0.55
const MONTHLY_INVOICES = 8_000

function ProgressBar({ value, target, color }: { value: number; target: number; color: string }) {
  const pct = Math.min(value * 100, 100)
  const tPct = Math.min(target * 100, 100)
  return (
    <div className="relative h-2 bg-gray-100 rounded-full mt-2">
      <div
        className={`h-2 rounded-full transition-all duration-700 ${color}`}
        style={{ width: `${pct}%` }}
      />
      {/* Target marker */}
      <div
        className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-gray-400"
        style={{ left: `${tPct}%` }}
        title={`Target: ${Math.round(tPct)}%`}
      />
    </div>
  )
}

function KpiCard({
  title, value, subtitle, color, progress, target, progressColor,
}: {
  title: string
  value: string
  subtitle: string
  color: string
  progress?: number
  target?: number
  progressColor?: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">{title}</div>
      <div className={`text-3xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-gray-500 mt-1">{subtitle}</div>
      {progress !== undefined && target !== undefined && progressColor && (
        <>
          <ProgressBar value={progress} target={target} color={progressColor} />
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>0%</span>
            <span className="text-gray-500">Target {Math.round(target * 100)}%</span>
            <span>100%</span>
          </div>
        </>
      )}
    </div>
  )
}

function BeforeAfterRow({
  step, before, after, automated,
}: {
  step: string; before: string; after: string; automated: boolean
}) {
  return (
    <div className="grid grid-cols-12 items-center gap-2 py-2 border-b border-gray-100 last:border-0 text-sm">
      <div className="col-span-5 text-gray-700">{step}</div>
      <div className="col-span-3 text-gray-500">{before}</div>
      <div className={`col-span-3 font-medium ${automated ? 'text-teal-700' : 'text-gray-700'}`}>{after}</div>
      <div className="col-span-1 flex justify-center">
        {automated && (
          <span className="w-5 h-5 rounded-full bg-teal-100 text-teal-700 text-xs flex items-center justify-center font-bold">A</span>
        )}
      </div>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="grid grid-cols-2 gap-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-gray-100 rounded-xl h-28" />
        ))}
      </div>
      <div className="bg-gray-100 rounded-xl h-40" />
    </div>
  )
}

export default function KpiDashboard({ cycleId }: KpiDashboardProps) {
  const { data: kpis, isLoading, error } = useKpis(cycleId)

  if (isLoading) return <Skeleton />
  if (error || !kpis) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-gray-400">
        KPIs available once processing completes
      </div>
    )
  }

  const annualM = (kpis.estimated_annual_saving_usd / 1_000_000).toFixed(1)
  const autoRate = Math.round(kpis.auto_resolution_rate * 100)
  const extractPct = Math.round(kpis.extraction_accuracy * 100)
  const annualHours = Math.round(kpis.estimated_hours_saved_per_invoice * MONTHLY_INVOICES * 12)

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4">
        <KpiCard
          title="Doc Extraction Accuracy"
          value={`${extractPct}%`}
          subtitle={`${kpis.documents_processed} documents — target ≥90%`}
          color={kpis.extraction_accuracy >= TARGET_EXTRACTION ? 'text-teal-700' : 'text-amber-600'}
          progress={kpis.extraction_accuracy}
          target={TARGET_EXTRACTION}
          progressColor={kpis.extraction_accuracy >= TARGET_EXTRACTION ? 'bg-teal-500' : 'bg-amber-400'}
        />
        <KpiCard
          title="Exceptions Auto-Resolved"
          value={`${autoRate}%`}
          subtitle={`${kpis.exceptions_auto} of ${kpis.exceptions_total} — target ≥55%`}
          color={kpis.auto_resolution_rate >= TARGET_AUTO_RESOLUTION ? 'text-teal-700' : 'text-amber-600'}
          progress={kpis.auto_resolution_rate}
          target={TARGET_AUTO_RESOLUTION}
          progressColor={kpis.auto_resolution_rate >= TARGET_AUTO_RESOLUTION ? 'bg-teal-500' : 'bg-amber-400'}
        />
        <KpiCard
          title="Analyst Hours Saved"
          value={`${kpis.estimated_hours_saved_per_invoice.toFixed(1)} hrs`}
          subtitle={`Per invoice · ${kpis.baseline_hours_per_invoice}h baseline → ${kpis.automated_hours_per_invoice}h with agents`}
          color="text-blue-700"
        />
        <KpiCard
          title="Est. Annual Saving (US T&M)"
          value={`$${annualM}M`}
          subtitle={`${annualHours.toLocaleString()} analyst-hours freed · ${MONTHLY_INVOICES.toLocaleString()} invoices/mo`}
          color="text-green-700"
        />
      </div>

      {/* Before / After comparison */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">
          Before vs. After — Invoice Steps 3–5 of 11
        </h3>
        <div className="grid grid-cols-12 gap-2 text-xs font-semibold text-gray-400 uppercase tracking-wide pb-2 border-b border-gray-200 mb-1">
          <div className="col-span-5">Step</div>
          <div className="col-span-3">Today</div>
          <div className="col-span-3">With Agents</div>
          <div className="col-span-1" />
        </div>
        <BeforeAfterRow step="Backup doc collation" before="3–4 hrs" after="~0 min" automated />
        <BeforeAfterRow step="SAP ↔ backup reconciliation" before="2–3 hrs" after="~10 min review" automated />
        <BeforeAfterRow step="Exception triage" before="1–2 hrs" after="~20 min HITL" automated />
        <BeforeAfterRow step="Adjustment manifest" before="30 min" after="~5 min confirm" automated />
        <BeforeAfterRow step="PM / PL email hunting" before="45–90 min" after="~0 min (captured)" automated />
        <div className="mt-3 pt-3 border-t border-gray-200 grid grid-cols-12 gap-2 text-sm font-semibold">
          <div className="col-span-5 text-gray-800">Total per invoice</div>
          <div className="col-span-3 text-red-600">~7–10 hrs</div>
          <div className="col-span-3 text-teal-700">~{kpis.automated_hours_per_invoice} hrs</div>
          <div className="col-span-1" />
        </div>
      </div>

      {/* Instructions captured callout */}
      <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-teal-600 text-white flex items-center justify-center text-sm font-bold shrink-0">
          {kpis.instructions_captured}
        </div>
        <div>
          <div className="text-sm font-semibold text-teal-900">
            {kpis.instructions_captured} instructions captured this cycle
          </div>
          <div className="text-xs text-teal-700 mt-0.5">
            {kpis.standing_rules} standing rules indexed to knowledge store — future cycles benefit automatically.
            This is the compounding advantage: each processed cycle reduces HITL volume.
          </div>
        </div>
      </div>
    </div>
  )
}
