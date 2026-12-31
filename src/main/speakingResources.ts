import type { SpeakingFocus, SpeakingLevel, SpeakingMaterial } from '../shared/speakingPractice';
import { speakingFocus, speakingFocusName } from './speakingPractice';
import { speakingSource } from './speakingLinks';


const TOPICS = {
  daily: 'daily conversation', interview: 'job interview', travel: 'travel airport hotel',
  work: 'business English meeting', exam: 'IELTS speaking', pronunciation: 'pronunciation',
} satisfies Record<SpeakingFocus, string>;

function youtubeQuery(focus: SpeakingFocus, level: SpeakingLevel) {
  return `English ${TOPICS[focus]} ${level === 'easy' ? 'beginner slow ' : ''}speaking practice repeat shadowing`;
}

interface VideoCandidate { url: string; title: string; details?: string; duration?: number; creator?: string }

const LEARN_ENGLISH = 'https://learnenglish.britishcouncil.org';
const PRONUNCIATION = '/level/improve-your-english-level/how-can-i-improve-my-english-pronunciation';
const EXAM = 'https://takeielts.britishcouncil.org/prepare/ielts-free-practice-mock-tests/academic/speaking';

async function searchBritishCouncil(focus: SpeakingFocus, level: SpeakingLevel, minutes: number): Promise<SpeakingMaterial[]> {
  let pages: string[];
  switch (focus) {
    case 'interview': pages = ['/free-resources/business/youre-hired']; break;
    case 'travel': pages = ['/free-resources/listening/a1', '/free-resources/listening/a2']; break;
    case 'work': pages = level === 'easy' ? ['/free-resources/speaking/a2'] : ['/free-resources/speaking/b1', '/free-resources/listening/b1']; break;
    case 'pronunciation': pages = [PRONUNCIATION]; break;
    case 'exam': pages = [EXAM]; break;
    default: pages = level === 'easy' ? ['/free-resources/speaking/a1', '/free-resources/speaking/a2'] : ['/free-resources/speaking/b1', '/free-resources/speaking/a2'];
  }
  const found = new Map<string, SpeakingMaterial>();
  const shortlist = {
    travel: /book|travel|train|flight|airport|hotel|shop|direction|arrival|restaurant/i,
    work: /meeting|your-job|phone-call|agreeing|suggestions|colleague|customer|team/i,
    interview: /episode-0?[456]$/i,
  };
  const matchTopic = focus === 'travel' || focus === 'work' || focus === 'interview' ? shortlist[focus] : undefined;
  const listings = await Promise.allSettled(pages.map(async page => {
    const catalogue = new URL(page, LEARN_ENGLISH);
    const response = await Promise.resolve().then(() => fetch(catalogue, { redirect: 'error', signal: AbortSignal.timeout(6_000) }));
    if (!response.ok) return [];
    const html = await response.text();
    const direct = speakingSource(catalogue.href);
    const links = direct ? [[catalogue.href, html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '']]
      : [...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(([, href, title]) => [href, title]);
    return links.flatMap(([href, title]) => {
      if (!direct && !href.startsWith(catalogue.pathname + '/') && !href.startsWith(catalogue.href + '/')) return [];
      const candidate = new URL(href, catalogue);
      if (!direct && (!candidate.pathname.startsWith(catalogue.pathname + '/') || (matchTopic && !matchTopic.test(candidate.pathname)))) return [];
      const source = speakingSource(candidate.href);
      if (!source || source.label !== 'British Council') return [];
      const name = title.replace(/<[^>]*>/g, '').replace(/&#039;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 160);
      return name && !/^(?:read more|learn more)\b/i.test(name) ? [{ url: source.url, title: name }] : [];
    });
  }));
  for (const listing of listings) {
    if (listing.status !== 'fulfilled') continue;
    for (const { url, title } of listing.value) {
      if (found.has(url)) continue;
      found.set(url, { id: url, url, title, focus, level, minutes, creator: 'British Council',
        steps: focus === 'exam' ? ['打开官方口语练习，选一个部分。', '读清题目后计时作答，再听一遍自己的回答。']
          : focus === 'pronunciation' ? ['从课程中挑一项发音技巧。', '听示范并跟读，再用相同的节奏说一个自己的例句。']
          : ['打开课程，播放示范的开头一段。', '挑两三句跟读，再把情景或人物换成自己的。'] });
    }
  }
  return [...found.values()];
}

async function searchYouTube(key: string, focus: SpeakingFocus, level: SpeakingLevel): Promise<VideoCandidate[]> {
  const base = 'https://www.googleapis.com/youtube/v3/';
  const signal = AbortSignal.timeout(8_000);
  const search = new URL('search', base);
  search.search = new URLSearchParams({ key, part: 'id', type: 'video', maxResults: '12', safeSearch: 'strict',
    relevanceLanguage: 'en', q: youtubeQuery(focus, level) }).toString();
  const region = process.env.YOUTUBE_REGION_CODE?.trim().toUpperCase();
  if (region && /^[A-Z]{2}$/.test(region)) search.searchParams.set('regionCode', region);
  const response = await fetch(search, { signal, redirect: 'error' });
  if (!response.ok) return [];
  const results = await response.json() as { items?: { id?: { videoId?: string } }[] };
  const ids = (results.items ?? []).flatMap(({ id }) => id?.videoId && /^[\w-]{11}$/.test(id.videoId) ? [id.videoId] : []);
  if (!ids.length) return [];

  const details = new URL('videos', base);
  details.search = new URLSearchParams({ key, part: 'snippet,contentDetails,status', id: ids.join(',') }).toString();
  const metadata = await fetch(details, { signal, redirect: 'error' });
  if (!metadata.ok) return [];
  const videos = await metadata.json() as { items?: {
    id: string;
    snippet?: { title?: string; description?: string; channelTitle?: string };
    contentDetails?: { duration?: string; regionRestriction?: { allowed?: string[]; blocked?: string[] } };
    status?: { privacyStatus?: string };
  }[] };
  return (videos.items ?? []).flatMap(item => {
    const title = item.snippet?.title;
    const duration = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(item.contentDetails?.duration ?? '');
    const restriction = item.contentDetails?.regionRestriction;
    if (!ids.includes(item.id) || !title || item.status?.privacyStatus !== 'public' || !duration ||
        restriction?.allowed?.length === 0 || (region && (restriction?.blocked?.includes(region) ||
        (restriction?.allowed && !restriction.allowed.includes(region))))) return [];
    return [{ url: `https://www.youtube.com/watch?v=${item.id}`, title, creator: item.snippet?.channelTitle,
      details: item.snippet?.description?.slice(0, 400), duration: Number(duration[1] ?? 0) * 3600 + Number(duration[2] ?? 0) * 60 + Number(duration[3] ?? 0) }];
  });
}

export async function searchSpeakingMaterial(focus: SpeakingFocus, level: SpeakingLevel, minutes: number): Promise<SpeakingMaterial[]> {
  const key = process.env.YOUTUBE_DATA_API_KEY?.trim();
  if (!key) void 0;
  const [youtube, lessons] = await Promise.all([
    key ? Promise.resolve().then(() => searchYouTube(key, focus, level)).catch(() => []) : [],
    Promise.resolve().then(() => searchBritishCouncil(focus, level, minutes)).catch(() => []),
  ]);
  const videos = youtube.flatMap(video => {
    const source = video.url.startsWith('https://www.youtube.com/watch?v=') ? { url: video.url } : undefined;
    const text = `${video.title} ${video.details ?? ''}`;
    if (!source || video.duration === undefined || video.duration < 20 || video.duration > Math.max(30, minutes * 60 - 30) ||
        !/英语|英文|english/i.test(text) || !/口语|跟读|对话|speaking|shadowing|repeat after|conversation/i.test(text) ||
        (focus !== 'daily' && speakingFocus(text) !== focus) ||
        (level === 'easy' && !/入门|初级|慢速|零基础|beginner|slow/i.test(text))) return [];
    const url = source.url;
    if (!url) return [];
    return [{ id: url, title: video.title.slice(0, 160), focus, level, minutes, url,
      creator: video.creator?.slice(0, 100), durationSeconds: video.duration,
      steps: ['打开视频，先听一遍开头的一小段。', '挑两三句暂停跟读，留意重音。', '把一句话里的信息换成自己的，再说一次。'] }];
  });
  void 0;
  return [...videos, ...lessons];
}
