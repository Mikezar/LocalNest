import logging
import threading
from collections.abc import Callable

from sqlalchemy.orm import Session, sessionmaker

from localnest.db.models import Job, JobKind
from localnest.jobs.queue import claim_next_job, complete_job, fail_job
from localnest.jobs.scan import run_scan_job

logger = logging.getLogger(__name__)

type JobHandler = Callable[[Session, Job], None]


class JobWorker:
    """Runs queued jobs one at a time on a single background thread."""

    def __init__(self, session_factory: sessionmaker[Session], poll_interval: float = 1.0) -> None:
        self._session_factory = session_factory
        self._poll_interval = poll_interval
        self._handlers: dict[JobKind, JobHandler] = {JobKind.SCAN: run_scan_job}
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def run_job(self) -> bool:
        """Claim and run one job. Returns False when there was nothing to do."""
        with self._session_factory() as session:
            job = claim_next_job(session, self._handlers.keys())
            if job is None:
                return False

            try:
                handler = self._handlers[job.kind]
                handler(session, job)
                complete_job(job)
                session.commit()
                logger.info("Job %s (%s) completed", job.id, job.kind)
            except Exception as e:
                # Drop whatever the handler added, then record the failure on its own.
                session.rollback()
                logger.exception("Job %s (%s) failed", job.id, job.kind)
                fail_job(job, f"{type(e).__name__}: {e}")
                session.commit()

            return True

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                did_work = self.run_job()
            except Exception:
                logger.exception("Worker encountered an error outside a job")
                did_work = False

            if not did_work:
                self._stop.wait(self._poll_interval)

    def start(self) -> None:
        if self._thread is not None:
            raise RuntimeError("Worker already started")

        self._thread = threading.Thread(target=self._run, name="localnest-worker", daemon=True)
        self._thread.start()
        logger.info("Worker started")

    def stop(self, timeout: float = 10.0) -> None:
        self._stop.set()
        if self._thread is None:
            return

        self._thread.join(timeout)
        if self._thread.is_alive():
            logger.warning("Worker did not stop within %s seconds", timeout)
        else:
            logger.info("Worker stopped")
