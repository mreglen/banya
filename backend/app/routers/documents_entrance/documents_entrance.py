from datetime import date as dt_date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.security import require_permission
from app.database import get_db
from app.models import (
    EntranceDocument,
    EntranceDocumentItem,
    Product,
    ProductRequestItem,
    OrganizationAccount,
    User,
)
from app.schemas import EntranceDocumentRead, EntranceReceiveCreate
from app.pricing import get_markup_percent, price_from_purchase

router = APIRouter(prefix="/admin/documents/entrance", tags=["Documents - Entrance"])


def _load_document(db: Session, doc_id: int) -> EntranceDocument:
    doc = (
        db.query(EntranceDocument)
        .options(
            joinedload(EntranceDocument.created_by),
            joinedload(EntranceDocument.items).joinedload(EntranceDocumentItem.product),
            joinedload(EntranceDocument.items).joinedload(EntranceDocumentItem.created_by),
        )
        .filter(EntranceDocument.id == doc_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


def _validate_account(db: Session, account_id: Optional[int]):
    if not account_id:
        return
    account = db.query(OrganizationAccount).filter(OrganizationAccount.id == account_id).first()
    if not account:
        raise HTTPException(status_code=400, detail="Счет списания не найден")


def _load_countable_products(db: Session, product_ids: List[int]) -> dict:
    if not product_ids:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")
    products = db.query(Product).filter(Product.id.in_(product_ids)).all()
    product_map = {p.id: p for p in products}
    missing = set(product_ids) - set(product_map)
    if missing:
        raise HTTPException(status_code=400, detail=f"Товары не найдены: {missing}")
    non_countable = [product_map[pid].name for pid in product_ids if not product_map[pid].is_countable]
    if non_countable:
        raise HTTPException(
            status_code=400,
            detail=f"Нельзя оприходовать неисчисляемые товары: {', '.join(non_countable)}",
        )
    return product_map


def _apply_stock_from_items(db: Session, items, *, update_sale_prices: bool = True, reverse: bool = False):
    """Применить остатки. reverse=True — откат (сторно)."""
    markup = get_markup_percent(db)
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        if not product or not product.is_countable:
            continue
        qty = float(item.quantity or 0)
        if reverse:
            product.total_quantity = (product.total_quantity or 0) - qty
            continue
        product.total_quantity = (product.total_quantity or 0) + qty
        product.last_purchase_price = float(item.purchase_price or 0)
        if update_sale_prices and not product.is_price_manual:
            product.price = price_from_purchase(float(item.purchase_price or 0), markup)
            product.is_price_manual = False


def _link_request_items(db: Session, request_id: Optional[int], entrance_id: int):
    if not request_id:
        return
    items = (
        db.query(ProductRequestItem)
        .filter(
            ProductRequestItem.request_id == request_id,
            ProductRequestItem.status == "approved",
            ProductRequestItem.entrance_document_id.is_(None),
        )
        .all()
    )
    for item in items:
        item.entrance_document_id = entrance_id


def _create_posted_document(
    db: Session,
    *,
    date_value: dt_date,
    responsible_name: str,
    comment: Optional[str],
    account_id: Optional[int],
    items,
    update_sale_prices: bool = True,
    created_from_request_id: Optional[int] = None,
    reverses_id: Optional[int] = None,
    apply_stock: bool = True,
    reverse_stock: bool = False,
    created_by_user_id: Optional[int] = None,
) -> EntranceDocument:
    product_ids = [item.product_id for item in items]
    _load_countable_products(db, product_ids)
    _validate_account(db, account_id)

    for item in items:
        if float(item.quantity) == 0:
            raise HTTPException(status_code=400, detail="Количество не может быть 0")
        if float(item.purchase_price or 0) < 0:
            raise HTTPException(status_code=400, detail="Цена закупки не может быть отрицательной")

    total_amount = sum(float(item.quantity) * float(item.purchase_price or 0) for item in items)

    db_doc = EntranceDocument(
        date=date_value,
        responsible_name=responsible_name,
        supplier_number=None,
        comment=comment,
        account_id=account_id,
        total_amount=total_amount,
        status="posted",
        created_from_request_id=created_from_request_id,
        reverses_id=reverses_id,
        created_by_user_id=created_by_user_id,
    )
    db.add(db_doc)
    db.flush()

    for item in items:
        db.add(
            EntranceDocumentItem(
                document_id=db_doc.id,
                product_id=item.product_id,
                quantity=float(item.quantity),
                purchase_price=float(item.purchase_price or 0),
                created_by_user_id=created_by_user_id,
            )
        )

    if apply_stock:
        _apply_stock_from_items(
            db,
            items,
            update_sale_prices=update_sale_prices and not reverse_stock,
            reverse=reverse_stock,
        )

    if created_from_request_id and not reverses_id:
        _link_request_items(db, created_from_request_id, db_doc.id)

    db.commit()
    return _load_document(db, db_doc.id)


@router.get("/", response_model=List[EntranceDocumentRead])
def get_documents(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:view')),
):
    """Журнал: по умолчанию все не-draft (posted + reversed)."""
    query = db.query(EntranceDocument).options(
        joinedload(EntranceDocument.created_by),
        joinedload(EntranceDocument.items).joinedload(EntranceDocumentItem.product),
        joinedload(EntranceDocument.items).joinedload(EntranceDocumentItem.created_by),
    )
    if status_filter:
        query = query.filter(EntranceDocument.status == status_filter)
    else:
        query = query.filter(EntranceDocument.status != "draft")
    return query.order_by(EntranceDocument.id.desc()).all()


@router.post("/receive", response_model=EntranceDocumentRead, status_code=status.HTTP_201_CREATED)
def receive_stock(
    payload: EntranceReceiveCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:create', 'documents:manage')),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")
    for item in payload.items:
        if float(item.quantity) <= 0:
            raise HTTPException(status_code=400, detail="Количество должно быть больше 0")

    responsible = current_user.full_name or (payload.responsible_name or "").strip() or "Пользователь"
    return _create_posted_document(
        db,
        date_value=payload.date or dt_date.today(),
        responsible_name=responsible,
        comment=payload.comment,
        account_id=payload.account_id,
        items=payload.items,
        update_sale_prices=payload.update_sale_prices,
        created_from_request_id=payload.created_from_request_id,
        created_by_user_id=current_user.user_id,
    )


@router.get("/{doc_id}", response_model=EntranceDocumentRead)
def get_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:view')),
):
    return _load_document(db, doc_id)


@router.post("/{doc_id}/storno", response_model=EntranceDocumentRead, status_code=status.HTTP_201_CREATED)
def storno_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('documents:edit', 'documents:manage')),
):
    original = _load_document(db, doc_id)
    if (original.status or "posted") != "posted":
        raise HTTPException(status_code=400, detail="Сторно только для проведённого поступления")
    if original.reversed_by_id:
        raise HTTPException(status_code=400, detail="Документ уже сторнирован")
    if original.reverses_id:
        raise HTTPException(status_code=400, detail="Нельзя сторнировать документ сторно")
    if not original.items:
        raise HTTPException(status_code=400, detail="В документе нет позиций")

    class _Item:
        def __init__(self, product_id, quantity, purchase_price):
            self.product_id = product_id
            self.quantity = quantity
            self.purchase_price = purchase_price

    # Положительные qty в сторно-доке; склад откатываем через reverse=True
    mirror_items = [
        _Item(rp.product_id, abs(float(rp.quantity)), float(rp.purchase_price or 0))
        for rp in original.items
    ]
    responsible = current_user.full_name or "Пользователь"
    storno_doc = _create_posted_document(
        db,
        date_value=dt_date.today(),
        responsible_name=responsible,
        comment=f"Сторно поступления #{original.id}",
        account_id=original.account_id,
        items=mirror_items,
        update_sale_prices=False,
        created_from_request_id=None,
        reverses_id=original.id,
        apply_stock=True,
        reverse_stock=True,
        created_by_user_id=current_user.user_id,
    )

    # total_amount для финансов — отрицательный; оригинал остаётся posted (чтобы +/− дали 0)
    storno_loaded = db.query(EntranceDocument).filter(EntranceDocument.id == storno_doc.id).first()
    original_reloaded = db.query(EntranceDocument).filter(EntranceDocument.id == doc_id).first()
    storno_loaded.total_amount = -abs(float(original_reloaded.total_amount or 0))
    original_reloaded.reversed_by_id = storno_doc.id
    db.commit()
    return _load_document(db, storno_doc.id)
