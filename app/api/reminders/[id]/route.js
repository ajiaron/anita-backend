// app/api/reminders/[id]/route.js
import { getDB } from '@/lib/db';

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

// PUT /api/reminders/:id
// body: any subset of { title, startDateTime, endDateTime, leadMinutes, isRecurring, isAllDay, status }
export async function PUT(req, ctx) {
  const db = getDB();
  const { id } = await ctx.params; // 👈 await params

  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  let body;
  try {
    body = await req.json();
  } catch (e) {
    return new Response('Invalid JSON body', { status: 400 });
  }

  const {
    title,
    startDateTime,
    endDateTime,
    leadMinutes,
    isRecurring,
    isAllDay,
    status,
  } = body || {};

  const fields = [];
  const values = [];

  if (title !== undefined) {
    fields.push('title = ?');
    values.push(title);
  }

  if (startDateTime !== undefined) {
    fields.push('startDateTime = ?');
    values.push(new Date(startDateTime));
  }

  if (endDateTime !== undefined) {
    fields.push('endDateTime = ?');
    values.push(endDateTime ? new Date(endDateTime) : null);
  }

  if (leadMinutes !== undefined) {
    const leadMinutesNum =
      Number.isFinite(leadMinutes)
        ? leadMinutes
        : parseInt(leadMinutes ?? '0', 10) || 0;
    fields.push('leadMinutes = ?');
    values.push(leadMinutesNum);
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

  if (fields.length === 0) {
    return new Response('No fields to update', { status: 400 });
  }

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

