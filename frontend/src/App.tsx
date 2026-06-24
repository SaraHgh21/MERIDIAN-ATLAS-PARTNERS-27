import { useState } from 'react'
import { useStartBillingCycle, useBillingStatus } from './hooks/useBillingCycle'
import WorkflowStepper from './components/WorkflowStepper'
import AgentLog from './components/AgentLog'
import ExceptionPanel from './components/ExceptionPanel'
import ReconciliationTable from './components/ReconciliationTable'
import InvoiceSummary from './components/InvoiceSummary'
import KpiDashboard from './components/KpiDashboard'
import BusinessCase from './components/BusinessCase'
import InstructionPanel from './components/InstructionPanel'

type Tab = 'workflow' | 'log' | 'exceptions' | 'invoice' | 'kpis' | 'instructions' | 'business'

const TAB_LABELS: Record<Tab, string> = {
  workflow: 'Workflow',
  log: 'Agent Log',
  exceptions: 'Exceptions',
  invoice: 'Invoice',
  kpis: 'KPIs',
  instructions: 'Instructions',
  business: 'Business Case',
}

const STATUS_LABEL: Record<string, string> = {
  initializing: 'Initializing',
  processing_documents: 'Processing Documents',
  reconciling: 'Reconciling',
  resolving_exceptions: 'Resolving Exceptions',
  preparing_adjustments: 'Preparing Adjustments',
  awaiting_approval: 'Awaiting Approval',
  complete: 'Complete',
  error: 'Error',
}

// Tabs visible before a cycle runs (Business Case is always available)
const ALWAYS_TABS: Tab[] = ['business']
const CYCLE_TABS: Tab[] = ['workflow', 'log', 'exceptions', 'invoice', 'kpis', 'instructions']

export default function App() {
  const [cycleId, setCycleId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<Tab>('business')

  const startCycle = useStartBillingCycle()
  const { data: cycle, isLoading } = useBillingStatus(cycleId)

  const handleStart = () => {
    startCycle.mutate(undefined, {
      onSuccess: (data) => {
        setCycleId(data.cycle_id)
        setActiveTab('workflow')
      },
    })
  }

  const isProcessing = cycle && cycle.status !== 'complete' && cycle.status !== 'error'
  const hitlCount = cycle?.exceptions.filter((e) => e.requires_hitl).length ?? 0

  const visibleTabs: Tab[] = cycleId
    ? [...CYCLE_TABS, ...ALWAYS_TABS]
    : ALWAYS_TABS

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-meridian-teal rounded-lg flex items-center justify-center">
              <span className="text-white text-sm font-bold">M</span>
            </div>
            <div>
              <h1 className="text-lg font-semibold text-gray-900">Meridian Billing Agents</h1>
              <p className="text-xs text-gray-500">Multi-Agent RAG — Coastal Greenway Feasibility Study · April 2026</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {cycle && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Cycle: {cycle.cycle_id}</span>
                <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                  cycle.status === 'complete'
                    ? 'bg-green-100 text-green-800'
                    : cycle.status === 'error'
                    ? 'bg-red-100 text-red-800'
                    : 'bg-amber-100 text-amber-800'
                }`}>
                  {STATUS_LABEL[cycle.status] ?? cycle.status}
                </span>
              </div>
            )}
            <button
              onClick={handleStart}
              disabled={startCycle.isPending || !!isProcessing}
              className="px-4 py-2 text-sm font-medium bg-meridian-teal text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {startCycle.isPending ? 'Starting...' : isProcessing ? 'Processing...' : cycleId ? 'Reprocess' : 'Start Processing'}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {!cycleId && (
          <div className="grid grid-cols-12 gap-6">
            {/* Landing left — agent cards */}
            <div className="col-span-5">
              <div className="text-center py-8">
                <div className="w-16 h-16 bg-meridian-teal-light rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="text-3xl">⚙</span>
                </div>
                <h2 className="text-xl font-semibold text-gray-900 mb-2">Ready to process billing cycle</h2>
                <p className="text-gray-500 text-sm mb-6 max-w-md mx-auto">
                  Click "Start Processing" to run the multi-agent pipeline on April 2026.
                  Five agents will capture instructions, process documents, reconcile transactions,
                  resolve exceptions, and prepare adjustments.
                </p>
                <div className="grid grid-cols-1 gap-2 text-sm">
                  {[
                    { label: 'Instruction Capture Agent', color: 'bg-indigo-100 text-indigo-800', desc: 'Extracts PM/PL standing rules & overrides' },
                    { label: 'Document Agent', color: 'bg-blue-100 text-blue-800', desc: 'Parses & catalogues backup documents' },
                    { label: 'Reconciliation Agent', color: 'bg-purple-100 text-purple-800', desc: 'Two-way SAP vs backup match' },
                    { label: 'Exception Agent', color: 'bg-amber-100 text-amber-800', desc: 'Resolves flags via knowledge store' },
                    { label: 'Orchestrator', color: 'bg-teal-100 text-teal-800', desc: 'Coordinates full pipeline' },
                  ].map((a) => (
                    <div key={a.label} className="bg-white rounded-lg p-3 border border-gray-200 flex items-center gap-3 text-left">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium shrink-0 ${a.color}`}>{a.label}</span>
                      <p className="text-xs text-gray-500">{a.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Landing right — Business Case (always visible) */}
            <div className="col-span-7">
              <div className="bg-white rounded-xl border border-gray-200">
                <div className="flex border-b border-gray-200">
                  <button className="px-4 py-3 text-sm font-medium text-meridian-teal border-b-2 border-meridian-teal -mb-px">
                    Business Case
                  </button>
                </div>
                <div className="p-4">
                  <BusinessCase />
                </div>
              </div>
            </div>
          </div>
        )}

        {cycleId && (
          <div className="grid grid-cols-12 gap-6">
            {/* Left: Workflow stepper (always visible) */}
            <div className="col-span-3">
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <h2 className="text-sm font-semibold text-gray-900 mb-3">Billing Pipeline</h2>
                <WorkflowStepper
                  status={cycle?.status ?? 'initializing'}
                  progress={cycle?.progress ?? 0}
                />
                {cycle && cycle.status === 'complete' && (
                  <div className="mt-4 pt-4 border-t border-gray-100 space-y-2">
                    <div className="text-xs text-gray-500">Cycle summary</div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-gray-50 rounded p-2">
                        <div className="font-semibold text-gray-900">{cycle.document_summaries.length}</div>
                        <div className="text-gray-500">Documents</div>
                      </div>
                      <div className="bg-gray-50 rounded p-2">
                        <div className="font-semibold text-gray-900">{cycle.exceptions.length}</div>
                        <div className="text-gray-500">Exceptions</div>
                      </div>
                      <div className="bg-teal-50 rounded p-2">
                        <div className="font-semibold text-teal-700">{cycle.exceptions.filter((e) => e.auto_resolved).length}</div>
                        <div className="text-teal-600">Auto-resolved</div>
                      </div>
                      <div className="bg-amber-50 rounded p-2">
                        <div className="font-semibold text-amber-700">{hitlCount}</div>
                        <div className="text-amber-600">Need HITL</div>
                      </div>
                    </div>
                    {cycle.final_invoice_amount && (
                      <div className="bg-green-50 rounded p-2 text-xs">
                        <div className="text-green-600">Invoice amount</div>
                        <div className="font-bold text-green-800 text-base">${cycle.final_invoice_amount.toLocaleString()}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Tabs */}
            <div className="col-span-9">
              <div className="bg-white rounded-xl border border-gray-200">
                {/* Tab bar */}
                <div className="flex border-b border-gray-200 overflow-x-auto">
                  {visibleTabs.map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-4 py-3 text-sm font-medium transition-colors relative whitespace-nowrap ${
                        activeTab === tab
                          ? 'text-meridian-teal border-b-2 border-meridian-teal -mb-px'
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      {TAB_LABELS[tab]}
                      {tab === 'exceptions' && hitlCount > 0 && (
                        <span className="ml-1.5 px-1.5 py-0.5 bg-amber-500 text-white text-xs rounded-full">
                          {hitlCount}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="p-4">
                  {isLoading && !cycle && (
                    <div className="flex items-center justify-center h-32 text-sm text-gray-400">
                      Loading...
                    </div>
                  )}

                  {cycle && activeTab === 'workflow' && (
                    <div className="space-y-4">
                      {cycle.document_summaries.length > 0 && (
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                            Backup Documents
                          </h3>
                          <div className="grid grid-cols-3 gap-2 max-h-96 overflow-y-auto">
                            {cycle.document_summaries.map((doc) => (
                              <div key={doc.doc_id} className={`rounded p-2 text-xs border ${doc.issues.length > 0 ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-200'}`}>
                                <div className="font-medium text-gray-800">{doc.doc_id}</div>
                                <div className="text-gray-500">{doc.doc_type}</div>
                                {doc.extracted_amount != null && (
                                  <div className="text-gray-700">${doc.extracted_amount.toFixed(2)} {doc.currency}</div>
                                )}
                                {doc.issues.length > 0 && (
                                  <div className="text-amber-700 mt-1 leading-tight">! {doc.issues[0].slice(0, 60)}</div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {cycle.reconciliation_report && (
                        <ReconciliationTable report={cycle.reconciliation_report} />
                      )}
                    </div>
                  )}

                  {cycle && activeTab === 'log' && (
                    <AgentLog logs={cycle.agent_logs} />
                  )}

                  {cycle && activeTab === 'exceptions' && (
                    <ExceptionPanel exceptions={cycle.exceptions} cycleId={cycleId} />
                  )}

                  {cycle && activeTab === 'invoice' && (
                    cycle.adjustment_manifest ? (
                      <InvoiceSummary
                        manifest={cycle.adjustment_manifest}
                        finalAmount={cycle.final_invoice_amount}
                        exceptions={cycle.exceptions}
                        cycleId={cycleId}
                        status={cycle.status}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-48 text-sm text-gray-400">
                        Invoice will be available once processing completes
                      </div>
                    )
                  )}

                  {cycle && activeTab === 'kpis' && (
                    <KpiDashboard cycleId={cycleId} />
                  )}

                  {cycle && activeTab === 'instructions' && (
                    <InstructionPanel cycleId={cycleId} />
                  )}

                  {activeTab === 'business' && (
                    <BusinessCase />
                  )}

                  {cycle && cycle.status === 'error' && cycle.error && (
                    <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3">
                      <p className="text-sm font-medium text-red-800">Pipeline error</p>
                      <p className="text-xs text-red-700 mt-1 font-mono">{cycle.error}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
