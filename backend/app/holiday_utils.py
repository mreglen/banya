"""Праздничные дни: фиксированный список нерабочих праздничных дней РФ."""

from __future__ import annotations

from datetime import datetime

# (месяц, день): новогодние каникулы 1–8 января, 23 фев, 8 мар, 1 и 9 мая, 12 июн, 4 ноя
HOLIDAY_MONTH_DAYS = frozenset(
    [(1, day) for day in range(1, 9)]
    + [(2, 23), (3, 8), (5, 1), (5, 9), (6, 12), (11, 4)]
)


def is_holiday(dt: datetime) -> bool:
    return (dt.month, dt.day) in HOLIDAY_MONTH_DAYS
