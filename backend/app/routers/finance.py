from datetime import date, timedelta
from typing import List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, status, Request
from sqlalchemy.orm import Session, joinedload

from app import database, models, schemas
from app.auth import get_current_user
from app.security import require_permission
from app.audit_logger import write_audit_log


router = APIRouter(prefix="/finance", tags=["finance"])
admin_router = APIRouter(prefix="/admin/finance", tags=["finance"])


def _audit_finance(request: Request, user: models.User, action: str, entity_type: str, entity_id, summary: str, details=None):
    write_audit_log(
        user_id=user.user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
        summary=summary,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )


def check_admin_or_director(current_user: models.User = Depends(get_current_user)):
    if not (current_user.is_admin or current_user.is_director):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Доступ разрешен только администратору или директору",
        )
    return current_user


def _resolve_period(
    period: str,
    date_from: Optional[date],
    date_to: Optional[date],
) -> Tuple[Optional[date], Optional[date]]:
    today = date.today()
    if period == "month":
        start = today.replace(day=1)
        if start.month == 12:
            end = start.replace(year=start.year + 1, month=1) - timedelta(days=1)
        else:
            end = start.replace(month=start.month + 1) - timedelta(days=1)
        return start, end
    if period == "custom":
        if not date_from or not date_to:
            raise HTTPException(status_code=400, detail="Для custom периода нужны date_from и date_to")
        if date_from > date_to:
            raise HTTPException(status_code=400, detail="date_from не может быть больше date_to")
        return date_from, date_to
    if period == "all":
        return None, None
    raise HTTPException(status_code=400, detail="Некорректный период. Допустимо: month, custom, all")


@router.get("/accounts", response_model=List[schemas.OrganizationAccountOut])
def get_accounts(
    active_only: bool = Query(False),
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:view')),
):
    query = db.query(models.OrganizationAccount)
    if active_only:
        query = query.filter(models.OrganizationAccount.is_active == True)
    return query.order_by(models.OrganizationAccount.id.asc()).all()


@admin_router.post("/accounts", response_model=schemas.OrganizationAccountOut, status_code=status.HTTP_201_CREATED)
def create_account(
    payload: schemas.OrganizationAccountCreate,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(check_admin_or_director),
):
    row = models.OrganizationAccount(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    _audit_finance(
        request, current_user, "CREATE", "finance_account", row.id,
        f"Создана касса/счёт {row.name or row.bank_name or row.id}",
        payload.model_dump(),
    )
    return row


@admin_router.put("/accounts/{account_id}", response_model=schemas.OrganizationAccountOut)
def update_account(
    account_id: int,
    payload: schemas.OrganizationAccountUpdate,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(check_admin_or_director),
):
    row = db.query(models.OrganizationAccount).filter(models.OrganizationAccount.id == account_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Счет не найден")
    updates = payload.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(row, key, value)
    db.commit()
    db.refresh(row)
    _audit_finance(
        request, current_user, "UPDATE", "finance_account", row.id,
        f"Изменена касса/счёт {row.name or row.bank_name or row.id}",
        {"updated_fields": updates},
    )
    return row


@admin_router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    account_id: int,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(check_admin_or_director),
):
    row = db.query(models.OrganizationAccount).filter(models.OrganizationAccount.id == account_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Счет не найден")
    account_name = row.name or row.bank_name or f"Касса #{row.id}"
    db.delete(row)
    db.commit()
    _audit_finance(
        request, current_user, "DELETE", "finance_account", account_id,
        f"Удалена касса/счёт {account_name}",
        {"name": account_name},
    )
    return


@router.get("/operations", response_model=schemas.FinanceOperationsResponse)
def get_operations(
    operation_type: str = Query("all", pattern="^(all|income|expense)$"),
    period: str = Query("month", pattern="^(month|custom|all)$"),
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    account_id: Optional[int] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:view')),
):
    period_start, period_end = _resolve_period(period, date_from, date_to)
    operations = []

    if operation_type in ("all", "expense"):
        query = db.query(models.EntranceDocument)
        query = query.filter(models.EntranceDocument.status == "posted")
        if period_start:
            query = query.filter(models.EntranceDocument.date >= period_start)
        if period_end:
            query = query.filter(models.EntranceDocument.date <= period_end)
        if account_id is not None:
            query = query.filter(models.EntranceDocument.account_id == account_id)
        for row in query.all():
            operations.append(
                schemas.FinanceOperationOut(
                    source="entrance",
                    operation_type="expense",
                    id=row.id,
                    date=row.date,
                    amount=float(row.total_amount or 0),
                    title="Поступление товара",
                    subtitle=row.comment,
                    account_id=row.account_id,
                )
            )
        # Корректировки по броням: отрицательные realization считаем расходом
        realization_expense_query = db.query(models.RealizationDocument).options(joinedload(models.RealizationDocument.bath))
        if period_start:
            realization_expense_query = realization_expense_query.filter(models.RealizationDocument.date >= period_start)
        if period_end:
            realization_expense_query = realization_expense_query.filter(models.RealizationDocument.date <= period_end)
        if account_id is not None:
            realization_expense_query = realization_expense_query.filter(models.RealizationDocument.account_id == account_id)
        realization_expense_query = realization_expense_query.filter(models.RealizationDocument.total_amount < 0)
        for row in realization_expense_query.all():
            operations.append(
                schemas.FinanceOperationOut(
                    source="realization",
                    operation_type="expense",
                    id=row.id,
                    date=row.date,
                    amount=abs(float(row.total_amount or 0)),
                    title=row.client_name or "Корректировка по брони",
                    subtitle=(f"Отмена закрытия • {row.bath.name}" if row.bath else "Отмена закрытия"),
                    account_id=row.account_id,
                )
            )

    # Ручные операции (инкассация, прочие расходы/приходы)
    manual_query = db.query(models.ManualFinanceOperation)
    if operation_type != "all":
        manual_query = manual_query.filter(models.ManualFinanceOperation.operation_type == operation_type)
    if period_start:
        manual_query = manual_query.filter(models.ManualFinanceOperation.date >= period_start)
    if period_end:
        manual_query = manual_query.filter(models.ManualFinanceOperation.date <= period_end)
    if account_id is not None:
        manual_query = manual_query.filter(models.ManualFinanceOperation.account_id == account_id)
    for row in manual_query.all():
        operations.append(
            schemas.FinanceOperationOut(
                source="manual",
                operation_type=row.operation_type,
                id=row.id,
                date=row.date,
                amount=float(row.amount or 0),
                title=row.category or ("Приход" if row.operation_type == "income" else "Расход"),
                subtitle=row.comment,
                account_id=row.account_id,
            )
        )

    if operation_type in ("all", "income"):
        query = db.query(models.RealizationDocument).options(joinedload(models.RealizationDocument.bath))
        if period_start:
            query = query.filter(models.RealizationDocument.date >= period_start)
        if period_end:
            query = query.filter(models.RealizationDocument.date <= period_end)
        if account_id is not None:
            query = query.filter(models.RealizationDocument.account_id == account_id)
        query = query.filter(models.RealizationDocument.total_amount >= 0)
        for row in query.all():
            operations.append(
                schemas.FinanceOperationOut(
                    source="realization",
                    operation_type="income",
                    id=row.id,
                    date=row.date,
                    amount=abs(float(row.total_amount or 0)),
                    title=row.client_name or "Реализация",
                    subtitle=row.bath.name if row.bath else None,
                    account_id=row.account_id,
                )
            )

    operations.sort(key=lambda item: (item.date, item.id), reverse=True)
    total = len(operations)
    return schemas.FinanceOperationsResponse(items=operations[skip: skip + limit], total=total)


@router.get("/summary", response_model=schemas.FinanceSummaryOut)
def get_summary(
    period: str = Query("month", pattern="^(month|custom|all)$"),
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    account_id: Optional[int] = None,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:view')),
):
    period_start, period_end = _resolve_period(period, date_from, date_to)

    expense_query = db.query(models.EntranceDocument).filter(models.EntranceDocument.status == "posted")
    income_query = db.query(models.RealizationDocument).filter(models.RealizationDocument.total_amount >= 0)
    realization_expense_query = db.query(models.RealizationDocument).filter(models.RealizationDocument.total_amount < 0)

    if period_start:
        expense_query = expense_query.filter(models.EntranceDocument.date >= period_start)
        income_query = income_query.filter(models.RealizationDocument.date >= period_start)
        realization_expense_query = realization_expense_query.filter(models.RealizationDocument.date >= period_start)
    if period_end:
        expense_query = expense_query.filter(models.EntranceDocument.date <= period_end)
        income_query = income_query.filter(models.RealizationDocument.date <= period_end)
        realization_expense_query = realization_expense_query.filter(models.RealizationDocument.date <= period_end)
    if account_id is not None:
        expense_query = expense_query.filter(models.EntranceDocument.account_id == account_id)
        income_query = income_query.filter(models.RealizationDocument.account_id == account_id)
        realization_expense_query = realization_expense_query.filter(models.RealizationDocument.account_id == account_id)

    manual_income_query = db.query(models.ManualFinanceOperation).filter(
        models.ManualFinanceOperation.operation_type == "income"
    )
    manual_expense_query = db.query(models.ManualFinanceOperation).filter(
        models.ManualFinanceOperation.operation_type == "expense"
    )
    if period_start:
        manual_income_query = manual_income_query.filter(models.ManualFinanceOperation.date >= period_start)
        manual_expense_query = manual_expense_query.filter(models.ManualFinanceOperation.date >= period_start)
    if period_end:
        manual_income_query = manual_income_query.filter(models.ManualFinanceOperation.date <= period_end)
        manual_expense_query = manual_expense_query.filter(models.ManualFinanceOperation.date <= period_end)
    if account_id is not None:
        manual_income_query = manual_income_query.filter(models.ManualFinanceOperation.account_id == account_id)
        manual_expense_query = manual_expense_query.filter(models.ManualFinanceOperation.account_id == account_id)

    manual_income = sum(float(item.amount or 0) for item in manual_income_query.all())
    manual_expense = sum(float(item.amount or 0) for item in manual_expense_query.all())

    entrance_expense = sum(float(item.total_amount or 0) for item in expense_query.all())
    realization_expense = sum(abs(float(item.total_amount or 0)) for item in realization_expense_query.all())
    expense = entrance_expense + realization_expense + manual_expense
    income = sum(float(item.total_amount or 0) for item in income_query.all()) + manual_income

    return schemas.FinanceSummaryOut(
        income=income,
        expense=expense,
        result=income - expense,
    )


@router.get("/operation/{source}/{operation_id}", response_model=schemas.FinanceOperationDetailOut)
def get_operation_detail(
    source: str,
    operation_id: int,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:view')),
):
    if source == "entrance":
        row = (
            db.query(models.EntranceDocument)
            .options(
                joinedload(models.EntranceDocument.items).joinedload(models.EntranceDocumentItem.product),
            )
            .filter(
                models.EntranceDocument.id == operation_id,
                models.EntranceDocument.status == "posted",
            )
            .first()
        )
        if not row:
            raise HTTPException(status_code=404, detail="Операция не найдена")
        payload = {
            "supplier_name": None,
            "responsible_name": row.responsible_name,
            "supplier_number": row.supplier_number,
            "comment": row.comment,
            "items": [
                {
                    "id": item.id,
                    "product_id": item.product_id,
                    "product_name": item.product.name if item.product else None,
                    "quantity": item.quantity,
                    "purchase_price": float(item.purchase_price or 0),
                }
                for item in row.items
            ],
        }
        return schemas.FinanceOperationDetailOut(
            source="entrance",
            operation_type="expense",
            id=row.id,
            date=row.date,
            amount=float(row.total_amount or 0),
            account_id=row.account_id,
            payload=payload,
        )

    if source == "realization":
        row = (
            db.query(models.RealizationDocument)
            .options(
                joinedload(models.RealizationDocument.bath),
                joinedload(models.RealizationDocument.items).joinedload(models.RealizationDocumentItem.product),
            )
            .filter(models.RealizationDocument.id == operation_id)
            .first()
        )
        if not row:
            raise HTTPException(status_code=404, detail="Операция не найдена")
        payload = {
            "client_name": row.client_name,
            "client_phone": row.client_phone,
            "bath_name": row.bath.name if row.bath else None,
            "reservation_id": row.reservation_id,
            "is_reversal": bool((row.total_amount or 0) < 0),
            "items": [
                {
                    "id": item.id,
                    "product_id": item.product_id,
                    "product_name": item.product.name if item.product else None,
                    "quantity": item.quantity,
                    "price": float(item.price or 0),
                }
                for item in row.items
            ],
        }
        return schemas.FinanceOperationDetailOut(
            source="realization",
            operation_type="expense" if (row.total_amount or 0) < 0 else "income",
            id=row.id,
            date=row.date,
            amount=abs(float(row.total_amount or 0)),
            account_id=row.account_id,
            payload=payload,
        )

    if source == "manual":
        row = db.query(models.ManualFinanceOperation).filter(
            models.ManualFinanceOperation.id == operation_id
        ).first()
        if not row:
            raise HTTPException(status_code=404, detail="Операция не найдена")
        return schemas.FinanceOperationDetailOut(
            source="manual",
            operation_type=row.operation_type,
            id=row.id,
            date=row.date,
            amount=float(row.amount or 0),
            account_id=row.account_id,
            payload={
                "category": row.category,
                "comment": row.comment,
                "items": [],
            },
        )

    raise HTTPException(status_code=400, detail="source должен быть entrance, realization или manual")


@router.get("/accounts/balances")
def get_account_balances(
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:view')),
):
    """Текущий баланс каждой кассы: приходы минус расходы за всё время."""
    accounts = db.query(models.OrganizationAccount).filter(
        models.OrganizationAccount.is_active == True  # noqa: E712
    ).order_by(models.OrganizationAccount.id.asc()).all()

    result = []
    for account in accounts:
        income = 0.0
        expense = 0.0

        # Приходы по закрытым броням
        for row in db.query(models.RealizationDocument).filter(
            models.RealizationDocument.account_id == account.id
        ).all():
            amount = float(row.total_amount or 0)
            if amount >= 0:
                income += amount
            else:
                expense += abs(amount)

        # Расходы по поступлениям
        for row in db.query(models.EntranceDocument).filter(
            models.EntranceDocument.account_id == account.id,
            models.EntranceDocument.status == "posted",
        ).all():
            expense += float(row.total_amount or 0)

        # Ручные операции
        for row in db.query(models.ManualFinanceOperation).filter(
            models.ManualFinanceOperation.account_id == account.id
        ).all():
            if row.operation_type == "income":
                income += float(row.amount or 0)
            else:
                expense += float(row.amount or 0)

        result.append({
            "id": account.id,
            "name": account.name or account.bank_name or f"Касса #{account.id}",
            "kind": account.kind,
            "income": income,
            "expense": expense,
            "balance": income - expense,
        })

    # Операции без кассы — отдельная строка
    no_acc_income = 0.0
    no_acc_expense = 0.0
    for row in db.query(models.RealizationDocument).filter(
        models.RealizationDocument.account_id.is_(None)
    ).all():
        amount = float(row.total_amount or 0)
        if amount >= 0:
            no_acc_income += amount
        else:
            no_acc_expense += abs(amount)
    for row in db.query(models.EntranceDocument).filter(
        models.EntranceDocument.account_id.is_(None),
        models.EntranceDocument.status == "posted",
    ).all():
        no_acc_expense += float(row.total_amount or 0)
    for row in db.query(models.ManualFinanceOperation).filter(
        models.ManualFinanceOperation.account_id.is_(None)
    ).all():
        if row.operation_type == "income":
            no_acc_income += float(row.amount or 0)
        else:
            no_acc_expense += float(row.amount or 0)

    if no_acc_income or no_acc_expense:
        result.append({
            "id": None,
            "name": "Без кассы",
            "kind": "none",
            "income": no_acc_income,
            "expense": no_acc_expense,
            "balance": no_acc_income - no_acc_expense,
        })

    return result


@admin_router.post("/manual", status_code=status.HTTP_201_CREATED)
def create_manual_operation(
    payload: schemas.ManualFinanceOperationCreate,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:manage')),
):
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Сумма должна быть больше 0")
    if payload.account_id is not None:
        account = db.query(models.OrganizationAccount).filter(
            models.OrganizationAccount.id == payload.account_id
        ).first()
        if not account:
            raise HTTPException(status_code=400, detail="Касса не найдена")
        if not account.is_active:
            raise HTTPException(status_code=400, detail="Касса неактивна")
    row = models.ManualFinanceOperation(
        date=payload.date or date.today(),
        operation_type=payload.operation_type,
        amount=payload.amount,
        category=payload.category or "",
        comment=payload.comment,
        account_id=payload.account_id,
        created_by_user_id=current_user.user_id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    _audit_finance(
        request, current_user, "CREATE", "finance_operation", row.id,
        f"Создана ручная финансовая операция: {'приход' if row.operation_type == 'income' else 'расход'} {row.amount} ₽",
        {
            "operation_type": row.operation_type,
            "amount": row.amount,
            "category": row.category,
            "comment": row.comment,
            "account_id": row.account_id,
            "date": str(row.date),
        },
    )
    return {"id": row.id}


@admin_router.delete("/manual/{operation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_manual_operation(
    operation_id: int,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('finance:manage')),
):
    row = db.query(models.ManualFinanceOperation).filter(
        models.ManualFinanceOperation.id == operation_id
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Операция не найдена")
    operation_snapshot = {
        "operation_type": row.operation_type,
        "amount": row.amount,
        "category": row.category,
        "comment": row.comment,
        "account_id": row.account_id,
        "date": str(row.date),
    }
    db.delete(row)
    db.commit()
    _audit_finance(
        request, current_user, "DELETE", "finance_operation", operation_id,
        f"Удалена ручная финансовая операция #{operation_id} на {operation_snapshot['amount']} ₽",
        operation_snapshot,
    )
    return
