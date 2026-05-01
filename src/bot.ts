import { Bot, Context, InputFile } from 'grammy';
import { getSessionObj as getSession, setSession, clearSession, insertConversationLog, logTokenUsage2 as logTokenUsage } from './db.js';
import { runAgentWithRetry } from './agent.js';
import { enqueue } from './message-queue.js';
import { buildMemoryContext, shouldNudgeMemory } from './memory.js';
import { ingestConversation, evaluateRelevance } from './memory-ingest.js';
import { formatCostFooter } from './cost-footer.js';
import { scanForSecrets } from './exfiltration-guard.js';
import { isLocked, unlock, resetIdleTimer, checkKillPhrase, isPinEntry, auditLog } from './security.js';
import { parseAgentMention, delegateToAgent } from './orchestrator.js';
import { transcribeAudio, synthesizeSpeech } from './voice.js';
import { downloadTelegramFile } from './media.js';
import { parseScheduleCommand } from './schedule-cli.js';
import { addMission, listMissions, formatMissionList } from './mission-cli.js';
import { emitChatEvent, voiceEnabledChats } from './state.js';
import {
  ALLOWED_CHAT_ID,
  TELEGRAM_BOT_TOKEN,
  SHOW_COST_FOOTER,
  DEFAULT_MODEL,
  AGENT_ID,
} from './config.js';
import { logger } from './logger.js';
import { resolveAgentClaudeMd } from './agent-config.js';
import { readFileSync, existsSync } from 'fs';

const TYPING_REFRESH_MS = 4000;

function mdToHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/```(\w*)\n?([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<i>$1</i>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}

export function createBot(): Bot {
  if (!TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN not set');
  return new Bot(TELEGRAM_BOT_TOKEN);
}

export function setupBot(bot: Bot, agentId: string = AGENT_ID): void {
  const allowedChatId = ALLOWED_CHAT_ID ? String(ALLOWED_CHAT_ID) : null;

  let systemPrompt = '';
  const claudeMdPath = resolveAgentClaudeMd(agentId);
  if (claudeMdPath && existsSync(claudeMdPath)) {
    systemPrompt = readFileSync(claudeMdPath, 'utf-8');
  }

  async function handleMessage(ctx: Context, text: string): Promise<void> {
    const chatId = String(ctx.chat?.id ?? '');

    if (allowedChatId && chatId !== allowedChatId) {
      await ctx.reply('Unauthorized.').catch(() => {});
      return;
    }

    if (checkKillPhrase(text)) {
      await auditLog(agentId, chatId, 'kill_phrase', text, false);
      await ctx.reply('💀 Kill phrase received. Shutting down.').catch(() => {});
      process.exit(0);
    }

    if (isLocked()) {
      if (isPinEntry(text)) {
        const ok = unlock(text.trim(), chatId);
        if (ok) {
          resetIdleTimer();
          await ctx.reply('🔓 Unlocked.').catch(() => {});
        } else {
          await ctx.reply('❌ Wrong PIN.').catch(() => {});
        }
      } else {
        await ctx.reply('🔒 System locked. Enter PIN to unlock.').catch(() => {});
      }
      return;
    }

    resetIdleTimer();
    void auditLog(agentId, chatId, 'message', text.slice(0, 200), false);

    if (text === '/newchat') {
      clearSession(chatId, agentId);
      await ctx.reply('🆕 New chat started.').catch(() => {});
      return;
    }

    if (text === '/chatid') {
      await ctx.reply(`Chat ID: <code>${chatId}</code>`, { parse_mode: 'HTML' }).catch(() => {});
      return;
    }

    if (text.startsWith('/voice')) {
      const sub = text.replace('/voice', '').trim();
      if (sub === 'on') {
        voiceEnabledChats.add(chatId);
        await ctx.reply('🎙️ Voice replies enabled.').catch(() => {});
      } else {
        voiceEnabledChats.delete(chatId);
        await ctx.reply('🔇 Voice replies disabled.').catch(() => {});
      }
      return;
    }

    if (text.startsWith('/schedule')) {
      const reply = parseScheduleCommand(text, agentId);
      await ctx.reply(reply).catch(() => {});
      return;
    }

    if (text.startsWith('/mission')) {
      const sub = text.replace('/mission', '').trim();
      if (sub === 'list') {
        const missions = listMissions(agentId);
        await ctx.reply(formatMissionList(missions)).catch(() => {});
      } else if (sub) {
        const id = await addMission({ agentId, chatId, description: sub });
        await ctx.reply(`✅ Mission #${id} added.`).catch(() => {});
      }
      return;
    }

    const mention = parseAgentMention(text);
    if (mention) {
      enqueue(chatId, async () => {
        const typingInterval = setInterval(() => {
          ctx.api.sendChatAction(chatId, 'typing').catch(() => {});
        }, TYPING_REFRESH_MS);
        try {
          const reply = await delegateToAgent(agentId, mention.agentId, mention.message, chatId);
          clearInterval(typingInterval);
          const safe = scanForSecrets(reply);
          await ctx.reply(mdToHtml(safe.clean), { parse_mode: 'HTML' }).catch(async () => {
            await ctx.reply(safe.clean).catch(() => {});
          });
        } catch (e) {
          clearInterval(typingInterval);
          await ctx.reply(`❌ Delegation error: ${String(e).slice(0, 200)}`).catch(() => {});
        }
      });
      return;
    }

    enqueue(chatId, async () => {
      const typingInterval = setInterval(() => {
        ctx.api.sendChatAction(chatId, 'typing').catch(() => {});
      }, TYPING_REFRESH_MS);

      try {
        const sessionRow = getSession(chatId, agentId);
        const sessionId = sessionRow?.session_id ?? undefined;

        let memoryPrefix = '';
        const memCtx = await buildMemoryContext(text, agentId).catch(() => ({ text: '', surfacedIds: [] }));
        if (memCtx.text) {
          const nudge = shouldNudgeMemory(chatId) ? '\n\n> _Consider if any of the above memories are relevant._' : '';
          memoryPrefix = `<memory_context>\n${memCtx.text}\n</memory_context>${nudge}\n\n`;
        }

        const fullPrompt = memoryPrefix + text;

        const result = await runAgentWithRetry({
          message: fullPrompt,
          sessionId,
          agentId,
          systemPrompt: systemPrompt || undefined,
          onTyping: () => ctx.api.sendChatAction(chatId, 'typing').catch(() => {}),
        });

        clearInterval(typingInterval);

        setSession(chatId, agentId, result.newSessionId ?? sessionId ?? '');

        insertConversationLog({ chat_id: chatId, agent_id: agentId, role: 'user', content: text });
        insertConversationLog({ chat_id: chatId, agent_id: agentId, role: 'assistant', content: result.text ?? '' });
        if (result.inputTokens) {
          logTokenUsage({ chat_id: chatId, agent_id: agentId, model: result.model ?? DEFAULT_MODEL, input_tokens: result.inputTokens, output_tokens: result.outputTokens ?? 0 });
        }

        const safe = scanForSecrets(result.text ?? '');
        if (safe.leaked.length > 0) {
          logger.warn({ leaked: safe.leaked }, 'exfiltration guard triggered');
          void auditLog(agentId, chatId, 'exfil_blocked', safe.leaked.join(','), true);
        }

        let replyText = mdToHtml(safe.clean);

        if (SHOW_COST_FOOTER !== 'off' && result.inputTokens) {
          const footer = formatCostFooter(result.model ?? DEFAULT_MODEL, result.inputTokens, result.outputTokens ?? 0);
          replyText += `\n\n${footer}`;
        }

        await ctx.reply(replyText, { parse_mode: 'HTML' }).catch(async () => {
          await ctx.reply(safe.clean).catch(() => {});
        });

        if (voiceEnabledChats.has(chatId)) {
          const audioData = await synthesizeSpeech(safe.clean.slice(0, 500)).catch(() => null);
          if (audioData) {
            await ctx.replyWithVoice(new InputFile(audioData, 'voice.ogg')).catch(() => {});
          }
        }

        emitChatEvent({ type: 'assistant_message', chatId, agentId, data: safe.clean.slice(0, 500) });

        void ingestConversation(chatId, agentId, [
          { role: 'user', content: text },
          { role: 'assistant', content: result.text ?? '' },
        ]).catch(() => {});

        if (memCtx.surfacedIds.length > 0) {
          void evaluateRelevance(memCtx.surfacedIds, text, result.text ?? '').catch(() => {});
        }

      } catch (e) {
        clearInterval(typingInterval);
        logger.error({ e: String(e) }, 'agent error');
        await ctx.reply(`❌ Error: ${String(e).slice(0, 300)}`).catch(() => {});
      }
    });
  }

  bot.on('message:text', async (ctx) => {
    await handleMessage(ctx, ctx.message.text);
  });

  bot.on('message:voice', async (ctx) => {
    const chatId = String(ctx.chat?.id ?? '');
    const fileId = ctx.message.voice.file_id;
    const audioPath = await downloadTelegramFile(bot, fileId);
    if (!audioPath) { await ctx.reply('❌ Could not download voice message.').catch(() => {}); return; }
    const transcript = await transcribeAudio(audioPath);
    if (!transcript) { await ctx.reply('❌ Could not transcribe voice message.').catch(() => {}); return; }
    await ctx.reply(`🎙️ <i>${transcript.slice(0, 200)}</i>`, { parse_mode: 'HTML' }).catch(() => {});
    await handleMessage(ctx, transcript);
  });

  bot.on('message:audio', async (ctx) => {
    const fileId = ctx.message.audio.file_id;
    const audioPath = await downloadTelegramFile(bot, fileId);
    if (!audioPath) { await ctx.reply('❌ Could not download audio.').catch(() => {}); return; }
    const transcript = await transcribeAudio(audioPath);
    if (!transcript) { await ctx.reply('❌ Could not transcribe audio.').catch(() => {}); return; }
    await handleMessage(ctx, transcript);
  });

  bot.catch((err) => {
    logger.error({ err: String(err) }, 'grammy error');
  });
}
