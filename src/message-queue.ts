type QueuedTask = () => Promise<void>;

const queues = new Map<string, QueuedTask[]>();
const processing = new Set<string>();

export async function enqueue(chatId: string, task: QueuedTask): Promise<void> {
  let q = queues.get(chatId);
  if (!q) {
    q = [];
    queues.set(chatId, q);
  }
  q.push(task);
  if (!processing.has(chatId)) {
    processing.add(chatId);
    void drain(chatId);
  }
}

async function drain(chatId: string): Promise<void> {
  const q = queues.get(chatId);
  if (!q) {
    processing.delete(chatId);
    return;
  }
  while (q.length > 0) {
    const next = q.shift()!;
    try {
      await next();
    } catch {
      // task is responsible for its own error handling
    }
  }
  processing.delete(chatId);
  if (queues.get(chatId)?.length === 0) queues.delete(chatId);
}

export function queueDepth(chatId: string): number {
  return queues.get(chatId)?.length ?? 0;
}
