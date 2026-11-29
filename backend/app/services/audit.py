from sqlalchemy.orm import Session

from ..models import SystemLog, User


def write_log(db: Session, actor: User | None, action: str, target: str = "", detail: str = "") -> None:
    db.add(
        SystemLog(
            actor_id=actor.id if actor else None,
            actor_name=actor.full_name if actor else "Hệ thống",
            action=action[:80],
            target=target[:150],
            detail=detail[:500],
        )
    )
