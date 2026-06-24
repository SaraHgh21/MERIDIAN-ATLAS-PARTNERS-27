from fastapi import APIRouter, BackgroundTasks, HTTPException
from backend.agents import orchestrator as orch_module
from backend.models.schemas import (
    BillingCycleState,
    BillingException,
    AdjustmentManifest,
    InstructionRule,
    KnowledgeQueryRequest,
    KnowledgeQueryResult,
    KpiMetrics,
    ResolveExceptionRequest,
)

router = APIRouter(prefix="/api")

# Orchestrator singleton — set by main.py on startup
_orchestrator: orch_module.BillingOrchestrator | None = None


def set_orchestrator(o: orch_module.BillingOrchestrator) -> None:
    global _orchestrator
    _orchestrator = o


def _get_orchestrator() -> orch_module.BillingOrchestrator:
    if _orchestrator is None:
        raise HTTPException(status_code=503, detail="Orchestrator not ready")
    return _orchestrator


# ── Billing cycle ──────────────────────────────────────────────────────────

@router.post("/billing/process")
def start_billing_process() -> dict:
    o = _get_orchestrator()
    cycle_id = orch_module.create_cycle()
    o.start_processing(cycle_id)
    return {"cycle_id": cycle_id, "message": "Processing started"}


@router.get("/billing/{cycle_id}/status")
def get_status(cycle_id: str) -> BillingCycleState:
    cycle = orch_module.get_cycle(cycle_id)
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")
    return cycle


@router.get("/billing/{cycle_id}/exceptions")
def get_exceptions(cycle_id: str) -> list[BillingException]:
    cycle = orch_module.get_cycle(cycle_id)
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")
    return cycle.exceptions


@router.post("/billing/{cycle_id}/exceptions/{exception_id}/resolve")
def resolve_exception(
    cycle_id: str, exception_id: str, body: ResolveExceptionRequest
) -> BillingException:
    cycle = orch_module.get_cycle(cycle_id)
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")
    for exc in cycle.exceptions:
        if exc.exception_id == exception_id:
            exc.requires_hitl = False
            exc.auto_resolved = True
            exc.resolution = body.resolution
            exc.resolution_source = "hitl"
            exc.confidence = 1.0
            return exc
    raise HTTPException(status_code=404, detail="Exception not found")


@router.get("/billing/{cycle_id}/adjustments")
def get_adjustments(cycle_id: str) -> AdjustmentManifest:
    cycle = orch_module.get_cycle(cycle_id)
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")
    if not cycle.adjustment_manifest:
        raise HTTPException(status_code=404, detail="Adjustments not ready")
    return cycle.adjustment_manifest


@router.post("/billing/{cycle_id}/adjustments/confirm")
def confirm_adjustments(cycle_id: str) -> dict:
    cycle = orch_module.get_cycle(cycle_id)
    if not cycle or not cycle.adjustment_manifest:
        raise HTTPException(status_code=404, detail="Cycle or adjustments not found")
    for adj in cycle.adjustment_manifest.adjustments:
        adj.approved = True
    return {"confirmed": len(cycle.adjustment_manifest.adjustments)}


# ── KPIs ───────────────────────────────────────────────────────────────────

@router.get("/billing/{cycle_id}/kpis")
def get_kpis(cycle_id: str) -> KpiMetrics:
    cycle = orch_module.get_cycle(cycle_id)
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")

    docs = cycle.document_summaries
    excs = cycle.exceptions
    instructions = orch_module.get_instructions(cycle_id)

    # Extraction accuracy: extractable docs (receipts + invoices) with a real amount
    extractable = [d for d in docs if d.doc_type in ("receipt", "vendor_invoice")]
    accurate = [d for d in extractable if d.extracted_amount is not None and d.extracted_amount > 0]
    accuracy = round(len(accurate) / len(extractable), 2) if extractable else 0.0

    total_exc = len(excs)
    auto_exc = sum(1 for e in excs if e.auto_resolved)
    auto_rate = round(auto_exc / total_exc, 2) if total_exc else 0.0

    # Time savings: Meridian use case §7 baseline (Steps 3-5 of 11 automated)
    baseline_hours = 5.0    # current analyst hours per T&M invoice
    automated_hours = 1.5   # residual: PM review + HITL sign-off
    hours_saved = baseline_hours - automated_hours

    # Conservative US T&M estimate: 8,000 invoices/month at avg $36/hr analyst
    monthly_invoices = 8_000
    analyst_rate = 36.0
    annual_saving = round(hours_saved * monthly_invoices * analyst_rate * 12, 0)

    return KpiMetrics(
        cycle_id=cycle_id,
        extraction_accuracy=accuracy,
        auto_resolution_rate=auto_rate,
        hitl_rate=round(1 - auto_rate, 2),
        documents_processed=len(docs),
        exceptions_total=total_exc,
        exceptions_auto=auto_exc,
        exceptions_hitl=total_exc - auto_exc,
        estimated_hours_saved_per_invoice=hours_saved,
        estimated_annual_saving_usd=annual_saving,
        baseline_hours_per_invoice=baseline_hours,
        automated_hours_per_invoice=automated_hours,
        instructions_captured=len(instructions),
        standing_rules=sum(1 for r in instructions if r.recurring),
    )


# ── Instructions ────────────────────────────────────────────────────────────

@router.get("/billing/{cycle_id}/instructions")
def get_instructions(cycle_id: str) -> list[InstructionRule]:
    if not orch_module.get_cycle(cycle_id):
        raise HTTPException(status_code=404, detail="Cycle not found")
    return orch_module.get_instructions(cycle_id)


# ── RAG query ──────────────────────────────────────────────────────────────

@router.post("/rag/query")
def query_knowledge(body: KnowledgeQueryRequest) -> list[KnowledgeQueryResult]:
    o = _get_orchestrator()
    if body.collection:
        results = o.ks.query(body.collection, body.query, n_results=5)
    else:
        results = o.ks.query_all(body.query, n_results=3)
    return [KnowledgeQueryResult(**r) for r in results]


# ── Utility ────────────────────────────────────────────────────────────────

@router.get("/health")
def health() -> dict:
    return {"status": "ok", "cycles": orch_module.get_all_cycles()}
