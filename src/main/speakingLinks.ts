

export function speakingSource(value: unknown) {
  if (typeof value !== 'string' || value.length > 2_048) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    const path = url.pathname.replace(/\/$/, '');
    const lesson = url.hostname === 'learnenglish.britishcouncil.org' &&
      (/^\/free-resources\/(?:speaking|listening)\/(?:a1|a2|b1|b2)\/[a-z0-9-]+$/.test(path) ||
       /^\/free-resources\/business\/youre-hired\/episode-[0-9]+$/.test(path) ||
       path === '/level/improve-your-english-level/how-can-i-improve-my-english-pronunciation');
    const exam = url.hostname === 'takeielts.britishcouncil.org' && path === '/prepare/ielts-free-practice-mock-tests/academic/speaking';
    if (lesson || exam) return { url: url.origin + path, label: 'British Council', video: false };
  } catch { /* A stored resource may contain an obsolete link. */ }
}
