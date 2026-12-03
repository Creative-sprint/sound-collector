// The scanner's server side. It runs inside the local dev server so the API
// keys stay on this laptop and never reach the web page.
//
// POST /api/scan  { image: "data:image/jpeg;base64,..." }
//   1. Claude looks at the photo: which artwork it is, and which things in it
//      could make a sound, each given one tag from the shared sound library.
//   2. The MoMA collection API is asked for that work (by artist, then title).
// Answers { scan, moma } where moma is the museum's record or null.

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

// The shared library's tags. Keep in step with src/data/library.js.
export const TAGS = ['star', 'moon', 'sun', 'sky', 'cloud', 'tree', 'plants', 'flower', 'water', 'bird', 'insects', 'bell', 'building', 'person', 'animal', 'dog', 'clock', 'instrument', 'mountain', 'light'];

const Scan = z.object({
  recognised: z.boolean().describe('true only if you are confident which specific artwork this is'),
  title: z.string().describe('the title of the artwork, or a short plain description of the picture if not recognised'),
  artist: z.string().describe("the artist's full name, or an empty string if unknown"),
  year: z.string().describe('the year it was made, or an empty string'),
  about: z.string().describe('one or two plain sentences about the work for a museum visitor'),
  frame: z.array(z.number()).describe('where the artwork itself sits in the photo: [left, top, right, bottom] as fractions 0 to 1 of the photo, leaving out the wall and frame'),
  elements: z.array(z.object({
    label: z.string().describe('what it is, two or three words, e.g. "Melting clocks"'),
    tag: z.enum(TAGS),
    note: z.string().describe('one sentence a visitor would enjoy about this part of the work'),
    spots: z.array(z.array(z.number())).describe('one to five places where it appears: [x, y] as fractions 0 to 1 of the whole photo, from the top left'),
  })).describe('four to eight things in the picture that might make a sound, the most important first; use each tag once at most'),
});

const PROMPT = `This is a visitor's photo of an artwork in a museum. Identify the artwork if you can, then list the things in it that might make a sound if you could step inside the picture. For each, choose the closest tag from the list, and give the places where it appears. Only list things that are really in the picture.`;

async function askClaude(client, dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(dataUrl ?? '');
  if (!m) throw Object.assign(new Error('Send a JPEG, PNG or WebP image.'), { status: 400 });
  const response = await client.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
        { type: 'text', text: PROMPT },
      ],
    }],
    output_config: { effort: 'low', format: zodOutputFormat(Scan) },
  });
  if (!response.parsed_output) throw new Error('The picture could not be read.');
  return response.parsed_output;
}

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/^the /, '').trim();

// MoMA's API searches by artist; each artist comes with their works.
async function askMoma(token, scan) {
  if (!token || !scan.recognised || !scan.artist) return null;
  const surname = scan.artist.trim().split(/\s+/).pop();
  const res = await fetch(`https://api.moma.org/api/artists?token=${token}&search=${encodeURIComponent(surname)}`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  const want = plain(scan.title);
  for (const artist of (await res.json()).artists ?? []) {
    const work = (artist.objects ?? []).find((o) => plain(o.title) === want) ?? (artist.objects ?? []).find((o) => want && plain(o.title).includes(want));
    if (work) {
      const { objectID, objectNumber, title, displayName, dated, medium, onView, classification, department, thumbnail, currentLocation } = work;
      return { objectID: String(objectID), objectNumber, title, displayName, dated, medium, onView: String(onView) === '1', classification, department, thumbnail, currentLocation };
    }
  }
  return null;
}

export function scanApi(env) {
  const handler = async (req, res, next) => {
    if (!req.url?.startsWith('/api/scan')) return next();
    const send = (status, body) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST') return send(405, { error: 'POST an image.' });
    if (!env.ANTHROPIC_API_KEY) return send(503, { error: 'No Claude API key is set in web/.env.' });
    try {
      const chunks = [];
      let size = 0;
      for await (const c of req) { size += c.length; if (size > 12e6) return send(413, { error: 'That image is too large.' }); chunks.push(c); }
      const { image } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
      const scan = await askClaude(client, image);
      let moma = null;
      try { moma = await askMoma(env.MOMA_API_TOKEN, scan); } catch { /* the museum lookup is a bonus */ }
      send(200, { scan, moma });
    } catch (e) {
      const status = e instanceof Anthropic.APIError ? (e.status ?? 502) : (e.status ?? 500);
      console.error('[scan]', e.message);
      send(status, { error: e instanceof Anthropic.AuthenticationError ? 'The Claude API key was not accepted.' : e.message });
    }
  };
  return {
    name: 'scan-api',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
