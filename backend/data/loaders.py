from pathlib import Path
import csv
import io


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _clean_row(row: dict) -> dict:
    """Normalise a csv.DictReader row: strip whitespace, drop None keys, coerce list values."""
    result = {}
    for k, v in row.items():
        if k is None:
            continue
        key = k.strip()
        if isinstance(v, list):
            val = " ".join(str(x) for x in v if x is not None).strip()
        else:
            val = (v or "").strip()
        result[key] = val
    return result


def _load_csv(path: Path) -> list[dict]:
    reader = csv.DictReader(io.StringIO(_read(path)))
    return [_clean_row(row) for row in reader]


def load_transactions(root: Path) -> list[dict]:
    return _load_csv(root / "transactions" / "unbilled-2026-04.csv")


def load_timecards(root: Path) -> list[dict]:
    return _load_csv(root / "sap-outputs" / "timecards-2026-04.csv")


def load_documents(root: Path) -> list[dict]:
    docs_dir = root / "documents"
    results = []
    for f in sorted(docs_dir.glob("*.md")):
        if f.name.lower() == "readme.md":
            continue
        results.append({"id": f.stem, "filename": f.name, "content": _read(f)})
    return results


def load_contract(root: Path) -> str:
    return _read(root / "contracts" / "contract-001.md")


def load_pm_instructions(root: Path) -> str:
    return _read(root / "pm-instructions" / "sample-emails.md")


def load_prior_exceptions(root: Path) -> list[dict]:
    return _load_csv(root / "prior-exceptions" / "resolutions.csv")


def load_draft_invoice(root: Path) -> str:
    return _read(root / "sap-outputs" / "draft-invoice-2026-04.md")
