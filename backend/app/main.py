from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles  
from app.database import Base, engine
from app import models  # noqa: F401 - важно для регистрации моделей в metadata
from app.routers import api_router
from app.routers import promotions
from app.routers import audit_logs
from app.routers.seo import router as seo_router
from fastapi.middleware.cors import CORSMiddleware
import os
import sys
import json
from pathlib import Path
from sqlalchemy import text
from jose import jwt, JWTError
from app.audit_logger import write_audit_log
from app.database import SessionLocal
from app import auth as auth_module

# Windows-консоль по умолчанию в cp1251 — debug-print с юникод-символами
# ронял запросы целиком (UnicodeEncodeError внутри хендлеров)
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response


# Middleware to increase request body size limit (50 MB)
class MaxBodySizeMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request._receive = self._receive_with_limit(request, call_next)
        response = await call_next(request)
        return response
    
    def _receive_with_limit(self, request, call_next):
        original_receive = request.receive
        max_body_size = 50 * 1024 * 1024  # 50 MB
        
        async def receive_with_limit():
            message = await original_receive()
            if message["type"] == "http.request":
                body = message.get("body", b"")
                if len(body) > max_body_size:
                    from fastapi import HTTPException
                    raise HTTPException(
                        status_code=413,
                        detail=f"Request body too large. Maximum size is {max_body_size // (1024*1024)} MB"
                    )
            return message
        
        return receive_with_limit


class AuditMutationsMiddleware(BaseHTTPMiddleware):
    """Фиксирует все изменяющие admin API запросы, включая отклонённые."""

    AUDITED_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
    SKIP_PATHS = {
        "/api/admin/login",
        "/api/admin/login-with-remember",
        "/api/admin/refresh",
        "/api/admin/logout",
        "/api/admin/password-reset/request",
        "/api/admin/password-reset/verify",
        "/api/admin/password-reset/complete",
    }
    ACTION_BY_METHOD = {
        "POST": "CREATE",
        "PUT": "UPDATE",
        "PATCH": "UPDATE",
        "DELETE": "DELETE",
    }
    DETAILED_SUCCESS_PREFIXES = (
        "/api/admin/reservations",
        "/api/admin/company/users",
        "/api/admin/company/role",
        "/api/admin/finance",
    )

    async def dispatch(self, request: Request, call_next):
        should_audit = (
            request.method in self.AUDITED_METHODS
            and request.url.path.startswith("/api/")
            and request.url.path not in self.SKIP_PATHS
        )
        payload = await self._extract_json_payload(request) if should_audit else None
        response = await call_next(request)
        path = request.url.path
        if not should_audit:
            return response

        user_id = self._extract_user_id(request)
        parts = [part for part in path.split("/") if part]
        if len(parts) >= 3 and parts[1] == "admin":
            entity_type = parts[2]
            id_index = 3
        else:
            entity_type = parts[1] if len(parts) >= 2 else "api"
            id_index = 2
        entity_id = None
        if len(parts) > id_index and parts[id_index].isdigit():
            entity_id = int(parts[id_index])

        query_params = {
            key: ("***" if any(secret in key.lower() for secret in ("token", "password", "secret")) else value)
            for key, value in request.query_params.items()
        }
        status_code = response.status_code
        if status_code < 400 and any(path.startswith(prefix) for prefix in self.DETAILED_SUCCESS_PREFIXES):
            return response
        result = "успешно" if status_code < 400 else f"отклонено ({status_code})"
        write_audit_log(
            user_id=user_id,
            action=self.ACTION_BY_METHOD.get(request.method, request.method),
            entity_type=entity_type,
            entity_id=entity_id,
            details={
                "source": "http_mutation",
                "method": request.method,
                "path": path,
                "query_params": query_params,
                "payload": payload,
                "status_code": status_code,
            },
            summary=f"{request.method} {path}: {result}",
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )
        return response

    async def _extract_json_payload(self, request: Request):
        content_type = request.headers.get("content-type", "")
        if "application/json" not in content_type.lower():
            return None
        try:
            content_length = int(request.headers.get("content-length") or 0)
        except ValueError:
            content_length = 0
        if content_length > 20000:
            return {"_truncated": True, "reason": "payload_too_large"}

        body = await request.body()
        if not body:
            return None

        async def receive_once():
            return {"type": "http.request", "body": body, "more_body": False}

        request._receive = receive_once
        try:
            parsed = json.loads(body.decode("utf-8"))
            return self._sanitize_payload(parsed)
        except Exception:
            return {"_raw": body[:1000].decode("utf-8", errors="replace")}

    def _sanitize_payload(self, value):
        if isinstance(value, dict):
            sanitized = {}
            for key, item in value.items():
                lowered = str(key).lower()
                if any(secret in lowered for secret in ("password", "token", "secret", "refresh", "code")):
                    sanitized[key] = "***"
                else:
                    sanitized[key] = self._sanitize_payload(item)
            return sanitized
        if isinstance(value, list):
            return [self._sanitize_payload(item) for item in value[:100]]
        if isinstance(value, str) and len(value) > 1000:
            return value[:1000] + "…"
        return value

    def _extract_user_id(self, request: Request):
        auth_header = request.headers.get("Authorization")
        if not auth_header or not auth_header.startswith("Bearer "):
            return None
        token = auth_header.split(" ", 1)[1]
        try:
            payload = jwt.decode(token, auth_module.SECRET_KEY, algorithms=[auth_module.ALGORITHM])
            user_id = payload.get("sub")
            if not user_id:
                return None
            user_id = int(user_id)
        except (JWTError, TypeError, ValueError):
            return None

        db = SessionLocal()
        try:
            session = db.query(models.UserSession).filter(
                models.UserSession.token_hash == auth_module.hash_token(token),
                models.UserSession.is_active == True,
            ).first()
            return user_id if session else None
        except Exception:
            return user_id
        finally:
            db.close()


Base.metadata.create_all(bind=engine)

# Backward-compatible schema patch for existing databases.
with engine.begin() as connection:
    # Baths: ensure slug exists for website routes
    connection.execute(
        text(
            """
            ALTER TABLE baths
            ADD COLUMN IF NOT EXISTS slug VARCHAR(200)
            """
        )
    )
    # Backfill slug for existing rows (keep it deterministic & unique)
    connection.execute(
        text(
            """
            UPDATE baths
            SET slug = COALESCE(NULLIF(slug, ''), bath_id::text)
            WHERE slug IS NULL OR slug = ''
            """
        )
    )
    # Ensure NOT NULL + unique index (idempotent)
    connection.execute(text("ALTER TABLE baths ALTER COLUMN slug SET NOT NULL"))
    connection.execute(
        text(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS ix_baths_slug ON baths (slug)
            """
        )
    )

    connection.execute(
        text(
            """
            ALTER TABLE categories
            ADD COLUMN IF NOT EXISTS is_visible_on_website BOOLEAN NOT NULL DEFAULT FALSE
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE categories
            ADD COLUMN IF NOT EXISTS description TEXT
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS is_countable BOOLEAN NOT NULL DEFAULT TRUE
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS price DOUBLE PRECISION NOT NULL DEFAULT 0
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS is_price_manual BOOLEAN NOT NULL DEFAULT FALSE
            """
        )
    )
    connection.execute(
        text(
            """
            DO $mig$
            BEGIN
              IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'website_price'
              ) THEN
                EXECUTE $q$
                  UPDATE products SET price = website_price
                  WHERE price = 0 AND website_price IS NOT NULL AND website_price > 0
                $q$;
              END IF;
            END
            $mig$;
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products DROP COLUMN IF EXISTS website_price
            """
        )
    )
    connection.execute(
        text(
            """
            DO $mig$
            BEGIN
              IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'settings'
                  AND column_name = 'value' AND udt_name = 'int4'
              ) THEN
                ALTER TABLE settings ALTER COLUMN value TYPE DOUBLE PRECISION USING value::DOUBLE PRECISION;
              END IF;
            END
            $mig$;
            """
        )
    )
    connection.execute(
        text(
            """
            INSERT INTO settings (key, value, description)
            SELECT 'markup_percent', 0, 'Наценка на товары (%)'
            WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'markup_percent')
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE products p SET price = ROUND(
                (p.last_purchase_price * (
                    1 + COALESCE(
                        (SELECT s.value FROM settings s WHERE s.key = 'markup_percent' LIMIT 1),
                        0
                    ) / 100.0
                ))::numeric, 2
            )
            WHERE p.price = 0 AND p.last_purchase_price IS NOT NULL AND p.last_purchase_price > 0
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE realization_documents
            ADD COLUMN IF NOT EXISTS bath_id INTEGER
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS account_id INTEGER REFERENCES organization_accounts(id) ON DELETE SET NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE realization_documents
            ADD COLUMN IF NOT EXISTS account_id INTEGER REFERENCES organization_accounts(id) ON DELETE SET NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE reservations
            ADD COLUMN IF NOT EXISTS income_account_id INTEGER REFERENCES organization_accounts(id) ON DELETE SET NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE reservations
            ADD COLUMN IF NOT EXISTS hourly_rate INTEGER
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE promotions
            ADD COLUMN IF NOT EXISTS image_url VARCHAR(500)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE baths
            ADD COLUMN IF NOT EXISTS time_tariffs JSONB
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE reservations r
            SET hourly_rate = CASE
                WHEN EXTRACT(DOW FROM r.start_datetime) IN (0, 5, 6) THEN b.cost_weekend
                ELSE b.cost_weekday
            END
            FROM baths b
            WHERE r.bath_id = b.bath_id
              AND r.hourly_rate IS NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE bookings
            ADD COLUMN IF NOT EXISTS start_time VARCHAR(5)
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE realization_documents rd
            SET bath_id = r.bath_id
            FROM reservations r
            WHERE rd.reservation_id = r.reservation_id
              AND rd.bath_id IS NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE users
            ALTER COLUMN email DROP NOT NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE reservations
            ADD COLUMN IF NOT EXISTS prepayment INTEGER NOT NULL DEFAULT 0
            """
        )
    )
    connection.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS payment_qr_setting (
                id INTEGER PRIMARY KEY DEFAULT 1,
                image_url VARCHAR(500),
                updated_at TIMESTAMPTZ DEFAULT NOW(),
                uploaded_by_user_id INTEGER REFERENCES users(user_id)
            )
            """
        )
    )
    connection.execute(
        text(
            """
            INSERT INTO payment_qr_setting (id)
            SELECT 1
            WHERE NOT EXISTS (SELECT 1 FROM payment_qr_setting WHERE id = 1)
            """
        )
    )
    # Product requests + entrance document drafts
    connection.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS product_requests (
                id SERIAL PRIMARY KEY,
                date DATE NOT NULL DEFAULT CURRENT_DATE,
                comment TEXT,
                created_by_user_id INTEGER NOT NULL REFERENCES users(user_id),
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'posted'
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE entrance_documents
            SET status = 'posted'
            WHERE status IS NULL OR status = ''
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS created_from_request_id INTEGER REFERENCES product_requests(id)
            """
        )
    )
    connection.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS product_request_items (
                id SERIAL PRIMARY KEY,
                request_id INTEGER NOT NULL REFERENCES product_requests(id) ON DELETE CASCADE,
                product_id INTEGER NOT NULL REFERENCES products(id),
                quantity INTEGER NOT NULL,
                purchase_price DOUBLE PRECISION NOT NULL DEFAULT 0,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                added_by_user_id INTEGER REFERENCES users(user_id),
                processed_by_user_id INTEGER REFERENCES users(user_id),
                processed_at TIMESTAMPTZ,
                entrance_document_id INTEGER REFERENCES entrance_documents(id)
            )
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE reservation_products
            ADD COLUMN IF NOT EXISTS sale_price DOUBLE PRECISION
            """
        )
    )
    connection.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS promotion_incompatibilities (
                promotion_id_a INTEGER NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
                promotion_id_b INTEGER NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
                PRIMARY KEY (promotion_id_a, promotion_id_b),
                CHECK (promotion_id_a < promotion_id_b)
            )
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE reservations
            ADD COLUMN IF NOT EXISTS applied_promotion_ids JSONB
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE promotions
            ADD COLUMN IF NOT EXISTS promotion_type VARCHAR(50) DEFAULT 'standard'
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE promotions
            ADD COLUMN IF NOT EXISTS birthday_window_days INTEGER
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE promotions
            ADD COLUMN IF NOT EXISTS reward_mode VARCHAR(20)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE promotions
            ADD COLUMN IF NOT EXISTS discount_percent DOUBLE PRECISION
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE promotions
            ADD COLUMN IF NOT EXISTS discount_amount INTEGER
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE organization_details
            ADD COLUMN IF NOT EXISTS phone VARCHAR(20) NOT NULL DEFAULT ''
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE organization_details
            SET phone = '+7 (343) 344-87-55'
            WHERE id = 1 AND (phone IS NULL OR phone = '')
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS reverses_id INTEGER REFERENCES entrance_documents(id)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS reversed_by_id INTEGER REFERENCES entrance_documents(id)
            """
        )
    )
    connection.execute(
        text(
            """
            INSERT INTO permissions (code, name, category, description)
            SELECT 'bookings:notify', 'Звуковые уведомления о новых заявках', 'bookings',
                   'Звук при новой заявке с сайта (только при явном назначении роли)'
            WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'bookings:notify')
            """
        )
    )
    # Совместимость старых granular-прав и новых manage-прав: справочник должен содержать оба набора.
    connection.execute(
        text(
            """
            INSERT INTO permissions (code, name, category)
            SELECT v.code, v.name, v.category
            FROM (VALUES
                ('reservations:create', 'Создание бронирований', 'reservations'),
                ('reservations:edit', 'Редактирование бронирований', 'reservations'),
                ('reservations:delete', 'Удаление бронирований', 'reservations'),
                ('reservations:manage', 'Управление бронированиями', 'reservations'),
                ('bookings:manage', 'Управление заявками', 'bookings'),
                ('documents:create', 'Создание документов', 'documents'),
                ('documents:edit', 'Редактирование документов', 'documents'),
                ('documents:delete', 'Удаление документов', 'documents'),
                ('documents:manage', 'Управление документами', 'documents')
            ) AS v(code, name, category)
            WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE p.code = v.code)
            """
        )
    )

    # === Переработка склада: авторство и дробные количества ===
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(user_id)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_document_items
            ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(user_id)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE entrance_document_items
            ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE realization_documents
            ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(user_id)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(user_id)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS marked_for_deletion BOOLEAN NOT NULL DEFAULT FALSE
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS deletion_marked_by_user_id INTEGER REFERENCES users(user_id)
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS deletion_marked_at TIMESTAMPTZ
            """
        )
    )
    connection.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS ix_products_marked_for_deletion
            ON products (marked_for_deletion)
            WHERE marked_for_deletion = TRUE
            """
        )
    )
    # Количества int -> float (идемпотентно через проверку типа)
    for table_name in (
        "entrance_document_items",
        "realization_document_items",
        "reservation_products",
        "product_request_items",
    ):
        connection.execute(
            text(
                f"""
                DO $mig$
                BEGIN
                  IF EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = '{table_name}'
                      AND column_name = 'quantity' AND udt_name = 'int4'
                  ) THEN
                    ALTER TABLE {table_name} ALTER COLUMN quantity TYPE DOUBLE PRECISION USING quantity::DOUBLE PRECISION;
                  END IF;
                END
                $mig$;
                """
            )
        )
    # Backfill авторов поступлений по совпадению responsible_name с ФИО пользователя
    connection.execute(
        text(
            """
            UPDATE entrance_documents ed
            SET created_by_user_id = u.user_id
            FROM users u
            WHERE ed.created_by_user_id IS NULL
              AND ed.responsible_name IS NOT NULL
              AND u.full_name = ed.responsible_name
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE entrance_document_items edi
            SET created_by_user_id = ed.created_by_user_id
            FROM entrance_documents ed
            WHERE edi.document_id = ed.id
              AND edi.created_by_user_id IS NULL
              AND ed.created_by_user_id IS NOT NULL
            """
        )
    )

    # === Переработка: удаление клиентов/поставщиков/поддержки, кассы, причины списаний ===
    # Сначала убираем FK на partners, затем удаляем сами таблицы
    connection.execute(
        text(
            """
            ALTER TABLE entrance_documents
            DROP COLUMN IF EXISTS supplier_id
            """
        )
    )
    connection.execute(text("DROP TABLE IF EXISTS support_ticket_attachments"))
    connection.execute(text("DROP TABLE IF EXISTS support_messages"))
    connection.execute(text("DROP TABLE IF EXISTS support_tickets"))
    connection.execute(text("DROP TABLE IF EXISTS clients"))
    connection.execute(text("DROP TABLE IF EXISTS partners"))
    connection.execute(text("DROP TABLE IF EXISTS user_permissions"))
    connection.execute(
        text(
            """
            ALTER TABLE writeoff_documents
            ADD COLUMN IF NOT EXISTS reason VARCHAR(50) NOT NULL DEFAULT 'other'
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE organization_accounts
            ADD COLUMN IF NOT EXISTS name VARCHAR(100) NOT NULL DEFAULT ''
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE organization_accounts
            ADD COLUMN IF NOT EXISTS kind VARCHAR(20) NOT NULL DEFAULT 'cash'
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE organization_accounts
            ALTER COLUMN bank_name DROP NOT NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE organization_accounts
            ALTER COLUMN account_number DROP NOT NULL
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE bookings
            ADD COLUMN IF NOT EXISTS reservation_id INTEGER REFERENCES reservations(reservation_id)
            """
        )
    )

    # Refresh-сессии: remember_me сохраняется явно, expires_at означает срок refresh-token.
    connection.execute(
        text(
            """
            ALTER TABLE user_sessions
            ADD COLUMN IF NOT EXISTS remember_me BOOLEAN NOT NULL DEFAULT FALSE
            """
        )
    )
    # Одноразовая идемпотентная поправка legacy-сессий: раньше expires_at был сроком access-token.
    connection.execute(
        text(
            """
            UPDATE user_sessions
            SET remember_me = TRUE
            WHERE expires_at - created_at > INTERVAL '1 day'
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE user_sessions
            SET expires_at = created_at + INTERVAL '37 days'
            WHERE remember_me = TRUE
              AND expires_at < created_at + INTERVAL '31 days'
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE user_sessions
            SET expires_at = created_at + INTERVAL '7 days'
            WHERE remember_me = FALSE
              AND expires_at < created_at + INTERVAL '2 days'
            """
        )
    )

    # Мягкое удаление сотрудников и идемпотентный учёт возврата товаров по отменённым броням.
    connection.execute(
        text(
            """
            ALTER TABLE users
            ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ
            """
        )
    )
    connection.execute(
        text(
            """
            ALTER TABLE reservations
            ADD COLUMN IF NOT EXISTS stock_returned BOOLEAN NOT NULL DEFAULT FALSE
            """
        )
    )
    # Исправление накопленных расхождений: старые отменённые брони не возвращали товар.
    # Флаг stock_returned делает корректировку одноразовой и защищает от повторного возврата.
    connection.execute(
        text(
            """
            UPDATE products p
            SET total_quantity = COALESCE(p.total_quantity, 0) + correction.qty
            FROM (
                SELECT rp.product_id, SUM(rp.quantity) AS qty
                FROM reservation_products rp
                JOIN reservations r ON r.reservation_id = rp.reservation_id
                JOIN reservation_status rs ON rs.id = r.status_id
                WHERE lower(rs.status_name) IN ('отменён', 'отменен', 'cancelled', 'canceled')
                  AND r.stock_returned = FALSE
                GROUP BY rp.product_id
            ) correction
            WHERE p.id = correction.product_id
              AND p.is_countable = TRUE
            """
        )
    )
    connection.execute(
        text(
            """
            UPDATE reservations r
            SET stock_returned = TRUE
            FROM reservation_status rs
            WHERE rs.id = r.status_id
              AND lower(rs.status_name) IN ('отменён', 'отменен', 'cancelled', 'canceled')
              AND r.stock_returned = FALSE
            """
        )
    )

    # Канонический набор статусов брони для админки. Старые варианты
    # "закрыт"/"отменён" остаются как синонимы для уже созданных броней.
    connection.execute(
        text(
            """
            INSERT INTO reservation_status (status_name)
            SELECT 'В ожидании'
            WHERE NOT EXISTS (
                SELECT 1 FROM reservation_status WHERE lower(trim(status_name)) = 'в ожидании'
            )
            UNION ALL
            SELECT 'Подтверждено'
            WHERE NOT EXISTS (
                SELECT 1 FROM reservation_status WHERE lower(trim(status_name)) = 'подтверждено'
            )
            UNION ALL
            SELECT 'В работе'
            WHERE NOT EXISTS (
                SELECT 1 FROM reservation_status WHERE lower(trim(status_name)) = 'в работе'
            )
            UNION ALL
            SELECT 'Завершено'
            WHERE NOT EXISTS (
                SELECT 1 FROM reservation_status
                WHERE lower(trim(status_name)) IN ('завершено', 'закрыт')
            )
            UNION ALL
            SELECT 'Отменено'
            WHERE NOT EXISTS (
                SELECT 1 FROM reservation_status
                WHERE lower(trim(status_name)) IN ('отменено', 'отменён', 'отменен')
            )
            """
        )
    )

app = FastAPI(title='Бани', redirect_slashes=False)

# Add middleware to increase body size limit
app.add_middleware(MaxBodySizeMiddleware)
app.add_middleware(AuditMutationsMiddleware)

# CORS configuration - restrict to specific origins for security
ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS", 
    "http://localhost:3000,http://127.0.0.1:3000"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files directories
# Use absolute path based on this file's location
BASE_DIR = Path(__file__).resolve().parent.parent

public_img_dir = BASE_DIR / "public" / "img"
if public_img_dir.exists():
    app.mount("/img", StaticFiles(directory=str(public_img_dir)), name="static_images")

# Mount uploads directory for bath photos
uploads_dir = BASE_DIR / "uploads"
uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

app.include_router(api_router)
app.include_router(seo_router)
app.include_router(promotions.router, prefix="/api", tags=["promotions"])
app.include_router(audit_logs.router)
