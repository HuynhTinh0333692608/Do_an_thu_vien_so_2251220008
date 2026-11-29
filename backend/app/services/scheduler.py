import logging
import threading

from .. import config
from ..database import SessionLocal
from . import circulation

log = logging.getLogger("scheduler")
_stop = threading.Event()
_thread: threading.Thread | None = None


def _loop() -> None:
    while not _stop.is_set():
        try:
            with SessionLocal() as db:
                result = circulation.run_scheduler(db)
            if result["released"] or result["overdue"]:
                log.info("Scheduler: giải phóng %s giữ chỗ, đánh dấu %s Overdue", result["released"], result["overdue"])
        except Exception:  # noqa: BLE001
            log.exception("Scheduler gặp lỗi")
        _stop.wait(config.SCHEDULER_INTERVAL_SECONDS)


def start() -> None:
    global _thread
    if _thread and _thread.is_alive():
        return
    _stop.clear()
    _thread = threading.Thread(target=_loop, name="library-scheduler", daemon=True)
    _thread.start()


def stop() -> None:
    _stop.set()
