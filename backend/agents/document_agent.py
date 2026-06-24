"""
Rule-based document processor — no LLM required.
Parses backup docs with regex to extract amounts, linked TXs, and billing issues.
"""
import re
from backend.agents.base import BaseAgent
from backend.models.schemas import DocumentSummary
from backend.rag.knowledge_store import KnowledgeStore

# ── Patterns ──────────────────────────────────────────────────────────────
_TX_RE = re.compile(r"TX-\d{4}-\d{2}-\d{4}")

# Matches "TOTAL CHARGED ... USD 408.30" or "Total: $408.30" etc.
# Requires exactly 2 decimal places to avoid matching bare integers.
_TOTAL_RE = re.compile(
    r"(?:total\s+charged?|grand\s+total|amount\s+due|amount\s+charged?|total\s+amount|total)[:\s.]+(?:USD\s*|\$\s*)?([\d,]+\.\d{2})",
    re.IGNORECASE,
)
# "USD 408.30" — explicit currency prefix
_USD_VALUE_RE = re.compile(r"USD\s+([\d,]+\.\d{2})")
# "$408.30"
_DOLLAR_RE = re.compile(r"\$\s*([\d,]+\.\d{2})")
_CAD_RE = re.compile(r"(?:CAD|C\$)\s*([\d,]+\.?\d{2})")

_NON_REIMB_KEYWORDS = [
    ("wine", "Alcohol charge — not reimbursable per contract §4.3"),
    ("beer", "Alcohol charge — not reimbursable per contract §4.3"),
    ("alcohol", "Alcohol charge — not reimbursable per contract §4.3"),
    ("liquor", "Alcohol charge — not reimbursable per contract §4.3"),
    ("spirits", "Alcohol charge — not reimbursable per contract §4.3"),
    ("cocktail", "Alcohol charge — not reimbursable per contract §4.3"),
    ("seat upgrade", "Seat upgrade — not reimbursable per contract §4.1"),
    ("premium seat", "Seat upgrade — not reimbursable per contract §4.1"),
    ("airport lounge", "Airport lounge — not reimbursable (PL rejected)"),
    ("lounge access", "Airport lounge — not reimbursable (PL rejected)"),
    ("laundry", "Personal/laundry charge — likely non-reimbursable"),
    ("dry cleaning", "Personal/dry cleaning — likely non-reimbursable"),
    ("personal", "Personal item — verify reimbursability"),
]
_COMPOSITE_KW = ["composite", "multiple receipts", "combined scan", "multiple items"]
_UNREADABLE_KW = ["unreadable", "ocr failed", "illegible", "garbled"]

# Contract caps (from contract-001.md)
_HOTEL_CAP_METRO = 275.0
_HOTEL_CAP_NON_METRO = 195.0
_MEAL_CAP_DAILY = 90.0


def _doc_type(filename: str) -> str:
    name = filename.upper()
    if name.startswith("RC-"):
        return "receipt"
    if name.startswith("VI-"):
        return "vendor_invoice"
    if name.startswith("ML-"):
        return "mileage_log"
    return "document"


def _extract_tx_ids(content: str) -> list[str]:
    return sorted(set(_TX_RE.findall(content)))


def _extract_amount(content: str) -> tuple[float | None, str]:
    """Return (amount, currency). Requires 2 decimal places to avoid false matches."""
    def _to_float(s: str) -> float | None:
        try:
            v = float(s.replace(",", ""))
            return v if v > 0 else None
        except ValueError:
            return None

    # CAD first — if present, document is foreign currency
    cad = _CAD_RE.search(content)
    if cad:
        v = _to_float(cad.group(1))
        if v:
            return v, "CAD"

    # Try explicit total/charged line (handles "TOTAL CHARGED ... USD 408.30")
    m = _TOTAL_RE.search(content)
    if m:
        v = _to_float(m.group(1))
        if v:
            return v, "USD"

    # All "USD X.XX" occurrences — use the last (usually the grand total)
    usd_vals = _USD_VALUE_RE.findall(content)
    if usd_vals:
        v = _to_float(usd_vals[-1])
        if v:
            return v, "USD"

    # All "$X.XX" occurrences
    dollar_vals = _DOLLAR_RE.findall(content)
    if dollar_vals:
        v = _to_float(dollar_vals[-1])
        if v:
            return v, "USD"

    return None, "USD"


def _ocr_quality(content: str) -> str:
    lower = content.lower()
    if any(kw in lower for kw in _UNREADABLE_KW):
        return "unreadable"
    garbled = content.count("???") + content.count("□") + content.count("▪▪")
    if garbled > 2:
        return "unreadable"
    if garbled > 0:
        return "partial"
    return "clean"


def _detect_issues(content: str, amount: float | None, currency: str, doc_type: str) -> list[str]:
    issues: list[str] = []
    lower = content.lower()
    seen_issue_keys: set[str] = set()

    for kw, msg in _NON_REIMB_KEYWORDS:
        if kw in lower and kw not in seen_issue_keys:
            issues.append(msg)
            seen_issue_keys.add(kw)

    if any(kw in lower for kw in _COMPOSITE_KW):
        issues.append("Composite scan — multiple documents merged; needs itemisation")

    if _ocr_quality(content) == "unreadable":
        issues.append("Unreadable OCR — manual review required")

    if currency == "CAD":
        issues.append("Foreign currency (CAD) — FX conversion required")

    # Hotel over-cap check
    if doc_type == "receipt" and "hotel" in lower and amount is not None:
        # Check whether non-metro cap applies (default to non-metro $195 if no metro indicator)
        cap = _HOTEL_CAP_METRO if any(kw in lower for kw in ["downtown", "metro", "city centre", "new york", "san francisco", "chicago"]) else _HOTEL_CAP_NON_METRO
        if amount > cap * 1.05:  # 5% tolerance
            issues.append(f"Hotel rate ${amount:.2f} exceeds contract cap ${cap:.2f}/night — verify PL approval")

    # Meal over-cap check
    if doc_type == "receipt" and any(kw in lower for kw in ["dinner", "lunch", "restaurant", "meal"]):
        if amount is not None and amount > _MEAL_CAP_DAILY * 1.1:
            issues.append(f"Meal amount ${amount:.2f} may exceed ${_MEAL_CAP_DAILY:.0f}/day cap — verify PL approval")

    # Vendor invoice markup check
    if doc_type == "vendor_invoice" and any(kw in lower for kw in ["subcontract", "subcontractor", "drone", "survey sub"]):
        issues.append("Subcontractor invoice — 8% markup required per contract §6.2")

    # No matching transaction (receipt with no TX IDs)
    if doc_type in ("receipt", "vendor_invoice") and not _extract_tx_ids(content):
        issues.append("No linked transaction ID found in document")

    return issues


class DocumentAgent(BaseAgent):
    def __init__(self, knowledge_store: KnowledgeStore):
        super().__init__(knowledge_store)

    def process_all_documents(
        self, documents: list[dict], transactions: list[dict]
    ) -> list[DocumentSummary]:
        self.log(f"Processing {len(documents)} backup documents", "info")
        valid_tx_ids = {t.get("transaction_id", "") for t in transactions}
        summaries: list[DocumentSummary] = []

        for doc in documents:
            content = doc["content"]
            filename = doc["filename"]
            doc_id = doc["id"]
            doc_type = _doc_type(filename)

            tx_ids = _extract_tx_ids(content)
            amount, currency = _extract_amount(content)
            ocr = _ocr_quality(content)
            issues = _detect_issues(content, amount, currency, doc_type)

            # Flag if linked TXs don't match any known transaction
            unknown_txs = [t for t in tx_ids if t not in valid_tx_ids]
            if unknown_txs:
                issues.append(f"Linked TX not found in SAP extract: {', '.join(unknown_txs)}")

            # Use RAG to enrich issue context for vendor invoices
            if doc_type == "vendor_invoice" and amount:
                hits = self.rag_lookup(f"vendor invoice subcontractor markup {amount}", "contract_rules", n=1)
                if hits and "markup" in hits[0].lower():
                    self.log(f"{doc_id}: contract rule confirms markup applies", "info")

            summaries.append(DocumentSummary(
                doc_id=doc_id.upper(),
                filename=filename,
                doc_type=doc_type,
                linked_transactions=tx_ids,
                extracted_amount=amount,
                currency=currency,
                issues=issues,
                ocr_quality=ocr,
                raw_content=content[:400],
            ))

            flag_str = f"{len(issues)} issue(s)" if issues else "clean"
            self.log(f"{doc_id}: {doc_type}, ${amount or '?'} {currency}, {flag_str}")

        clean = sum(1 for s in summaries if not s.issues)
        flagged = len(summaries) - clean
        self.log(f"Document processing complete: {clean} clean, {flagged} flagged", "success")
        return summaries
