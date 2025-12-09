// app/api/reminders/route.js
import { randomUUID } from 'crypto';
import { getDB } from '@/lib/db';
import { encodeDaysToMask, computeNextFireAtWithLead, mapLocalDaysToUtcDays, mapUtcMaskToLocalDays } from '@/lib/scheduling';

export const runtime = 'nodejs';

// GET /api/reminders?userId=...&from=...&to=...&status=...
// Returns reminders for a user, optionally filtered by date range + status
export async function GET(req) {
  const db = getDB();
  const { searchParams } = new URL(req.url);

  const userId = searchParams.get('userId');
  const from = searchParams.get('from');   // optional ISO string
  const to = searchParams.get('to');       // optional ISO string
  const status = searchParams.get('status'); // optional

  if (!userId) {
    return new Response('Missing userId', { status: 400 });
  }

  let sql = 'SELECT * FROM reminders WHERE userId = ?';
  const params = [userId];

  if (from) {
    sql += ' AND startDateTime >= ?';
    params.push(new Date(from));
  }

  if (to) {
    sql += ' AND startDateTime <= ?';
    params.push(new Date(to));
  }

  if (status) {
    sql += ' AND status = ?';
    params.push(status);
  }

  sql += ' ORDER BY startDateTime ASC';

  try {
    const [rows] = await db.execute(sql, params);
    return Response.json(rows, { status: 200 });
  } catch (err) {
    console.error('DB error in GET /api/reminders:', err);
    return new Response('Database error', { status: 500 });
  }
}

// POST /api/reminders
// body: {
//   userId,
//   title,
//   startDateTime,
//   endDateTime?,
//   leadMinutes?,
//   isAllDay?,
//   recurrenceType?,      // 'none' | 'daily' | 'weekly'
//   recurrenceDays?       // e.g. [1,3] for Mon+Wed (only used if weekly)
// }
export async function POST(req) {
  const db = getDB();
  let body;

  try {
    body = await req.json();
  } catch (e) {
    return new Response('Invalid JSON body', { status: 400 });
  }

  let {
    userId,
    title,
    startDateTime,
    endDateTime,
    leadMinutes,
    isAllDay,
    recurrenceType,
    recurrenceDays,
  } = body || {};
  // Basic validation
  if (!userId || !title || !startDateTime) {
    return new Response(
      'Missing required fields (userId, title, startDateTime)',
      { status: 400 }
    );
  }

  // Normalize dates
  const startDate = new Date(startDateTime);
  if (Number.isNaN(startDate.getTime())) {
    return new Response('Invalid startDateTime', { status: 400 });
  }

  const endDate = endDateTime ? new Date(endDateTime) : null;
  if (endDateTime && Number.isNaN(endDate.getTime())) {
    return new Response('Invalid endDateTime', { status: 400 });
  }

  // Normalize leadMinutes
  const leadMinutesNum =
    Number.isFinite(leadMinutes)
      ? leadMinutes
      : parseInt(leadMinutes ?? '0', 10) || 0;

  // Normalize recurrenceType
  const validTypes = ['none', 'daily', 'weekly'];
  if (!recurrenceType || !validTypes.includes(recurrenceType)) {
    recurrenceType = 'none';
  }


  // isRecurring flag is derived from recurrenceType
  const isRecurringFlag = recurrenceType === 'none' ? 0 : 1;
  const isAllDayFlag = isAllDay ? 1 : 0;
  const status = 'scheduled';
  const id = randomUUID();

  // Look up user timezone
  let userTimezone = 'UTC';
  try {
    const [userRows] = await db.execute(
      'SELECT timezone FROM users WHERE id = ? LIMIT 1',
      [userId]
    );

    if (userRows.length === 0) {
      return new Response('Unknown userId', { status: 400 });
    }

    userTimezone = userRows[0].timezone || 'UTC';
  } catch (err) {
    console.error('DB error fetching user timezone in POST /api/reminders:', err);
    return new Response('Database error', { status: 500 });
  }

  // Encode recurrenceDays -> bitmask (only for weekly)
  let recurrenceDaysMask = 0;
  if (recurrenceType === 'weekly' && Array.isArray(recurrenceDays)) {
    // Convert local days (0..6) to UTC days based on startDate + userTimezone
    const utcDays = mapLocalDaysToUtcDays(
      recurrenceDays,
      startDate,
      userTimezone
    );
    recurrenceDaysMask = encodeDaysToMask(utcDays);
    // If no days selected, this effectively means "no future fires"
  }


  // Compute nextFireAt using recurrence + leadMinutes
  const reminderForCompute = {
    startDateTime: startDate,
    recurrenceType,
    recurrenceDaysMask,
    leadMinutes: leadMinutesNum,
  };

  const nextFireAt = computeNextFireAtWithLead(
    reminderForCompute,
    userTimezone,
    new Date()
  );

  if (!nextFireAt) {
    // If we can't produce a future fire time, reject for now
    return new Response(
      'startDateTime and recurrence do not produce a future reminder',
      { status: 400 }
    );
  }

  // Insert into DB
  try {
    await db.execute(
      `INSERT INTO reminders (
         id,
         userId,
         title,
         startDateTime,
         endDateTime,
         leadMinutes,
         isRecurring,
         isAllDay,
         status,
         recurrenceType,
         recurrenceDaysMask,
         nextFireAt
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        title,
        startDate,
        endDate,
        leadMinutesNum,
        isRecurringFlag,
        isAllDayFlag,
        status,
        recurrenceType,
        recurrenceDaysMask,
        nextFireAt,
      ]
    );

    const newReminder = {
      id,
      userId,
      title,
      startDateTime: startDate,
      endDateTime: endDate,
      leadMinutes: leadMinutesNum,
      isRecurring: !!isRecurringFlag,
      isAllDay: !!isAllDayFlag,
      status,
      recurrenceType,
      recurrenceDaysMask,
      nextFireAt,
    };

    return Response.json(newReminder, { status: 201 });
  } catch (err) {
    console.error('DB error in POST /api/reminders:', err);
    return new Response('Database error', { status: 500 });
  }
}
