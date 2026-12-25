export type AppTab = 'movies' | 'music' | 'history';

export type ChatFilter = 'all' | 'unread' | 'favourites' | 'groups';

export interface User {
  id: string;
  phone: string;
  dialCode: string;
  localNumber: string;
  email?: string;
  accountId?: string;
  authProvider?: 'phone' | 'gmail' | 'google';
  displayName: string;
  avatarUrl: string;
  createdAt: string;
  hasVaultPin: boolean;
  isOwner?: boolean;
}

export interface LocationPayload {
  lat: number;
  lng: number;
  address: string;
  area?: string;
  city?: string;
  state?: string;
  pinCode: string;
  isLive?: boolean;
  liveExpiresAt?: string;
  updatedAt?: string;
}

export interface ContactCardPayload {
  name: string;
  phone: string;
  avatarUrl?: string;
  isRegistered: boolean;
}

export interface PollOptionPayload {
  id: string;
  text: string;
  votes: string[]; // voter phone numbers
}

export interface PollPayload {
  question: string;
  options: PollOptionPayload[];
  allowMultiple?: boolean;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderPhone: string;
  senderName: string;
  text: string;
  mediaType: 'text' | 'image' | 'audio' | 'video' | 'location' | 'contact' | 'call_recording' | 'poll';
  mediaUrl?: string;
  mediaName?: string;
  location?: LocationPayload;
  contactCard?: ContactCardPayload;
  poll?: PollPayload;
  transcript?: string;
  aiAnalysis?: string;
  createdAt: string;
  status: 'sent' | 'delivered' | 'read';
}

export interface ChatThread {
  id: string;
  ownerUserId: string;
  title: string;
  peerPhone: string;
  memberPhones: string[];
  memberCount?: number;
  avatarUrl: string;
  isGroup: boolean;
  isFavourite: boolean;
  unreadCount: number;
  lastMessageText: string;
  lastMessageAt: string;
  lastMessageStatus: 'sent' | 'delivered' | 'read';
  messages: ChatMessage[];
}

export interface GroupMemberEntry {
  phone: string;
  displayName: string;
  avatarUrl?: string;
  isRegistered: boolean;
  isCreator?: boolean;
}

export interface RegisteredContact {
  phone: string;
  displayName: string;
  avatarUrl: string;
  isRegistered: boolean;
}

export interface StatusMusicAttachment {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  audioUrl: string;
  language?: string;
  durationSec?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  sourceProvider?: string;
}

export interface StatusUpdate {
  id: string;
  authorUserId: string;
  authorName: string;
  authorPhone: string;
  authorAvatar: string;
  mediaType: 'text' | 'image' | 'video';
  caption: string;
  mediaUrl?: string;
  bgColor?: string;
  music?: StatusMusicAttachment;
  views: number;
  likes?: string[];
  createdAt: string;
  expiresAt: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export type MusicLanguage =
  | 'Heart'
  | 'Hindi'
  | 'Bhojpuri'
  | 'Punjabi'
  | 'Tamil'
  | 'Telugu'
  | 'Qawwali'
  | 'Naat Sharif'
  | 'Bhajan'
  | 'Sufi'
  | 'Haryanvi'
  | 'Bengali'
  | 'English'
  | 'Devotional'
  | 'Instrumental';

export interface MusicBoxSummary {
  id: MusicLanguage;
  title: string;
  subtitle: string;
  accent: string;
  trackCount?: number;
  totalAvailable?: number;
  previewArtworks?: string[];
  latestTrackTitle?: string;
}

export interface MusicTrack {
  id: string;
  ownerUserId: string;
  title: string;
  artist: string;
  album?: string;
  language?: MusicLanguage;
  durationSec: number;
  sourceType: 'upload' | 'recording' | 'catalog' | 'synth';
  sourceProvider?: 'itunes' | 'audius' | 'jiosaavn' | 'archive' | 'youtube' | 'upload' | 'recording';
  mediaUrl?: string;
  artworkUrl?: string;
  externalUrl?: string;
  year?: string;
  releaseDate?: string;
  isFavorite?: boolean;
  isSavedSearch?: boolean;
  synthPreset?: 'lofi' | 'midnight' | 'ambient' | 'bollywood';
  createdAt: string;
}

export interface VaultItem {
  id: string;
  ownerUserId: string;
  category: 'note' | 'photo' | 'contact';
  title: string;
  content: string;
  phone?: string;
  mediaUrl?: string;
  createdAt: string;
}

export type MovieCategory =
  | 'Bollywood'
  | 'South Cinema'
  | 'Hollywood'
  | 'Comedy & Family'
  | 'Web Series'
  | 'My Videos';

export interface MovieItem {
  id: string;
  ownerUserId: string;
  title: string;
  subtitle: string;
  category?: MovieCategory;
  year?: string;
  language?: string;
  rating?: string;
  cast?: string;
  sourceType: 'upload' | 'watchlist' | 'catalog';
  mediaUrl?: string;
  posterUrl?: string;
  trailerVideoId?: string;
  infoMarkdown?: string;
  sources?: GroundingSource[];
  createdAt: string;
}

export interface CallRecord {
  id: string;
  ownerUserId: string;
  peerName: string;
  peerPhone: string;
  callType: 'voice' | 'video' | 'group_voice' | 'group_video' | 'ai_live';
  direction: 'outgoing' | 'incoming' | 'missed';
  durationSec: number;
  participantCount?: number;
  recordingUrl?: string;
  createdAt: string;
}

export interface ExtractedNumber {
  phone: string;
  label?: string;
  isRegistered?: boolean;
  registeredName?: string;
}

export interface UserSettings {
  // Security & Anti-Hacking
  appLockEnabled: boolean;
  antiHackingShield: boolean;
  loginAlerts: boolean;
  // Privacy
  readReceipts: boolean;
  showOnlineStatus: boolean;
  statusPrivacy: 'contacts' | 'everyone';
  liveLocationGuard: boolean;
  // Chats & Appearance
  themeAccent: 'emerald' | 'cyan' | 'amber';
  fontSize: 'small' | 'medium' | 'large';
  enterToSend: boolean;
  chatWallpaper: 'midnight' | 'aurora' | 'slate';
  // Media & Storage
  autoDownloadPhotos: boolean;
  autoDownloadVideosOnWifi: boolean;
  highQualityCalls: boolean;
  // Notifications
  messageSound: boolean;
  statusAlerts: boolean;
  callRingtone: boolean;
  // AI Assistant & Voice Name
  aiAssistantName: 'Connect AI' | 'Connect Assistant';
  aiVoiceName: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  aiLanguage: 'Hinglish' | 'Hindi' | 'English';
  // App UI Language (Hindi + English)
  appLanguage?: 'en' | 'hi';
  // Lock & Permission Protection Rule
  featureLockProtected: boolean;
  // Per-Section Isolated Settings
  musicPrefs?: {
    defaultAudioQuality: 'high' | 'standard';
    autoPlayNext: boolean;
    showLockGuard: boolean;
  };
  livePrefs?: {
    hindiVoiceDefault: boolean;
    lowDataDefault: boolean;
    keepScreenAwake: boolean;
    defaultSport: MatchCategory;
  };
  moviePrefs?: {
    defaultQuality: 'auto' | '1080p' | '720p' | '480p';
    autoPlayNext: boolean;
    autoRotateLandscape: boolean;
    loopPlayback: boolean;
  };
  creatorsPrefs?: {
    autoPlayReels: boolean;
    viralFeedFirst: boolean;
    storyPrivacy24h: 'everyone' | 'followers';
    monetizationEnabled: boolean;
  };
  chatPrefs?: {
    readReceipts: boolean;
    enterToSend: boolean;
    fontSize: 'small' | 'medium' | 'large';
    chatWallpaper: 'midnight' | 'aurora' | 'slate';
    messageSound: boolean;
    callRingtone: boolean;
    highQualityCalls: boolean;
  };
  statusPrefs?: {
    statusPrivacy: 'contacts' | 'everyone';
    statusAlerts: boolean;
    autoPlayAudioClip: boolean;
  };
}

export type AppLanguage = 'en' | 'hi';

export type MatchCategory =
  | 'All'
  | 'Cricket'
  | 'Horse Race'
  | 'Dog Race'
  | 'Car Racing'
  | 'Hockey'
  | 'Football'
  | 'Kabaddi';

export type SportType = Exclude<MatchCategory, 'All'>;

export interface DailyMatchItem {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  teamALogo?: string;
  teamBLogo?: string;
  sportType: SportType;
  seriesName?: string;
  scoreSummary: string;
  category: SportType;
  gender: 'Men' | 'Women' | 'Open';
  format: string;
  status: 'LIVE' | 'UPCOMING' | 'FINISHED';
  scheduledTimeIst: string;
  finalStartTimeIst: string;
  eventDateIso?: string;
  venue: string;
  hindiHeadline: string;
  hindiSummary?: string;
  streamLabel?: string;
  streamUrl: string;
  backupStreamUrls: string[];
  thumbnailUrl?: string;
  sourceUrl?: string;
}

export type MovieGatewayTab =
  | 'All'
  | 'Full Movies'
  | 'Comedy'
  | 'Action'
  | 'South Dubbed'
  | '90s Classic'
  | 'Bhojpuri'
  | 'Tamil'
  | 'Punjabi'
  | 'Horror'
  | 'Romance'
  | 'Hollywood'
  | 'Videos'
  | 'Saved'
  | 'Subscribed';

export interface YouTubeMovieItem {
  id: string;
  videoId: string;
  title: string;
  channelName: string;
  channelId?: string;
  channelAvatar: string;
  channelVerified: boolean;
  subscriberCountText: string;
  subscriberCountNum: number;
  thumbnailUrl: string;
  durationText: string;
  durationSec: number;
  viewsText: string;
  viewsNum: number;
  likesNum: number;
  likesText: string;
  commentsNum: number;
  commentsText: string;
  year: string;
  language: string;
  category: Exclude<MovieGatewayTab, 'All' | 'Saved' | 'Subscribed'>;
  isFullMovie: boolean;
  publishedText: string;
  description?: string;
  resolutionBadge?: '4K' | '1080p' | '720p' | 'SD';
  availableQualities?: string[];
}

export interface MovieCommentItem {
  id: string;
  videoId: string;
  userId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  likes: number;
  createdAt: string;
}

export interface WatchHistoryEntry {
  id: string;
  kind: 'movie' | 'video' | 'music';
  title: string;
  subtitle: string;
  thumbnailUrl: string;
  durationSec: number;
  positionSec: number;
  watchedAt: string;
  movie?: YouTubeMovieItem;
  track?: MusicTrack;
}

export interface SyncedYouTubeSource {
  id: string;
  sourceType: 'channel' | 'playlist';
  feedId: string; // UC... or PL...
  title: string;
  url: string;
  lastSyncedAt: string;
  uploadCount: number;
}

export interface UserMovieState {
  likedIds: string[];
  dislikedIds: string[];
  savedIds: string[];
  savedMovies: YouTubeMovieItem[];
  subscribedChannels: string[];
  historyIds: string[];
  historyEntries?: WatchHistoryEntry[];
  syncedSources?: SyncedYouTubeSource[];
}

export type SocialPostType = 'reel' | 'video' | 'audio' | 'photo';

export interface SocialComment {
  id: string;
  postId: string;
  authorUserId: string;
  authorAccountId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

export interface SocialPost {
  id: string;
  authorUserId: string;
  authorAccountId: string;
  authorName: string;
  authorAvatar: string;
  postType: SocialPostType;
  caption: string;
  mediaUrl: string;
  mediaUrls?: string[];
  previewUrl: string;
  audioTitle?: string;
  durationSec?: number;
  likes: string[];
  savedBy?: string[];
  hiddenBy?: string[];
  reportedBy?: string[];
  isSaved?: boolean;
  savedCount?: number;
  dpVerified?: boolean;
  contentChecked?: boolean;
  isGatewayMedia?: boolean;
  gatewaySource?: string;
  views: number;
  shares: number;
  viralScore: number;
  isViral: boolean;
  comments: SocialComment[];
  followerCount?: number;
  isFollowingAuthor?: boolean;
  isFollowedByAuthor?: boolean;
  createdAt: string;
}

export interface SocialProfileCheckReport {
  userId: string;
  accountId: string;
  displayName: string;
  email: string;
  originalIdVerified: boolean;
  duplicateIdFound: boolean;
  dpVerified: boolean;
  dpStatusMessage: string;
  avatarUrl: string;
  publishedCount: number;
  checkedAt: string;
}

export interface SocialUserProfile {
  userId: string;
  accountId: string;
  displayName: string;
  email?: string;
  avatarUrl: string;
  dpVerified: boolean;
  isOwnProfile: boolean;
  isGatewayChannel: boolean;
  postsCount: number;
  followersCount: number;
  followingCount: number;
  totalLikesReceived: number;
  totalViewsReceived: number;
  isFollowing: boolean;
  isFollowedBy: boolean;
  posts: SocialPost[];
}

export interface SocialStory24h {
  id: string;
  authorUserId: string;
  authorAccountId: string;
  authorName: string;
  authorAvatar: string;
  mediaType: 'image' | 'video' | 'text';
  mediaUrl?: string;
  caption: string;
  bgColor?: string;
  views: number;
  likes: string[];
  createdAt: string;
  expiresAt: string;
}

export interface SocialBankAccountSummary {
  linked: boolean;
  accountHolderName: string;
  bankName: string;
  maskedAccountNumber: string;
  ifscCode: string;
  upiOrBranch?: string;
  updatedAt: string;
}

export interface SocialPayoutRecord {
  id: string;
  amountInr: number;
  maskedAccountNumber: string;
  status: 'requested' | 'processing' | 'paid';
  createdAt: string;
}

export interface SocialMonetizationSummary {
  account: SocialBankAccountSummary | null;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  viralPostsCount: number;
  followerCount: number;
  grossEarnedInr: number;
  withdrawnInr: number;
  availableBalanceInr: number;
  payouts: SocialPayoutRecord[];
}



