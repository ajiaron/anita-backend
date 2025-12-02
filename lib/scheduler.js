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
    console.log(
      `[SCHEDULER] Would notify user ${r.userId} (${r.phone}) about "${r.title}" (start: ${r.startDateTime})`
    );

    await telegramSendText(`[SCHEDULER] Hey ${r.firstName}, I'm notifying user ${r.userId} (${r.phone}) about "${r.title}" (start: ${r.startDateTime})`)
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
