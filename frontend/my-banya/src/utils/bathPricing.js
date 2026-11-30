const SEGMENT_MINUTES = 30;

export function parseHm(hm) {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function isWeekendDate(date) {
  const wd = (date.getDay() + 6) % 7;
  return wd >= 4;
}

// ISO день недели: 1 = пн ... 7 = вс
export function isoWeekday(date) {
  return ((date.getDay() + 6) % 7) + 1;
}

export function timeInInterval(minutes, fromHm, toHm) {
  const fromM = parseHm(fromHm);
  const toM = parseHm(toHm);
  if (fromM < toM) {
    return minutes >= fromM && minutes < toM;
  }
  return minutes >= fromM || minutes < toM;
}

export function getTariffGroups(tariffs) {
  if (!tariffs || typeof tariffs !== 'object') return [];
  if (Array.isArray(tariffs.groups) && tariffs.groups.length > 0) {
    return tariffs.groups.filter(
      (g) =>
        g &&
        Array.isArray(g.days) &&
        g.days.length > 0 &&
        Array.isArray(g.slots) &&
        g.slots.length > 0
    );
  }
  const out = [];
  if (Array.isArray(tariffs.weekday) && tariffs.weekday.length > 0) {
    out.push({ days: [1, 2, 3, 4], slots: tariffs.weekday });
  }
  if (Array.isArray(tariffs.weekend) && tariffs.weekend.length > 0) {
    out.push({ days: [5, 6, 7], slots: tariffs.weekend });
  }
  return out;
}

export function getBathTariffGroups(bath) {
  const groups = getTariffGroups(bath?.time_tariffs);
  if (groups.length > 0) return groups;
  const flat = (price) => [{ from: '00:00', to: '00:00', price: Number(price) || 0 }];
  const out = [];
  if (Number(bath?.cost_weekday) > 0) out.push({ days: [1, 2, 3, 4], slots: flat(bath.cost_weekday) });
  if (Number(bath?.cost_weekend) > 0) out.push({ days: [5, 6, 7], slots: flat(bath.cost_weekend) });
  return out;
}

export function hasTimeTariffs(bath) {
  return getTariffGroups(bath?.time_tariffs).length > 0;
}

function slotsForDateTime(bath, dt) {
  const tariffs = bath?.time_tariffs;
  if (!tariffs || typeof tariffs !== 'object') return null;
  const iso = isoWeekday(dt);
  for (const group of getTariffGroups(tariffs)) {
    if (group.days.includes(iso)) {
      return group.slots;
    }
  }
  const key = isWeekendDate(dt) ? 'weekend' : 'weekday';
  const legacy = tariffs[key];
  if (Array.isArray(legacy) && legacy.length > 0) return legacy;
  return null;
}

function toYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDatePrices(tariffs) {
  if (!tariffs || typeof tariffs !== 'object') return [];
  const list = tariffs.date_prices;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (e) =>
      e &&
      typeof e.start === 'string' &&
      typeof e.end === 'string' &&
      Number(e.price) > 0
  );
}

export function datePriceForDateTime(bath, dt) {
  const tariffs = bath?.time_tariffs;
  const ymd = toYmd(dt);
  for (const entry of getDatePrices(tariffs)) {
    if (entry.start <= ymd && ymd <= entry.end) {
      return Number(entry.price);
    }
  }
  return null;
}

export function formatDatePriceLabel(entry) {
  const fmt = (ymd) => {
    const [y, m, d] = ymd.split('-');
    return `${d}.${m}.${y}`;
  };
  const dateLabel = entry.start === entry.end
    ? fmt(entry.start)
    : `${fmt(entry.start)} — ${fmt(entry.end)}`;
  const name = entry.name?.trim();
  return name ? `${name} (${dateLabel})` : dateLabel;
}

export function priceForDateTime(bath, dt) {
  const rangePrice = datePriceForDateTime(bath, dt);
  if (rangePrice != null) {
    return rangePrice;
  }
  const isWknd = isWeekendDate(dt);
  const slots = slotsForDateTime(bath, dt);
  if (slots && slots.length > 0) {
    const minutes = dt.getHours() * 60 + dt.getMinutes();
    for (const slot of slots) {
      if (timeInInterval(minutes, slot.from, slot.to)) {
        return Number(slot.price);
      }
    }
  }
  return isWknd ? Number(bath.cost_weekend) : Number(bath.cost_weekday);
}

export function calculateBathBaseCost(bath, startDt, endDt, hourlyRateOverride = null) {
  const paidHours = (endDt - startDt) / (1000 * 60 * 60);
  if (paidHours <= 0) {
    return {
      bathBaseCost: 0,
      effectiveHourlyRate: 0,
      segments: [],
      usesTariffs: false,
      isManualOverride: false,
    };
  }

  if (hourlyRateOverride != null && hourlyRateOverride !== '') {
    const rate = Number(hourlyRateOverride);
    return {
      bathBaseCost: Math.round(rate * paidHours),
      effectiveHourlyRate: rate,
      segments: [{ hours: paidHours, price: rate }],
      usesTariffs: false,
      isManualOverride: true,
    };
  }

  let totalCost = 0;
  const segmentMs = SEGMENT_MINUTES * 60 * 1000;
  let current = new Date(startDt);
  const segmentTotals = new Map();

  while (current < endDt) {
    const segmentEnd = new Date(Math.min(current.getTime() + segmentMs, endDt.getTime()));
    const segmentHours = (segmentEnd - current) / (1000 * 60 * 60);
    const price = priceForDateTime(bath, current);
    totalCost += price * segmentHours;
    segmentTotals.set(price, (segmentTotals.get(price) || 0) + segmentHours);
    current = segmentEnd;
  }

  const segments = Array.from(segmentTotals.entries())
    .map(([price, hours]) => ({ price, hours }))
    .sort((a, b) => b.hours - a.hours);

  return {
    bathBaseCost: Math.round(totalCost),
    effectiveHourlyRate: Math.round(totalCost / paidHours),
    segments,
    usesTariffs: hasTimeTariffs(bath),
    isManualOverride: false,
  };
}

export function getEffectiveHourlyRate(bath, dateYmd, startTime, durationHours) {
  if (!bath || !dateYmd || !startTime) return '';
  const start = new Date(`${dateYmd}T${startTime}:00`);
  if (Number.isNaN(start.getTime())) return '';
  const duration = Number(durationHours) || 1;
  const end = new Date(start.getTime() + duration * 3600 * 1000);
  const { effectiveHourlyRate } = calculateBathBaseCost(bath, start, end);
  return Number.isFinite(effectiveHourlyRate) ? effectiveHourlyRate : '';
}

export function priceRangeFromSlots(slots) {
  const prices = (slots || []).map((s) => Number(s.price)).filter((p) => p > 0);
  if (!prices.length) return '';
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? String(min) : `${min}–${max}`;
}

export const WEEKDAY_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

// Сжимает список ISO-дней в подпись вида «пн–чт» или «пн, ср, пт»
export function groupDaysLabel(days) {
  const sorted = [...new Set((days || []).map(Number))]
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b);
  if (!sorted.length) return '';
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    parts.push(start === prev ? WEEKDAY_SHORT[start - 1] : `${WEEKDAY_SHORT[start - 1]}–${WEEKDAY_SHORT[prev - 1]}`);
    start = cur;
    prev = cur;
  }
  return parts.join(', ');
}

export function getPriceRangeLabel(bath, dayType = 'weekday') {
  const tariffs = bath?.time_tariffs;
  const isoDay = dayType === 'weekend' ? 6 : 1;
  const groups = getTariffGroups(tariffs);
  if (groups.length > 0) {
    const group = groups.find((g) => g.days.includes(isoDay)) || groups[0];
    const label = priceRangeFromSlots(group.slots);
    if (label) return label;
  }
  if (tariffs && typeof tariffs === 'object') {
    const key = dayType === 'weekend' ? 'weekend' : 'weekday';
    const slots = tariffs[key] || [];
    const label = priceRangeFromSlots(slots);
    if (label) return label;
  }
  return dayType === 'weekend' ? String(bath.cost_weekend) : String(bath.cost_weekday);
}

export const DEFAULT_TIME_TARIFFS = {
  weekday: [
    { from: '08:00', to: '17:00', price: 2000 },
    { from: '17:00', to: '08:00', price: 2500 },
  ],
  weekend: [
    { from: '08:00', to: '17:00', price: 2200 },
    { from: '17:00', to: '08:00', price: 2800 },
  ],
};

export const DEFAULT_TARIFF_GROUPS = [
  {
    days: [1, 2, 3, 4],
    slots: [
      { from: '08:00', to: '17:00', price: 2000 },
      { from: '17:00', to: '08:00', price: 2500 },
    ],
  },
  {
    days: [5, 6, 7],
    slots: [
      { from: '08:00', to: '17:00', price: 2200 },
      { from: '17:00', to: '08:00', price: 2800 },
    ],
  },
];

export function cloneTariffGroups(groups) {
  return (groups || []).map((g) => ({
    days: [...(g.days || [])],
    slots: (g.slots || []).map((slot) => ({ ...slot })),
  }));
}

export function buildTimeTariffsFromFlatCosts(costWeekday, costWeekend) {
  return {
    weekday: [
      { from: '08:00', to: '17:00', price: Number(costWeekday) || 0 },
      { from: '17:00', to: '08:00', price: Number(costWeekday) || 0 },
    ],
    weekend: [
      { from: '08:00', to: '17:00', price: Number(costWeekend) || 0 },
      { from: '17:00', to: '08:00', price: Number(costWeekend) || 0 },
    ],
  };
}

export function buildTariffGroupsFromFlatCosts(costWeekday, costWeekend) {
  const flat = (price) => [
    { from: '08:00', to: '17:00', price: Number(price) || 0 },
    { from: '17:00', to: '08:00', price: Number(price) || 0 },
  ];
  return [
    { days: [1, 2, 3, 4], slots: flat(costWeekday) },
    { days: [5, 6, 7], slots: flat(costWeekend) },
  ];
}

export function calculateExtraGuestCost(bath, guests, paidHours) {
  const extraGuests = Math.max(0, Number(guests || 0) - Number(bath?.base_guests || 0));
  const extraPrice = Number(bath?.extra_guest_price || 0);
  if (extraGuests <= 0 || extraPrice <= 0 || paidHours <= 0) return 0;
  return Math.round(extraGuests * extraPrice * paidHours);
}

export function formatSegmentBreakdown(segments, formatMoney) {
  if (!segments?.length) return '';
  if (segments.length === 1) {
    const { hours, price } = segments[0];
    const hoursLabel = Number.isInteger(hours) ? hours : hours.toFixed(1);
    return `${hoursLabel} ч × ${formatMoney(price)}`;
  }
  return segments
    .map(({ hours, price }) => {
      const hoursLabel = Number.isInteger(hours) ? hours : hours.toFixed(1);
      return `${hoursLabel} ч × ${formatMoney(price)}`;
    })
    .join(' + ');
}
