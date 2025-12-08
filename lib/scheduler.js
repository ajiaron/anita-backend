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


  // 2. Update each reminder depending on recurrence and send msg
  for (const r of rows) {
   // 1) Compute the *future* nextFireAt for this reminder
    const newNextFireAt = computeNextFireAtWithLead(r, r.timezone, now);

    // parse leadMinutes so we can reconstruct the next startDateTime
    const leadRaw = r.leadMinutes;
    const leadMinutes = Number.isFinite(leadRaw)
      ? leadRaw
      : parseInt(leadRaw ?? '0', 10) || 0;

    // compute what the *next* startDateTime should be (if still recurring)
    let newStartDateTime = r.startDateTime; // default: keep as is
    if (r.isRecurring && newNextFireAt) {
      const baseStartUtc = new Date(
        newNextFireAt.getTime() + leadMinutes * 60 * 1000
      );
      newStartDateTime = baseStartUtc;
    }

    // 2) Format times for the user (current start, and next fire if recurring)
    const prettyStart = formatStartDateTimeForUser(r.startDateTime, r.timezone);

    let recurringMessage;
    if (newNextFireAt) {
      const prettyNext = formatStartDateTimeForUser(newNextFireAt, r.timezone);
      recurringMessage =
        `Hey ${r.firstName}, just letting you know that your schedule ` +
        `has "${r.title}" lined up for ${prettyStart}.\n\n` +
        `Your next reminder will be at ${prettyNext}.\n\n` +
        `User ID: ${r.userId}\n` +
        `Phone: ${r.phone}`;
    } else {
      // no more recurrences
      recurringMessage =
        `Hey ${r.firstName}, just letting you know that your schedule ` +
        `has "${r.title}" lined up for ${prettyStart}.\n\n` +
        `This is the final reminder for this event.\n\n` +
        `User ID: ${r.userId}\n` +
        `Phone: ${r.phone}`;
    }

    const oneTimeMessage =
      `Hey ${r.firstName}, just letting you know that your schedule ` +
      `has "${r.title}" lined up for ${prettyStart}.\n\n` +
      `User ID: ${r.userId}\n` +
      `Phone: ${r.phone}`;

    // 3) Send the message
    await telegramSendText(r.isRecurring ? recurringMessage : oneTimeMessage);

    console.log(
      `[SCHEDULER] Notified user ${r.userId} (${r.phone}) about "${r.title}" (start: ${prettyStart})`
    );

    // 4) Update DB state for this reminder
    if (!newNextFireAt) {
      await db.execute(
        `UPDATE reminders
         SET status = 'sent',
             nextFireAt = NULL
         WHERE id = ?`,
        [r.id]
      );
    } else {
        await db.execute(
          `UPDATE reminders
          SET nextFireAt = ?,
              startDateTime = ?
          WHERE id = ?`,
          [newNextFireAt, newStartDateTime, r.id]
        );
      // status stays 'scheduled'
    }
  }

  return { processed: rows.length, reminders: rows };
}
