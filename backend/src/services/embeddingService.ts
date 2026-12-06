import { env } from '../config/env.js';
import { getCollections } from '../models/collections.js';

export type EmbeddingProviderName = 'local' | 'gemini' | 'openai' | 'voyage';

export interface EmbeddingResult {
  vector: number[];
  provider: EmbeddingProviderName;
  model: string;
  dimensions: number;
}

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (!norm || !Number.isFinite(norm)) return vec.map(() => 0);
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[] = [], b: number[] = []): number {
  if (!a.length || !b.length) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = Number(a[i]) || 0;
    const vb = Number(b[i]) || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!denom) return 0;
  return dot / denom;
}

const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'and', 'a', 'an', 'of', 'for', 'to', 'in',
  'by', 'with', 'or', 'as', 'are', 'be', 'this', 'that', 'it', 'from', 'was',
  'what', 'when', 'where', 'who', 'how', 'under', 'shall', 'may',
]);

export function tokenizeMultilingual(text: string): string[] {
  const matches = String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return matches.filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function generateLocalDeterministicEmbedding(text: string, dimensions = env.embeddingDimensions): number[] {
  const dims = Math.max(64, Number(dimensions) || 256);
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenizeMultilingual(text);

  if (!tokens.length) return vec;

  // Unigrams (weighted strongly), bigrams, and character 3-grams for morphological/typo resilience
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const idx1 = fnv1a32(tok, 0x811c9dc5) % dims;
    const sign1 = (fnv1a32(tok, 0x9e3779b1) & 1) === 0 ? 1 : -1;
    vec[idx1] += 2.0 * sign1;

    const idx2 = fnv1a32(`u2:${tok}`, 0x517cc1b7) % dims;
    const sign2 = (fnv1a32(`s2:${tok}`, 0x165667b1) & 1) === 0 ? 1 : -1;
    vec[idx2] += 1.4 * sign2;

    if (i + 1 < tokens.length) {
      const bi = `${tok}_${tokens[i + 1]}`;
      const bIdx = fnv1a32(bi, 0x27d4eb2f) % dims;
      const bSign = (fnv1a32(bi, 0x85ebca6b) & 1) === 0 ? 1 : -1;
      vec[bIdx] += 1.6 * bSign;
    }

    if (tok.length >= 4) {
      for (let j = 0; j <= tok.length - 3; j++) {
        const tri = tok.slice(j, j + 3);
        const tIdx = fnv1a32(`c:${tri}`, 0xc2b2ae35) % dims;
        const tSign = (fnv1a32(`cs:${tri}`, 0x1b873593) & 1) === 0 ? 1 : -1;
        vec[tIdx] += 0.45 * tSign;
      }
    }
  }

  return normalizeVector(vec);
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Embedding HTTP ${res.status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateEmbedding(
  text: string,
  options: { provider?: EmbeddingProviderName; model?: string; dimensions?: number } = {}
): Promise<EmbeddingResult> {
  const provider = (options.provider || env.embeddingProvider || 'local') as EmbeddingProviderName;
  const dims = options.dimensions || env.embeddingDimensions;
  const cleanText = String(text || '').trim().slice(0, 8000);

  if (provider === 'gemini' && env.geminiApiKey) {
    try {
      const model = options.model || env.embeddingModel || 'gemini-embedding-001';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(env.geminiApiKey)}`;
      const data = await fetchJsonWithTimeout(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: cleanText }] },
          outputDimensionality: dims,
        }),
      });
      const values = data?.embedding?.values;
      if (Array.isArray(values) && values.length > 0) {
        return { vector: normalizeVector(values), provider: 'gemini', model, dimensions: values.length };
      }
    } catch (err) {
      console.warn('[Embedding:gemini] falling back to local deterministic embedder:', (err as Error).message);
    }
  }

  if (provider === 'openai' && env.openaiApiKey) {
    try {
      const model = options.model || env.embeddingModel || 'text-embedding-3-small';
      const data = await fetchJsonWithTimeout('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.openaiApiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          input: cleanText,
          dimensions: dims,
        }),
      });
      const values = data?.data?.[0]?.embedding;
      if (Array.isArray(values) && values.length > 0) {
        return { vector: normalizeVector(values), provider: 'openai', model, dimensions: values.length };
      }
    } catch (err) {
      console.warn('[Embedding:openai] falling back to local deterministic embedder:', (err as Error).message);
    }
  }

  if (provider === 'voyage' && env.voyageApiKey) {
    try {
      const model = options.model || env.embeddingModel || 'voyage-3-lite';
      const data = await fetchJsonWithTimeout('https://api.voyageai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.voyageApiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          input: [cleanText],
        }),
      });
      const values = data?.data?.[0]?.embedding;
      if (Array.isArray(values) && values.length > 0) {
        return { vector: normalizeVector(values), provider: 'voyage', model, dimensions: values.length };
      }
    } catch (err) {
      console.warn('[Embedding:voyage] falling back to local deterministic embedder:', (err as Error).message);
    }
  }

  return {
    vector: generateLocalDeterministicEmbedding(cleanText, dims),
    provider: 'local',
    model: 'bharat-hash-256',
    dimensions: dims,
  };
}

export async function generateEmbeddingsBatch(
  texts: string[],
  options: { provider?: EmbeddingProviderName; model?: string; dimensions?: number } = {}
): Promise<EmbeddingResult[]> {
  const results: EmbeddingResult[] = [];
  for (const t of texts) {
    results.push(await generateEmbedding(t, options));
  }
  return results;
}

export function buildAtlasVectorIndexDefinition() {
  return {
    name: env.atlasVectorIndexName || 'document_chunks_vector_idx',
    type: 'vectorSearch',
    definition: {
      fields: [
        {
          type: 'vector',
          path: 'embedding',
          numDimensions: env.embeddingDimensions,
          similarity: 'cosine',
        },
        { type: 'filter', path: 'publicationStatus' },
        { type: 'filter', path: 'isPublicEligible' },
        { type: 'filter', path: 'isApproved' },
        { type: 'filter', path: 'language' },
        { type: 'filter', path: 'orderId' },
        { type: 'filter', path: 'states' },
        { type: 'filter', path: 'category' },
      ],
    },
  };
}

export async function ensureAtlasVectorSearchIndex(): Promise<{
  indexName: string;
  supported: boolean;
  status: string;
  dimensions: number;
  message: string;
}> {
  const indexName = env.atlasVectorIndexName || 'document_chunks_vector_idx';
  const def = buildAtlasVectorIndexDefinition();
  try {
    const { documentChunks } = await getCollections();
    const listCursor = documentChunks.listSearchIndexes(indexName);
    const existing = await listCursor.toArray();
    if (existing.length > 0) {
      const idx = existing[0] as { status?: string; queryable?: boolean };
      return {
        indexName,
        supported: true,
        status: idx.status || (idx.queryable ? 'READY' : 'ACTIVE'),
        dimensions: env.embeddingDimensions,
        message: 'Atlas Vector Search index present.',
      };
    }

    await documentChunks.createSearchIndex(def);
    return {
      indexName,
      supported: true,
      status: 'BUILDING',
      dimensions: env.embeddingDimensions,
      message: 'Atlas Vector Search index creation requested.',
    };
  } catch (err) {
    return {
      indexName,
      supported: false,
      status: 'FALLBACK_COSINE',
      dimensions: env.embeddingDimensions,
      message: `Atlas Vector Search index unavailable (${(err as Error).message}); filtered vector cosine fallback active.`,
    };
  }
}
