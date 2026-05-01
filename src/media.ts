import { Bot } from 'grammy';
import { createWriteStream } from 'fs';
import { rename, mkdir } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { STORE_DIR } from './config.js';
import { logger } from './logger.js';
import https from 'https';
import http from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const UPLOADS_DIR = join(STORE_DIR, 'uploads');

export async function ensureUploadsDir(): Promise<void> {
  await mkdir(UPLOADS_DIR, { recursive: true });
}

function downloadUrl(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http;
    const file = createWriteStream(dest);
    proto.get(url, (res) => {
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', (err) => {
      file.close();
      reject(err);
    });
  });
}

export async function downloadTelegramFile(bot: Bot, fileId: string): Promise<string | null> {
  try {
    await ensureUploadsDir();
    const file = await bot.api.getFile(fileId);
    if (!file.file_path) return null;

    const token = (bot.api as any).token ?? '';
    const url = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
    const ext = extname(file.file_path) || '.bin';
    const localPath = join(UPLOADS_DIR, `${fileId}${ext}`);

    await downloadUrl(url, localPath);

    // Groq Whisper requires .ogg not .oga
    if (ext === '.oga') {
      const oggPath = join(UPLOADS_DIR, `${fileId}.ogg`);
      await rename(localPath, oggPath);
      return oggPath;
    }

    return localPath;
  } catch (e) {
    logger.warn({ e: String(e) }, 'telegram file download failed');
    return null;
  }
}
