import { useState } from 'react'

interface Scenario {
  label: string
  invoicesPerMonth: number
  analystRateUsd: number
  baselineHours: number
  automationPct: number
}

const PRESETS: Scenario[] = [
  { label: 'US T&M (conservative)', invoicesPerMonth: 4000, analystRateUsd: 36, baselineHours: 5, automationPct: 65 },
  { label: 'US T&M (full scope)', invoicesPerMonth: 8000, analystRateUsd: 36, baselineHours: 5, automationPct: 70 },
  { label: 'UK / EU (estimated)', invoicesPerMonth: 2500, analystRateUsd: 42, baselineHours: 6, automationPct: 60 },
]

function fmtUSD(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`
  return `$${n.toFixed(0)}`
}

function Slider({
  label, min, max, step, value, onChange, format,
}: {
  label: string; min: number; max: number; step: number; value: number
  onChange: (v: number) => void; format: (v: number) => string
}) {
  return (
    <div>
      <div className="flex justify-between mb-1">
        <span className="text-xs text-gray-600">{label}</span>
        <span className="text-xs font-semibold text-gray-900">{format(value)}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 accent-teal-600 cursor-pointer"
      />
    </div>
  )
}

export default function BusinessCase() {
  const [invoicesPerMonth, setInvoicesPerMonth] = useState(8000)
  const [analystRate, setAnalystRate] = useState(36)
  const [baselineHours, setBaselineHours] = useState(5)
  const [automationPct, setAutomationPct] = useState(70)

  const automatedHours = baselineHours * (1 - automationPct / 100)
  const hoursSaved = baselineHours - automatedHours
  const annualHoursSaved = hoursSaved * invoicesPerMonth * 12
  const annualSaving = annualHoursSaved * analystRate

  // Rough run cost: $0.003 per invoice (estimate for rule-based + optional LLM)
  const runCostPerInvoice = 0.003
  const annualRunCost = runCostPerInvoice * invoicesPerMonth * 12

  const netSaving = annualSaving - annualRunCost
  const roi = ((netSaving / Math.max(annualRunCost, 1)) * 100).toFixed(0)

  const applyPreset = (p: Scenario) => {
    setInvoicesPerMonth(p.invoicesPerMonth)
    setAnalystRate(p.analystRateUsd)
    setBaselineHours(p.baselineHours)
    setAutomationPct(p.automationPct)
  }

  return (
    <div className="space-y-5">
      {/* Presets */}
      <div>
        <div className="text-xs font-medium text-gray-500 mb-2">Quick scenario</div>
        <div className="flex gap-2 flex-wrap">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => applyPreset(p)}
              className="px-3 py-1.5 text-xs rounded-full border border-gray-200 hover:border-teal-500 hover:text-teal-700 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6">
        {/* Inputs */}
        <div className="space-y-4">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Parameters</div>
          <Slider
            label="Invoices processed / month"
            min={500} max={15000} step={500}
            value={invoicesPerMonth}
            onChange={setInvoicesPerMonth}
            format={(v) => v.toLocaleString()}
          />
          <Slider
            label="Analyst hourly rate (USD)"
            min={20} max={80} step={2}
            value={analystRate}
            onChange={setAnalystRate}
            format={(v) => `$${v}/hr`}
          />
          <Slider
            label="Current analyst hours per invoice"
            min={2} max={12} step={0.5}
            value={baselineHours}
            onChange={setBaselineHours}
            format={(v) => `${v} hrs`}
          />
          <Slider
            label="Automation reduction"
            min={30} max={90} step={5}
            value={automationPct}
            onChange={setAutomationPct}
            format={(v) => `${v}%`}
          />

          <div className="text-xs text-gray-400 pt-1">
            Automation % reflects steps 3–5 of 11 in the current billing workflow
            (doc collation, reconciliation, exception triage).
          </div>
        </div>

        {/* Results */}
        <div className="space-y-3">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Estimated impact</div>

          <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-center">
            <div className="text-xs text-green-700 font-medium">Annual analyst cost saving</div>
            <div className="text-4xl font-bold text-green-800 mt-1">{fmtUSD(annualSaving)}</div>
            <div className="text-xs text-green-600 mt-1">
              {Math.round(annualHoursSaved).toLocaleString()} analyst-hours freed per year
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-center">
              <div className="text-xs text-blue-600">Hours saved / invoice</div>
              <div className="text-xl font-bold text-blue-800">{hoursSaved.toFixed(1)}</div>
            </div>
            <div className="bg-teal-50 border border-teal-100 rounded-lg p-3 text-center">
              <div className="text-xs text-teal-600">System run cost / year</div>
              <div className="text-xl font-bold text-teal-800">{fmtUSD(annualRunCost)}</div>
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-gray-100">
                <tr>
                  <td className="py-1.5 text-gray-600">Gross saving</td>
                  <td className="py-1.5 text-right font-semibold text-green-700">{fmtUSD(annualSaving)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 text-gray-600">Run cost (agents)</td>
                  <td className="py-1.5 text-right text-red-600">−{fmtUSD(annualRunCost)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 font-semibold text-gray-800">Net saving</td>
                  <td className="py-1.5 text-right font-bold text-green-800">{fmtUSD(netSaving)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 text-gray-600">ROI</td>
                  <td className="py-1.5 text-right font-bold text-teal-700">{Number(roi).toLocaleString()}×</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="text-xs text-gray-400">
            Run cost estimated at $0.003/invoice (rule-based pipeline, no LLM API fees).
            With optional LLM augmentation: ~$0.05/invoice — still &gt;99% ROI.
          </div>
        </div>
      </div>
    </div>
  )
}
