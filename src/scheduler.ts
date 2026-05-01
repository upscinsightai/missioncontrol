import { getDueTasks2 as getDueTasks, updateTaskStatus, insertScheduledTask2 as insertScheduledTask, db } from './db.js';
import { runAgentWithRetry } from './agent.js';
import { logger } from './logger.js';
import parseCron from 'cron-parser';

const POLL_INTERVAL_MS = 60_000;
const TASK_TIMEOUT_MS = 10 * 60 * 1000;

let loopHandle: NodeJS.Timeout | null = null;

export function resetStuckSchedulerTasks(): void {
  db.prepare(`UPDATE scheduled_tasks SET status='active' WHERE status='running'`).run();
}

async function runDueTasks(agentId: string): Promise<void> {
  const tasks = getDueTasks(agentId) as any[];
  for (const task of tasks) {
    logger.info({ taskId: task.id, name: task.name }, 'running scheduled task');
    updateTaskStatus(task.id, 'running');

    try {
      const result = await Promise.race([
        runAgentWithRetry({ message: task.prompt, agentId }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('task timeout')), TASK_TIMEOUT_MS)
        ),
      ]);

      updateTaskStatus(task.id, 'done');

      // Reschedule recurring tasks
      if (task.cron_expression) {
        try {
          const interval = parseCron.parseExpression(task.cron_expression);
          const nextRun = interval.next().getTime();
          db.prepare('UPDATE scheduled_tasks SET status=?, next_run=? WHERE id=?')
            .run('active', nextRun, task.id);
        } catch {
          db.prepare('UPDATE scheduled_tasks SET status=? WHERE id=?').run('done', task.id);
        }
      }

      logger.info({ taskId: task.id }, 'scheduled task complete');
    } catch (e) {
      logger.warn({ e: String(e), taskId: task.id }, 'scheduled task failed');
      updateTaskStatus(task.id, 'error');
    }
  }
}

export function startScheduler(agentId: string): void {
  resetStuckSchedulerTasks();
  if (loopHandle) clearInterval(loopHandle);
  loopHandle = setInterval(() => { void runDueTasks(agentId); }, POLL_INTERVAL_MS);
  logger.info({ agentId }, 'scheduler started');
}

export function stopScheduler(): void {
  if (loopHandle) clearInterval(loopHandle);
  loopHandle = null;
}

export function scheduleTask(opts: {
  agentId: string;
  name: string;
  prompt: string;
  runAt?: number;
  cronExpression?: string;
  priority?: number;
}): number {
  const nextRunAt = opts.runAt ?? Date.now();
  return insertScheduledTask({
    agent_id: opts.agentId,
    name: opts.name,
    prompt: opts.prompt,
    next_run_at: nextRunAt,
    cron_expression: opts.cronExpression,
    priority: opts.priority ?? 5,
    status: 'active',
  });
}
