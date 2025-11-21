// app/api/reminders/route.js
import { randomUUID } from 'crypto';
import { getDB } from '@/lib/db';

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
// body: { userId, title, startDateTime, endDateTime?, leadMinutes?, isRecurring?, isAllDay? }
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
    isRecurring,
    isAllDay,
  } = body || {};

  // Basic validation
  if (!userId || !title || !startDateTime) {
    return new Response('Missing required fields (userId, title, startDateTime)', {
      status: 400,
    });
  }

  // Normalize types
  const id = randomUUID();
  const startDate = new Date(startDateTime);
  const endDate = endDateTime ? new Date(endDateTime) : null;

  // Fallbacks
  const leadMinutesNum = Number.isFinite(leadMinutes)
    ? leadMinutes
    : parseInt(leadMinutes ?? '0', 10) || 0;

  const isRecurringFlag = !!isRecurring ? 1 : 0;
  const isAllDayFlag = !!isAllDay ? 1 : 0;
  const status = 'scheduled';

  try {
    await db.execute(
      `INSERT INTO reminders
        (id, userId, title, startDateTime, endDateTime, leadMinutes, isRecurring, isAllDay, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      ]
    );

    const newReminder = {
      id,
      userId,
      title,
      startDateTime: startDate,
      endDateTime: endDate,
      leadMinutes: leadMinutesNum,
      isRecurring: !!isRecurring,
      isAllDay: !!isAllDay,
      status,
    };

    return Response.json(newReminder, { status: 201 });
  } catch (err) {
    console.error('DB error in POST /api/reminders:', err);
    return new Response('Database error', { status: 500 });
  }
}