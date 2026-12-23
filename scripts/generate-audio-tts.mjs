import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const API_KEY = process.env.GEMINI_AIZA_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_AIZA_KEY');
  process.exit(1);
}

const ROOT = '/home/antigravity/horror-0317';
const STORY_PATH = path.join(ROOT, 'src/game/story-act1.json');
const AUDIO_DIR = path.join(ROOT, 'public/audio');
const MODEL = 'gemini-3.8-flash-tts';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pcmToMp3(pcmBuf, outPath) {
  const tmpPcm = `${outPath}.pcm`;
  fs.writeFileSync(tmpPcm, pcmBuf);
  try {
    execFileSync('lame', ['--silent', '-r', '-s', '24', '-m', 'm', '-b', '48', '--signed', '--bitwidth', '16', '--little-endian', tmpPcm, outPath]);
  } finally {
    fs.rmSync(tmpPcm, { force: true });
  }
}

async function synthClip(clip) {
  const outPath = path.join(AUDIO_DIR, `${clip.id}.mp3`);
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 3000) {
    console.log(`⏭  ${clip.id}.mp3 (cached)`);
    return true;
  }

  const cleanText = clip.text.replaceAll('{{NAME}}', '').replace(/\s{2,}/g, ' ').trim();
  const kintsugiMystique = 'Voz serena, íntima y cinematográfica en español de España; calma tensa, susurro magnético y mística contenida.';
  const styleLine = clip.style ? `${kintsugiMystique} ${clip.style}` : kintsugiMystique;
  const payload = {
    model: MODEL,
    store: false,
    input: [
      {
        type: 'user_input',
        content: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style: styleLine,
              },
            ],
          },
        ],
      },
    ],
    generation_config: {
      speech_config: [{ voice: 'Leda' }],
    },
    response_format: {
      type: 'audio',
    },
  };

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': API_KEY,
        },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const err = await resp.text();
        throw new Error(`HTTP ${resp.status}: ${err.slice(0, 200)}`);
      }
      const data = await resp.json();
      let b64 = null;
      if (Array.isArray(data?.steps)) {
        for (const step of data.steps) {
          if (!Array.isArray(step?.content)) continue;
          for (const item of step.content) {
            if (item?.type === 'audio' && typeof item?.data === 'string' && item.data.length > 0) {
              b64 = item.data;
            }
          }
        }
      }
      if (!b64) {
        b64 = data?.output_audio?.data
          || data.outputs?.find((o) => o.type === 'audio')?.data
          || data.outputs?.flatMap((o) => o.content || []).find((c) => c.type === 'audio')?.data
          || data.audio?.data
          || null;
      }
      if (!b64) throw new Error('No audio data in response');
      const buf = Buffer.from(b64, 'base64');
      // Check if WAV/RIFF header is present -> convert directly, else raw 24kHz PCM
      if (buf.subarray(0, 4).toString('ascii') === 'RIFF') {
        const tmpWav = `${outPath}.wav`;
        fs.writeFileSync(tmpWav, buf);
        try {
          execFileSync('lame', ['--silent', '-m', 'm', '-b', '48', '--resample', '24', '-q', '2', tmpWav, outPath]);
        } finally {
          fs.rmSync(tmpWav, { force: true });
        }
      } else {
        pcmToMp3(buf, outPath);
      }
      const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
      console.log(`🎙  ${clip.id}.mp3 (${clip.speaker}/${clip.voice}) -> OK (${kb} KB)`);
      return true;
    } catch (err) {
      if (attempt === 1) {
        console.warn(`  Retry ${clip.id}: ${err.message}`);
        await sleep(3500);
      } else {
        console.error(`  FAIL ${clip.id}: ${err.message}`);
        return false;
      }
    }
  }
  return false;
}

fs.mkdirSync(AUDIO_DIR, { recursive: true });
const story = JSON.parse(fs.readFileSync(STORY_PATH, 'utf8'));
const clips = story.audioClips || [];
console.log(`Synthesizing ${clips.length} es-ES voice clips via ${MODEL}...`);
let ok = 0;
for (const clip of clips) {
  if (await synthClip(clip)) ok++;
  await sleep(1600);
}
console.log(`DONE: ${ok}/${clips.length} MP3s generated in public/audio/`);
if (ok < clips.length) process.exit(1);
