/**
 * Sprint 8 — Cron Worker (node-cron)
 *
 * Registers all scheduled jobs. Only started when NODE_ENV !== 'test'
 * and when the server is running in a persistent process (non-Vercel).
 *
 * To swap for BullMQ + Redis (Render worker), replace the cron.schedule
 * calls with Queue.add() calls and move job logic to worker files.
 */

import cron from 'node-cron';
import {
  runDailyReportReminderJob,
  runDeadlineCheckJob,
  runMeetingReminderJob,
  runInvoiceOverdueJob,
  runMonthlyRetentionFlushJob
} from '../controllers/schedulerController';

export function startScheduler(): void {
  if (process.env.NODE_ENV === 'test') return;
  if (process.env.DISABLE_SCHEDULER === 'true') return;

  console.log('[Scheduler] Starting cron jobs...');

  // Daily report reminder — every day at 7:00 PM IST (Asia/Kolkata)
  cron.schedule('0 19 * * *', async () => {
    console.log('[Scheduler] Running daily report reminder job (IST)...');
    await runDailyReportReminderJob();
  }, { timezone: 'Asia/Kolkata' });

  // Deadline & escalation check — every hour
  cron.schedule('0 * * * *', async () => {
    console.log('[Scheduler] Running deadline check job...');
    await runDeadlineCheckJob();
  }, { timezone: 'Asia/Kolkata' });

  // Meeting reminders — every 30 minutes
  cron.schedule('*/30 * * * *', async () => {
    console.log('[Scheduler] Running meeting reminder job...');
    await runMeetingReminderJob();
  }, { timezone: 'Asia/Kolkata' });

  // Invoice overdue — every day at 9:00 AM IST (Asia/Kolkata)
  cron.schedule('0 9 * * *', async () => {
    console.log('[Scheduler] Running invoice overdue job (IST)...');
    await runInvoiceOverdueJob();
  }, { timezone: 'Asia/Kolkata' });

  // Auto-flush attendance & activity logs older than 1 month (30 days) — daily at 3:00 AM IST
  cron.schedule('0 3 * * *', async () => {
    console.log('[Scheduler] Running 1-month attendance & activity log flush (IST)...');
    await runMonthlyRetentionFlushJob();
  }, { timezone: 'Asia/Kolkata' });

  console.log('[Scheduler] All cron jobs registered.');
}
