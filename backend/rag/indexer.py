import re
from pathlib import Path

from backend.data import loaders
from backend.rag.knowledge_store import KnowledgeStore


def _split_markdown_sections(text: str, source: str) -> list[dict]:
    """Split a markdown document by ## headings into chunks."""
    chunks = []
    sections = re.split(r"\n(?=## )", text)
    for i, section in enumerate(sections):
        if section.strip():
            heading = section.splitlines()[0].strip("# ").strip() or f"section-{i}"
            chunks.append({
                "id": f"{source}-{i}",
                "text": section.strip(),
                "metadata": {"source": source, "section": heading},
            })
    return chunks


def build_index(store: KnowledgeStore, data_root: Path) -> dict:
    summary: dict[str, int] = {}

    # Contract rules
    contract_text = loaders.load_contract(data_root)
    contract_chunks = _split_markdown_sections(contract_text, "contract-001")
    if not contract_chunks:
        contract_chunks = [{
            "id": "contract-001-full",
            "text": contract_text,
            "metadata": {"source": "contract-001"},
        }]
    store.add_documents("contract_rules", contract_chunks)
    summary["contract_rules"] = len(contract_chunks)

    # Prior exception resolutions
    exceptions = loaders.load_prior_exceptions(data_root)
    exc_docs = []
    for ex in exceptions:
        exc_id = ex.get("exception_id", f"exc-{len(exc_docs)}")
        text = (
            f"Exception type: {ex.get('exception_type', '')}\n"
            f"Description: {ex.get('description', '')}\n"
            f"Resolution: {ex.get('resolution', '')}\n"
            f"Recurring: {ex.get('instruction_recurring', 'N')}\n"
            f"Cycle: {ex.get('cycle', '')}"
        )
        exc_docs.append({
            "id": exc_id,
            "text": text,
            "metadata": {
                "exception_type": ex.get("exception_type", ""),
                "recurring": ex.get("instruction_recurring", "N"),
                "resolved_by": ex.get("resolved_by", ""),
            },
        })
    store.add_documents("prior_resolutions", exc_docs)
    summary["prior_resolutions"] = len(exc_docs)

    # PM instructions — split by email
    pm_text = loaders.load_pm_instructions(data_root)
    emails = re.split(r"\n---\n|\n\*\*\*\n|(?=\*\*Email \d+)", pm_text)
    email_docs = []
    for i, email in enumerate(emails):
        if email.strip():
            email_docs.append({
                "id": f"pm-email-{i}",
                "text": email.strip(),
                "metadata": {"source": "pm-instructions", "email_index": i},
            })
    store.add_documents("pm_instructions", email_docs)
    summary["pm_instructions"] = len(email_docs)

    # Backup documents
    raw_docs = loaders.load_documents(data_root)
    doc_chunks = []
    for d in raw_docs:
        doc_chunks.append({
            "id": d["id"],
            "text": d["content"],
            "metadata": {"filename": d["filename"], "doc_id": d["id"]},
        })
    store.add_documents("backup_documents", doc_chunks)
    summary["backup_documents"] = len(doc_chunks)

    return summary
