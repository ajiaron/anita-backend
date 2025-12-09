// app/api/reminders/[id]/route.js
import { getDB } from '@/lib/db';
import { encodeDaysToMask, computeNextFireAtWithLead, mapLocalDaysToUtcDays } from '@/lib/scheduling';
export const runtime = 'nodejs';

// GET /api/reminders/:id
export async function GET(req, ctx) {
  const db = getDB();
  const { id } = await ctx.params; // 👈 await params

  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  try {
    const [rows] = await db.execute(
      'SELECT * FROM reminders WHERE id = ? LIMIT 1',
      [id]
    );

    if (rows.length === 0) {
      return new Response('Reminder not found', { status: 404 });
    }

    return Response.json(rows[0], { status: 200 });
  } catch (err) {
    console.error('DB error in GET /api/reminders/[id]:', err);
    return new Response('Database error', { status: 500 });
  }
}
/*
// PUT /api/reminders/:id
export async function PUT(req, ctx) {
  const db = getDB();
  const { id } = await ctx.params;

  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  let body;
  try {
    body = await req.json();
  } catch (e) {
    return new Response('Invalid JSON body', { status: 400 });
  }

  let {
    title,
    startDateTime,
    endDateTime,
    leadMinutes,
    isRecurring,
    isAllDay,
    status,
  } = body || {};

  // -------------------------------------------------------
  // 1️⃣ Fetch existing reminder so we can compute nextFireAt
  // -------------------------------------------------------
  const [existingRows] = await db.execute(
    `SELECT startDateTime, leadMinutes
     FROM reminders WHERE id = ? LIMIT 1`,
    [id]
  );

  if (existingRows.length === 0) {
    return new Response('Reminder not found', { status: 404 });
  }

  const existing = existingRows[0];

  const newStart = startDateTime !== undefined
    ? new Date(startDateTime)
    : new Date(existing.startDateTime);

  const newLeadMinutes = leadMinutes !== undefined
    ? (Number.isFinite(leadMinutes) ? leadMinutes : parseInt(leadMinutes, 10) || 0)
    : existing.leadMinutes;

  let newNextFireAt = null;

  // If start or leadMinutes changed → recompute nextFireAt
  if (startDateTime !== undefined || leadMinutes !== undefined) {
    newNextFireAt = new Date(newStart.getTime() - newLeadMinutes * 60 * 1000);
  }

  // -------------------------------------------------------
  // 2️⃣ Build UPDATE statement
  // -------------------------------------------------------
  const fields = [];
  const values = [];

  if (title !== undefined) {
    fields.push('title = ?');
    values.push(title);
  }

  if (startDateTime !== undefined) {
    fields.push('startDateTime = ?');
    values.push(newStart);
  }

  if (endDateTime !== undefined) {
    fields.push('endDateTime = ?');
    values.push(endDateTime ? new Date(endDateTime) : null);
  }

  if (leadMinutes !== undefined) {
    fields.push('leadMinutes = ?');
    values.push(newLeadMinutes);
  }

  if (isRecurring !== undefined) {
    fields.push('isRecurring = ?');
    values.push(isRecurring ? 1 : 0);
  }

  if (isAllDay !== undefined) {
    fields.push('isAllDay = ?');
    values.push(isAllDay ? 1 : 0);
  }

  if (status !== undefined) {
    fields.push('status = ?');
    values.push(status);
  }

  if (newNextFireAt !== null) {
    fields.push('nextFireAt = ?');
    values.push(newNextFireAt);
  }

  if (fields.length === 0) {
    return new Response('No fields to update', { status: 400 });
  }

  // WHERE id = ?
  values.push(id);

  const sql = `UPDATE reminders SET ${fields.join(', ')} WHERE id = ?`;

  try {
    const [result] = await db.execute(sql, values);

    if (result.affectedRows === 0) {
      return new Response('Reminder not found', { status: 404 });
    }

    const [rows] = await db.execute(
      'SELECT * FROM reminders WHERE id = ? LIMIT 1',
      [id]
    );

    return Response.json(rows[0], { status: 200 });
  } catch (err) {
    console.error('DB error in PUT /api/reminders/[id]:', err);
    return new Response('Database error', { status: 500 });
  }
}
*/

// PUT /api/reminders/:id
export async function PUT(req, ctx) {
  const db = getDB();
  const { id } = await ctx.params; // dynamic route param

  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  // Parse body
  let body;
  try {
    body = await req.json();
  } catch (e) {
    return new Response('Invalid JSON body', { status: 400 });
  }

  let {
    title,
    startDateTime,
    endDateTime,
    leadMinutes,
    isAllDay,
    status,
    recurrenceType,
    recurrenceDays, // array of 0–6
  } = body || {};

  // 1️⃣ Fetch existing reminder + user timezone
  let existing;
  try {
    const [rows] = await db.execute(
      `SELECT r.*, u.timezone
       FROM reminders r
       JOIN users u ON r.userId = u.id
       WHERE r.id = ?
       LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return new Response('Reminder not found', { status: 404 });
    }

    existing = rows[0];
  } catch (err) {
    console.error('DB error fetching reminder in PUT /api/reminders/[id]:', err);
    return new Response('Database error', { status: 500 });
  }

  const userTimezone = existing.timezone || 'UTC';

  // 2️⃣ Merge incoming fields with existing ones

  // title
  const newTitle = title !== undefined ? title : existing.title;

  // startDateTime
  let newStartDate;
  if (startDateTime !== undefined) {
    newStartDate = new Date(startDateTime);
    if (Number.isNaN(newStartDate.getTime())) {
      return new Response('Invalid startDateTime', { status: 400 });
    }
  } else {
    newStartDate = new Date(existing.startDateTime);
  }

  // endDateTime
  let newEndDate;
  if (endDateTime !== undefined) {
    if (endDateTime === null) {
      newEndDate = null;
    } else {
      newEndDate = new Date(endDateTime);
      if (Number.isNaN(newEndDate.getTime())) {
        return new Response('Invalid endDateTime', { status: 400 });
      }
    }
  } else {
    // keep whatever DB has (could be null or a Date)
    newEndDate = existing.endDateTime ?? null;
  }

  // leadMinutes
  let newLeadMinutes;
  if (leadMinutes !== undefined) {
    newLeadMinutes =
      Number.isFinite(leadMinutes)
        ? leadMinutes
        : parseInt(leadMinutes ?? '0', 10) || 0;
  } else {
    newLeadMinutes = existing.leadMinutes ?? 0;
  }

  // isAllDay
  const newIsAllDay =
    isAllDay !== undefined
      ? (isAllDay ? 1 : 0)
      : existing.isAllDay;

  // status
  const newStatus = status !== undefined ? status : existing.status;

  // recurrenceType
  const validTypes = ['none', 'daily', 'weekly'];
  let newRecurrenceType;

  if (recurrenceType !== undefined) {
    newRecurrenceType = validTypes.includes(recurrenceType)
      ? recurrenceType
      : 'none';
  } else {
    newRecurrenceType =
      existing.recurrenceType && validTypes.includes(existing.recurrenceType)
        ? existing.recurrenceType
        : 'none';
  }

  // recurrenceDaysMask
  let newRecurrenceDaysMask;

  if (newRecurrenceType === 'weekly') {
    if (Array.isArray(recurrenceDays)) {
      // if caller passed recurrenceDays, encode them
      const utcDays = mapLocalDaysToUtcDays(
        recurrenceDays,
        newStartDate,
        userTimezone
      );
      newRecurrenceDaysMask = encodeDaysToMask(utcDays);
    } else {
      // otherwise keep existing mask
      newRecurrenceDaysMask = existing.recurrenceDaysMask || 0;
    }
  } else if (newRecurrenceType === 'daily') {
    // ignore mask in daily; store 0
    newRecurrenceDaysMask = 0;
  } else {
    // 'none'
    newRecurrenceDaysMask = 0;
  }

  const newIsRecurring = newRecurrenceType === 'none' ? 0 : 1;

  // 3️⃣ Compute nextFireAt (or clear it) based on status + recurrence
  let newNextFireAt = null;

  if (newStatus === 'scheduled') {
    const reminderForCompute = {
      startDateTime: newStartDate,
      recurrenceType: newRecurrenceType,
      recurrenceDaysMask: newRecurrenceDaysMask,
      leadMinutes: newLeadMinutes,
    };

    newNextFireAt = computeNextFireAtWithLead(
      reminderForCompute,
      userTimezone,
      new Date()
    );
    // If this returns null (no future occurrence), you could choose to:
    // - keep nextFireAt = null (won't be picked by scheduler)
    // - or mark status as something else (not doing that automatically here)
  } else {
    // If not scheduled (e.g. 'cancelled', 'sent', etc) we clear nextFireAt
    newNextFireAt = null;
  }

  // 4️⃣ Perform UPDATE (we just overwrite all core fields)
  try {
    await db.execute(
      `UPDATE reminders
       SET
         title = ?,
         startDateTime = ?,
         endDateTime = ?,
         leadMinutes = ?,
         isAllDay = ?,
         status = ?,
         recurrenceType = ?,
         recurrenceDaysMask = ?,
         isRecurring = ?,
         nextFireAt = ?
       WHERE id = ?`,
      [
        newTitle,
        newStartDate,
        newEndDate,
        newLeadMinutes,
        newIsAllDay,
        newStatus,
        newRecurrenceType,
        newRecurrenceDaysMask,
        newIsRecurring,
        newNextFireAt,
        id,
      ]
    );

    // Fix status based on new values
    await db.execute(
      `UPDATE reminders
      SET status = CASE
        WHEN status IN ('scheduled', 'sent') THEN
          CASE
            WHEN recurrenceType = 'none'
                  AND (nextFireAt IS NULL OR nextFireAt <= NOW())
              THEN 'sent'
            ELSE 'scheduled'
          END
        ELSE status
      END
      WHERE id = ?`,
      [id]
    );


    const [rows] = await db.execute(
      'SELECT * FROM reminders WHERE id = ? LIMIT 1',
      [id]
    );

    return Response.json(rows[0], { status: 200 });
  } catch (err) {
    console.error('DB error in PUT /api/reminders/[id]:', err);
    return new Response('Database error', { status: 500 });
  }
}

 
// DELETE /api/reminders/:id
export async function DELETE(req, ctx) {
  const db = getDB();
  const { id } = await ctx.params; // 👈 await params

  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  try {
    const [result] = await db.execute(
      'DELETE FROM reminders WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return new Response('Reminder not found', { status: 404 });
    }

    return new Response(null, { status: 204 });
  } catch (err) {
    console.error('DB error in DELETE /api/reminders/[id]:', err);
    return new Response('Database error', { status: 500 });
  }
}

