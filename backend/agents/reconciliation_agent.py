"""
Rule-based reconciliation agent — no LLM required.
Performs two-way match: SAP transactions ↔ backup documents.
"""
from backend.agents.base import BaseAgent
from backend.models.schemas import DocumentSummary, ReconciliationItem, ReconciliationReport
from backend.rag.knowledge_store import KnowledgeStore

_AMOUNT_TOLERANCE = 1.00  # flag if SAP vs doc differ by more than $1


class ReconciliationAgent(BaseAgent):
    def __init__(self, knowledge_store: KnowledgeStore):
        super().__init__(knowledge_store)

    def reconcile(
        self,
        transactions: list[dict],
        document_summaries: list[DocumentSummary],
        draft_invoice: str,
        cycle_id: str,
    ) -> ReconciliationReport:
        self.log("Starting two-way reconciliation", "info")

        # Build lookup: transaction_id → list[DocumentSummary]
        tx_to_docs: dict[str, list[DocumentSummary]] = {}
        for doc in document_summaries:
            for tx_id in doc.linked_transactions:
                tx_to_docs.setdefault(tx_id, []).append(doc)

        expense_txs = [
            t for t in transactions
            if t.get("type", "").lower() not in ("labour", "labor")
            or str(t.get("hold_flag", "")).lower() in ("true", "1", "yes")
        ]
        self.log(f"Reconciling {len(expense_txs)} expense transactions against "
                 f"{len(document_summaries)} backup documents")

        items: list[ReconciliationItem] = []

        for tx in expense_txs:
            tx_id = tx.get("transaction_id", "")
            desc = tx.get("description", "")
            try:
                sap_amount = float(tx.get("amount", 0))
            except (ValueError, TypeError):
                sap_amount = 0.0
            currency = tx.get("currency", "USD")
            hold = str(tx.get("hold_flag", "")).lower() in ("true", "1", "yes")

            matched_docs = tx_to_docs.get(tx_id, [])

            if hold:
                items.append(ReconciliationItem(
                    transaction_id=tx_id,
                    description=desc,
                    sap_amount=sap_amount,
                    status="missing_doc",
                    confidence=0.9,
                    notes=f"On hold: {tx.get('hold_reason', 'see SAP')}",
                ))
                continue

            if not matched_docs:
                items.append(ReconciliationItem(
                    transaction_id=tx_id,
                    description=desc,
                    sap_amount=sap_amount,
                    status="missing_doc",
                    confidence=0.85,
                    notes="No backup document linked to this transaction",
                ))
                continue

            # Use primary doc (first match)
            doc = matched_docs[0]

            # Check non-reimbursable issues from doc
            non_reimb = [iss for iss in doc.issues if "not reimbursable" in iss.lower()
                         or "non-reimbursable" in iss.lower() or "alcohol" in iss.lower()
                         or "personal" in iss.lower() or "lounge" in iss.lower()]
            if non_reimb:
                items.append(ReconciliationItem(
                    transaction_id=tx_id,
                    description=desc,
                    sap_amount=sap_amount,
                    doc_amount=doc.extracted_amount,
                    doc_id=doc.doc_id,
                    status="non_reimbursable",
                    confidence=0.92,
                    notes="; ".join(non_reimb),
                ))
                continue

            # Check over-cap
            overcap = [iss for iss in doc.issues if "exceeds contract cap" in iss.lower()
                       or "over cap" in iss.lower() or "may exceed" in iss.lower()]

            # FX issue — must check before amount comparison (CAD vs USD not comparable)
            if doc.currency != "USD":
                items.append(ReconciliationItem(
                    transaction_id=tx_id,
                    description=desc,
                    sap_amount=sap_amount,
                    doc_amount=doc.extracted_amount,
                    doc_id=doc.doc_id,
                    status="mismatch",
                    confidence=0.80,
                    notes=f"Document currency {doc.currency} — FX conversion required",
                ))
                continue

            if overcap:
                items.append(ReconciliationItem(
                    transaction_id=tx_id,
                    description=desc,
                    sap_amount=sap_amount,
                    doc_amount=doc.extracted_amount,
                    doc_id=doc.doc_id,
                    status="over_cap",
                    confidence=0.88,
                    notes="; ".join(overcap),
                ))
                continue

            # Amount comparison
            if doc.extracted_amount is not None:
                diff = abs(sap_amount - doc.extracted_amount)
                if diff > _AMOUNT_TOLERANCE:
                    items.append(ReconciliationItem(
                        transaction_id=tx_id,
                        description=desc,
                        sap_amount=sap_amount,
                        doc_amount=doc.extracted_amount,
                        doc_id=doc.doc_id,
                        status="mismatch",
                        confidence=0.95,
                        notes=f"SAP ${sap_amount:.2f} vs receipt ${doc.extracted_amount:.2f} "
                              f"(diff ${diff:.2f})",
                    ))
                    continue

            # Clean match
            items.append(ReconciliationItem(
                transaction_id=tx_id,
                description=desc,
                sap_amount=sap_amount,
                doc_amount=doc.extracted_amount,
                doc_id=doc.doc_id,
                status="matched",
                confidence=0.97 if doc.extracted_amount is not None else 0.75,
                notes="",
            ))

        matched = sum(1 for i in items if i.status == "matched")
        mismatched = sum(1 for i in items if i.status in ("mismatch", "non_reimbursable", "over_cap"))
        missing = sum(1 for i in items if i.status == "missing_doc")

        summary = (
            f"Reconciled {len(items)} expense transactions: "
            f"{matched} matched, {mismatched} flagged (mismatch/non-reimbursable/over-cap), "
            f"{missing} missing backup documents."
        )
        self.log(summary, "success")

        return ReconciliationReport(
            cycle_id=cycle_id,
            total_items=len(items),
            matched=matched,
            mismatched=mismatched,
            missing_docs=missing,
            items=items,
            summary=summary,
        )
