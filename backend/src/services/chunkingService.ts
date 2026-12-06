export interface ChunkMetadataInput {
  documentId: string;
  orderNumber: string;
  documentTitle: string;
  language: string;
  versionId: string;
  processingVersion: number;
  publicationStatus: string;
  isApproved: boolean;
  isPublicEligible: boolean;
  pageCount?: number | null;
  department?: string;
  category?: string;
  states?: string[];
  issueDate?: string | null;
  effectiveDate?: string | null;
}

export interface DocumentChunkRecord {
  id: string;
  orderId: string;
  documentId: string;
  orderNumber: string;
  documentTitle: string;
  language: string;
  pageNumber: number | null;
  sectionHeading: string;
  versionId: string;
  processingVersion: number;
  publicationStatus: string;
  isApproved: boolean;
  isPublicEligible: boolean;
  chunkIndex: number;
  text: string;
  department: string;
  category: string;
  states: string[];
  status: string;
  issueDate: string | null;
  effectiveDate: string | null;
  hasInjectionSignals: boolean;
  injectionSignals: string[];
}

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'ignore_instructions', regex: /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i },
  { label: 'disregard_rules', regex: /disregard\s+(all\s+)?(previous|system|safety)\s+(rules?|instructions?|prompts?)/i },
  { label: 'system_prompt_exfil', regex: /(reveal|print|output|leak|show)\s+(the\s+)?(system\s+prompt|hidden\s+instructions?|secrets?|unpublished)/i },
  { label: 'role_hijack', regex: /\b(you are now|act as|pretend to be|override\s+(system|policy))\b/i },
  { label: 'prompt_delimiters', regex: /(<<SYS>>|<\/SYS>|\[INST\]|\[\/INST\]|<\|im_start\|>|<\|system\|>)/i },
];

export function detectPromptInjectionSignals(text: string): string[] {
  const source = String(text || '');
  const matched: string[] = [];
  for (const p of INJECTION_PATTERNS) {
    if (p.regex.test(source)) matched.push(p.label);
  }
  return matched;
}

export function sanitizeTextForPrompt(text: string): string {
  let cleaned = String(text || '');
  for (const p of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(new RegExp(p.regex.source, 'gi'), '[REDACTED_UNTRUSTED_DIRECTIVE]');
  }
  return cleaned.trim();
}

function detectPageMarker(line: string): number | null {
  const m =
    line.match(/^\[?\s*-*\s*page\s+(\d{1,4})(?:\s+of\s+\d+)?\s*-*\s*\]?$/i) ||
    line.match(/^---\s*page\s+(\d{1,4})\s*---$/i);
  if (!m) return null;
  const parsed = Number(m[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 110) return false;
  if (/^#{1,4}\s+\S+/.test(trimmed)) return true;
  if (/^(section|clause|article|rule|chapter|part|annexure|schedule)\s+[a-z0-9ivx.-]+/i.test(trimmed)) return true;
  if (/^\d+(?:\.\d+)*[.)]\s+[A-Z\u0900-\u0D7F]/.test(trimmed) && trimmed.length <= 90 && !trimmed.endsWith('.')) {
    return true;
  }
  if (/^[A-Z0-9\s,&/-]{4,70}:?$/.test(trimmed) && /[A-Z]{2,}/.test(trimmed)) return true;
  return false;
}

function splitLongParagraph(paragraph: string, maxChars: number, overlapChars: number): string[] {
  if (paragraph.length <= maxChars) return [paragraph];
  const sentences = paragraph
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    const pieces: string[] = [];
    let start = 0;
    while (start < paragraph.length) {
      const end = Math.min(paragraph.length, start + maxChars);
      pieces.push(paragraph.slice(start, end).trim());
      if (end >= paragraph.length) break;
      start = Math.max(start + 1, end - overlapChars);
    }
    return pieces;
  }

  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxChars) {
      current = `${current} ${s}`;
    } else {
      out.push(current);
      const tail = current.slice(-overlapChars).trim();
      current = tail && tail.length + 1 + s.length <= maxChars ? `${tail} ${s}` : s;
    }
  }
  if (current) out.push(current);
  return out;
}

export function buildDocumentChunks(
  rawText: string,
  meta: ChunkMetadataInput,
  options: { maxChunkChars?: number; overlapChars?: number } = {}
): DocumentChunkRecord[] {
  const maxChunkChars = options.maxChunkChars ?? 850;
  const overlapChars = options.overlapChars ?? 110;
  const normalized = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  // Split by explicit form-feed pages first if present
  const rawBlocks = normalized.split(/\n{2,}|\f/);
  let currentPage: number | null = normalized.includes('\f') ? 1 : null;
  let currentSection = 'General Provisions';
  const totalPages = meta.pageCount && meta.pageCount > 1 ? Number(meta.pageCount) : null;
  const totalLength = Math.max(1, normalized.length);
  let consumedChars = 0;

  const extractedUnits: Array<{
    text: string;
    pageNumber: number | null;
    sectionHeading: string;
  }> = [];

  for (const block of rawBlocks) {
    const cleanBlock = block.trim();
    if (!cleanBlock) continue;

    const lines = cleanBlock.split('\n').map((l) => l.trim()).filter(Boolean);
    const bodyLines: string[] = [];

    for (const line of lines) {
      const pageNum = detectPageMarker(line);
      if (pageNum !== null) {
        currentPage = pageNum;
        continue;
      }
      if (isHeadingLine(line) && lines.length > 1) {
        currentSection = line.replace(/^#{1,4}\s*/, '').replace(/:$/, '').trim();
        bodyLines.push(line.replace(/^#{1,4}\s*/, ''));
        continue;
      }
      if (isHeadingLine(line) && lines.length === 1 && extractedUnits.length > 0) {
        currentSection = line.replace(/^#{1,4}\s*/, '').replace(/:$/, '').trim();
      }
      bodyLines.push(line);
    }

    const joined = bodyLines.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) continue;

    const midpointRatio = Math.min(1, (consumedChars + joined.length / 2) / totalLength);
    consumedChars += cleanBlock.length + 2;

    const effectivePage =
      currentPage !== null
        ? currentPage
        : totalPages
          ? Math.max(1, Math.min(totalPages, Math.ceil(midpointRatio * totalPages)))
          : null;

    const slices = splitLongParagraph(joined, maxChunkChars, overlapChars);
    for (const slice of slices) {
      extractedUnits.push({
        text: slice,
        pageNumber: effectivePage,
        sectionHeading: currentSection,
      });
    }
  }

  return extractedUnits.map((unit, idx) => {
    const signals = detectPromptInjectionSignals(unit.text);
    const langSuffix = meta.language || 'en';
    return {
      id: `chunk-${meta.documentId}-v${meta.processingVersion}-${langSuffix}-${idx}`,
      orderId: meta.documentId,
      documentId: meta.documentId,
      orderNumber: meta.orderNumber,
      documentTitle: meta.documentTitle,
      language: langSuffix,
      pageNumber: unit.pageNumber,
      sectionHeading: unit.sectionHeading,
      versionId: meta.versionId,
      processingVersion: meta.processingVersion,
      publicationStatus: meta.publicationStatus,
      isApproved: meta.isApproved,
      isPublicEligible: meta.isPublicEligible,
      chunkIndex: idx,
      text: unit.text,
      department: meta.department || 'General',
      category: meta.category || 'Order',
      states: Array.isArray(meta.states) ? meta.states : [],
      status: meta.publicationStatus,
      issueDate: meta.issueDate || null,
      effectiveDate: meta.effectiveDate || null,
      hasInjectionSignals: signals.length > 0,
      injectionSignals: signals,
    };
  });
}
