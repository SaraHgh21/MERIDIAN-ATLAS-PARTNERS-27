from __future__ import annotations
from pydantic import BaseModel, Field
from typing import Optional


class DocumentSummary(BaseModel):
    doc_id: str
    filename: str
    doc_type: str
    linked_transactions: list[str] = Field(default_factory=list)
    extracted_amount: Optional[float] = None
    currency: str = "USD"
    issues: list[str] = Field(default_factory=list)
    ocr_quality: str = "clean"  # clean | partial | unreadable
    raw_content: str = ""


class TransactionRecord(BaseModel):
    transaction_id: str
    project_id: str
    type: str
    employee_id: str = ""
    role_code: str = ""
    description: str
    amount: float
    currency: str = "USD"
    hold_flag: bool = False
    hold_reason: Optional[str] = None
    note: Optional[str] = None


class ReconciliationItem(BaseModel):
    transaction_id: str
    description: str
    sap_amount: float
    doc_amount: Optional[float] = None
    doc_id: Optional[str] = None
    status: str  # matched | mismatch | missing_doc | missing_tx | non_reimbursable | over_cap
    confidence: float = 1.0
    notes: str = ""


class ReconciliationReport(BaseModel):
    cycle_id: str
    total_items: int = 0
    matched: int = 0
    mismatched: int = 0
    missing_docs: int = 0
    items: list[ReconciliationItem] = Field(default_factory=list)
    summary: str = ""


class BillingException(BaseModel):
    exception_id: str
    exception_type: str
    description: str
    transaction_ids: list[str] = Field(default_factory=list)
    doc_ids: list[str] = Field(default_factory=list)
    auto_resolved: bool = False
    resolution: Optional[str] = None
    resolution_source: Optional[str] = None  # contract | pm_instruction | prior_exception | hitl
    requires_hitl: bool = True
    confidence: float = 0.0


class AdjustmentItem(BaseModel):
    adjustment_id: str
    transaction_id: str
    adjustment_type: str  # exclude | rate_override | split | add_markup | fx_convert
    original_amount: float
    adjusted_amount: float
    reason: str
    approved: bool = False


class AdjustmentManifest(BaseModel):
    cycle_id: str
    adjustments: list[AdjustmentItem] = Field(default_factory=list)
    total_original: float = 0.0
    total_adjusted: float = 0.0
    net_change: float = 0.0


class AgentLog(BaseModel):
    agent_name: str
    timestamp: str
    message: str
    level: str = "info"  # info | warning | success | error


class BillingCycleState(BaseModel):
    cycle_id: str
    status: str = "initializing"
    progress: int = 0
    agent_logs: list[AgentLog] = Field(default_factory=list)
    document_summaries: list[DocumentSummary] = Field(default_factory=list)
    reconciliation_report: Optional[ReconciliationReport] = None
    exceptions: list[BillingException] = Field(default_factory=list)
    adjustment_manifest: Optional[AdjustmentManifest] = None
    final_invoice_amount: Optional[float] = None
    error: Optional[str] = None


class KnowledgeQueryRequest(BaseModel):
    query: str
    collection: Optional[str] = None


class KnowledgeQueryResult(BaseModel):
    text: str
    metadata: dict
    distance: float


class ResolveExceptionRequest(BaseModel):
    resolution: str
    notes: str = ""


class InstructionRule(BaseModel):
    rule_id: str
    project_id: str
    rule_type: str  # expense_grouping | expense_policy | override | exclusion | billing_rule
    rule_text: str
    source_channel: str  # email | teams | sap_note
    source_date: str
    recurring: bool
    applies_to: str  # meals | lodging | labour | subcontractor | expenses | all


class KpiMetrics(BaseModel):
    cycle_id: str
    extraction_accuracy: float
    auto_resolution_rate: float
    hitl_rate: float
    documents_processed: int
    exceptions_total: int
    exceptions_auto: int
    exceptions_hitl: int
    estimated_hours_saved_per_invoice: float
    estimated_annual_saving_usd: float
    baseline_hours_per_invoice: float
    automated_hours_per_invoice: float
    instructions_captured: int
    standing_rules: int
