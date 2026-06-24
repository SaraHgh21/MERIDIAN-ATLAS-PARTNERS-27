import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.agents.orchestrator import BillingOrchestrator
from backend.api import routes

load_dotenv()

DATA_ROOT = Path(os.getenv("DATA_ROOT", Path(__file__).parent.parent))
_orchestrator: BillingOrchestrator | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _orchestrator
    print(f"[startup] Indexing knowledge store from: {DATA_ROOT}")
    _orchestrator = BillingOrchestrator(DATA_ROOT)
    routes.set_orchestrator(_orchestrator)
    print("[startup] Ready")
    yield
    print("[shutdown] Bye")


app = FastAPI(title="Meridian Billing Agents", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes.router)
