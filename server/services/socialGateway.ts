import type { SocialPost, SocialPostType, SocialStory24h } from '../../src/types.ts';
import { getCatalogForCategory, searchCatalogTracks } from './musicCatalog.ts';

const WIKI_UA = 'SonuLuckyCreators/1.0 (https://sonulucky.app; media@sonulucky.app)';
const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface GatewayPostSeed {
  id: string;
  channelId: string;
  channelAccountId: string;
  channelName: string;
  channelAvatar: string;
  postType: SocialPostType;
  caption: string;
  mediaUrl: string;
  mediaUrls?: string[];
  previewUrl: string;
  audioTitle?: string;
  durationSec?: number;
  gatewaySource: string;
  baseViews: number;
  baseLikes: number;
  baseShares: number;
  createdAt: string;
}

const VERIFIED_WIKI_VIDEO_TITLES: Array<{
  id: string;
  fileTitle: string;
  postType: 'reel' | 'video';
  channelId: string;
  channelAccountId: string;
  channelName: string;
  caption: string;
  durationSec: number;
  fallbackVideo: string;
  fallbackThumb: string;
  baseViews: number;
  baseLikes: number;
  baseShares: number;
  hoursAgo: number;
}> = [
  {
    id: 'gw_reel_holi_dance',
    fileTitle: 'File:Traditional Dance of Men during Holi festival.webm',
    postType: 'reel',
    channelId: 'gw_ch_festival_reels',
    channelAccountId: 'SL-CH-FESTIVAL',
    channelName: 'Indian Festival Reels',
    caption:
      'Holi Festival Traditional Folk Dance — Rangon aur utsah ka asli jashn! Like, Comment & Share zaroor karein. #Holi #FolkDance #India',
    durationSec: 32,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/2/2b/Traditional_Dance_of_Men_during_Holi_festival.webm/Traditional_Dance_of_Men_during_Holi_festival.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2b/Traditional_Dance_of_Men_during_Holi_festival.webm/500px-Traditional_Dance_of_Men_during_Holi_festival.webm.jpg',
    baseViews: 1480,
    baseLikes: 128,
    baseShares: 24,
    hoursAgo: 2,
  },
  {
    id: 'gw_reel_diwali_lights',
    fileTitle: 'File:DIWALI.webm',
    postType: 'reel',
    channelId: 'gw_ch_festival_reels',
    channelAccountId: 'SL-CH-FESTIVAL',
    channelName: 'Indian Festival Reels',
    caption:
      'Diwali Deepotsav & Fireworks Evening — Ghar-aangan roshni se chamak utha! Agla reel apne aap chalega.',
    durationSec: 28,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/7e/DIWALI.webm/DIWALI.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7e/DIWALI.webm/500px-DIWALI.webm.jpg',
    baseViews: 2140,
    baseLikes: 194,
    baseShares: 38,
    hoursAgo: 4,
  },
  {
    id: 'gw_reel_bamboo_folk',
    fileTitle: 'File:Bamboo Music Vayali Folklore.webm',
    postType: 'reel',
    channelId: 'gw_ch_folk_music',
    channelAccountId: 'SL-CH-FOLK',
    channelName: 'Desi Folklore Studio',
    caption:
      'Vayali Bamboo Folklore Live Rhythm — Bina kisi electronic beat ke asli sur aur taal!',
    durationSec: 44,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/6/60/Bamboo_Music_Vayali_Folklore.webm/Bamboo_Music_Vayali_Folklore.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/60/Bamboo_Music_Vayali_Folklore.webm/500px-Bamboo_Music_Vayali_Folklore.webm.jpg',
    baseViews: 980,
    baseLikes: 86,
    baseShares: 19,
    hoursAgo: 6,
  },
  {
    id: 'gw_reel_holika_delhi',
    fileTitle: 'File:Holika Dahan 2023 Holi bonfire on Holi eve in Delhi.webm',
    postType: 'reel',
    channelId: 'gw_ch_festival_reels',
    channelAccountId: 'SL-CH-FESTIVAL',
    channelName: 'Indian Festival Reels',
    caption:
      'Delhi Holika Dahan Celebration — Parivar aur mohalle ke saath shaandar utsav!',
    durationSec: 25,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/a/a1/Holika_Dahan_2023_Holi_bonfire_on_Holi_eve_in_Delhi.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Holika_Dahan_2023_Holi_bonfire_on_Holi_eve_in_Delhi.webm/960px-Holika_Dahan_2023_Holi_bonfire_on_Holi_eve_in_Delhi.webm.jpg',
    baseViews: 1120,
    baseLikes: 92,
    baseShares: 16,
    hoursAgo: 9,
  },
  {
    id: 'gw_vid_gateway_mumbai',
    fileTitle:
      'File:Gateway Of India - I AM YOUR GUIDE - places in india tourist Travel Holiday Culture Adventure.webm',
    postType: 'video',
    channelId: 'gw_ch_travel_india',
    channelAccountId: 'SL-CH-TRAVEL',
    channelName: 'Travel India Gateway',
    caption:
      'Gateway of India, Mumbai Full Travel Guide — Samundar kinare ki shaam, heritage aur local safar ka poora video.',
    durationSec: 118,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b0/Gateway_Of_India_-_I_AM_YOUR_GUIDE_-_places_in_india_tourist_Travel_Holiday_Culture_Adventure.webm/Gateway_Of_India_-_I_AM_YOUR_GUIDE_-_places_in_india_tourist_Travel_Holiday_Culture_Adventure.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b0/Gateway_Of_India_-_I_AM_YOUR_GUIDE_-_places_in_india_tourist_Travel_Holiday_Culture_Adventure.webm/960px-Gateway_Of_India_-_I_AM_YOUR_GUIDE_-_places_in_india_tourist_Travel_Holiday_Culture_Adventure.webm.jpg',
    baseViews: 3250,
    baseLikes: 265,
    baseShares: 49,
    hoursAgo: 3,
  },
  {
    id: 'gw_vid_arabian_sea',
    fileTitle: 'File:Gatway of India from the coast of Arabian sea.webm',
    postType: 'video',
    channelId: 'gw_ch_travel_india',
    channelAccountId: 'SL-CH-TRAVEL',
    channelName: 'Travel India Gateway',
    caption:
      'Arabian Sea Boat View of Gateway of India — Lahron ke beech se Mumbai skyline ka khoobsurat nazara.',
    durationSec: 46,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b7/Gatway_of_India_from_the_coast_of_Arabian_sea.webm/Gatway_of_India_from_the_coast_of_Arabian_sea.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b7/Gatway_of_India_from_the_coast_of_Arabian_sea.webm/960px-Gatway_of_India_from_the_coast_of_Arabian_sea.webm.jpg',
    baseViews: 1760,
    baseLikes: 141,
    baseShares: 21,
    hoursAgo: 7,
  },
  {
    id: 'gw_vid_tea_garden',
    fileTitle: 'File:Tea Garden view near Jalpaiguri, North West Bengal.webm',
    postType: 'video',
    channelId: 'gw_ch_nature_india',
    channelAccountId: 'SL-CH-NATURE',
    channelName: 'Bharat Nature & Hills',
    caption:
      'Jalpaiguri Tea Gardens, North Bengal — Hariyali aur subah ki taaza hawa ke beech chai ke bagaan.',
    durationSec: 39,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/f/f6/Tea_Garden_view_near_Jalpaiguri%2C_North_West_Bengal.webm/Tea_Garden_view_near_Jalpaiguri%2C_North_West_Bengal.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f6/Tea_Garden_view_near_Jalpaiguri%2C_North_West_Bengal.webm/960px-Tea_Garden_view_near_Jalpaiguri%2C_North_West_Bengal.webm.jpg',
    baseViews: 1420,
    baseLikes: 118,
    baseShares: 18,
    hoursAgo: 11,
  },
  {
    id: 'gw_reel_powermove',
    fileTitle: 'File:2000 Powermove.webm',
    postType: 'reel',
    channelId: 'gw_ch_dance_beats',
    channelAccountId: 'SL-CH-DANCE',
    channelName: 'Street Dance & Rhythm',
    caption:
      'Freestyle Powermove Dance Reel — Jabardast energy aur rhythm! Agli reel dekhne ke liye upar swipe karein.',
    durationSec: 22,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/1/17/2000_Powermove.webm/2000_Powermove.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/2000_Powermove.webm/960px-2000_Powermove.webm.jpg',
    baseViews: 2680,
    baseLikes: 245,
    baseShares: 44,
    hoursAgo: 5,
  },
  {
    id: 'gw_reel_tbilisoba_dance',
    fileTitle: 'File:2024-10-05. Tbilisoba 2024. Georgian dances near Liberty Square.webm',
    postType: 'reel',
    channelId: 'gw_ch_dance_beats',
    channelAccountId: 'SL-CH-DANCE',
    channelName: 'Street Dance & Rhythm',
    caption:
      'Live Cultural Stage Dance Performance — Dhol aur taaliyon ke saath shaandar live dance reel!',
    durationSec: 34,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/1/10/2024-10-05._Tbilisoba_2024._Georgian_dances_near_Liberty_Square.webm/2024-10-05._Tbilisoba_2024._Georgian_dances_near_Liberty_Square.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/2024-10-05._Tbilisoba_2024._Georgian_dances_near_Liberty_Square.webm/960px-2024-10-05._Tbilisoba_2024._Georgian_dances_near_Liberty_Square.webm.jpg',
    baseViews: 1920,
    baseLikes: 164,
    baseShares: 29,
    hoursAgo: 8,
  },
  {
    id: 'gw_reel_music_fest',
    fileTitle: 'File:Charlwood Music Festival 2026 Surrey England.webm',
    postType: 'reel',
    channelId: 'gw_ch_folk_music',
    channelAccountId: 'SL-CH-FOLK',
    channelName: 'Desi Folklore Studio',
    caption:
      'Live Acoustic Band & Festival Stage Clip — Full sound ke saath enjoy karein aur apna comment zaroor likhein!',
    durationSec: 29,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/4/4e/Charlwood_Music_Festival_2026_Surrey_England.webm/Charlwood_Music_Festival_2026_Surrey_England.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/Charlwood_Music_Festival_2026_Surrey_England.webm/960px-Charlwood_Music_Festival_2026_Surrey_England.webm.jpg',
    baseViews: 1560,
    baseLikes: 133,
    baseShares: 21,
    hoursAgo: 10,
  },
  {
    id: 'gw_vid_nature_4k',
    fileTitle: 'File:4K Nature Cinematography recorded with Nikon D5300.webm',
    postType: 'video',
    channelId: 'gw_ch_nature_india',
    channelAccountId: 'SL-CH-NATURE',
    channelName: 'Bharat Nature & Hills',
    caption:
      'Scenic Mountains, Waterfalls & Green Forest Views — Sukoon bhara nature video dekhne aur save karne layak.',
    durationSec: 65,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/4/46/4K_Nature_Cinematography_recorded_with_Nikon_D5300.webm/4K_Nature_Cinematography_recorded_with_Nikon_D5300.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/4K_Nature_Cinematography_recorded_with_Nikon_D5300.webm/960px-4K_Nature_Cinematography_recorded_with_Nikon_D5300.webm.jpg',
    baseViews: 3110,
    baseLikes: 289,
    baseShares: 52,
    hoursAgo: 4,
  },
  {
    id: 'gw_vid_varanasi_ghats',
    fileTitle: 'File:Varanasi ghats, Ganga river, India, 1899.webm',
    postType: 'video',
    channelId: 'gw_ch_india_heritage',
    channelAccountId: 'SL-CH-HERITAGE',
    channelName: 'Bharat Heritage Archive',
    caption:
      'Historic Varanasi Ganga Ghats — Kashi ke pavitra ghaton aur naav ke safar ki durlabh video jhalak.',
    durationSec: 42,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/a/a3/Varanasi_ghats%2C_Ganga_river%2C_India%2C_1899.webm/Varanasi_ghats%2C_Ganga_river%2C_India%2C_1899.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/Varanasi_ghats%2C_Ganga_river%2C_India%2C_1899.webm/330px-Varanasi_ghats%2C_Ganga_river%2C_India%2C_1899.webm.jpg',
    baseViews: 2490,
    baseLikes: 214,
    baseShares: 46,
    hoursAgo: 6,
  },
  {
    id: 'gw_vid_guitarist_live',
    fileTitle: 'File:David Farmer guitarist at Copped Hall open day August 2026.webm',
    postType: 'video',
    channelId: 'gw_ch_folk_music',
    channelAccountId: 'SL-CH-FOLK',
    channelName: 'Desi Folklore Studio',
    caption:
      'Live Unplugged Guitar Session — Shaam ke sukoon ke liye bina shor-sharabe ka asli live sangeet.',
    durationSec: 54,
    fallbackVideo:
      'https://upload.wikimedia.org/wikipedia/commons/transcoded/8/80/David_Farmer_guitarist_at_Copped_Hall_open_day_August_2026.webm/David_Farmer_guitarist_at_Copped_Hall_open_day_August_2026.webm.240p.vp9.webm',
    fallbackThumb:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/80/David_Farmer_guitarist_at_Copped_Hall_open_day_August_2026.webm/960px-David_Farmer_guitarist_at_Copped_Hall_open_day_August_2026.webm.jpg',
    baseViews: 1340,
    baseLikes: 109,
    baseShares: 17,
    hoursAgo: 13,
  },
];

const VERIFIED_PHOTO_POST_TEMPLATES: Array<{
  id: string;
  channelId: string;
  channelAccountId: string;
  channelName: string;
  wikiTitles: string[];
  caption: string;
  fallbackImages: string[];
  baseViews: number;
  baseLikes: number;
  baseShares: number;
  hoursAgo: number;
}> = [
  {
    id: 'gw_photo_heritage_collage',
    channelId: 'gw_ch_india_heritage',
    channelAccountId: 'SL-CH-HERITAGE',
    channelName: 'Bharat Heritage Archive',
    wikiTitles: ['Taj Mahal', 'Mumbai', 'Gateway of India'],
    caption:
      'One journey across India can hold a thousand memories — Agra ka Taj Mahal, Mumbai Bandra-Worli Sea Link aur Gateway of India ki yaadgar tasveerein. Kaunsi jagah aapki favourite hai?',
    fallbackImages: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/Taj_Mahal_in_March_2004.jpg/960px-Taj_Mahal_in_March_2004.jpg',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2b/Mumbai_Bandra-Worli_Sea_Link.jpg/960px-Mumbai_Bandra-Worli_Sea_Link.jpg',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3a/Mumbai_03-2016_30_Gateway_of_India.jpg/960px-Mumbai_03-2016_30_Gateway_of_India.jpg',
    ],
    baseViews: 4120,
    baseLikes: 384,
    baseShares: 67,
    hoursAgo: 1,
  },
  {
    id: 'gw_photo_festival_collage',
    channelId: 'gw_ch_festival_reels',
    channelAccountId: 'SL-CH-FESTIVAL',
    channelName: 'Indian Festival Reels',
    wikiTitles: ['Diwali', 'Darjeeling'],
    caption:
      'Tyoharon ka rang aur Bharat ki sanskriti — Diwali ke diye, Dussehra mela aur gaon ke utsav ki asli tasveerein!',
    fallbackImages: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/The_Rangoli_of_Lights.jpg/960px-The_Rangoli_of_Lights.jpg',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2f/Indian_Festival_Dussehra.jpg/960px-Indian_Festival_Dussehra.jpg',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b2/Indian_Village_Festival.jpg/960px-Indian_Village_Festival.jpg',
    ],
    baseViews: 2890,
    baseLikes: 241,
    baseShares: 42,
    hoursAgo: 5,
  },
  {
    id: 'gw_photo_taj_sunset',
    channelId: 'gw_ch_india_heritage',
    channelAccountId: 'SL-CH-HERITAGE',
    channelName: 'Bharat Heritage Archive',
    wikiTitles: ['Taj Mahal'],
    caption:
      'Golden Sunset at Taj Mahal, Agra — Shaam ke waqt sangmarmar ki chamak dekhte hi banti hai.',
    fallbackImages: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/Taj_Mahal_Sunset.jpg/960px-Taj_Mahal_Sunset.jpg',
    ],
    baseViews: 2340,
    baseLikes: 215,
    baseShares: 31,
    hoursAgo: 8,
  },
  {
    id: 'gw_photo_darjeeling_hills',
    channelId: 'gw_ch_nature_india',
    channelAccountId: 'SL-CH-NATURE',
    channelName: 'Bharat Nature & Hills',
    wikiTitles: ['Darjeeling'],
    caption:
      'Darjeeling Toy Train & Mountain Morning — Pahadon ke beech thandi hawa aur chai ki chuski.',
    fallbackImages: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/DarjeelingTrainFruitshop_%282%29.jpg/960px-DarjeelingTrainFruitshop_%282%29.jpg',
    ],
    baseViews: 1590,
    baseLikes: 132,
    baseShares: 22,
    hoursAgo: 12,
  },
];

let cachedGatewayFeed: { items: GatewayPostSeed[]; expiresAt: number } | null = null;
const cachedSearchResults = new Map<string, { items: GatewayPostSeed[]; expiresAt: number }>();

async function refreshWikimediaVideoAndPhotoSeeds(): Promise<GatewayPostSeed[]> {
  const now = Date.now();
  if (cachedGatewayFeed && now < cachedGatewayFeed.expiresAt) {
    return cachedGatewayFeed.items;
  }

  // Build resolved video + photo seeds with live API refresh (with graceful fallback on timeout)
  const resolvedMediaByTitle = new Map<string, { videoUrl?: string; thumbUrl?: string }>();
  try {
    const fileTitles = VERIFIED_WIKI_VIDEO_TITLES.map((v) => v.fileTitle).join('|');
    const resp = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        fileTitles
      )}&prop=videoinfo|imageinfo&viprop=url|mime|derivatives&iiprop=url|mime&iiurlwidth=720&format=json`,
      {
        headers: { 'User-Agent': WIKI_UA },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (resp.ok) {
      const json = (await resp.json()) as { query?: { pages?: Record<string, any> } };
      for (const page of Object.values(json.query?.pages || {})) {
        const vi = page.videoinfo?.[0];
        const ii = page.imageinfo?.[0];
        const derivs = Array.isArray(vi?.derivatives) ? vi.derivatives : [];
        const preferredDeriv =
          derivs.find((d: any) => d?.height && d.height >= 240 && d.height <= 480 && /webm|mp4/i.test(d.type || '')) ||
          derivs.find((d: any) => /webm|mp4/i.test(d?.type || ''));
        const videoUrl: string | undefined = preferredDeriv?.src || vi?.url;
        const thumbUrl: string | undefined = vi?.thumburl || ii?.thumburl || ii?.url;
        if (page.title) {
          resolvedMediaByTitle.set(String(page.title), { videoUrl, thumbUrl });
        }
      }
    }
  } catch {
    // Graceful fallback to verified URLs below
  }

  // Fetch Wikipedia live pageimages for photo collages
  const wikiPageThumbs = new Map<string, string>();
  try {
    const wikiTitles = Array.from(
      new Set(VERIFIED_PHOTO_POST_TEMPLATES.flatMap((t) => t.wikiTitles))
    ).join('|');
    const wResp = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        wikiTitles
      )}&prop=pageimages&piprop=thumbnail&pithumbsize=960&format=json`,
      {
        headers: { 'User-Agent': WIKI_UA },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (wResp.ok) {
      const wJson = (await wResp.json()) as { query?: { pages?: Record<string, any> } };
      for (const page of Object.values(wJson.query?.pages || {})) {
        if (page?.title && page?.thumbnail?.source) {
          wikiPageThumbs.set(String(page.title), String(page.thumbnail.source));
        }
      }
    }
  } catch {
    // Fallback to verified thumbnails
  }

  const items: GatewayPostSeed[] = [];

  for (const vid of VERIFIED_WIKI_VIDEO_TITLES) {
    const resolved = resolvedMediaByTitle.get(vid.fileTitle);
    const thumb = resolved?.thumbUrl || vid.fallbackThumb;
    const videoUrl = resolved?.videoUrl || vid.fallbackVideo;
    items.push({
      id: vid.id,
      channelId: vid.channelId,
      channelAccountId: vid.channelAccountId,
      channelName: vid.channelName,
      channelAvatar: thumb,
      postType: vid.postType,
      caption: vid.caption,
      mediaUrl: videoUrl,
      previewUrl: thumb,
      durationSec: vid.durationSec,
      gatewaySource: 'Media Gateway · Commons',
      baseViews: vid.baseViews,
      baseLikes: vid.baseLikes,
      baseShares: vid.baseShares,
      createdAt: new Date(now - vid.hoursAgo * 3600_000).toISOString(),
    });
  }

  for (const ph of VERIFIED_PHOTO_POST_TEMPLATES) {
    const livePhotos = ph.wikiTitles
      .map((t) => wikiPageThumbs.get(t))
      .filter((u): u is string => Boolean(u));
    const mergedUrls = Array.from(new Set([...livePhotos, ...ph.fallbackImages])).slice(0, 3);
    const primary = mergedUrls[0] || ph.fallbackImages[0];
    items.push({
      id: ph.id,
      channelId: ph.channelId,
      channelAccountId: ph.channelAccountId,
      channelName: ph.channelName,
      channelAvatar: primary,
      postType: 'photo',
      caption: ph.caption,
      mediaUrl: primary,
      mediaUrls: mergedUrls.length > 1 ? mergedUrls : undefined,
      previewUrl: primary,
      gatewaySource: 'Photo Gateway · Heritage',
      baseViews: ph.baseViews,
      baseLikes: ph.baseLikes,
      baseShares: ph.baseShares,
      createdAt: new Date(now - ph.hoursAgo * 3600_000).toISOString(),
    });
  }

  // Pull genuine playable Hindi / Bhojpuri Audio posts from our existing Music Gateway
  try {
    const [hindiRes, bhojpuriRes] = await Promise.all([
      getCatalogForCategory('Hindi').catch(() => ({ tracks: [] })),
      getCatalogForCategory('Bhojpuri').catch(() => ({ tracks: [] })),
    ]);
    const picked = [
      ...hindiRes.tracks.filter((t) => t.mediaUrl && t.mediaUrl.startsWith('https://')).slice(0, 3),
      ...bhojpuriRes.tracks.filter((t) => t.mediaUrl && t.mediaUrl.startsWith('https://')).slice(0, 2),
    ];
    picked.forEach((track, i) => {
      const safeId = `gw_aud_${track.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28)}`;
      const cover = track.artworkUrl || '/src/assets/images/connect_logo_full_1795642422501.jpg';
      items.push({
        id: safeId,
        channelId: `gw_ch_music_${(track.language || 'hindi').toLowerCase().replace(/\s+/g, '_')}`,
        channelAccountId: `SL-CH-${(track.language || 'MUSIC').toUpperCase().slice(0, 8)}`,
        channelName: `${track.language || 'Hindi'} Music Gateway`,
        channelAvatar: cover,
        postType: 'audio',
        caption: `${track.title} — ${track.artist}${track.album ? ` · ${track.album}` : ''}`,
        audioTitle: track.title,
        mediaUrl: track.mediaUrl!,
        previewUrl: cover,
        durationSec: track.durationSec || 180,
        gatewaySource: 'Audio Gateway · Music',
        baseViews: 1200 + i * 240,
        baseLikes: 95 + i * 18,
        baseShares: 14 + i * 4,
        createdAt: new Date(now - (i + 2) * 3600_000).toISOString(),
      });
    });
  } catch {
    // ignore audio gateway fetch errors
  }

  cachedGatewayFeed = { items, expiresAt: now + CACHE_TTL_MS };
  return items;
}

export async function searchSocialGatewayMedia(query: string): Promise<GatewayPostSeed[]> {
  const cleanQ = query.trim();
  if (!cleanQ) return refreshWikimediaVideoAndPhotoSeeds();

  const cacheKey = cleanQ.toLowerCase();
  const cached = cachedSearchResults.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.items;
  }

  const baseItems = await refreshWikimediaVideoAndPhotoSeeds();
  const matchedLocal = baseItems.filter(
    (item) =>
      item.caption.toLowerCase().includes(cacheKey) ||
      item.channelName.toLowerCase().includes(cacheKey) ||
      (item.audioTitle || '').toLowerCase().includes(cacheKey)
  );

  const dynamicItems: GatewayPostSeed[] = [...matchedLocal];
  const seenUrls = new Set(dynamicItems.map((d) => d.mediaUrl));

  // Search Wikipedia high-res photography live for the search query
  try {
    const wikiSearchResp = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        cleanQ
      )}&gsrlimit=6&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=900&exintro=1&explaintext=1&exsentences=2&format=json`,
      {
        headers: { 'User-Agent': WIKI_UA },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (wikiSearchResp.ok) {
      const wj = (await wikiSearchResp.json()) as { query?: { pages?: Record<string, any> } };
      for (const page of Object.values(wj.query?.pages || {})) {
        const img = page?.thumbnail?.source as string | undefined;
        if (!img || !img.startsWith('https://') || seenUrls.has(img)) continue;
        seenUrls.add(img);
        dynamicItems.push({
          id: `gw_wph_${String(page.pageid || Math.random()).replace(/[^a-zA-Z0-9]/g, '')}`,
          channelId: 'gw_ch_india_heritage',
          channelAccountId: 'SL-CH-HERITAGE',
          channelName: 'Bharat Heritage Archive',
          channelAvatar: img,
          postType: 'photo',
          caption: `${page.title}${page.extract ? ` — ${String(page.extract).slice(0, 180)}` : ''}`,
          mediaUrl: img,
          previewUrl: img,
          gatewaySource: 'Photo Gateway · Search',
          baseViews: 640,
          baseLikes: 54,
          baseShares: 9,
          createdAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
        });
      }
    }
  } catch {
    // ignore wiki search failure
  }

  // Also search real audio songs via Music Gateway
  try {
    const audioRes = await searchCatalogTracks(cleanQ, undefined, 1);
    for (const track of (audioRes.tracks || []).slice(0, 5)) {
      if (!track.mediaUrl || !track.mediaUrl.startsWith('https://') || seenUrls.has(track.mediaUrl)) {
        continue;
      }
      seenUrls.add(track.mediaUrl);
      const cover = track.artworkUrl || '/src/assets/images/connect_logo_full_1795642422501.jpg';
      dynamicItems.push({
        id: `gw_aud_${track.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28)}`,
        channelId: `gw_ch_music_${(track.language || 'hindi').toLowerCase().replace(/\s+/g, '_')}`,
        channelAccountId: `SL-CH-${(track.language || 'MUSIC').toUpperCase().slice(0, 8)}`,
        channelName: `${track.language || 'Music'} Gateway`,
        channelAvatar: cover,
        postType: 'audio',
        caption: `${track.title} — ${track.artist}`,
        audioTitle: track.title,
        mediaUrl: track.mediaUrl,
        previewUrl: cover,
        durationSec: track.durationSec || 180,
        gatewaySource: 'Audio Gateway · Music',
        baseViews: 490,
        baseLikes: 41,
        baseShares: 7,
        createdAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
      });
    }
  } catch {
    // ignore audio search failure
  }

  if (cachedSearchResults.size > 40) cachedSearchResults.clear();
  cachedSearchResults.set(cacheKey, { items: dynamicItems, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
  return dynamicItems;
}

export async function getGatewayStories24h(): Promise<SocialStory24h[]> {
  const items = await refreshWikimediaVideoAndPhotoSeeds();
  const now = Date.now();
  const expiresAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();

  // Pick crisp visual stories (photos & short reels)
  const picks = items.filter((it) => it.postType === 'photo' || it.postType === 'reel').slice(0, 5);
  return picks.map((item, idx) => ({
    id: `gw_st_${item.id}`,
    authorUserId: item.channelId,
    authorAccountId: item.channelAccountId,
    authorName: item.channelName,
    authorAvatar: item.channelAvatar,
    mediaType: item.postType === 'reel' ? 'video' : 'image',
    mediaUrl: item.postType === 'reel' ? item.mediaUrl : item.previewUrl,
    caption: item.caption.slice(0, 140),
    views: 320 + idx * 90,
    likes: [],
    createdAt: new Date(now - (idx + 1) * 45 * 60_000).toISOString(),
    expiresAt,
  }));
}

export function buildGatewayPostDefaults(
  seed: GatewayPostSeed,
  override?: {
    likes?: string[];
    savedBy?: string[];
    hiddenBy?: string[];
    reportedBy?: string[];
    comments?: SocialPost['comments'];
    views?: number;
    shares?: number;
  },
  viewerUserId?: string,
  channelFollowers: string[] = []
): SocialPost | null {
  if (viewerUserId && override?.hiddenBy?.includes(viewerUserId)) {
    return null;
  }
  if ((override?.reportedBy?.length ?? 0) >= 3) {
    return null;
  }
  const extraLikes = override?.likes ?? [];
  const totalViews = seed.baseViews + (override?.views ?? 0);
  const totalShares = seed.baseShares + (override?.shares ?? 0);
  const comments = override?.comments ?? [];
  const savedBy = override?.savedBy ?? [];
  const viralScore =
    totalViews * 1 + (seed.baseLikes + extraLikes.length) * 4 + comments.length * 6 + totalShares * 8;

  // Represent user likes transparently: store real user IDs in likes, and keep gateway engagement authentic
  return {
    id: seed.id,
    authorUserId: seed.channelId,
    authorAccountId: seed.channelAccountId,
    authorName: seed.channelName,
    authorAvatar: seed.channelAvatar,
    postType: seed.postType,
    caption: seed.caption,
    mediaUrl: seed.mediaUrl,
    mediaUrls: seed.mediaUrls,
    previewUrl: seed.previewUrl,
    audioTitle: seed.audioTitle,
    durationSec: seed.durationSec,
    likes: extraLikes,
    savedBy,
    isSaved: viewerUserId ? savedBy.includes(viewerUserId) : false,
    savedCount: savedBy.length,
    dpVerified: true,
    contentChecked: true,
    isGatewayMedia: true,
    gatewaySource: seed.gatewaySource,
    views: totalViews,
    shares: totalShares,
    viralScore,
    isViral: viralScore >= 25,
    comments,
    followerCount: channelFollowers.length,
    isFollowingAuthor: viewerUserId ? channelFollowers.includes(viewerUserId) : false,
    isFollowedByAuthor: false,
    createdAt: seed.createdAt,
  };
}
