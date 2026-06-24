"""Base agent — no LLM dependency, just logging and RAG access."""
import datetime
from backend.rag.knowledge_store import KnowledgeStore


class BaseAgent:
    def __init__(self, knowledge_store: KnowledgeStore):
        self.ks = knowledge_store
        self.logs: list[dict] = []

    def log(self, message: str, level: str = "info") -> None:
        self.logs.append({
            "agent_name": self.__class__.__name__,
            "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
            "message": message,
            "level": level,
        })

    def rag_lookup(self, query: str, collection: str | None = None, n: int = 3) -> list[str]:
        """Return top-n matching text snippets from the knowledge store."""
        if collection:
            results = self.ks.query(collection, query, n_results=n)
        else:
            results = self.ks.query_all(query, n_results=2)
        return [r["text"][:600] for r in results]
