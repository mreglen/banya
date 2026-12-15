from datetime import date as dt_date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.security import require_permission
from app.database import get_db
from app.models import (
    Product,
    User,
    WriteOffDocument,
    WriteOffDocumentItem,
)
from app.schemas import WriteOffDocumentCreate, WriteOffDocumentRead

router = APIRouter(prefix="/admin/documents/writeoff", tags=["Documents - WriteOff"])


def _doc_options():
    return (
        joinedload(WriteOffDocument.created_by),
        joinedload(WriteOffDocument.items).joinedload(WriteOffDocumentItem.product),
        joinedload(WriteOffDocument.items).joinedload(WriteOffDocumentItem.created_by),
    )


def _load_document(db: Session, doc_id: int) -> WriteOffDocument:
    doc = (
        db.query(WriteOffDocument)
        .options(*_doc_options())
        .filter(WriteOffDocument.id == doc_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


def _validate_items(db: Session, items):
    if not items:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")
    product_ids = [item.product_id for item in items]
    products = db.query(Product).filter(Product.id.in_(product_ids)).all()
    product_map = {p.id: p for p in products}
    missing = set(product_ids) - set(product_map)
    if missing:
        raise HTTPException(status_code=400, detail=f"Товары не найдены: {missing}")
    for item in items:
        if float(item.quantity) <= 0:
            raise HTTPException(status_code=400, detail="Количество должно быть больше 0")
        product = product_map[item.product_id]
        if not product.is_countable:
            raise HTTPException(
                status_code=400,
                detail=f"Нельзя списать неисчисляемый товар: {product.name}",
            )
    return product_map


ALLOWED_REASONS = {"damage", "bath_needs", "staff", "other"}


def _create_writeoff_document(
    db: Session,
    *,
    date_value: dt_date,
    reason: str = "other",
    comment: Optional[str],
    items,
    created_by_user_id: Optional[int],
    reverses_id: Optional[int] = None,
    reverse_stock: bool = False,
) -> WriteOffDocument:
    product_map = _validate_items(db, items)

    if reason not in ALLOWED_REASONS:
        raise HTTPException(status_code=400, detail="Недопустимая причина списания")

    db_doc = WriteOffDocument(
        date=date_value,
        reason=reason,
        comment=comment,
        status="posted",
        created_by_user_id=created_by_user_id,
        reverses_id=reverses_id,
    )
    db.add(db_doc)
    db.flush()

    for item in items:
        qty = float(item.quantity)
        product = product_map[item.product_id]
        if not reverse_stock:
            current = float(product.total_quantity or 0)
            if qty > current + 1e-9:
                raise HTTPException(
                    status_code=400,
                    detail=f"Нельзя списать больше остатка: {product.name} (доступно {current})",
                )
            product.total_quantity = current - qty
        else:
            product.total_quantity = float(product.total_quantity or 0) + qty

        db.add(
            WriteOffDocumentItem(
                document_id=db_doc.id,
                product_id=item.product_id,
                quantity=qty,
                created_by_user_id=created_by_user_id,
            )
        )

    db.commit()
    return _load_document(db, db_doc.id)


@router.get("/", response_model=List[WriteOffDocumentRead])
def get_documents(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:view')),
):
    return (
        db.query(WriteOffDocument)
        .options(*_doc_options())
        .order_by(WriteOffDocument.id.desc())
        .all()
    )


@router.post("/", response_model=WriteOffDocumentRead, status_code=status.HTTP_201_CREATED)
def create_document(
    payload: WriteOffDocumentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:create', 'documents:manage')),
):
    return _create_writeoff_document(
        db,
        date_value=payload.date or dt_date.today(),
        reason=payload.reason or "other",
        comment=payload.comment,
        items=payload.items,
        created_by_user_id=current_user.user_id,
    )


@router.get("/{doc_id}", response_model=WriteOffDocumentRead)
def get_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:view')),
):
    return _load_document(db, doc_id)


@router.post("/{doc_id}/storno", response_model=WriteOffDocumentRead, status_code=status.HTTP_201_CREATED)
def storno_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:edit', 'documents:manage')),
):
    original = _load_document(db, doc_id)
    if (original.status or "posted") != "posted":
        raise HTTPException(status_code=400, detail="Сторно только для проведённого списания")
    if original.reversed_by_id:
        raise HTTPException(status_code=400, detail="Документ уже сторнирован")
    if original.reverses_id:
        raise HTTPException(status_code=400, detail="Нельзя сторнировать документ сторно")
    if not original.items:
        raise HTTPException(status_code=400, detail="В документе нет позиций")

    class _Item:
        def __init__(self, product_id, quantity):
            self.product_id = product_id
            self.quantity = quantity

    mirror_items = [
        _Item(rp.product_id, abs(float(rp.quantity)))
        for rp in original.items
    ]
    storno_doc = _create_writeoff_document(
        db,
        date_value=dt_date.today(),
        reason=original.reason or "other",
        comment=f"Сторно списания #{original.id}",
        items=mirror_items,
        created_by_user_id=current_user.user_id,
        reverses_id=original.id,
        reverse_stock=True,
    )

    original_reloaded = db.query(WriteOffDocument).filter(WriteOffDocument.id == doc_id).first()
    original_reloaded.reversed_by_id = storno_doc.id
    original_reloaded.status = "reversed"
    db.commit()
    return _load_document(db, storno_doc.id)
