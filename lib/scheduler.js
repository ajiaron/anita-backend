// lib/scheduler.js
import { getDB } from './db.js';
import { computeNextFireAtWithLead } from './scheduling.js';
import axios from 'axios';

// how many reminders to process per run (for safety)
const BATCH_SIZE = 50;

/**
 * Find all reminders whose nextFireAt <= NOW(),
 * "send" them (for now just log), then either:
 *   - mark as sent (non-recurring), or
 *   - compute nextFireAt and keep them scheduled (recurring).
 */
async function telegramSendText(message) {
  const botToken = process.env.BOT_TOKEN;
  const chatId = process.env.BOT_CHAT_ID;

  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  return axios.get(url, {
    params: {
      chat_id: chatId,
      parse_mode: "Markdown",
      text: message,
    },
  });
}

function getOrdinalSuffix(day) {
  const j = day % 10;
  const k = day % 100;
  if (j === 1 && k !== 11) return "st";
  if (j === 2 && k !== 12) return "nd";
  if (j === 3 && k !== 13) return "rd";
  return "th";
}

function formatStartDateTimeForUser(startDateTime, timezone) {
  const tz = timezone || "America/Los_Angeles"; // fallback if user has no tz
  const date = new Date(startDateTime);

  // Time, e.g. "7:00 PM"
  const timeStr = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: tz,
  }).format(date);

  // Date parts, e.g. "December 1st, 2025"
  const parts = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: tz,
  }).formatToParts(date);

  let month, day, year;
  for (const p of parts) {
    if (p.type === "month") month = p.value;
    if (p.type === "day") day = parseInt(p.value, 10);
    if (p.type === "year") year = p.value;
  }

  const dayWithSuffix = `${day}${getOrdinalSuffix(day)}`;
  const dateStr = `${month} ${dayWithSuffix}, ${year}`;

  return `${timeStr} — ${dateStr}`;
}

export async function processDueReminders() {
  const db = getDB();
  const now = new Date();

  // 1. Find due reminders
  const [rows] = await db.execute(
    `SELECT r.*, u.phone, u.timezone, u.firstName
     FROM reminders r
     JOIN users u ON r.userId = u.id
     WHERE r.status = 'scheduled'
       AND r.nextFireAt IS NOT NULL
       AND r.nextFireAt <= NOW()
     ORDER BY r.nextFireAt ASC
     LIMIT ?`,
    [BATCH_SIZE]
  );

  if (rows.length === 0) {
    return { processed: 0, reminders: [] };
  }

  // 2. "Send" them (this is where Twilio will go later)
  for (const r of rows) {
    const prettyStart = formatStartDateTimeForUser(r.startDateTime, r.timezone);
    const prettyNext = formatStartDateTimeForUser(r.nextFireAt, r.timezone)
    const message = `Hey ${r.firstName}, just letting you know that your schedule ` +
      `has "${r.title}" lined up for ${prettyStart}.\n\n` +
      `User ID: ${r.userId}\n` +
      `Phone: ${r.phone}`;
    
    const recurringMessage = 
      `Hey ${r.firstName}, just letting you know that your schedule ` +
      `has "${r.title}" lined up for ${prettyStart}.\n\n` +
      `Your next reminder will be at ${prettyNext}.\n\n` +
      `User ID: ${r.userId}\n` +
      `Phone: ${r.phone}`;
    
    console.log(
      `[SCHEDULER] Would notify user ${r.userId} (${r.phone}) about "${r.title}" (start: ${prettyStart})`
    );

    await telegramSendText((r.isRecurring)?recurringMessage:message)
    // TODO: later:
    // await sendSmsReminder({
    //   to: r.phone,
    //   body: `Reminder: ${r.title} at ${r.startDateTime} ...`
    // });
  }

  // 3. Update each reminder depending on recurrence
  for (const r of rows) {
    // Compute the *next* time this should fire, including leadMinutes
    const nextFireAt = computeNextFireAtWithLead(r, r.timezone, now);

    if (!nextFireAt) {
      // No future occurrence → mark as sent/completed and clear nextFireAt
      await db.execute(
        `UPDATE reminders
         SET status = 'sent',
             nextFireAt = NULL
         WHERE id = ?`,
        [r.id]
      );
    } else {
      // Still recurring → keep status = 'scheduled' and set new nextFireAt
      await db.execute(
        `UPDATE reminders
         SET nextFireAt = ?
         WHERE id = ?`,
        [nextFireAt, r.id]
      );
    }
  }

  return { processed: rows.length, reminders: rows };
}
