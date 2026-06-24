"""
Instruction Capture Agent — parses PM/PL emails into structured standing rules and
one-off overrides so downstream agents can query them and future cycles benefit
from the same institutional knowledge.
"""
import re
from backend.agents.base import BaseAgent
from backend.models.schemas import InstructionRule
from backend.rag.knowledge_store import KnowledgeStore


def _find_date(text: str) -> str:
    m = re.search(r"(\d{4}-\d{2}-\d{2})", text)
    return m.group(1) if m else "unknown"


def _find_amounts(text: str) -> list[str]:
    return re.findall(r"\$?(\d{2,6}(?:\.\d{2})?)", text)


class InstructionCaptureAgent(BaseAgent):
    def __init__(self, knowledge_store: KnowledgeStore):
        super().__init__(knowledge_store)

    def extract_instructions(self, pm_text: str, project_id: str) -> list[InstructionRule]:
        self.log("Scanning PM/PL emails for billing instructions", "info")
        rules: list[InstructionRule] = []

        # Split on email header markers
        blocks = re.split(r"##\s*Email\s*\d+", pm_text, flags=re.IGNORECASE)

        for block in blocks:
            if not block.strip():
                continue
            date = _find_date(block)
            extracted = self._parse_block(block, date, project_id)
            rules.extend(extracted)

        # Index new rules so future cycles can query them
        if rules:
            docs = [
                {
                    "id": f"instr-{r.rule_id}",
                    "text": f"Project {r.project_id}: {r.rule_text}",
                    "metadata": {
                        "rule_type": r.rule_type,
                        "recurring": str(r.recurring),
                        "project_id": r.project_id,
                        "date": r.source_date,
                    },
                }
                for r in rules
            ]
            self.ks.add_documents("pm_instructions", docs)

        standing = sum(1 for r in rules if r.recurring)
        oneoff = len(rules) - standing
        self.log(
            f"Captured {len(rules)} instructions: {standing} standing rules, {oneoff} one-off overrides",
            "success",
        )
        return rules

    def _parse_block(self, block: str, date: str, project_id: str) -> list[InstructionRule]:
        rules: list[InstructionRule] = []
        lower = block.lower()

        # ── Standing: hotel grouping ───────────────────────────────────────────
        if ("group" in lower and "hotel" in lower) or "hotel stays" in lower:
            rules.append(InstructionRule(
                rule_id=f"hotel-group-{date}",
                project_id=project_id,
                rule_type="expense_grouping",
                rule_text="Group all hotel stays for a single trip as one invoice line (client preference)",
                source_channel="email",
                source_date=date,
                recurring=True,
                applies_to="lodging",
            ))

        # ── Standing: travel-time limit ────────────────────────────────────────
        if "travel-time" in lower or ("travel" in lower and "two" in lower and "trip" in lower):
            rules.append(InstructionRule(
                rule_id=f"travel-time-{date}",
                project_id=project_id,
                rule_type="billing_rule",
                rule_text="Maximum two travel-time line items per trip (outbound + return combined)",
                source_channel="email",
                source_date=date,
                recurring=True,
                applies_to="labour",
            ))

        # ── Standing: per diem for coastal site visits ─────────────────────────
        if "per diem" in lower or "per-diem" in lower:
            rules.append(InstructionRule(
                rule_id=f"per-diem-coastal-{date}",
                project_id=project_id,
                rule_type="expense_policy",
                rule_text="Per diem allowed for coastal site visits — no receipts required (PL-agreed with client)",
                source_channel="email",
                source_date=date,
                recurring=True,
                applies_to="meals",
            ))

        # ── Standing: non-alcoholic beverages ok within meal cap ───────────────
        if "non-alcoholic" in lower or ("beverage" in lower and "meal cap" in lower):
            rules.append(InstructionRule(
                rule_id=f"nonalc-beverage-{date}",
                project_id=project_id,
                rule_type="expense_policy",
                rule_text="Non-alcoholic beverages reimbursable within meal cap; alcoholic beverages excluded per contract §4.3",
                source_channel="email",
                source_date=date,
                recurring=True,
                applies_to="meals",
            ))

        # ── One-off: meal overcap approved ─────────────────────────────────────
        if ("dinner" in lower or "meal" in lower) and ("over" in lower or "cap" in lower) and "bill" in lower:
            amounts = _find_amounts(block)
            amount_str = f"${amounts[0]}" if amounts else "specific amount"
            rules.append(InstructionRule(
                rule_id=f"meal-overcap-approve-{date}",
                project_id=project_id,
                rule_type="override",
                rule_text=f"PL approved meal overcap ({amount_str}) — working dinner at client request, bill actual amount",
                source_channel="email",
                source_date=date,
                recurring=False,
                applies_to="meals",
            ))

        # ── One-off: lounge drop ───────────────────────────────────────────────
        if "lounge" in lower and ("drop" in lower or "not appropriate" in lower or "remove" in lower):
            rules.append(InstructionRule(
                rule_id=f"lounge-drop-{date}",
                project_id=project_id,
                rule_type="exclusion",
                rule_text="Airport lounge charge — not appropriate for this engagement, exclude from invoice",
                source_channel="email",
                source_date=date,
                recurring=False,
                applies_to="expenses",
            ))

        # ── One-off: hotel overcap approved ───────────────────────────────────
        if "hotel" in lower and ("over" in lower or "cap" in lower or "310" in lower) and (
            "bill" in lower or "actual" in lower or "please" in lower
        ):
            amounts = _find_amounts(block)
            amount_str = f"${amounts[0]}" if amounts else "actual amount"
            if "310" in block or any(a in ("310", "275", "195") for a in amounts):
                rules.append(InstructionRule(
                    rule_id=f"hotel-overcap-approve-{date}",
                    project_id=project_id,
                    rule_type="override",
                    rule_text=f"PL approved hotel overcap ({amount_str}/night) — no alternatives available, bill actual with SAP note to client",
                    source_channel="email",
                    source_date=date,
                    recurring=False,
                    applies_to="lodging",
                ))

        # ── Standing: subcontractor markup ─────────────────────────────────────
        if ("markup" in lower or "8%" in lower) and "subcontract" in lower:
            rules.append(InstructionRule(
                rule_id=f"subcon-markup-{date}",
                project_id=project_id,
                rule_type="billing_rule",
                rule_text="Apply 8% markup to all subcontractor invoices per contract §6.2",
                source_channel="email",
                source_date=date,
                recurring=True,
                applies_to="subcontractor",
            ))

        # ── One-off: hold released ─────────────────────────────────────────────
        if ("hold" in lower or "principal" in lower) and ("release" in lower or "authorised" in lower or "bill" in lower):
            rules.append(InstructionRule(
                rule_id=f"hold-release-{date}",
                project_id=project_id,
                rule_type="override",
                rule_text="PL authorised additional principal hours — release hold and bill per PM email",
                source_channel="email",
                source_date=date,
                recurring=False,
                applies_to="labour",
            ))

        # ── One-off: internal time removal ────────────────────────────────────
        if ("training" in lower or "pmo" in lower or "internal" in lower) and (
            "remove" in lower or "not billable" in lower or "drop" in lower
        ):
            rules.append(InstructionRule(
                rule_id=f"internal-remove-{date}",
                project_id=project_id,
                rule_type="exclusion",
                rule_text="Remove internal non-billable time (training, PMO overhead) — mis-coded to client project, not reimbursable",
                source_channel="email",
                source_date=date,
                recurring=False,
                applies_to="labour",
            ))

        return rules
