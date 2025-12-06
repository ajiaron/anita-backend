// lib/scheduling.js

// 0 = Sunday, 1 = Monday, ... 6 = Saturday

/**
 * Encode an array of weekday numbers into a bitmask.
 * e.g. [1, 3] (Mon, Wed) -> 0b0001010 -> 10
 */
export function encodeDaysToMask(daysArray) {
  if (!Array.isArray(daysArray)) return 0;
  return daysArray.reduce((mask, d) => {
    const day = Number(d);
    if (day >= 0 && day <= 6) {
      return mask | (1 << day);
    }
    return mask;
  }, 0);
}

/**
 * Decode a bitmask into an array of weekday numbers.
 * e.g. 10 -> [1, 3]
 */
export function decodeMaskToDays(mask) {
  const days = [];
  const value = Number(mask) || 0;
  for (let d = 0; d < 7; d++) {
    if (value & (1 << d)) days.push(d);
  }
  return days;
}

/**
 * Compute the next *base* fire time (UTC) for a reminder,
 * using its original startDateTime as the local time-of-day.
 *
 * - recurrenceType: 'none' | 'daily' | 'weekly'
 * - recurrenceDaysMask: bitmask of allowed weekdays (0 = Sun ... 6 = Sat)
 *   only used for 'weekly'
 * - timezone: user IANA timezone string, e.g. 'America/Los_Angeles'
 * - startDateTime: the original reminder start time (stored in UTC)
 * - from: base point to compute from (default = now)
 *
 * Returns: Date (UTC) or null if there is no future occurrence.
 */
/*
export function computeNextFromStart({
  recurrenceType,
  recurrenceDaysMask,
  timezone,
  startDateTime,
  from = new Date(),
}) {
  if (!startDateTime) return null;

  const startUtc = new Date(startDateTime);
  if (Number.isNaN(startUtc.getTime())) return null;

  // One-off reminder: just use the original start if it's in the future
  if (recurrenceType === 'none') {
    return startUtc > from ? startUtc : null;
  }

  // Convert "from" and "startDateTime" into the user's local time
  const fromLocal = new Date(
    new Date(from).toLocaleString('en-US', { timeZone: timezone })
  );

  const startLocal = new Date(
    startUtc.toLocaleString('en-US', { timeZone: timezone })
  );

  // Time-of-day comes from the original start
  const targetHour = startLocal.getHours();
  const targetMinute = startLocal.getMinutes();

  // Helper to make a candidate local datetime at +dayOffset days
  const makeCandidateLocal = (baseDate, dayOffset) => {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(targetHour, targetMinute, 0, 0);
    return d;
  };

  // Determine which days are allowed
  let allowedDays;

  if (recurrenceType === 'daily') {
    // All days allowed
    allowedDays = [0, 1, 2, 3, 4, 5, 6];
  } else if (recurrenceType === 'weekly') {
    allowedDays = decodeMaskToDays(recurrenceDaysMask || 0);
    if (allowedDays.length === 0) {
      // No days selected → no future occurrence
      return null;
    }
  } else {
    // Unknown recurrenceType, fail safe
    return null;
  }

  let bestCandidateLocal = null;

  // Look up to 14 days ahead to find the next valid slot
  for (let offset = 0; offset < 14; offset++) {
    const candidate = makeCandidateLocal(fromLocal, offset);
    const dow = candidate.getDay(); // 0-6

    const allowed =
      recurrenceType === 'daily' ? true : allowedDays.includes(dow);

    if (!allowed) continue;
    if (candidate <= fromLocal) continue; // already passed this candidate

    if (!bestCandidateLocal || candidate < bestCandidateLocal) {
      bestCandidateLocal = candidate;
    }
  }

  if (!bestCandidateLocal) return null;

  // Convert local back to UTC
  const candidateUtc = new Date(
    bestCandidateLocal.toLocaleString('en-US', { timeZone: 'UTC' })
  );

  return candidateUtc;
}*/
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Compute the next *base* fire time (UTC) for a reminder,
 * using its original startDateTime as the UTC time-of-day anchor.
 *
 * recurrenceType: 'none' | 'daily' | 'weekly'
 * recurrenceDaysMask: bitmask of allowed weekdays (0 = Sun ... 6 = Sat) for weekly
 * timezone: currently unused (we operate in pure UTC here)
 */
export function computeNextFromStart({
  recurrenceType,
  recurrenceDaysMask,
  timezone,         // not used for now
  startDateTime,
  from = new Date(),
}) {
  if (!startDateTime) return null;

  const startUtc = new Date(startDateTime);
  if (Number.isNaN(startUtc.getTime())) return null;

  // One-off reminder: just use the original start if it's in the future
  if (recurrenceType === 'none') {
    return startUtc > from ? startUtc : null;
  }

  const fromUtc = new Date(from);

  // DAILY: keep same UTC time-of-day, just move forward by whole days
  if (recurrenceType === 'daily') {
    // If the original start is still in the future, use it
    if (startUtc > fromUtc) return startUtc;

    // Otherwise, figure out how many days to jump forward
    const diffMs = fromUtc.getTime() - startUtc.getTime();
    const daysSinceStart = Math.floor(diffMs / MS_PER_DAY);
    const nextDayOffset = daysSinceStart + 1;

    return new Date(startUtc.getTime() + nextDayOffset * MS_PER_DAY);
  }

  // WEEKLY: use a simple UTC-based weekly recurrence
  if (recurrenceType === 'weekly') {
    const allowedDays = decodeMaskToDays(recurrenceDaysMask || 0);
    if (allowedDays.length === 0) return null;

    const startHour = startUtc.getUTCHours();
    const startMinute = startUtc.getUTCMinutes();

    let best = null;

    // Look ahead up to 14 days to find the next allowed weekday
    for (let offset = 0; offset < 14; offset++) {
      const day = new Date(fromUtc.getTime() + offset * MS_PER_DAY);

      // Build a candidate with same UTC time-of-day as the original start
      const candidate = new Date(Date.UTC(
        day.getUTCFullYear(),
        day.getUTCMonth(),
        day.getUTCDate(),
        startHour,
        startMinute,
        0,
        0
      ));

      const dow = candidate.getUTCDay(); // 0-6, Sun-Sat

      if (!allowedDays.includes(dow)) continue;
      if (candidate <= fromUtc) continue;

      if (!best || candidate < best) {
        best = candidate;
      }
    }

    return best;
  }

  // Unknown recurrenceType, fail safe
  return null;
}
/**
 * Convenience helper to work directly with a reminder row + user timezone.
 * Assumes reminder has: startDateTime, recurrenceType, recurrenceDaysMask.
 */
export function computeReminderNextFireFromStart(reminder, userTimezone, from) {
  if (!reminder) return null;

  return computeNextFromStart({
    recurrenceType: reminder.recurrenceType,
    recurrenceDaysMask: reminder.recurrenceDaysMask,
    timezone: userTimezone,
    startDateTime: reminder.startDateTime,
    from,
  });
}

/**
 * Helper to compute the *actual* nextFireAt including leadMinutes.
 * This is optional, but handy for POST/PUT + scheduler usage.
 *
 * @param {Object} reminder
 *   - startDateTime
 *   - recurrenceType
 *   - recurrenceDaysMask
 *   - leadMinutes
 * @param {string} userTimezone
 * @param {Date} [from]
 *
 * @returns {Date|null} nextFireAt (UTC) or null
 */
/*
export function computeNextFireAtWithLead(reminder, userTimezone, from) {
  const base = computeReminderNextFireFromStart(reminder, userTimezone, from);
  if (!base) return null;

  const leadRaw = reminder.leadMinutes;
  const leadMinutes = Number.isFinite(leadRaw)
    ? leadRaw
    : parseInt(leadRaw ?? '0', 10) || 0;

  return new Date(base.getTime() - leadMinutes * 60 * 1000);
}
  */

export function computeNextFireAtWithLead(reminder, userTimezone, from) {
  const leadRaw = reminder.leadMinutes;
  const leadMinutes = Number.isFinite(leadRaw)
    ? leadRaw
    : parseInt(leadRaw ?? '0', 10) || 0;

  // 1. Use "now" or provided "from"
  const fromUtc = from ? new Date(from) : new Date();

  // 2. Shift by lead so we search for the next *start* after the actual start time
  const baseFrom = new Date(fromUtc.getTime() + leadMinutes * 60 * 1000);

  // 3. Compute the next base start time
  const base = computeReminderNextFireFromStart(reminder, userTimezone, baseFrom);
  if (!base) return null;

  // 4. Apply lead to get actual nextFireAt
  return new Date(base.getTime() - leadMinutes * 60 * 1000);
}