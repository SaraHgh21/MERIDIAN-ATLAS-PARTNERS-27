export interface DocumentSummary {
  doc_id: string
  filename: string
  doc_type: string
  linked_transactions: string[]
  extracted_amount: number | null
  currency: string
  issues: string[]
  ocr_quality: 'clean' | 'partial' | 'unreadable'
  raw_content: string
}

export interface ReconciliationItem {
  transaction_id: string
  description: string
  sap_amount: number
  doc_amount: number | null
  doc_id: string | null
  status: 'matched' | 'mismatch' | 'missing_doc' | 'missing_tx' | 'non_reimbursable' | 'over_cap'
  confidence: number
  notes: string
}

export interface ReconciliationReport {
  cycle_id: string
  total_items: number
  matched: number
  mismatched: number
  missing_docs: number
  items: ReconciliationItem[]
  summary: string
}

export interface BillingException {
  exception_id: string
  exception_type: string
  description: string
  transaction_ids: string[]
  doc_ids: string[]
  auto_resolved: boolean
  resolution: string | null
  resolution_source: string | null
  requires_hitl: boolean
  confidence: number
}

export interface AdjustmentItem {
  adjustment_id: string
  transaction_id: string
  adjustment_type: string
  original_amount: number
  adjusted_amount: number
  reason: string
  approved: boolean
}

export interface AdjustmentManifest {
  cycle_id: string
  adjustments: AdjustmentItem[]
  total_original: number
  total_adjusted: number
  net_change: number
}

export interface AgentLog {
  agent_name: string
  timestamp: string
  message: string
  level: 'info' | 'warning' | 'success' | 'error'
}

export interface InstructionRule {
  rule_id: string
  project_id: string
  rule_type: 'expense_grouping' | 'expense_policy' | 'override' | 'exclusion' | 'billing_rule'
  rule_text: string
  source_channel: string
  source_date: string
  recurring: boolean
  applies_to: string
}

export interface KpiMetrics {
  cycle_id: string
  extraction_accuracy: number
  auto_resolution_rate: number
  hitl_rate: number
  documents_processed: number
  exceptions_total: number
  exceptions_auto: number
  exceptions_hitl: number
  estimated_hours_saved_per_invoice: number
  estimated_annual_saving_usd: number
  baseline_hours_per_invoice: number
  automated_hours_per_invoice: number
  instructions_captured: number
  standing_rules: number
}

export type CycleStatus =
  | 'initializing'
  | 'processing_documents'
  | 'reconciling'
  | 'resolving_exceptions'
  | 'preparing_adjustments'
  | 'awaiting_approval'
  | 'complete'
  | 'error'

export interface BillingCycleState {
  cycle_id: string
  status: CycleStatus
  progress: number
  agent_logs: AgentLog[]
  document_summaries: DocumentSummary[]
  reconciliation_report: ReconciliationReport | null
  exceptions: BillingException[]
  adjustment_manifest: AdjustmentManifest | null
  final_invoice_amount: number | null
  error: string | null
}
