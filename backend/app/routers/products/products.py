import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status, Request, BackgroundTasks
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.exc import IntegrityError
from typing import List, Optional
import os
from pathlib import Path
import hashlib
from app.database import get_db
from app.database import SessionLocal
from app.models import (
    Product as ProductModel,
    Category,
    Photo,
    UnitOfMeasurement,
    User,
    EntranceDocument,
    EntranceDocumentItem,
    RealizationDocument,
    RealizationDocumentItem,
    WriteOffDocument,
    WriteOffDocumentItem,
)
from app.schemas import Product, ProductCreate, ProductDeletionRequestRead, UnitOfMeasurementResponse, StockProduct, UnitOfMeasurementBase, ProductMovementRead
from app.auth import get_current_user
from app.security import require_permission, require_admin
from app.audit_logger import log_detailed_action, get_client_ip
from app.image_utils import process_image_to_webp
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin/products", tags=["products"])


UPLOAD_DIR = Path("uploads/photos/products/")
VIDEO_UPLOAD_DIR = Path("uploads/videos/products/")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
VIDEO_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".ogg", ".mkv", ".m4v"}


def _is_video_upload(file: UploadFile) -> bool:
    content_type = (file.content_type or "").lower()
    if content_type.startswith("video/"):
        return True
    ext = Path(file.filename or "").suffix.lower()
    return ext in VIDEO_EXTENSIONS


def create_product_with_photos(db: Session, product_data: ProductCreate, photo_urls: List[str] = None):
    if product_data.category_id is not None:
        category = db.query(Category).filter(Category.id == product_data.category_id).first()
        if not category:
            raise HTTPException(status_code=400, detail="Category does not exist")

    if product_data.unit_id is not None:
        unit = db.query(UnitOfMeasurement).filter(UnitOfMeasurement.id == product_data.unit_id).first()
        if not unit:
            raise HTTPException(status_code=400, detail="Unit of measurement does not exist")

    db_product = ProductModel(
        name=product_data.name,
        description=product_data.description,
        is_visible_on_website=product_data.is_visible_on_website,
        is_countable=product_data.is_countable,
        category_id=product_data.category_id,
        unit_id=product_data.unit_id,
        price=float(product_data.price or 0),
        is_price_manual=False,
        min_stock=0.0 if not product_data.is_countable else product_data.min_stock
    )
    db.add(db_product)
    db.commit()
    db.refresh(db_product)

    if photo_urls:
        for url in photo_urls:
            db_photo = Photo(image_url=url, product_id=db_product.id)
            db.add(db_photo)
        db.commit()
        db.refresh(db_product)

    return db_product

# --- ЭНДПОИНТЫ ---

@router.get("/{product_id}/movements", response_model=list[ProductMovementRead])
def get_product_movements(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:view')),
):
    """Лента движений товара: поступления, списания, реализации."""
    product = db.query(ProductModel).filter(ProductModel.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    movements = []

    entrance_rows = (
        db.query(EntranceDocumentItem, EntranceDocument)
        .join(EntranceDocument, EntranceDocumentItem.document_id == EntranceDocument.id)
        .filter(EntranceDocumentItem.product_id == product_id)
        .all()
    )
    for item, doc in entrance_rows:
        user = item.created_by or doc.created_by
        movements.append(ProductMovementRead(
            type="entrance",
            document_id=doc.id,
            item_id=item.id,
            date=doc.date,
            created_at=item.created_at or doc.created_at,
            quantity=float(item.quantity or 0) * (-1 if doc.reverses_id else 1),
            price=float(item.purchase_price or 0),
            user_name=(user.full_name if user else doc.responsible_name),
            comment=doc.comment,
        ))

    writeoff_rows = (
        db.query(WriteOffDocumentItem, WriteOffDocument)
        .join(WriteOffDocument, WriteOffDocumentItem.document_id == WriteOffDocument.id)
        .filter(WriteOffDocumentItem.product_id == product_id)
        .all()
    )
    for item, doc in writeoff_rows:
        user = item.created_by or doc.created_by
        # сторно списания возвращает товар на склад
        sign = 1 if doc.reverses_id else -1
        movements.append(ProductMovementRead(
            type="writeoff",
            document_id=doc.id,
            item_id=item.id,
            date=doc.date,
            created_at=item.created_at or doc.created_at,
            quantity=float(item.quantity or 0) * sign,
            price=None,
            user_name=(user.full_name if user else None),
            comment=doc.comment,
        ))

    realization_rows = (
        db.query(RealizationDocumentItem, RealizationDocument)
        .join(RealizationDocument, RealizationDocumentItem.document_id == RealizationDocument.id)
        .filter(RealizationDocumentItem.product_id == product_id)
        .all()
    )
    for item, doc in realization_rows:
        # отрицательная реализация (возврат/сторно) возвращает товар на склад
        sign = -1 if float(doc.total_amount or 0) >= 0 else 1
        movements.append(ProductMovementRead(
            type="realization",
            document_id=doc.id,
            item_id=item.id,
            date=doc.date,
            created_at=None,
            quantity=float(item.quantity or 0) * sign,
            price=float(item.price or 0),
            user_name=(doc.created_by.full_name if doc.created_by else None),
            comment=doc.client_name,
        ))

    movements.sort(key=lambda m: (m.date, m.item_id), reverse=True)
    return movements[:100]



@router.post("/", response_model=Product)
def create_product(
    product: ProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    db_product = create_product_with_photos(db, product)
    db_product.created_by_user_id = current_user.user_id
    db.commit()
    db.refresh(db_product)
    return db_product


@router.get("/", response_model=list[Product])
def read_products(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:view')),
):
    return db.query(ProductModel)\
             .options(
                 joinedload(ProductModel.photos),
                 joinedload(ProductModel.unit)
             ).all()

@router.get("/units/", response_model=List[UnitOfMeasurementResponse])
def get_units_of_measurement(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:view')),
):
    return db.query(UnitOfMeasurement).all()

@router.post("/units/", response_model=UnitOfMeasurementResponse, status_code=status.HTTP_201_CREATED)
def create_unit_of_measurement(
    unit: UnitOfMeasurementBase,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    """Create a new unit of measurement"""
    # Check if unit with same name already exists
    existing = db.query(UnitOfMeasurement).filter(UnitOfMeasurement.name == unit.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Единица измерения с таким названием уже существует")

    db_unit = UnitOfMeasurement(
        name=unit.name,
        description=unit.description
    )
    db.add(db_unit)
    db.commit()
    db.refresh(db_unit)
    return db_unit

@router.put("/units/{unit_id}", response_model=UnitOfMeasurementResponse)
def update_unit_of_measurement(
    unit_id: int,
    unit: UnitOfMeasurementBase,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    """Update an existing unit of measurement"""
    db_unit = db.query(UnitOfMeasurement).filter(UnitOfMeasurement.id == unit_id).first()
    if not db_unit:
        raise HTTPException(status_code=404, detail="Единица измерения не найдена")

    # Check if new name conflicts with existing unit
    existing = db.query(UnitOfMeasurement).filter(
        UnitOfMeasurement.name == unit.name,
        UnitOfMeasurement.id != unit_id
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Единица измерения с таким названием уже существует")

    db_unit.name = unit.name
    db_unit.description = unit.description
    db.commit()
    db.refresh(db_unit)
    return db_unit

@router.delete("/units/{unit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_unit_of_measurement(
    unit_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    """Delete a unit of measurement"""
    db_unit = db.query(UnitOfMeasurement).filter(UnitOfMeasurement.id == unit_id).first()
    if not db_unit:
        raise HTTPException(status_code=404, detail="Единица измерения не найдена")

    # Check if any products are using this unit
    products_using_unit = db.query(ProductModel).filter(ProductModel.unit_id == unit_id).count()
    if products_using_unit > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Невозможно удалить: эту единицу измерения используют {products_using_unit} товаров"
        )

    db.delete(db_unit)
    db.commit()
    return


@router.get("/deletion-requests/", response_model=list[ProductDeletionRequestRead])
def get_products_marked_for_deletion(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin()),
):
    """Список товаров, ожидающих решения администратора об удалении."""
    products = (
        db.query(ProductModel)
        .options(
            joinedload(ProductModel.photos),
            joinedload(ProductModel.unit),
            joinedload(ProductModel.deletion_marked_by),
        )
        .filter(ProductModel.marked_for_deletion.is_(True))
        .order_by(ProductModel.deletion_marked_at.desc().nullslast(), ProductModel.id.desc())
        .all()
    )
    return [
        ProductDeletionRequestRead(product=product, marked_by=product.deletion_marked_by)
        for product in products
    ]


@router.post("/{product_id}/mark-for-deletion", response_model=Product)
def mark_product_for_deletion(
    product_id: int,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    product = db.query(ProductModel).filter(ProductModel.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    if not product.marked_for_deletion:
        product.marked_for_deletion = True
        product.deletion_marked_by_user_id = current_user.user_id
        product.deletion_marked_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(product)
        background_tasks.add_task(
            log_detailed_action,
            db=SessionLocal(),
            user_id=current_user.user_id,
            action="MARK_FOR_DELETION",
            entity_type="product",
            entity_id=product_id,
            details={"name": product.name},
            summary=f"Пометил товар «{product.name}» на удаление",
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("user-agent"),
        )
    return product


@router.post("/{product_id}/unmark-for-deletion", response_model=Product)
def unmark_product_for_deletion(
    product_id: int,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    product = db.query(ProductModel).filter(ProductModel.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    if product.marked_for_deletion:
        product.marked_for_deletion = False
        product.deletion_marked_by_user_id = None
        product.deletion_marked_at = None
        db.commit()
        db.refresh(product)
        background_tasks.add_task(
            log_detailed_action,
            db=SessionLocal(),
            user_id=current_user.user_id,
            action="UNMARK_FOR_DELETION",
            entity_type="product",
            entity_id=product_id,
            details={"name": product.name},
            summary=f"Снял пометку на удаление с товара «{product.name}»",
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("user-agent"),
        )
    return product


@router.get("/{product_id}", response_model=Product)
@router.get("/{product_id}/", response_model=Product, include_in_schema=False)
def read_product(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:view')),
):
    product = db.query(ProductModel)\
        .options(joinedload(ProductModel.photos))\
        .filter(ProductModel.id == product_id)\
        .first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product

@router.put("/{product_id}", response_model=Product)
@router.put("/{product_id}/", response_model=Product, include_in_schema=False)
def update_product(
    product_id: int,
    product: ProductCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage'))
):
    db_product = db.query(ProductModel).filter(ProductModel.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")

    if product.unit_id is not None:
        unit = db.query(UnitOfMeasurement).filter(UnitOfMeasurement.id == product.unit_id).first()
        if not unit:
            raise HTTPException(status_code=400, detail="Unit of measurement does not exist")

    old_price = float(db_product.price or 0)

    update_data = product.model_dump()
    # Остаток меняется только документами — ручную правку игнорируем
    update_data.pop("total_quantity", None)
    for key, value in update_data.items():
        setattr(db_product, key, value)

    if not db_product.is_countable:
        db_product.min_stock = 0.0

    new_price = float(db_product.price or 0)
    if abs(new_price - old_price) > 1e-6:
        db_product.is_price_manual = True
        summary = (
            f"Изменена цена товара '{db_product.name}' "
            f"с {old_price:.2f} ₽ на {new_price:.2f} ₽"
        )
        background_tasks.add_task(
            log_detailed_action,
            db=SessionLocal(),
            user_id=current_user.user_id,
            action="UPDATE",
            entity_type="product",
            entity_id=product_id,
            details={"old_price": old_price, "new_price": new_price, "name": db_product.name},
            summary=summary,
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("user-agent")
        )

    db.commit()
    db.refresh(db_product)
    return db_product


@router.post("/{product_id}/upload", response_model=list[str])
async def upload_product_photos(
    product_id: int,
    files: List[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    product = db.query(ProductModel).filter(ProductModel.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    urls = []
    for file in files:
        content = await file.read()

        if _is_video_upload(file):
            ext = Path(file.filename or "").suffix.lower()
            if ext not in VIDEO_EXTENSIONS:
                ext = ".mp4"
            file_hash = hashlib.sha256(content).hexdigest()[:16]
            unique_filename = f"{file_hash}{ext}"
            filepath = VIDEO_UPLOAD_DIR / unique_filename
            with open(filepath, "wb") as f:
                f.write(content)
            image_url = f"/uploads/videos/products/{unique_filename}"
        else:
            try:
                webp_bytes = process_image_to_webp(content)
            except Exception:
                raise HTTPException(status_code=400, detail=f"Не удалось обработать изображение: {file.filename}")

            file_hash = hashlib.sha256(webp_bytes).hexdigest()[:16]
            safe_filename = f"{file_hash}.webp"
            filepath = UPLOAD_DIR / safe_filename

            with open(filepath, "wb") as f:
                f.write(webp_bytes)

            image_url = f"/uploads/photos/products/{safe_filename}"

        db_photo = Photo(
            image_url=image_url,
            product_id=product_id
        )
        db.add(db_photo)
        urls.append(image_url)

    db.commit()
    return urls


@router.delete("/{product_id}/photos/{photo_id}", status_code=200)
def delete_product_photo(
    product_id: int,
    photo_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    db_photo = db.query(Photo).filter(
        Photo.photo_id == photo_id,
        Photo.product_id == product_id
    ).first()

    if not db_photo:
        raise HTTPException(status_code=404, detail="Фото не найдено")

    try:
        filepath = Path(".") / db_photo.image_url.lstrip("/")
        if filepath.exists():
            filepath.unlink()
    except Exception as e:
        logger.info(f"Warning: Could not delete file {db_photo.image_url}: {e}")
    db.delete(db_photo)
    db.commit()

    return {"message": "Фото успешно удалено"}

@router.delete("/{product_id}", status_code=204)
@router.delete("/{product_id}/", status_code=204, include_in_schema=False)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:manage')),
):
    product = db.query(ProductModel).filter(ProductModel.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    # Удаляем связанные фото (если нужно удалить и файлы с диска — добавьте логику)
    db.query(Photo).filter(Photo.product_id == product_id).delete()

    db.delete(product)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Нельзя удалить товар: он используется в документах, бронях или акциях"
        )
    return

@router.get("/stock/products", response_model=list[StockProduct])
def get_stock_products(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission('storage:view')),
):
    return db.query(ProductModel)\
             .options(
                 joinedload(ProductModel.category),      # ← добавлено
                 joinedload(ProductModel.unit)           # ← добавлено
             ).all()
