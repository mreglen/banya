"""Initial seed for a clean database: permissions, statuses, two baths, one admin.
Run from /root/banya/backend: ADMIN_PASSWORD='...' venv/bin/python seed_initial.py
"""
import os
from app.database import SessionLocal
import app.main  # noqa: F401 - creates schema on import
from app.models import User, Permission, ReservationStatus, Bath, Photo
from app.security import hash_password
from app.phone_utils import normalize_phone
from seed_admin import PERMISSIONS

ADMIN_EMAIL = "khram4uk@yandex.ru"
ADMIN_PHONE = "89959356025"
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD")
ADMIN_NAME = "Храмцов Илья Александрович"

STATUSES = [
    (1, "В ожидании"),
    (2, "Подтверждено"),
    (3, "в работе"),
    (4, "закрыт"),
    (5, "Завершено"),
    (6, "Отменено"),
]

BATHS = [
    {
        "slug": "kedrovaya",
        "name": "Кедровая баня",
        "title": "Русская баня на дровах",
        "cost_weekday": 1500,
        "cost_weekend": 2000,
        "min_booking_hours": 2,
        "base_guests": 6,
        "extra_guest_price": 200,
        "description": "Кедровая баня — русская баня на дровах. Николаевские бани, Екатеринбург, ул. Кизеловская, 18.",
        "photos": [
            "/img/baths/kedrovaya_1.jpg",
            "/img/baths/kedrovaya_2.jpeg",
            "/img/baths/kedrovaya_3.jpeg",
            "/img/baths/kedrovaya_4.jpeg",
        ],
    },
    {
        "slug": "lipovaya",
        "name": "Липовая баня",
        "title": "Русская баня на дровах",
        "cost_weekday": 1200,
        "cost_weekend": 1800,
        "min_booking_hours": 2,
        "base_guests": 4,
        "extra_guest_price": 200,
        "description": "Липовая баня — русская баня на дровах. Николаевские бани, Екатеринбург, ул. Кизеловская, 18.",
        "photos": [
            "/img/baths/lipovaya_1.jpg",
            "/img/baths/lipovaya_2.jpg",
        ],
    },
]


def main() -> None:
    if not ADMIN_PASSWORD:
        raise RuntimeError("Set ADMIN_PASSWORD environment variable")
    db = SessionLocal()
    try:
        for code, name, category in PERMISSIONS:
            if not db.query(Permission).filter(Permission.code == code).first():
                db.add(Permission(code=code, name=name, category=category))
        db.commit()
        print(f"Permissions: {db.query(Permission).count()}")

        for sid, sname in STATUSES:
            if not db.query(ReservationStatus).filter(ReservationStatus.id == sid).first():
                db.add(ReservationStatus(id=sid, status_name=sname))
        db.commit()
        print(f"Statuses: {db.query(ReservationStatus).count()}")

        for data in BATHS:
            bath = db.query(Bath).filter(Bath.slug == data["slug"]).first()
            if not bath:
                bath = Bath(**{k: v for k, v in data.items() if k != "photos"})
                db.add(bath)
                db.commit()
                db.refresh(bath)
                for url in data["photos"]:
                    db.add(Photo(image_url=url, bath_id=bath.bath_id))
                db.commit()
                print(f"Bath created: {bath.name} (id={bath.bath_id}, slug={bath.slug})")
            else:
                print(f"Bath exists: {bath.name}")

        phone = normalize_phone(ADMIN_PHONE)
        user = db.query(User).filter((User.email == ADMIN_EMAIL) | (User.phone == phone)).first()
        if user:
            user.email = ADMIN_EMAIL
            user.phone = phone
            user.password_hash = hash_password(ADMIN_PASSWORD)
            user.full_name = ADMIN_NAME
            user.is_admin = True
            user.is_director = False
            user.role_id = None
            user.is_active = True
        else:
            user = User(
                email=ADMIN_EMAIL,
                phone=phone,
                password_hash=hash_password(ADMIN_PASSWORD),
                full_name=ADMIN_NAME,
                is_admin=True,
                is_director=False,
                role_id=None,
                is_active=True,
            )
            db.add(user)
        db.commit()
        db.refresh(user)
        print(f"Admin ready: user_id={user.user_id}, phone={user.phone}, name={user.full_name}")
        print(f"Total users: {db.query(User).count()}, total baths: {db.query(Bath).count()}")
    finally:
        db.close()


if __name__ == "__main__":
    main()