from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload
from typing import List
from app.database import get_db
from app.models import RealizationDocument, RealizationDocumentItem, Product, Reservation
from app.schemas import RealizationDocumentRead
from app.security import require_permission

router = APIRouter(prefix="/admin/documents/realization", tags=["Documents - Realization"])


@router.get("/", response_model=List[RealizationDocumentRead])
def get_realization_documents(
    db: Session = Depends(get_db),
    current_user = Depends(require_permission('documents:view')),
):
    docs = db.query(RealizationDocument)\
             .options(
                 joinedload(RealizationDocument.items)
                 .joinedload(RealizationDocumentItem.product),
                 joinedload(RealizationDocument.bath)
             )\
             .all()
    for doc in docs:
        doc.bath_name = doc.bath.name if doc.bath else None
    return docs


@router.get("/{doc_id}", response_model=RealizationDocumentRead)
@router.get("/{doc_id}/", response_model=RealizationDocumentRead, include_in_schema=False)
def get_realization_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_permission('documents:view')),
):
    doc = db.query(RealizationDocument)\
             .options(
                 joinedload(RealizationDocument.items)
                 .joinedload(RealizationDocumentItem.product),
                 joinedload(RealizationDocument.bath)
             )\
             .filter(RealizationDocument.id == doc_id)\
             .first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    doc.bath_name = doc.bath.name if doc.bath else None
    return doc


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
@router.delete("/{doc_id}/", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
def delete_realization_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_permission('documents:delete', 'documents:manage')),
):
    raise HTTPException(
        status_code=405,
        detail=(
            "Документы реализации не удаляются физически: это разрушает финансовую историю. "
            "Для исправления верните связанную бронь в работу или отмените её — будет создано сторно."
        ),
    )
