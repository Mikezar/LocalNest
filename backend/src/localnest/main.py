import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from localnest.config import Settings
from localnest.db.engine import create_db_engine, create_session_factory
from localnest.db.migrations import upgrade_to_head
from localnest.documents import router as documents_router
from localnest.embedding_models import router as models_router
from localnest.errors import BaseError
from localnest.indexes import router as indexes_router
from localnest.jobs import router as jobs_router
from localnest.jobs.worker import JobWorker
from localnest.schemas import HealthResponse

from . import __version__

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(levelname)s - %(name)s - %(message)s"
)

settings = Settings()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    runtime_settings = Settings()
    runtime_settings.data_dir.mkdir(parents=True, exist_ok=True)
    upgrade_to_head(runtime_settings.database_url)
    engine = create_db_engine(runtime_settings.database_url)
    session_factory = create_session_factory(engine)
    app.state.engine = engine
    app.state.session_factory = session_factory

    worker: JobWorker | None = None
    if runtime_settings.worker_enabled:
        worker = JobWorker(session_factory, poll_interval=runtime_settings.worker_poll_interval)
        worker.start()
    app.state.worker = worker

    try:
        yield
    finally:
        if worker is not None:
            worker.stop()
        engine.dispose()
        app.state.worker = None
        app.state.engine = None
        app.state.session_factory = None


app = FastAPI(
    title=settings.app_name,
    description=settings.description,
    version=__version__,
    lifespan=lifespan,
)


@app.exception_handler(BaseError)
async def base_exception_handler(_: Request, exc: BaseError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})


@app.get("/health")
def read_health() -> HealthResponse:
    return HealthResponse(
        status="healthy",
        application=settings.app_name,
        version=__version__,
        environment=settings.environment,
    )


app.include_router(documents_router.router)
app.include_router(jobs_router.router)
app.include_router(indexes_router.router)
app.include_router(models_router.router)
