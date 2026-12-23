export const MAX_MONTHLY_HOURS = 80;
export const MAX_DAILY_HOURS = 8;
export const MAX_WEEKLY_HOURS = 40;
export const SEMESTER_MAX_HOURS = 640;
export const WAGES = {
  onCampus: 10320,
  offCampus: 12790,
};
export const DAYS_KOREAN = ['일', '월', '화', '수', '목', '금', '토'];

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_REGEX = /^\d{2}:\d{2}$/;

export const EMPTY_SCHEDULE = {
  name: '',
  legacyId: null,
  semesterEndDate: '',
  intensiveWork: false,
  intensiveStartDate: '',
  workplaceType: 'offCampus',
  defaults: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
  exceptions: {},
  startDefaults: { 0: '09:00', 1: '09:00', 2: '09:00', 3: '09:00', 4: '09:00', 5: '09:00', 6: '09:00' },
  startExceptions: {},
  lunchDefaults: { 0: '1.0', 1: '1.0', 2: '1.0', 3: '1.0', 4: '1.0', 5: '1.0', 6: '1.0' },
  lunchExceptions: {},
};

export function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!ISO_DATE_REGEX.test(trimmed)) return false;
  const [year, month, day] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

export function normalizeIsoDate(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return isValidIsoDate(trimmed) ? trimmed : '';
}

export function isValidTime(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!TIME_24H_REGEX.test(trimmed)) return false;
  const [hours, minutes] = trimmed.split(':').map(Number);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export function normalizeTime(value, fallback = '09:00') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (isValidTime(trimmed)) return trimmed;
  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    if (
      Number.isInteger(hours) && Number.isInteger(minutes)
      && hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59
    ) {
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }
  }
  return fallback;
}

export function clampHours(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(MAX_DAILY_HOURS, Math.round(parsed * 2) / 2));
}

export function normalizeWeekMap(value, fallback) {
  const source = value && typeof value === 'object' ? value : fallback;
  return Object.fromEntries(
    Object.keys(fallback).map((key) => [key, source?.[key] ?? fallback[key]])
  );
}

export function normalizeSchedule(data = {}) {
  return {
    name: typeof data.name === 'string' ? data.name : '',
    legacyId: typeof data.legacyId === 'string' ? data.legacyId : null,
    semesterEndDate: normalizeIsoDate(data.semesterEndDate),
    intensiveWork: data.intensiveWork === true,
    intensiveStartDate: normalizeIsoDate(data.intensiveStartDate),
    workplaceType: data.workplaceType === 'onCampus' ? 'onCampus' : 'offCampus',
    defaults: Object.fromEntries(
      Object.entries(normalizeWeekMap(data.defaults, EMPTY_SCHEDULE.defaults))
        .map(([key, value]) => [key, clampHours(value)])
    ),
    exceptions: Object.fromEntries(
      Object.entries(data.exceptions || {}).map(([key, value]) => [key, clampHours(value)])
    ),
    startDefaults: Object.fromEntries(
      Object.entries(normalizeWeekMap(data.startDefaults, EMPTY_SCHEDULE.startDefaults))
        .map(([key, value]) => [key, normalizeTime(value, '09:00')])
    ),
    startExceptions: Object.fromEntries(
      Object.entries(data.startExceptions || {})
        .map(([key, value]) => [key, normalizeTime(value, '09:00')])
    ),
    lunchDefaults: normalizeWeekMap(data.lunchDefaults, EMPTY_SCHEDULE.lunchDefaults),
    lunchExceptions: data.lunchExceptions || {},
  };
}

export function getEndTime(startTime, effectiveHours, lunchHours) {
  if (!startTime || effectiveHours <= 0) return '';
  const validStart = normalizeTime(startTime, '');
  if (!validStart) return '';
  const [hours, minutes] = validStart.split(':').map(Number);
  const totalMinutes = hours * 60 + minutes + Math.round((Number(effectiveHours) + Number(lunchHours || 0)) * 60);
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

export function getWeeklyLimit() {
  return MAX_WEEKLY_HOURS;
}

export function isIntensiveWorkDate(schedule, dateKey) {
  return schedule.intensiveWork === true
    && isValidIsoDate(schedule.intensiveStartDate)
    && dateKey >= schedule.intensiveStartDate;
}

function getScheduledHours(schedule, date, getHoliday) {
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const hasException = Object.prototype.hasOwnProperty.call(schedule.exceptions, dateKey);
  let hours = hasException
    ? clampHours(schedule.exceptions[dateKey])
    : clampHours(schedule.defaults[date.getDay()]);
  if (getHoliday(dateKey) && !hasException) hours = 0;
  return { dateKey, hours };
}

export function calculateMonth(schedule, date, getHoliday = () => null) {
  const normalized = normalizeSchedule(schedule);
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const days = Array.from({ length: firstDay.getDay() }, () => null);
  let totalAccHours = 0;
  let weeklyAccHours = 0;
  const daysSinceMonday = (firstDay.getDay() + 6) % 7;
  for (let offset = daysSinceMonday; offset > 0; offset -= 1) {
    const previousDate = new Date(year, month, 1 - offset);
    const previous = getScheduledHours(normalized, previousDate, getHoliday);
    weeklyAccHours += Math.min(
      previous.hours,
      Math.max(0, getWeeklyLimit(normalized, previous.dateKey) - weeklyAccHours)
    );
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayOfWeek = new Date(year, month, day).getDay();
    if (dayOfWeek === 1) weeklyAccHours = 0;
    const holidayName = getHoliday(dateKey);
    const hasException = Object.prototype.hasOwnProperty.call(normalized.exceptions, dateKey);
    let scheduledHours = hasException
      ? clampHours(normalized.exceptions[dateKey])
      : clampHours(normalized.defaults[dayOfWeek]);

    if (holidayName && !hasException) scheduledHours = 0;

    const weeklyLimit = getWeeklyLimit(normalized, dateKey);
    const intensiveWork = isIntensiveWorkDate(normalized, dateKey);
    const monthlyRemaining = intensiveWork
      ? Number.POSITIVE_INFINITY
      : Math.max(0, MAX_MONTHLY_HOURS - totalAccHours);
    const effectiveHours = Math.min(
      scheduledHours,
      monthlyRemaining,
      Math.max(0, weeklyLimit - weeklyAccHours)
    );
    const type = holidayName && !hasException
      ? 'holiday'
      : effectiveHours < scheduledHours
        ? 'capped'
        : hasException
          ? scheduledHours === 0 ? 'holiday' : 'exception'
          : 'default';
    const start = normalizeTime(normalized.startExceptions[dateKey] || normalized.startDefaults[dayOfWeek], '09:00');
    const lunch = Number(normalized.lunchExceptions[dateKey] ?? normalized.lunchDefaults[dayOfWeek] ?? 1);
    const end = getEndTime(start, effectiveHours, lunch);

    totalAccHours += effectiveHours;
    weeklyAccHours += effectiveHours;
    days.push({
      day,
      dateKey,
      hours: scheduledHours,
      effectiveHours,
      start,
      end,
      lunch,
      type,
      dayOfWeek,
      holidayName,
      weeklyLimit,
      intensiveWork,
    });
  }

  return {
    days,
    totalAccHours,
    totalWage: totalAccHours * WAGES[normalized.workplaceType],
    hourlyWage: WAGES[normalized.workplaceType],
  };
}

export function clearMonthExceptions(schedule, year, month) {
  const normalized = normalizeSchedule(schedule);
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const filterMonth = (map) => Object.fromEntries(
    Object.entries(map || {}).filter(([dateKey]) => !dateKey.startsWith(prefix))
  );
  return normalizeSchedule({
    ...normalized,
    exceptions: filterMonth(normalized.exceptions),
    startExceptions: filterMonth(normalized.startExceptions),
    lunchExceptions: filterMonth(normalized.lunchExceptions),
  });
}

export function applyDateRangeSchedule(schedule, options = {}) {
  const {
    rangeStart = '',
    rangeEnd = '',
    asOff = false,
    useDefaultHours = true,
    rangeHours = 8,
    rangeStartTime = '09:00',
    rangeLunch = '1.0',
    weekdaysOnly = true,
  } = options;

  if (!isValidIsoDate(rangeStart) || !isValidIsoDate(rangeEnd) || rangeStart > rangeEnd) {
    return null;
  }

  const normalized = normalizeSchedule(schedule);
  const validStartTime = normalizeTime(rangeStartTime, '09:00');
  const exceptions = { ...normalized.exceptions };
  const startExceptions = { ...normalized.startExceptions };
  const lunchExceptions = { ...normalized.lunchExceptions };
  const cursor = new Date(`${rangeStart}T00:00:00`);
  const end = new Date(`${rangeEnd}T00:00:00`);
  let applied = 0;

  while (cursor <= end && applied < 120) {
    const dayOfWeek = cursor.getDay();
    if (!weekdaysOnly || (dayOfWeek !== 0 && dayOfWeek !== 6)) {
      const dateKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      if (asOff) {
        exceptions[dateKey] = 0;
      } else if (useDefaultHours) {
        // Remove overriding date exception so the weekday default hours (and holiday rules) apply.
        delete exceptions[dateKey];
      } else {
        exceptions[dateKey] = clampHours(rangeHours);
      }
      startExceptions[dateKey] = validStartTime;
      lunchExceptions[dateKey] = rangeLunch;
      applied += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return normalizeSchedule({
    ...normalized,
    exceptions,
    startExceptions,
    lunchExceptions,
  });
}

