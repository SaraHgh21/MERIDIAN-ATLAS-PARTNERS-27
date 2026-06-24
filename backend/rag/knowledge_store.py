"""
Lightweight in-memory keyword search — no external dependencies.
Scores documents using TF overlap against the query (no model downloads needed).
"""
import re
import math
from collections import Counter

COLLECTIONS = ["contract_rules", "prior_resolutions", "pm_instructions", "backup_documents"]


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def _bm25_score(query_tokens: list[str], doc_tokens: list[str], avg_dl: float, k1: float = 1.5, b: float = 0.75) -> float:
    doc_freq = Counter(doc_tokens)
    dl = len(doc_tokens)
    score = 0.0
    for term in set(query_tokens):
        tf = doc_freq.get(term, 0)
        if tf == 0:
            continue
        idf = math.log(1 + 1 / (tf + 0.5))
        score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / max(avg_dl, 1)))
    return score


class KnowledgeStore:
    def __init__(self):
        self._collections: dict[str, list[dict]] = {name: [] for name in COLLECTIONS}

    def add_documents(self, collection_name: str, docs: list[dict]) -> None:
        """Each doc must have: id (str), text (str), metadata (dict)."""
        self._collections.setdefault(collection_name, []).extend(docs)

    def query(self, collection_name: str, query_text: str, n_results: int = 3) -> list[dict]:
        docs = self._collections.get(collection_name, [])
        if not docs:
            return []
        query_tokens = _tokenize(query_text)
        avg_dl = sum(len(_tokenize(d["text"])) for d in docs) / len(docs)
        scored = [
            (_bm25_score(query_tokens, _tokenize(d["text"]), avg_dl), d)
            for d in docs
        ]
        scored.sort(key=lambda x: x[0], reverse=True)
        max_score = scored[0][0] or 1.0
        return [
            {
                "text": d["text"],
                "metadata": d.get("metadata", {}),
                "distance": 1.0 - (score / max_score),
            }
            for score, d in scored[:n_results]
        ]

    def query_all(self, query_text: str, n_results: int = 2) -> list[dict]:
        all_results = []
        for name in COLLECTIONS:
            for r in self.query(name, query_text, n_results):
                r["collection"] = name
                all_results.append(r)
        all_results.sort(key=lambda x: x["distance"])
        return all_results
