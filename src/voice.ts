import { writeFile, unlink, mkdir } from 'fs/promises';
import { join } from 'path';
import { STORE_DIR, ELEVENLABS_API_KEY } from './config.js';
import { logger } from './logger.js';
import { groqTranscribe } from './groq-client.js';
import { routerTTS } from './router-client.js';
import https from 'https';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// ─── STT Providers ────────────────────────────────────────────────────────────

interface STTProvider {
  name: string;
  transcribe(audioPath: string): Promise<string | null>;
}

class GroqSTT implements STTProvider {
  name = 'groq';
  async transcribe(audioPath: string): Promise<string | null> {
    return groqTranscribe(audioPath);
  }
}

class WhisperCppSTT implements STTProvider {
  name = 'whisper-cpp';
  async transcribe(audioPath: string): Promise<string | null> {
    try {
      const { stdout } = await execAsync(`whisper "${audioPath}" --output-txt`, { timeout: 60000 });
      return stdout.trim() || null;
    } catch {
      return null;
    }
  }
}

// ─── TTS Providers ────────────────────────────────────────────────────────────

interface TTSProvider {
  name: string;
  synthesize(text: string): Promise<Buffer | null>;
}

class RouterTTS implements TTSProvider {
  name = 'router-google-tts';
  async synthesize(text: string): Promise<Buffer | null> {
    return routerTTS(text);
  }
}

class ElevenLabsTTS implements TTSProvider {
  name = 'elevenlabs';
  async synthesize(text: string): Promise<Buffer | null> {
    if (!ELEVENLABS_API_KEY) return null;
    try {
      const voiceId = '21m00Tcm4TlvDq8ikWAM';
      const body = JSON.stringify({ text, model_id: 'eleven_monolingual_v1' });

      const data: Buffer = await new Promise((resolve, reject) => {
        const req = https.request({
          hostname: 'api.elevenlabs.io',
          path: `/v1/text-to-speech/${voiceId}`,
          method: 'POST',
          headers: {
            'xi-api-key': ELEVENLABS_API_KEY,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
        }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.on('error', reject);
        req.write(body);
        req.end();
      });

      return data.length > 100 ? data : null;
    } catch (e) {
      logger.warn({ e: String(e) }, 'ElevenLabs TTS failed');
      return null;
    }
  }
}

class SystemTTS implements TTSProvider {
  name = 'system';
  async synthesize(text: string): Promise<Buffer | null> {
    try {
      const safeText = text.replace(/"/g, "'").slice(0, 500);
      const tmpDir = join(STORE_DIR, 'tts_tmp');
      await mkdir(tmpDir, { recursive: true });
      const wavPath = join(tmpDir, `tts_${Date.now()}.wav`);
      const oggPath = wavPath.replace('.wav', '.ogg');

      // Windows PowerShell TTS
      const psCmd = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wavPath}'); $s.Speak("${safeText}"); $s.Dispose()`;
      await execAsync(`powershell -Command "${psCmd}"`, { timeout: 20000 });

      // Convert to ogg for Telegram
      await execAsync(`ffmpeg -y -i "${wavPath}" "${oggPath}"`, { timeout: 15000 });
      const { readFile } = await import('fs/promises');
      const buf = await readFile(oggPath);
      await Promise.all([unlink(wavPath).catch(() => {}), unlink(oggPath).catch(() => {})]);
      return buf.length > 100 ? buf : null;
    } catch {
      return null;
    }
  }
}

// ─── Cascade orchestration ────────────────────────────────────────────────────

const sttProviders: STTProvider[] = [
  new GroqSTT(),       // Primary: Groq with 7-key fallback rotation
  new WhisperCppSTT(), // Fallback: local whisper.cpp
];

const ttsProviders: TTSProvider[] = [
  new RouterTTS(),     // Primary: 9router google-tts
  new ElevenLabsTTS(), // Fallback: ElevenLabs (if key set)
  new SystemTTS(),     // Fallback: Windows PowerShell TTS
];

export async function transcribeAudio(audioPath: string): Promise<string | null> {
  for (const provider of sttProviders) {
    try {
      const result = await provider.transcribe(audioPath);
      if (result) {
        logger.info({ provider: provider.name }, 'STT succeeded');
        return result;
      }
    } catch (e) {
      logger.warn({ provider: provider.name, e: String(e) }, 'STT provider error');
    }
  }
  return null;
}

export async function synthesizeSpeech(text: string): Promise<Buffer | null> {
  for (const provider of ttsProviders) {
    try {
      const result = await provider.synthesize(text);
      if (result) {
        logger.info({ provider: provider.name }, 'TTS succeeded');
        return result;
      }
    } catch (e) {
      logger.warn({ provider: provider.name, e: String(e) }, 'TTS provider error');
    }
  }
  return null;
}
