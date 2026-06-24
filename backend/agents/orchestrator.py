import datetime
import threading
import uuid
from pathlib import Path

from backend.agents.document_agent import DocumentAgent
from backend.agents.exception_agent import ExceptionAgent
from backend.agents.instruction_agent import InstructionCaptureAgent
from backend.agents.reconciliation_agent import ReconciliationAgent
from backend.data import loaders
from backend.models.schemas import (
    AgentLog, AdjustmentItem, AdjustmentManifest, BillingCycleState, InstructionRule
)
from backend.rag.indexer import build_index
from backend.rag.knowledge_store import KnowledgeStore

# Module-level cycle store so routes can read it
_active_cycles: dict[str, BillingCycleState] = {}
# Instruction rules indexed per cycle
_cycle_instructions: dict[str, list[InstructionRule]] = {}


def get_cycle(cycle_id: str) -> BillingCycleState | None:
    return _active_cycles.get(cycle_id)


def get_all_cycles() -> list[str]:
    return list(_active_cycles.keys())


def get_instructions(cycle_id: str) -> list[InstructionRule]:
    return _cycle_instructions.get(cycle_id, [])


class BillingOrchestrator:
    def __init__(self, data_root: str | Path):
        self.data_root = Path(data_root)
        self.ks = KnowledgeStore()
        self.log_buffer: list[AgentLog] = []

        self._log("Initializing knowledge store...")
        summary = build_index(self.ks, self.data_root)
        self._log(
            f"Knowledge store ready: {summary}",
            "success",
        )

    def _log(self, message: str, level: str = "info", agent: str = "Orchestrator") -> None:
        entry = AgentLog(
            agent_name=agent,
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message=message,
            level=level,
        )
        self.log_buffer.append(entry)

    def _flush_agent_logs(self, agent, cycle: BillingCycleState) -> None:
        for log in agent.logs:
            cycle.agent_logs.append(AgentLog(**log))
        agent.logs.clear()

    def start_processing(self, cycle_id: str) -> None:
        """Start processing in a background thread."""
        thread = threading.Thread(
            target=self._process_cycle_sync, args=(cycle_id,), daemon=True
        )
        thread.start()

    def _process_cycle_sync(self, cycle_id: str) -> None:
        cycle = _active_cycles.get(cycle_id)
        if not cycle:
            return

        # Flush init logs
        for log in self.log_buffer:
            cycle.agent_logs.append(log)
        self.log_buffer.clear()

        try:
            self._run_pipeline(cycle)
        except Exception as exc:
            cycle.status = "error"
            cycle.error = str(exc)
            cycle.agent_logs.append(AgentLog(
                agent_name="Orchestrator",
                timestamp=datetime.datetime.utcnow().isoformat() + "Z",
                message=f"Pipeline failed: {exc}",
                level="error",
            ))

    def _run_pipeline(self, cycle: BillingCycleState) -> None:
        root = self.data_root

        # ── Step 1: Load data ──────────────────────────────────────────────
        cycle.status = "processing_documents"
        cycle.progress = 5
        self._log("Loading SAP data and backup documents...")
        for log in self.log_buffer:
            cycle.agent_logs.append(log)
        self.log_buffer.clear()

        transactions = loaders.load_transactions(root)
        documents = loaders.load_documents(root)
        draft_invoice = loaders.load_draft_invoice(root)
        pm_text = loaders.load_pm_instructions(root)

        cycle.agent_logs.append(AgentLog(
            agent_name="Orchestrator",
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message=f"Loaded {len(transactions)} transactions, {len(documents)} backup documents",
            level="info",
        ))
        cycle.progress = 12

        # ── Step 1b: Instruction Capture Agent ────────────────────────────
        cycle.agent_logs.append(AgentLog(
            agent_name="Orchestrator",
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message="Running Instruction Capture Agent — extracting standing rules from PM emails",
            level="info",
        ))
        instr_agent = InstructionCaptureAgent(self.ks)
        instructions = instr_agent.extract_instructions(pm_text, cycle.cycle_id)
        self._flush_agent_logs(instr_agent, cycle)
        _cycle_instructions[cycle.cycle_id] = instructions
        cycle.progress = 15

        # ── Step 2: Document Agent ─────────────────────────────────────────
        cycle.agent_logs.append(AgentLog(
            agent_name="Orchestrator",
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message="Running Document Agent — extracting and cataloguing backup documents",
            level="info",
        ))
        doc_agent = DocumentAgent(self.ks)
        doc_summaries = doc_agent.process_all_documents(documents, transactions)
        self._flush_agent_logs(doc_agent, cycle)
        cycle.document_summaries = doc_summaries
        cycle.progress = 40

        # ── Step 3: Reconciliation Agent ──────────────────────────────────
        cycle.status = "reconciling"
        cycle.agent_logs.append(AgentLog(
            agent_name="Orchestrator",
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message="Running Reconciliation Agent — two-way matching SAP vs backup docs",
            level="info",
        ))
        recon_agent = ReconciliationAgent(self.ks)
        report = recon_agent.reconcile(transactions, doc_summaries, draft_invoice, cycle.cycle_id)
        self._flush_agent_logs(recon_agent, cycle)
        cycle.reconciliation_report = report
        cycle.progress = 65

        # ── Step 4: Exception Agent ────────────────────────────────────────
        cycle.status = "resolving_exceptions"
        cycle.agent_logs.append(AgentLog(
            agent_name="Orchestrator",
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message="Running Exception Agent — querying knowledge store and resolving flags",
            level="info",
        ))
        exc_agent = ExceptionAgent(self.ks)
        exceptions = exc_agent.resolve_exceptions(report, doc_summaries, transactions)
        self._flush_agent_logs(exc_agent, cycle)
        cycle.exceptions = exceptions
        cycle.progress = 80

        # ── Step 5: Build adjustment manifest ─────────────────────────────
        cycle.status = "preparing_adjustments"
        adjustments = self._build_adjustments(exceptions, cycle.cycle_id)
        cycle.adjustment_manifest = adjustments

        total_orig = sum(float(t.get("amount", 0)) for t in transactions)
        net_change = sum(
            (a.adjusted_amount - a.original_amount) for a in adjustments.adjustments
        )
        cycle.final_invoice_amount = round(total_orig + net_change, 2)
        cycle.progress = 95

        cycle.agent_logs.append(AgentLog(
            agent_name="Orchestrator",
            timestamp=datetime.datetime.utcnow().isoformat() + "Z",
            message=(
                f"Pipeline complete — {len(adjustments.adjustments)} adjustments prepared, "
                f"final amount: ${cycle.final_invoice_amount:,.2f}"
            ),
            level="success",
        ))
        cycle.status = "complete"
        cycle.progress = 100

    def _build_adjustments(self, exceptions: list, cycle_id: str) -> AdjustmentManifest:
        adjustments: list[AdjustmentItem] = []
        for exc in exceptions:
            if not exc.auto_resolved or not exc.transaction_ids:
                continue
            tx_id = exc.transaction_ids[0]
            adj_type = {
                "non_reimbursable": "exclude",
                "over_cap": "rate_override",
                "currency_conversion": "fx_convert",
                "markup_required": "add_markup",
                "mis_coded": "exclude",
                "amount_mismatch": "rate_override",
            }.get(exc.exception_type, "exclude")

            adjustments.append(AdjustmentItem(
                adjustment_id=f"ADJ-{uuid.uuid4().hex[:6].upper()}",
                transaction_id=tx_id,
                adjustment_type=adj_type,
                original_amount=0.0,
                adjusted_amount=0.0,
                reason=exc.resolution or exc.description,
                approved=False,
            ))

        return AdjustmentManifest(
            cycle_id=cycle_id,
            adjustments=adjustments,
            total_original=0.0,
            total_adjusted=0.0,
            net_change=0.0,
        )


def create_cycle() -> str:
    cycle_id = "CYCLE-2026-04"
    _active_cycles[cycle_id] = BillingCycleState(cycle_id=cycle_id)
    return cycle_id
