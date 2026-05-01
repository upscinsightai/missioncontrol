type PreHook = (chatId: string, agentId: string, text: string) => Promise<string | null>;
type PostHook = (chatId: string, agentId: string, response: string) => Promise<string>;

const preHooks: PreHook[] = [];
const postHooks: PostHook[] = [];

export function registerPreHook(h: PreHook): void { preHooks.push(h); }
export function registerPostHook(h: PostHook): void { postHooks.push(h); }

export async function runPreHooks(chatId: string, agentId: string, text: string): Promise<string | null> {
  let current: string | null = text;
  for (const h of preHooks) {
    if (current === null) return null;
    current = await h(chatId, agentId, current);
  }
  return current;
}

export async function runPostHooks(chatId: string, agentId: string, response: string): Promise<string> {
  let current = response;
  for (const h of postHooks) current = await h(chatId, agentId, current);
  return current;
}
