const MAX_QUERY_LENGTH = 200;
const MAX_SNIPPET_LENGTH = 160;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const FIELD_WEIGHTS = { title: 1, summary: 0.5, slug: 0.4, body: 0.32 };
const PHRASE_BONUS = { title: 55, summary: 22, slug: 8, body: 12 };

function isWordChar(char) {
  return char !== undefined && WORD_CHAR.test(char);
}

function foldText(text) {
  const source = String(text ?? "");
  let value = "";
  const map = [];
  let index = 0;

  for (const char of source) {
    const folded = char.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    for (let i = 0; i < folded.length; i++) {
      map.push({ start: index, end: index + char.length });
    }
    value += folded;
    index += char.length;
  }

  return { value, map };
}

function compactTerm(term) {
  return term.replace(/[^\p{L}\p{N}]+/gu, "");
}

function tokenize(query) {
  const tokens = [];
  const seen = new Set();

  for (const raw of query.trim().split(/\s+/)) {
    if (!raw) continue;
    const term = foldText(raw).value;
    if (!term || seen.has(term)) continue;
    seen.add(term);
    tokens.push({ term, compact: compactTerm(term) });
  }

  return tokens;
}

function findSubstringMatches(folded, term) {
  const { value } = folded;
  const hits = [];
  let from = 0;

  while (from <= value.length - term.length) {
    const start = value.indexOf(term, from);
    if (start === -1) break;
    const end = start + term.length;
    const startsWord = start === 0 || !isWordChar(value[start - 1]);
    const endsWord = end === value.length || !isWordChar(value[end]);

    let score = 88 + Math.min(term.length, 12) * 2;
    if (startsWord) score += 14;
    if (endsWord) score += 10;
    if (startsWord && endsWord) score += 18;

    hits.push({ start, end, score, ranges: [[start, end]] });
    from = end;
  }

  return hits;
}

function extractWords(value) {
  const words = [];
  for (const match of value.matchAll(/[\p{L}\p{N}]+/gu)) {
    const start = match.index ?? 0;
    words.push({ start, end: start + match[0].length, value: match[0] });
  }
  return words;
}

function editDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;

  let prevPrev = null;
  let prev = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let distance = Math.min(prev[j] + 1, current[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        distance = Math.min(distance, prevPrev[j - 2] + 1);
      }
      current.push(distance);
    }
    prevPrev = prev;
    prev = current;
  }

  return prev[b.length];
}

function maxEdits(length) {
  if (length < 4) return 0;
  if (length < 8) return 1;
  return 2;
}

function findApproximateMatches(folded, compact) {
  if (compact.length < 3) return [];

  const { value } = folded;
  const limit = maxEdits(compact.length);
  const hits = [];
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const word of extractWords(value)) {
    if (Math.abs(word.value.length - compact.length) > limit) continue;
    const distance = editDistance(compact, word.value, limit);
    if (distance > limit) continue;

    if (distance < bestDistance) {
      bestDistance = distance;
      hits.length = 0;
    }
    if (distance !== bestDistance) continue;

    let common = 0;
    while (common < compact.length && common < word.value.length && compact[common] === word.value[common]) common++;
    const base = distance === 0 ? 106 : 74 - distance * 14;
    const score = base + Math.min(compact.length, 10) * 1.5 + Math.min(common, 6) * 1.5;
    hits.push({ start: word.start, end: word.end, score, ranges: [[word.start, word.end]] });
  }

  return hits;
}

function wordsFormAbbreviation(words, positions, start, end) {
  const matched = new Set(positions);
  const covered = words.filter((word) => word.start >= start && word.start < end);

  for (let index = 1; index < covered.length; index++) {
    const word = covered[index];
    if (!matched.has(word.start)) return false;

    let cursor = word.start;
    while (cursor < word.end && cursor < end && matched.has(cursor)) cursor++;
    for (let rest = cursor; rest < word.end && rest < end; rest++) {
      if (matched.has(rest)) return false;
    }
  }

  return true;
}

function findSubsequenceMatches(folded, compact) {
  if (compact.length < 3) return [];

  const { value } = folded;
  const words = extractWords(value);
  const hits = [];

  for (let start = 0; start <= value.length - compact.length; start++) {
    if (value[start] !== compact[0]) continue;
    if (start > 0 && isWordChar(value[start - 1])) continue;

    let position = start;
    const positions = [start];
    for (let index = 1; index < compact.length; index++) {
      position = value.indexOf(compact[index], position + 1);
      if (position === -1) break;
      positions.push(position);
    }
    if (positions.length !== compact.length) continue;

    const end = positions[positions.length - 1] + 1;
    const span = end - start;
    const crossesWords = /\s/.test(value.slice(start, end));

    if (crossesWords) {
      if (span > Math.max(16, compact.length * 15)) continue;
      if (!wordsFormAbbreviation(words, positions, start, end)) continue;
    } else if (span > Math.max(6, compact.length + Math.max(2, Math.floor(compact.length / 2)))) {
      continue;
    }

    let consecutive = 0;
    for (let index = 1; index < positions.length; index++) {
      if (positions[index] === positions[index - 1] + 1) consecutive++;
    }

    let score;
    if (crossesWords) {
      const coveredWords = words.filter((word) => word.start >= start && word.start < end).length;
      score = 58 + Math.min(compact.length, 12) * 2 - Math.max(0, coveredWords - 2) * 3;
    } else {
      score =
        50 +
        Math.min(compact.length, 12) * 2 -
        Math.max(0, span - compact.length) * 2 +
        Math.min(consecutive, 8);
    }

    const ranges = [];
    for (const pos of positions) {
      const last = ranges[ranges.length - 1];
      if (last && last[1] === pos) last[1] = pos + 1;
      else ranges.push([pos, pos + 1]);
    }

    hits.push({ start, end, score, ranges });
  }

  return hits;
}

function bestScore(hits) {
  let best = 0;
  for (const hit of hits) best = Math.max(best, hit.score);
  return best;
}

function matchField(folded, token) {
  const exact = findSubstringMatches(folded, token.term);
  if (exact.length) {
    const score = bestScore(exact) + Math.min(exact.length - 1, 10) * 2;
    return { score, hits: exact };
  }

  const approximate = findApproximateMatches(folded, token.compact);
  const subsequence = findSubsequenceMatches(folded, token.compact);
  const approximateScore = bestScore(approximate);
  const subsequenceScore = bestScore(subsequence);

  if (!approximate.length && !subsequence.length) return null;

  if (approximateScore >= subsequenceScore) {
    const score = approximateScore + Math.min(approximate.length - 1, 8) * 2;
    return { score, hits: approximate };
  }

  const score = subsequenceScore + Math.min(subsequence.length - 1, 8) * 2;
  return { score, hits: subsequence };
}

function mapRange(folded, start, end) {
  const first = folded.map[start];
  const last = folded.map[end - 1];
  if (!first || !last) return [0, 0];
  return [first.start, last.end];
}

function mergeRanges(ranges) {
  const sorted = ranges.filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];

  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }

  return merged;
}

function makeSnippet(text, ranges) {
  if (text.length <= MAX_SNIPPET_LENGTH) return { text, ranges };

  const anchor = ranges[0] ?? [0, 0];
  let start = Math.max(0, anchor[0] - 48);
  let end = Math.min(text.length, start + MAX_SNIPPET_LENGTH);

  if (end < anchor[1]) {
    end = Math.min(text.length, anchor[1]);
    start = Math.max(0, end - MAX_SNIPPET_LENGTH);
  }

  if (start > 0) {
    const space = text.indexOf(" ", start);
    if (space !== -1 && space < anchor[0]) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);
    if (space > anchor[1]) end = space;
  }

  const prefix = start > 0 ? "… " : "";
  const suffix = end < text.length ? " …" : "";
  const offset = start - prefix.length;
  const snippetText = `${prefix}${text.slice(start, end)}${suffix}`;
  const snippetRanges = [];

  for (const [rangeStart, rangeEnd] of ranges) {
    const mappedStart = Math.max(0, rangeStart - offset);
    const mappedEnd = Math.min(snippetText.length, rangeEnd - offset);
    if (mappedEnd > mappedStart) snippetRanges.push([mappedStart, mappedEnd]);
  }

  return { text: snippetText, ranges: mergeRanges(snippetRanges) };
}

export function markdownToText(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  let inFence = false;
  const parts = [];

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }

    if (inFence) {
      if (line.trim()) parts.push(line.trim());
      continue;
    }

    let text = line
      .replace(/^\s{0,3}#{1,6}\s+/, "")
      .replace(/^\s{0,3}>\s?/, "")
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/~~([^~]+)~~/g, "$1")
      .replace(/(^|[^\w*])\*([^*\n]+)\*/g, "$1$2")
      .replace(/(^|[^\w_])_([^_\n]+)_/g, "$1$2")
      .replace(/<br\s*\/?>/gi, " ");

    if (/^\s*(?:[-*_])(?:\s*[-*_]){2,}\s*$/.test(text)) continue;
    if (/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(text)) continue;

    text = text.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function lessonBodyText(body) {
  const withoutTitle = String(body ?? "").replace(/^\s*#\s+[^\n]*(?:\n|$)/, "");
  return markdownToText(withoutTitle);
}

function bodyText(lesson) {
  if (typeof lesson.text === "string") return lesson.text;
  return lessonBodyText(lesson.body);
}

export function searchLessons(lessons, query) {
  const rawQuery = typeof query === "string" ? query.trim().slice(0, MAX_QUERY_LENGTH) : "";
  if (!rawQuery) return [];

  const tokens = tokenize(rawQuery);
  if (!tokens.length) return [];

  const phrase = foldText(rawQuery.replace(/\s+/g, " ")).value;
  const matches = [];

  lessons.forEach((lesson, index) => {
    const originals = {
      title: String(lesson.title ?? ""),
      summary: String(lesson.summary ?? ""),
      slug: String(lesson.slug ?? ""),
      body: bodyText(lesson),
    };
    const folded = {
      title: foldText(originals.title),
      summary: foldText(originals.summary),
      slug: foldText(originals.slug),
      body: foldText(originals.body),
    };

    const tokenMatches = [];
    let score = 0;
    let matchedAll = true;

    for (const token of tokens) {
      const perField = {};
      let best = 0;
      for (const field of ["title", "summary", "slug", "body"]) {
        const result = matchField(folded[field], token);
        if (!result) continue;
        perField[field] = result;
        best = Math.max(best, result.score * FIELD_WEIGHTS[field]);
      }
      if (best === 0) {
        matchedAll = false;
        break;
      }
      score += best;
      tokenMatches.push(perField);
    }

    if (!matchedAll) return;

    if (tokens.length > 1) {
      for (const field of ["title", "summary", "slug", "body"]) {
        if (folded[field].value.includes(phrase)) score += PHRASE_BONUS[field];
      }
    }

    const rangesFor = (field) => {
      const ranges = [];
      for (const perField of tokenMatches) {
        const result = perField[field];
        if (!result) continue;
        for (const hit of result.hits) {
          for (const [start, end] of hit.ranges) ranges.push(mapRange(folded[field], start, end));
        }
      }
      return mergeRanges(ranges);
    };

    const titleRanges = rangesFor("title");
    const summaryRanges = rangesFor("summary");
    const slugRanges = rangesFor("slug");
    const bodyRanges = rangesFor("body");

    let snippetSource;
    let snippetSourceRanges;
    if (originals.summary && summaryRanges.length) {
      snippetSource = originals.summary;
      snippetSourceRanges = summaryRanges;
    } else if (originals.body && bodyRanges.length) {
      snippetSource = originals.body;
      snippetSourceRanges = bodyRanges;
    } else if (slugRanges.length && !titleRanges.length) {
      const prefix = "/lessons/";
      snippetSource = `${prefix}${originals.slug}`;
      snippetSourceRanges = slugRanges.map(([start, end]) => [start + prefix.length, end + prefix.length]);
    } else if (originals.summary) {
      snippetSource = originals.summary;
      snippetSourceRanges = [];
    } else {
      snippetSource = originals.body;
      snippetSourceRanges = [];
    }

    const snippet = makeSnippet(snippetSource, snippetSourceRanges);

    matches.push({
      index,
      score: Math.round(score * 100) / 100,
      result: {
        slug: lesson.slug,
        number: index + 1,
        title: originals.title,
        titleRanges,
        snippet: snippet.text,
        snippetRanges: snippet.ranges,
      },
    });
  });

  matches.sort((a, b) => b.score - a.score || a.index - b.index);
  return matches.map((match) => match.result);
}
