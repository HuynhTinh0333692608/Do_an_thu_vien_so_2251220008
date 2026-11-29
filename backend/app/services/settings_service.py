from sqlalchemy.orm import Session

from ..models import Setting

# Giá trị mặc định – có thể chỉnh trong trang Admin > Cấu hình (lưu ở bảng `settings`)
DEFAULTS: dict[str, float | int | str] = {
    "studentLimit": 2,
    "studentDays": 10,
    "studentRenewDays": 5,
    "lecturerLimit": 3,
    "lecturerDays": 15,
    "lecturerRenewDays": 7,
    "maxRenewals": 1,
    "lateFeePerDay": 2000,
    "lostMultiplier": 2,
    "lostReplaceFee": 20000,
    "damagedPercent": 50,
    "reservationHours": 24,
    "restrictedPreviewPages": 10,
    "confidenceThreshold": 0.7,
    "semanticMinScore": 0.05,
    "vectorHost": "localhost:8000",
}


def _cast(key: str, raw: str):
    default = DEFAULTS[key]
    if isinstance(default, str):
        return str(raw)
    try:
        return float(raw) if isinstance(default, float) else int(float(raw))
    except ValueError:
        return default


def get_settings(db: Session) -> dict:
    stored = {s.key: s.value for s in db.query(Setting).all()}
    return {k: (_cast(k, stored[k]) if k in stored else v) for k, v in DEFAULTS.items()}


def update_settings(db: Session, patch: dict) -> dict:
    for key, value in patch.items():
        if key not in DEFAULTS:
            continue
        row = db.get(Setting, key)
        if row:
            row.value = str(value)
        else:
            db.add(Setting(key=key, value=str(value)))
    db.commit()
    return get_settings(db)


def reader_limits(user, cfg: dict) -> tuple[int, int, int]:
    """(số cuốn, số ngày mượn, số ngày gia hạn): SV 2/10/+5; GV 3/15/+7."""
    if user.user_type == "lecturer":
        return cfg["lecturerLimit"], cfg["lecturerDays"], cfg["lecturerRenewDays"]
    return cfg["studentLimit"], cfg["studentDays"], cfg["studentRenewDays"]
