export const MAX_HASHTAGS = 5;
export const HASHTAG_LIMIT_ERROR_MESSAGE = 'आप अधिकतम 5 Hashtags ही जोड़ सकते हैं।';

const HASHTAG_TOKEN_REGEX = /#+[^\s#]*/g;

export function countHashtags(text: string): number {
  if (!text) return 0;
  const matches = text.match(HASHTAG_TOKEN_REGEX);
  return matches ? matches.length : 0;
}

export function enforceHashtagLimit(
  text: string,
  maxHashtags: number = MAX_HASHTAGS
): {
  text: string;
  exceeded: boolean;
  count: number;
} {
  if (!text) {
    return { text: '', exceeded: false, count: 0 };
  }

  const matches = Array.from(text.matchAll(HASHTAG_TOKEN_REGEX));
  if (matches.length <= maxHashtags) {
    return {
      text,
      exceeded: false,
      count: matches.length,
    };
  }

  let out = '';
  let cursor = 0;

  matches.forEach((match, idx) => {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (idx < maxHashtags) {
      out += text.slice(cursor, end);
    } else {
      let gap = text.slice(cursor, start);
      if (idx > maxHashtags) {
        gap = gap.replace(/^[ \t]+/, '');
      }
      out += gap;
    }
    cursor = end;
  });

  out += text.slice(cursor);
  out = out.replace(/[ \t]{2,}/g, ' ');

  return {
    text: out,
    exceeded: true,
    count: maxHashtags,
  };
}
