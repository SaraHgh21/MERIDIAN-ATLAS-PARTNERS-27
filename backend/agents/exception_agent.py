"""
Rule-based exception resolution agent — no LLM required.
Resolves exceptions using contract rules, PM instruction lookups, and prior resolutions.
"""
import uuid
from backend.agents.base import BaseAgent
from backend.models.schemas import BillingException, DocumentSummary, ReconciliationReport
from backend.rag.knowledge_store import KnowledgeStore

# ── Resolution rules (exception_type → (auto_resolve, confidence, source, template)) ──
_RULES: dict[str, tuple[bool, float, str, str]] = {
    "non_reimbursable": (
        True, 0.95, "contract",
        "Exclude charge per contract §4.3 — non-reimbursable item identified in backup document",
    ),
    "markup_required": (
        True, 0.95, "contract",
        "Apply 8% subcontractor markup per contract §6.2 and PM standing instruction",
    ),
    "currency_conversion": (
        True, 0.88, "prior_exception",
        "Convert CAD to USD at receipt-date exchange rate per prior resolution EXC-2024-009",
    ),
    "mis_coded": (
        True, 0.92, "pm_instruction",
        "Exclude transaction — internal training/overhead time is non-billable per Project Lead email (2026-04-22)",
    ),
    "amount_mismatch": (
        False, 0.60, "hitl",
        "Amount discrepancy between SAP and backup document — analyst review required",
    ),
    "over_cap": (
        False, 0.65, "hitl",
        "Expense exceeds contract cap — check for Project Lead approval before billing",
    ),
    "missing_doc": (
        False, 0.50, "hitl",
        "No backup document found — hold pending receipt submission or write-off decision",
    ),
    "hold_release": (
        False, 0.55, "hitl",
        "Held transaction — Project Lead confirmation required before release",
    ),
}

# These over-cap items have PL approval on record (from PM emails)
_PL_APPROVED_OVERCAP_HINTS = [
    "rc-012", "tx-2026-04-0040",  # hotel $310 — PL approved (email 2026-04-15)
    "rc-013", "tx-2026-04-0043",  # client dinner $118 — PL approved (email 2026-04-12)
]

# These hold items have PL release on record (PM email 2026-04-17)
_PL_RELEASED_HOLDS = [
    "tx-2026-04-0013",  # PRIN strategy guidance — PL released hold
]

# These hold items should be removed (PM email 2026-04-22)
_PL_REMOVE_ITEMS = [
    "tx-2026-04-0045",  # Azure training — remove
    "tx-2026-04-0047",  # PMO admin call — remove
]


def _classify_exception(item, doc_summaries: dict[str, DocumentSummary]) -> str:
    if item.status == "non_reimbursable":
        return "non_reimbursable"
    if item.status == "over_cap":
        return "over_cap"
    if item.status == "missing_doc":
        notes_lower = item.notes.lower()
        if "hold" in notes_lower:
            return "hold_release"
        return "missing_doc"
    if item.status == "mismatch":
        if "fx conversion" in item.notes.lower() or "cad" in item.notes.lower():
            return "currency_conversion"
        return "amount_mismatch"
    return "amount_mismatch"


def _check_pl_approved(tx_ids: list[str], doc_ids: list[str]) -> bool:
    # Use substring match because doc IDs include long names (e.g. "RC-013-CLIENT-DINNER")
    combined = [x.lower() for x in tx_ids + doc_ids]
    return any(any(hint in item for item in combined) for hint in _PL_APPROVED_OVERCAP_HINTS)


def _check_pl_released(tx_ids: list[str]) -> bool:
    return any(t.lower() in _PL_RELEASED_HOLDS for t in tx_ids)


def _check_pl_remove(tx_ids: list[str]) -> bool:
    return any(t.lower() in _PL_REMOVE_ITEMS for t in tx_ids)


class ExceptionAgent(BaseAgent):
    def __init__(self, knowledge_store: KnowledgeStore):
        super().__init__(knowledge_store)

    def resolve_exceptions(
        self,
        reconciliation_report: ReconciliationReport,
        document_summaries: list[DocumentSummary],
        transactions: list[dict],
    ) -> list[BillingException]:
        self.log("Starting exception resolution", "info")
        doc_map = {s.doc_id.lower(): s for s in document_summaries}

        flagged_items = [i for i in reconciliation_report.items if i.status != "matched"]
        self.log(f"Resolving {len(flagged_items)} flagged reconciliation items")

        exceptions: list[BillingException] = []

        for item in flagged_items:
            exc_type = _classify_exception(item, doc_map)
            doc_ids = [item.doc_id] if item.doc_id else []
            tx_ids = [item.transaction_id]

            # Pull relevant prior resolutions from RAG for logging context
            rag_hits = self.rag_lookup(
                f"{exc_type} {item.description} {item.notes}", "prior_resolutions", n=2
            )
            if rag_hits:
                self.log(f"RAG: prior resolution found for {exc_type} — applying rule")

            # Determine resolution via rules + PM email overrides
            auto, conf, source, resolution = _RULES.get(exc_type, _RULES["amount_mismatch"])

            # Over-cap: check if PL explicitly approved this specific item
            if exc_type == "over_cap" and _check_pl_approved(tx_ids, doc_ids):
                auto, conf, source = True, 0.90, "pm_instruction"
                resolution = (
                    "PL approved exception — bill at actual rate per Project Lead email. "
                    "Add SAP note for client file."
                )
                self.log(f"{item.transaction_id}: over-cap overridden by PL approval", "info")

            # Hold release: PL explicitly released this hold
            if exc_type == "hold_release" and _check_pl_released(tx_ids):
                auto, conf, source = True, 0.92, "pm_instruction"
                resolution = (
                    "Hold released — Project Lead authorised additional principal hours "
                    "per email 2026-04-17"
                )
                self.log(f"{item.transaction_id}: hold released per PM instruction", "info")

            # Mis-coded removal per PM email
            if _check_pl_remove(tx_ids):
                auto, conf, source, exc_type = True, 0.95, "pm_instruction", "mis_coded"
                resolution = (
                    "Remove from invoice — internal non-billable time per Project Lead "
                    "email 2026-04-22"
                )
                self.log(f"{item.transaction_id}: removed per PM mis-coded instruction", "info")

            exceptions.append(BillingException(
                exception_id=f"EX-{uuid.uuid4().hex[:6].upper()}",
                exception_type=exc_type,
                description=item.notes or item.description,
                transaction_ids=tx_ids,
                doc_ids=doc_ids,
                auto_resolved=auto,
                resolution=resolution if auto else None,
                resolution_source=source if auto else None,
                requires_hitl=not auto,
                confidence=conf,
            ))

        auto_count = sum(1 for e in exceptions if e.auto_resolved)
        hitl_count = sum(1 for e in exceptions if e.requires_hitl)
        self.log(
            f"Exception resolution complete: {auto_count} auto-resolved "
            f"({round(auto_count/(len(exceptions) or 1)*100)}%), "
            f"{hitl_count} require HITL",
            "success",
        )
        return exceptions
