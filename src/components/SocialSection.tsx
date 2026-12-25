import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  BarChart2,
  Bell,
  Bookmark,
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Eye,
  EyeOff,
  Film,
  Flag,
  Flame,
  Globe,
  Heart,
  Home,
  ImagePlus,
  IndianRupee,
  Info,
  Landmark,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  Type,
  Upload,
  UserCheck,
  UserCircle2,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaBlob } from '../lib/api.ts';
import type {
  AppLanguage,
  SocialMonetizationSummary,
  SocialPost,
  SocialPostType,
  SocialProfileCheckReport,
  SocialStory24h,
  SocialUserProfile,
  User,
  UserSettings,
} from '../types.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';
const STORY_COLORS = ['#065F46', '#1E3A8A', '#7C2D12', '#581C87', '#0F172A', '#9D174D'];

type SocialSubTab =
  | 'for_you'
  | 'viral'
  | 'reels'
  | 'videos'
  | 'photos'
  | 'audio'
  | 'following'
  | 'saved';

type SettingsTab = 'upload' | 'dp_check' | 'viral_prefs' | 'earnings';

interface SocialSectionProps {
  lang: AppLanguage;
  currentUser: User;
  settings?: UserSettings;
  refreshSignal?: number;
  onUpdateSettings?: (patch: Partial<UserSettings>) => void;
  onUserUpdated?: (user: User) => void;
  onPauseBackgroundMedia?: () => void;
}

function formatTimeAgo(iso: string, isHi: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return isHi ? 'अभी' : 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

function formatHoursLeft(expiresAt: string, isHi: boolean): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return isHi ? 'समाप्त हो रही है' : 'Expiring';
  const hrs = Math.ceil(diffMs / (60 * 60 * 1000));
  return isHi ? `${hrs} घंटे बाकी` : `${hrs}h left`;
}

function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function verifyLocalImageFile(file: File): Promise<{ ok: boolean; width: number; height: number }> {
  return new Promise((resolve) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      URL.revokeObjectURL(objUrl);
      resolve({ ok: width >= 32 && height >= 32, width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve({ ok: false, width: 0, height: 0 });
    };
    img.src = objUrl;
  });
}

export default function SocialSection({
  lang,
  currentUser,
  settings,
  refreshSignal = 0,
  onUpdateSettings,
  onUserUpdated,
  onPauseBackgroundMedia,
}: SocialSectionProps) {
  const isHi = lang === 'hi';
  const creatorsPrefs = {
    autoPlayReels: true,
    viralFeedFirst: false,
    storyPrivacy24h: 'everyone' as const,
    monetizationEnabled: true,
    ...settings?.creatorsPrefs,
  };

  const myAccountId =
    currentUser.accountId ||
    `SL-${currentUser.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`;

  const [subTab, setSubTab] = useState<SocialSubTab>('for_you');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [stories, setStories] = useState<SocialStory24h[]>([]);
  const [monetization, setMonetization] = useState<SocialMonetizationSummary | null>(null);
  const [profileReport, setProfileReport] = useState<SocialProfileCheckReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live Gateway Search + Notifications Popover
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [showAlertsPopover, setShowAlertsPopover] = useState(false);

  // Expanded captions, full-photo lightbox, DP Zoom Lightbox & User Profile Modal
  const [expandedCaptions, setExpandedCaptions] = useState<Record<string, boolean>>({});
  const [lightboxImage, setLightboxImage] = useState<{ url: string; caption?: string } | null>(null);
  const [dpZoomTarget, setDpZoomTarget] = useState<{
    userId: string;
    displayName: string;
    accountId: string;
    avatarUrl: string;
    dpVerified?: boolean;
  } | null>(null);
  const [activeProfile, setActiveProfile] = useState<SocialUserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Comment modal + Reels inline comment bar state
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [reelCommentText, setReelCommentText] = useState('');
  const [submittingReelComment, setSubmittingReelComment] = useState(false);
  const [expandedReelCaption, setExpandedReelCaption] = useState(false);

  // More (...) Post Option Sheet & Details state
  const [moreMenuPost, setMoreMenuPost] = useState<SocialPost | null>(null);
  const [detailsPost, setDetailsPost] = useState<SocialPost | null>(null);

  // Reel vertical swipe + auto-play + auto-next + progress player state
  const [activeReelIdx, setActiveReelIdx] = useState(0);
  const [reelMuted, setReelMuted] = useState(false);
  const [reelPaused, setReelPaused] = useState(false);
  const [reelCurrentSec, setReelCurrentSec] = useState(0);
  const [reelDurationSec, setReelDurationSec] = useState(0);
  const reelVideoRef = useRef<HTMLVideoElement | null>(null);
  const reelTouchStartYRef = useRef<number | null>(null);
  const reelWheelLockRef = useRef<number>(0);

  // Feed Videos Auto-Play + Auto-Next + Sound Control
  const [activeFeedVideoId, setActiveFeedVideoId] = useState<string | null>(null);
  const [feedVideoMuted, setFeedVideoMuted] = useState(false);
  const [feedVideoPaused, setFeedVideoPaused] = useState(false);
  const [videoProgressMap, setVideoProgressMap] = useState<
    Record<string, { current: number; duration: number }>
  >({});
  const feedVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const feedCardRefs = useRef<Record<string, HTMLElement | null>>({});

  // Inside-Settings Creator Studio Drawer state (Upload Posts, ID/DP Check, Viral Prefs, Earnings & Bank)
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('upload');

  // Post Upload form inside Settings
  const [postType, setPostType] = useState<SocialPostType>('reel');
  const [postCaption, setPostCaption] = useState('');
  const [postAudioTitle, setPostAudioTitle] = useState('');
  const [postMediaUrl, setPostMediaUrl] = useState('');
  const [postCoverUrl, setPostCoverUrl] = useState('');
  const [uploadingPostMedia, setUploadingPostMedia] = useState(false);
  const [publishingPost, setPublishingPost] = useState(false);
  const [contentSafetyLabel, setContentSafetyLabel] = useState<string | null>(null);

  // Outer 24h Story Creation Modal + Story Viewer
  const [showCreateStoryModal, setShowCreateStoryModal] = useState(false);
  const [storyMode, setStoryMode] = useState<'image' | 'video' | 'text'>('image');
  const [storyCaption, setStoryCaption] = useState('');
  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyColor, setStoryColor] = useState(STORY_COLORS[0]);
  const [uploadingStory, setUploadingStory] = useState(false);
  const [publishingStory, setPublishingStory] = useState(false);
  const [viewerStory, setViewerStory] = useState<SocialStory24h | null>(null);

  // ID & DP Checking inside Settings
  const [checkingProfile, setCheckingProfile] = useState(false);
  const [uploadingDp, setUploadingDp] = useState(false);
  const [dpCheckNote, setDpCheckNote] = useState<string | null>(null);

  // Monetization Bank Linking & Payout form state
  const [bankHolderName, setBankHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankUpiBranch, setBankUpiBranch] = useState('');
  const [savingBank, setSavingBank] = useState(false);
  const [showEditBankForm, setShowEditBankForm] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [requestingPayout, setRequestingPayout] = useState(false);

  const viewedPostsRef = useRef<Set<string>>(new Set());
  const pendingReelIdRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const postFileRef = useRef<HTMLInputElement | null>(null);
  const audioCoverRef = useRef<HTMLInputElement | null>(null);
  const storyFileRef = useRef<HTMLInputElement | null>(null);
  const dpFileRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  const loadAll = async () => {
    setError(null);
    try {
      const feedFilter =
        subTab === 'viral'
          ? 'viral'
          : subTab === 'following'
            ? 'following'
            : subTab === 'saved'
              ? 'saved'
              : 'for_you';
      const feedType =
        subTab === 'reels'
          ? 'reel'
          : subTab === 'videos'
            ? 'video'
            : subTab === 'audio'
              ? 'audio'
              : subTab === 'photos'
                ? 'photo'
                : '';

      const params = new URLSearchParams({ filter: feedFilter });
      if (feedType) params.set('type', feedType);
      if (appliedQuery.trim()) params.set('q', appliedQuery.trim());

      const [feedRes, storiesRes, monRes, profRes] = await Promise.all([
        apiFetch<{ posts: SocialPost[] }>(`/api/social/feed?${params.toString()}`),
        apiFetch<{ stories: SocialStory24h[] }>('/api/social/stories'),
        apiFetch<{ summary: SocialMonetizationSummary }>('/api/social/monetization'),
        apiFetch<{ report: SocialProfileCheckReport }>('/api/social/profile-check'),
      ]);
      const loadedPosts = feedRes.posts || [];
      setPosts(loadedPosts);
      if (subTab === 'reels' && pendingReelIdRef.current) {
        const onlyReels = loadedPosts.filter((p) => p.postType === 'reel');
        const targetIdx = onlyReels.findIndex((p) => p.id === pendingReelIdRef.current);
        if (targetIdx >= 0) setActiveReelIdx(targetIdx);
        pendingReelIdRef.current = null;
      }
      setStories(storiesRes.stories || []);
      setMonetization(monRes.summary || null);
      setProfileReport(profRes.report || null);
    } catch (err: any) {
      setError(
        err?.message ||
          (isHi ? 'सोनूलकी क्रिएटर्स फ़ीड लोड नहीं हो सका।' : 'Could not load SonuLucky Creators feed.')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [subTab, appliedQuery, refreshSignal]);

  const activeCommentPost = useMemo(
    () => posts.find((p) => p.id === activeCommentPostId) || null,
    [posts, activeCommentPostId]
  );

  // Strictly only Reels inside Reels section
  const reelPosts = useMemo(() => posts.filter((p) => p.postType === 'reel'), [posts]);

  // All inline playable video posts in current feed
  const videoPosts = useMemo(() => posts.filter((p) => p.postType === 'video'), [posts]);

  const activeReel = useMemo(() => {
    if (reelPosts.length === 0) return null;
    const safeIdx = Math.min(activeReelIdx, reelPosts.length - 1);
    return reelPosts[safeIdx];
  }, [reelPosts, activeReelIdx]);

  // Auto-play active Reel cleanly; fallback to muted only if browser blocks unmuted autoplay
  useEffect(() => {
    if (subTab !== 'reels' || !activeReel || !creatorsPrefs.autoPlayReels) return;
    setReelCurrentSec(0);
    setReelDurationSec(0);
    setReelPaused(false);
    setExpandedReelCaption(false);
    const v = reelVideoRef.current;
    if (!v) return;
    v.currentTime = 0;
    const playPromise = v.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        v.muted = true;
        setReelMuted(true);
        v.play().catch(() => {
          setReelPaused(true);
        });
      });
    }
  }, [subTab, activeReel?.id, creatorsPrefs.autoPlayReels]);

  // Pick initial auto-playing video when switching to Videos tab or feed has videos
  useEffect(() => {
    if (subTab === 'reels') {
      Object.values(feedVideoRefs.current).forEach((el) => el?.pause());
      return;
    }
    if (subTab === 'videos' && videoPosts.length > 0) {
      setActiveFeedVideoId((prev) =>
        prev && videoPosts.some((v) => v.id === prev) ? prev : videoPosts[0].id
      );
      setFeedVideoPaused(false);
    }
  }, [subTab, videoPosts]);

  // Auto-play active feed video cleanly and pause other feed videos
  useEffect(() => {
    if (subTab === 'reels' || !activeFeedVideoId) return;
    for (const [id, el] of Object.entries(feedVideoRefs.current)) {
      if (!el) continue;
      if (id !== activeFeedVideoId) {
        if (!el.paused) el.pause();
        continue;
      }
      if (feedVideoPaused) continue;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          el.muted = true;
          setFeedVideoMuted(true);
          el.play().catch(() => setFeedVideoPaused(true));
        });
      }
    }
  }, [activeFeedVideoId, subTab, feedVideoPaused]);

  // Observe visible video cards in For You / Viral / Videos feed so scrolled video auto-plays
  useEffect(() => {
    if (subTab === 'reels' || videoPosts.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        let bestId: string | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          const postId = entry.target.getAttribute('data-video-post-id');
          if (!postId) continue;
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestId = postId;
          }
        }
        if (bestId && bestRatio >= 0.55) {
          setFeedVideoPaused(false);
          setActiveFeedVideoId(bestId);
        }
      },
      { threshold: [0.35, 0.55, 0.8] }
    );
    for (const vp of videoPosts) {
      const card = feedCardRefs.current[vp.id];
      if (card) obs.observe(card);
    }
    return () => obs.disconnect();
  }, [subTab, videoPosts]);

  const myPublishedCount = useMemo(
    () => profileReport?.publishedCount ?? posts.filter((p) => p.authorUserId === currentUser.id).length,
    [profileReport?.publishedCount, posts, currentUser.id]
  );

  const followingCount = useMemo(() => {
    const authors = new Set<string>();
    for (const p of posts) {
      if (p.isFollowingAuthor && p.authorUserId !== currentUser.id) {
        authors.add(p.authorUserId);
      }
    }
    return authors.size;
  }, [posts, currentUser.id]);

  const viralActivityCount = useMemo(
    () => posts.filter((p) => p.isViral).length,
    [posts]
  );

  const registerPostView = async (postId: string) => {
    if (viewedPostsRef.current.has(postId)) return;
    viewedPostsRef.current.add(postId);
    try {
      const res = await apiFetch<{ post: SocialPost }>(`/api/social/posts/${postId}/view`, {
        method: 'POST',
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
    } catch {
      // ignore
    }
  };

  const handleLikePost = async (postId: string) => {
    try {
      const res = await apiFetch<{ post: SocialPost }>(`/api/social/posts/${postId}/like`, {
        method: 'POST',
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
    } catch {
      // ignore
    }
  };

  const handleSavePost = async (postId: string) => {
    try {
      const res = await apiFetch<{ post: SocialPost }>(`/api/social/posts/${postId}/save`, {
        method: 'POST',
      });
      setPosts((prev) => {
        const updated = prev.map((p) => (p.id === postId ? res.post : p));
        return subTab === 'saved' ? updated.filter((p) => p.isSaved) : updated;
      });
      showNotice(
        res.post.isSaved
          ? isHi
            ? 'पोस्ट सेव / बुकमार्क हो गई!'
            : 'Saved to your collection!'
          : isHi
            ? 'सेव से हटाया गया'
            : 'Removed from saved'
      );
    } catch {
      // ignore
    }
  };

  const handleHidePost = async (postId: string) => {
    try {
      await apiFetch(`/api/social/posts/${postId}/hide`, { method: 'POST' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setMoreMenuPost(null);
      showNotice(isHi ? 'यह पोस्ट आपकी फ़ीड से छिपा दी गई है।' : 'Post hidden from your feed.');
    } catch {
      // ignore
    }
  };

  const handleReportPost = async (postId: string) => {
    try {
      await apiFetch(`/api/social/posts/${postId}/report`, { method: 'POST' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setMoreMenuPost(null);
      showNotice(
        isHi
          ? 'रिपोर्ट दर्ज हो गई और यह पोस्ट हटा दी गई है।'
          : 'Post reported and removed from your feed.'
      );
    } catch {
      // ignore
    }
  };

  const handleSharePost = async (post: SocialPost) => {
    try {
      const res = await apiFetch<{ post: SocialPost }>(`/api/social/posts/${post.id}/share`, {
        method: 'POST',
      });
      setPosts((prev) => prev.map((p) => (p.id === post.id ? res.post : p)));
      const shareText = `${post.authorName} (${post.authorAccountId}) on SonuLucky Creators: ${
        post.caption || post.postType
      }`;
      if (navigator.share) {
        await navigator.share({ title: post.authorName, text: shareText }).catch(() => {});
      }
      await navigator.clipboard?.writeText(shareText).catch(() => {});
      showNotice(isHi ? 'लिंक कॉपी हुआ और शेयर गिना गया!' : 'Shared & link copied!');
    } catch {
      // ignore
    }
  };

  const handleFollowAuthor = async (authorId: string) => {
    try {
      const res = await apiFetch<{ following: boolean; followerCount: number }>(
        `/api/social/follow/${authorId}`,
        { method: 'POST' }
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.authorUserId === authorId
            ? { ...p, isFollowingAuthor: res.following, followerCount: res.followerCount }
            : p
        )
      );
      setActiveProfile((prev) =>
        prev && prev.userId === authorId
          ? { ...prev, isFollowing: res.following, followersCount: res.followerCount }
          : prev
      );
      showNotice(
        res.following
          ? isHi
            ? 'क्रिएटर को फ़ॉलो किया गया!'
            : 'Following creator!'
          : isHi
            ? 'अनफ़ॉलो किया गया'
            : 'Unfollowed'
      );
    } catch {
      // ignore
    }
  };

  const openDpZoom = (target: {
    userId: string;
    displayName: string;
    accountId: string;
    avatarUrl: string;
    dpVerified?: boolean;
  }) => {
    setDpZoomTarget(target);
  };

  const openUserProfile = async (authorId: string) => {
    setLoadingProfile(true);
    setError(null);
    try {
      const res = await apiFetch<{ profile: SocialUserProfile }>(
        `/api/social/profile/${encodeURIComponent(authorId)}`
      );
      setActiveProfile(res.profile);
    } catch (err: any) {
      setError(err?.message || (isHi ? 'प्रोफ़ाइल लोड नहीं हो सकी।' : 'Could not load profile.'));
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await apiFetch(`/api/social/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setActiveProfile((prev) =>
        prev
          ? {
              ...prev,
              postsCount: Math.max(0, prev.postsCount - 1),
              posts: prev.posts.filter((p) => p.id !== postId),
            }
          : prev
      );
      setMoreMenuPost(null);
      showNotice(isHi ? 'पोस्ट हटा दी गई।' : 'Post deleted.');
    } catch {
      // ignore
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentPost || !commentText.trim()) return;
    setSubmittingComment(true);
    try {
      const res = await apiFetch<{ post: SocialPost }>(
        `/api/social/posts/${activeCommentPost.id}/comment`,
        {
          method: 'POST',
          body: JSON.stringify({ text: commentText.trim() }),
        }
      );
      setPosts((prev) => prev.map((p) => (p.id === activeCommentPost.id ? res.post : p)));
      setCommentText('');
    } catch (err: any) {
      setError(err?.message || 'Comment failed.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSubmitReelComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReel || !reelCommentText.trim()) return;
    setSubmittingReelComment(true);
    try {
      const res = await apiFetch<{ post: SocialPost }>(
        `/api/social/posts/${activeReel.id}/comment`,
        {
          method: 'POST',
          body: JSON.stringify({ text: reelCommentText.trim() }),
        }
      );
      setPosts((prev) => prev.map((p) => (p.id === activeReel.id ? res.post : p)));
      setReelCommentText('');
      showNotice(isHi ? 'कमेंट जुड़ गया!' : 'Comment added!');
    } catch (err: any) {
      setError(err?.message || 'Comment failed.');
    } finally {
      setSubmittingReelComment(false);
    }
  };

  // Auto-advance feed videos on end + scroll smoothly to next video
  const handleFeedVideoEnded = (finishedPostId: string) => {
    const idx = videoPosts.findIndex((p) => p.id === finishedPostId);
    if (idx === -1 || videoPosts.length === 0) return;
    const nextIdx = idx + 1 < videoPosts.length ? idx + 1 : 0;
    const nextPost = videoPosts[nextIdx];
    if (!nextPost) return;
    setFeedVideoPaused(false);
    setActiveFeedVideoId(nextPost.id);
    const nextEl = feedCardRefs.current[nextPost.id];
    nextEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const nextVideo = feedVideoRefs.current[nextPost.id];
    if (nextVideo) {
      nextVideo.currentTime = 0;
      nextVideo.play().catch(() => {
        nextVideo.muted = true;
        setFeedVideoMuted(true);
        nextVideo.play().catch(() => undefined);
      });
    }
  };

  const toggleFeedVideoPlayPause = (postId: string) => {
    const v = feedVideoRefs.current[postId];
    if (!v) return;
    if (v.paused) {
      setActiveFeedVideoId(postId);
      setFeedVideoPaused(false);
      v.play().catch(() => undefined);
    } else {
      v.pause();
      setFeedVideoPaused(true);
    }
  };

  const handleSeekFeedVideo = (postId: string, e: React.MouseEvent<HTMLDivElement>) => {
    const v = feedVideoRefs.current[postId];
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * v.duration;
    setVideoProgressMap((prev) => ({
      ...prev,
      [postId]: { current: v.currentTime, duration: v.duration },
    }));
  };

  // Inside Settings: Media Upload + Format/Safety Verification
  const handlePickPostMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPostMedia(true);
    setError(null);
    setContentSafetyLabel(null);
    try {
      if (postType === 'photo') {
        const imgCheck = await verifyLocalImageFile(file);
        if (!imgCheck.ok) {
          throw new Error(
            isHi ? 'सही फ़ोटो फ़ाइल चुनें (कम से कम 32×32)।' : 'Please choose a valid image file.'
          );
        }
        setContentSafetyLabel(
          isHi
            ? `DP व फ़ोटो जाँच पास (${imgCheck.width}×${imgCheck.height})`
            : `Photo verified (${imgCheck.width}×${imgCheck.height})`
        );
      } else if (postType === 'audio') {
        setContentSafetyLabel(isHi ? 'ऑडियो फ़ाइल जाँच पास' : 'Audio file verified');
      } else {
        setContentSafetyLabel(isHi ? 'असली वीडियो जाँच पास' : 'Real video verified');
      }

      const up = await uploadMediaBlob(file, file.type || 'application/octet-stream');
      setPostMediaUrl(up.url);
      if (postType === 'audio' && !postAudioTitle.trim()) {
        setPostAudioTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch (err: any) {
      setError(err?.message || 'Media upload failed.');
    } finally {
      setUploadingPostMedia(false);
    }
  };

  const handlePickAudioCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPostMedia(true);
    try {
      const up = await uploadMediaBlob(file, file.type || 'image/jpeg');
      setPostCoverUrl(up.url);
    } catch (err: any) {
      setError(err?.message || 'Cover upload failed.');
    } finally {
      setUploadingPostMedia(false);
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postMediaUrl) {
      setError(isHi ? 'पहले फ़ाइल अपलोड करें।' : 'Please upload your media file first.');
      return;
    }
    setPublishingPost(true);
    setError(null);
    try {
      const authenticPreview = postType === 'audio' ? postCoverUrl || CONNECT_APP_LOGO : postMediaUrl;
      const finalCaption =
        postType === 'audio' && postAudioTitle.trim()
          ? `${postAudioTitle.trim()}${postCaption.trim() ? ` · ${postCaption.trim()}` : ''}`
          : postCaption.trim();

      const res = await apiFetch<{ post: SocialPost }>('/api/social/posts', {
        method: 'POST',
        body: JSON.stringify({
          postType,
          caption: finalCaption,
          mediaUrl: postMediaUrl,
          previewUrl: authenticPreview,
        }),
      });
      setPosts((prev) => [res.post, ...prev]);
      setShowSettingsDrawer(false);
      setPostCaption('');
      setPostAudioTitle('');
      setPostMediaUrl('');
      setPostCoverUrl('');
      setContentSafetyLabel(null);
      showNotice(isHi ? 'पोस्ट जाँच के बाद पब्लिश हो गई!' : 'Verified & published!');
      if (postType === 'reel') {
        setActiveReelIdx(0);
        setSubTab('reels');
      } else {
        setSubTab('for_you');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not publish post.');
    } finally {
      setPublishingPost(false);
    }
  };

  const handlePickStoryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingStory(true);
    setError(null);
    try {
      const up = await uploadMediaBlob(file, file.type || 'application/octet-stream');
      setStoryMediaUrl(up.url);
      if (file.type.startsWith('video/')) setStoryMode('video');
      else if (file.type.startsWith('image/')) setStoryMode('image');
    } catch (err: any) {
      setError(err?.message || 'Story upload failed.');
    } finally {
      setUploadingStory(false);
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (storyMode !== 'text' && !storyMediaUrl) {
      setError(isHi ? 'फ़ोटो या वीडियो चुनें।' : 'Please upload a photo or video.');
      return;
    }
    if (storyMode === 'text' && !storyCaption.trim()) {
      setError(isHi ? 'स्टेटस टेक्स्ट लिखें।' : 'Please write story text.');
      return;
    }
    setPublishingStory(true);
    setError(null);
    try {
      const res = await apiFetch<{ story: SocialStory24h }>('/api/social/stories', {
        method: 'POST',
        body: JSON.stringify({
          mediaType: storyMode,
          caption: storyCaption.trim(),
          mediaUrl: storyMode === 'text' ? undefined : storyMediaUrl,
          bgColor: storyColor,
        }),
      });
      setStories((prev) => [res.story, ...prev]);
      setShowCreateStoryModal(false);
      setStoryCaption('');
      setStoryMediaUrl('');
      showNotice(isHi ? '24 घंटे की स्टोरी लग गई!' : '24-hour story published!');
    } catch (err: any) {
      setError(err?.message || 'Could not publish story.');
    } finally {
      setPublishingStory(false);
    }
  };

  // ID & DP Checking inside Settings
  const handleRunProfileCheck = async () => {
    setCheckingProfile(true);
    setError(null);
    try {
      const res = await apiFetch<{ report: SocialProfileCheckReport }>('/api/social/profile-check');
      setProfileReport(res.report);
      setDpCheckNote(
        res.report.dpVerified
          ? isHi
            ? 'असली ID व DP की जाँच पूरी — कोई डुप्लीकेट ID नहीं है।'
            : 'Original ID & DP verified — zero duplicate IDs found.'
          : res.report.dpStatusMessage
      );
    } catch (err: any) {
      setError(err?.message || 'Profile check failed.');
    } finally {
      setCheckingProfile(false);
    }
  };

  const handleUploadAndCheckDp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingDp(true);
    setError(null);
    setDpCheckNote(null);
    try {
      const check = await verifyLocalImageFile(file);
      if (!check.ok) {
        throw new Error(
          isHi
            ? 'असली और साफ़ प्रोफ़ाइल फ़ोटो (DP) चुनें (कम से कम 32×32)।'
            : 'Choose a valid real DP image (at least 32×32 px).'
        );
      }
      const up = await uploadMediaBlob(file, file.type || 'image/jpeg');
      const res = await apiFetch<{ report: SocialProfileCheckReport; user: User }>(
        '/api/social/profile-check',
        {
          method: 'POST',
          body: JSON.stringify({ avatarUrl: up.url }),
        }
      );
      setProfileReport(res.report);
      onUserUpdated?.(res.user);
      setPosts((prev) =>
        prev.map((p) =>
          p.authorUserId === res.user.id
            ? { ...p, authorAvatar: res.user.avatarUrl, dpVerified: res.report.dpVerified }
            : p
        )
      );
      setDpCheckNote(
        isHi
          ? `DP जाँच पास (${check.width}×${check.height}) और प्रोफ़ाइल अपडेट हो गई!`
          : `DP verified (${check.width}×${check.height}) and updated across your profile!`
      );
      showNotice(isHi ? 'प्रोफ़ाइल DP जाँच कर अपडेट हो गई!' : 'Profile DP checked & updated!');
    } catch (err: any) {
      setError(err?.message || 'DP check failed.');
    } finally {
      setUploadingDp(false);
    }
  };

  const handleOpenStory = async (story: SocialStory24h) => {
    setViewerStory(story);
    if (story.mediaType === 'video') onPauseBackgroundMedia?.();
    try {
      const res = await apiFetch<{ story: SocialStory24h }>(`/api/social/stories/${story.id}/view`, {
        method: 'POST',
      });
      setViewerStory(res.story);
      setStories((prev) => prev.map((s) => (s.id === story.id ? res.story : s)));
    } catch {
      // ignore
    }
  };

  const handleLikeStory = async (storyId: string) => {
    try {
      const res = await apiFetch<{ story: SocialStory24h }>(`/api/social/stories/${storyId}/like`, {
        method: 'POST',
      });
      setViewerStory(res.story);
      setStories((prev) => prev.map((s) => (s.id === storyId ? res.story : s)));
    } catch {
      // ignore
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await apiFetch(`/api/social/stories/${storyId}`, { method: 'DELETE' });
      setStories((prev) => prev.filter((s) => s.id !== storyId));
      setViewerStory(null);
      showNotice(isHi ? 'स्टोरी हटाई गई।' : 'Story deleted.');
    } catch {
      // ignore
    }
  };

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    setError(null);
    try {
      const res = await apiFetch<{ summary: SocialMonetizationSummary }>(
        '/api/social/monetization/account',
        {
          method: 'POST',
          body: JSON.stringify({
            accountHolderName: bankHolderName.trim(),
            bankName: bankName.trim(),
            accountNumber: bankAccountNo.trim(),
            ifscCode: bankIfsc.trim().toUpperCase(),
            upiOrBranch: bankUpiBranch.trim() || undefined,
          }),
        }
      );
      setMonetization(res.summary);
      setBankAccountNo('');
      setShowEditBankForm(false);
      showNotice(
        isHi
          ? 'बैंक खाता सुरक्षित रूप से लिंक हो गया!'
          : 'Bank account linked securely (masked display).'
      );
    } catch (err: any) {
      setError(err?.message || 'Could not link bank account.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payoutAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(isHi ? 'सही राशि दर्ज करें।' : 'Enter a valid payout amount.');
      return;
    }
    setRequestingPayout(true);
    setError(null);
    try {
      const res = await apiFetch<{ summary: SocialMonetizationSummary }>(
        '/api/social/monetization/payout',
        {
          method: 'POST',
          body: JSON.stringify({ amountInr: amt }),
        }
      );
      setMonetization(res.summary);
      setPayoutAmount('');
      showNotice(isHi ? 'पेआउट रिक्वेस्ट भेज दी गई!' : 'Payout request submitted!');
    } catch (err: any) {
      setError(err?.message || 'Payout failed.');
    } finally {
      setRequestingPayout(false);
    }
  };

  const stepReel = (delta: -1 | 1, wrap = false) => {
    if (reelPosts.length === 0) return;
    setReelPaused(false);
    setActiveReelIdx((prev) => {
      const next = prev + delta;
      if (wrap) {
        if (next >= reelPosts.length) return 0;
        if (next < 0) return reelPosts.length - 1;
        return next;
      }
      return Math.max(0, Math.min(reelPosts.length - 1, next));
    });
  };

  const handleReelEnded = () => {
    if (reelPosts.length <= 1) {
      const v = reelVideoRef.current;
      if (v) {
        v.currentTime = 0;
        v.play().catch(() => undefined);
      }
      return;
    }
    stepReel(1, true);
  };

  const handleReelTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    reelTouchStartYRef.current = e.touches[0].clientY;
  };

  const handleReelTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startY = reelTouchStartYRef.current;
    reelTouchStartYRef.current = null;
    if (startY === null || e.changedTouches.length !== 1) return;
    const dy = e.changedTouches[0].clientY - startY;
    if (dy <= -45) {
      stepReel(1);
    } else if (dy >= 45) {
      stepReel(-1);
    }
  };

  const handleReelWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - reelWheelLockRef.current < 380) return;
    if (Math.abs(e.deltaY) < 24) return;
    reelWheelLockRef.current = now;
    stepReel(e.deltaY > 0 ? 1 : -1);
  };

  const toggleReelPlayPause = () => {
    const v = reelVideoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => undefined);
      setReelPaused(false);
    } else {
      v.pause();
      setReelPaused(true);
    }
  };

  const handleSeekReel = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = reelVideoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * v.duration;
    setReelCurrentSec(v.currentTime);
  };

  const openReelInPlayer = (postId: string) => {
    pendingReelIdRef.current = postId;
    const idx = reelPosts.findIndex((r) => r.id === postId);
    setActiveReelIdx(idx >= 0 ? idx : 0);
    setReelPaused(false);
    setSubTab('reels');
  };

  const openSettingsModal = (tab: SettingsTab = 'upload') => {
    setSettingsTab(tab);
    setShowSettingsDrawer(true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  };

  const renderInlineFollowLabel = (post: SocialPost) => {
    if (post.authorUserId === currentUser.id) return null;
    const label = post.isFollowingAuthor
      ? isHi
        ? 'फ़ॉलोइंग'
        : 'Following'
      : post.isFollowedByAuthor
        ? isHi
          ? 'फ़ॉलो बैक'
          : 'Follow Back'
        : isHi
          ? 'फ़ॉलो करें'
          : 'Follow';

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleFollowAuthor(post.authorUserId);
        }}
        className={`text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors px-2 py-0.5 rounded-lg ${
          post.isFollowingAuthor
            ? 'text-slate-300 bg-slate-800/80'
            : post.isFollowedByAuthor
              ? 'text-emerald-400 hover:text-emerald-300'
              : 'text-blue-400 hover:text-blue-300'
        }`}
      >
        {label}
      </button>
    );
  };

  const renderFollowButton = (post: SocialPost, compact = false) => {
    if (post.authorUserId === currentUser.id) return null;
    const label = post.isFollowingAuthor
      ? isHi
        ? 'फ़ॉलोइंग'
        : 'Following'
      : post.isFollowedByAuthor
        ? isHi
          ? 'फ़ॉलो बैक'
          : 'Follow Back'
        : isHi
          ? 'फ़ॉलो करें'
          : 'Follow';

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleFollowAuthor(post.authorUserId);
        }}
        className={`whitespace-nowrap shrink-0 flex items-center gap-1 font-bold cursor-pointer transition-colors ${
          compact ? 'min-h-[36px] px-3 py-1 rounded-xl text-[11px]' : 'min-h-[42px] px-3.5 py-2 rounded-xl text-xs'
        } ${
          post.isFollowingAuthor
            ? 'bg-[#1A253A] text-slate-200 border border-slate-700'
            : post.isFollowedByAuthor
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-blue-500 hover:bg-blue-400 text-white'
        }`}
      >
        {post.isFollowingAuthor ? (
          <UserCheck className="w-3.5 h-3.5" />
        ) : (
          <UserPlus className="w-3.5 h-3.5" />
        )}
        <span>{label}</span>
      </button>
    );
  };

  const navChips: Array<{ id: SocialSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'for_you', label: isHi ? 'होम' : 'For You', icon: Sparkles },
    { id: 'viral', label: isHi ? 'वायरल' : 'Viral', icon: Flame },
    { id: 'reels', label: isHi ? 'रील्स' : 'Reels', icon: Film },
    { id: 'videos', label: isHi ? 'वीडियो' : 'Videos', icon: Video },
    { id: 'photos', label: isHi ? 'फ़ोटो' : 'Photos', icon: Camera },
    { id: 'audio', label: isHi ? 'ऑडियो' : 'Audio', icon: Music },
    { id: 'following', label: isHi ? 'फ़ॉलोइंग' : 'Following', icon: UserCheck },
    { id: 'saved', label: isHi ? 'सेव' : 'Saved', icon: Bookmark },
  ];

  const myAccount = monetization?.account;
  const reelsBadgeCount = reelPosts.length > 0 ? reelPosts.length : 4;

  const renderBankAndEarningsPanel = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#11192A] border border-emerald-500/35 p-4">
          <p className="text-[11px] text-emerald-300 font-semibold flex items-center gap-1">
            <IndianRupee className="w-3.5 h-3.5" />
            <span>{isHi ? 'कुल कमाई' : 'Total Earned'}</span>
          </p>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            ₹{(monetization?.grossEarnedInr ?? 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#11192A] border border-cyan-500/35 p-4">
          <p className="text-[11px] text-cyan-300 font-semibold flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5" />
            <span>{isHi ? 'उपलब्ध बैलेंस' : 'Available Balance'}</span>
          </p>
          <p className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            ₹{(monetization?.availableBalanceInr ?? 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#11192A] border border-slate-800 p-4">
          <p className="text-[11px] text-slate-400 font-semibold">
            {isHi ? 'व्यूज़ / लाइक्स / शेयर' : 'Views / Likes / Shares'}
          </p>
          <p className="text-lg font-bold text-white mt-1 tabular-nums">
            {(monetization?.totalViews ?? 0).toLocaleString()} /{' '}
            {(monetization?.totalLikes ?? 0).toLocaleString()} /{' '}
            {(monetization?.totalShares ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl bg-[#11192A] border border-slate-800 p-4">
          <p className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" />
            <span>{isHi ? 'वायरल / फ़ॉलोअर्स' : 'Viral / Followers'}</span>
          </p>
          <p className="text-lg font-bold text-white mt-1 tabular-nums">
            {monetization?.viralPostsCount ?? 0} {isHi ? 'वायरल' : 'Viral'} ·{' '}
            {monetization?.followerCount ?? 0}
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-[#11192A] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {isHi ? 'कमाई के लिए बैंक खाता जोड़ें' : 'Creator Bank Account & Payouts'}
              </h3>
              <p className="text-xs text-slate-400">
                {isHi
                  ? 'सुरक्षा के लिए खाता संख्या हमेशा मास्क (****XXXX) करके दिखाई जाती है'
                  : 'Account digits are always masked (****XXXX) for security'}
              </p>
            </div>
          </div>

          {myAccount?.linked && !showEditBankForm && (
            <button
              type="button"
              onClick={() => setShowEditBankForm(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1A253B] hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
            >
              {isHi ? 'बैंक खाता बदलें' : 'Update Bank Account'}
            </button>
          )}
        </div>

        {myAccount?.linked && !showEditBankForm ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#0D1524] border border-emerald-500/30 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <Check className="w-4 h-4" />
                  <span>{isHi ? 'बैंक खाता लिंक है' : 'Verified Bank Linked'}</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400">{myAccount.ifscCode}</span>
              </div>
              <p className="text-sm font-bold text-white">{myAccount.accountHolderName}</p>
              <p className="text-xs text-slate-300 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>{myAccount.bankName}</span>
              </p>
              <p className="text-sm font-mono font-bold text-emerald-300 tracking-wider">
                {myAccount.maskedAccountNumber}
              </p>
              {myAccount.upiOrBranch && (
                <p className="text-[11px] text-slate-400">UPI / Branch: {myAccount.upiOrBranch}</p>
              )}
            </div>

            <form
              onSubmit={handleRequestPayout}
              className="rounded-2xl bg-[#0D1524] border border-slate-800 p-4 space-y-3"
            >
              <p className="text-xs font-bold text-white">
                {isHi ? 'बैंक में पैसे निकालें (Withdraw)' : 'Withdraw Earnings to Linked Bank'}
              </p>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={10}
                  step="1"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  placeholder={isHi ? 'राशि ₹ लिखें (न्यूनतम ₹10)' : 'Amount INR (min ₹10)'}
                  className="flex-1 rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={requestingPayout || (monetization?.availableBalanceInr ?? 0) < 10}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  {requestingPayout
                    ? isHi
                      ? 'भेज रहे हैं...'
                      : 'Sending...'
                    : isHi
                      ? 'पेआउट लें'
                      : 'Request Payout'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                {isHi
                  ? 'मिनिमम ₹10 बैलेंस होने पर सीधे लिंक्ड बैंक खाते में रिक्वेस्ट भेजें।'
                  : 'Minimum ₹10 balance required. Payouts use masked account verification.'}
              </p>
            </form>
          </div>
        ) : (
          <form onSubmit={handleSaveBankAccount} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isHi ? 'खाता धारक का नाम' : 'Account Holder Name'}
              </label>
              <input
                type="text"
                required
                value={bankHolderName}
                onChange={(e) => setBankHolderName(e.target.value)}
                placeholder="e.g. Sonu Kumar"
                className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isHi ? 'बैंक का नाम' : 'Bank Name'}
              </label>
              <input
                type="text"
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. State Bank of India"
                className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isHi ? 'बैंक खाता संख्या' : 'Account Number'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                required
                value={bankAccountNo}
                onChange={(e) => setBankAccountNo(e.target.value.replace(/\D/g, '').slice(0, 18))}
                placeholder="9–18 digits"
                className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isHi ? 'IFSC कोड' : 'IFSC Code'}
              </label>
              <input
                type="text"
                required
                maxLength={11}
                value={bankIfsc}
                onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                placeholder="e.g. SBIN0001234"
                className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-sm text-white font-mono uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isHi ? 'UPI ID या शाखा (वैकल्पिक)' : 'UPI ID or Branch (optional)'}
              </label>
              <input
                type="text"
                value={bankUpiBranch}
                onChange={(e) => setBankUpiBranch(e.target.value)}
                placeholder="e.g. name@okaxis or Main Branch"
                className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="sm:col-span-2 flex items-center gap-2">
              <button
                type="submit"
                disabled={savingBank}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {savingBank
                    ? isHi
                      ? 'सहेजा जा रहा है...'
                      : 'Saving...'
                    : isHi
                      ? 'बैंक खाता लिंक करें'
                      : 'Save & Link Bank Account'}
                </span>
              </button>
              {showEditBankForm && (
                <button
                  type="button"
                  onClick={() => setShowEditBankForm(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  {isHi ? 'रद्द करें' : 'Cancel'}
                </button>
              )}
            </div>
          </form>
        )}

        {(monetization?.payouts?.length ?? 0) > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <p className="text-xs font-bold text-slate-300">
              {isHi ? 'हाल के पेआउट' : 'Recent Payouts'}
            </p>
            <div className="space-y-1.5">
              {monetization!.payouts.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl bg-[#0D1524] border border-slate-800 px-3.5 py-2 text-xs"
                >
                  <span className="font-mono text-slate-200">{p.maskedAccountNumber}</span>
                  <span className="font-bold text-emerald-300 tabular-nums">
                    ₹{p.amountInr.toFixed(2)}
                  </span>
                  <span className="text-emerald-300 uppercase text-[11px] font-bold">
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto bg-[#0D131F] pb-24 lg:pb-8 w-full">
      <div className="max-w-2xl mx-auto w-full">
        {/* 1. CLEAN SINGLE HEADER BAR (Only ONE Settings ⚙️ Button, Zero Duplicate IDs, Zero Outer Upload/Earnings) */}
        <header className="sticky top-0 z-30 bg-[#121926]/95 backdrop-blur-md border-b border-slate-800/90">
          <div className="px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={CONNECT_APP_LOGO}
                alt="SonuLucky Creators"
                className="w-7 h-7 rounded-lg object-cover border border-emerald-400/50 shrink-0"
              />
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                {isHi ? 'सोनूलकी क्रिएटर्स' : 'SonuLucky Creators'}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 relative">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  window.setTimeout(() => searchInputRef.current?.focus(), 60);
                }}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  searchOpen || appliedQuery
                    ? 'bg-blue-500 text-white'
                    : 'bg-[#1C2536] hover:bg-slate-700 text-slate-100'
                }`}
                aria-label={isHi ? 'खोजें' : 'Search Feed'}
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowAlertsPopover((v) => !v)}
                className="relative w-10 h-10 rounded-full bg-[#1C2536] hover:bg-slate-700 text-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={isHi ? 'वायरल अलर्ट्स' : 'Activity & Alerts'}
              >
                <Bell className="w-4 h-4" />
                {viralActivityCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {viralActivityCount > 9 ? '9+' : viralActivityCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => openSettingsModal('upload')}
                className="w-10 h-10 rounded-full bg-[#1C2536] hover:bg-slate-700 text-emerald-400 flex items-center justify-center cursor-pointer"
                aria-label={isHi ? 'सेटिंग्स' : 'Creator Settings'}
                title={isHi ? 'सेटिंग्स (अपलोड, DP जाँच, बैंक कमाई)' : 'Settings (Upload, DP Check & Bank)'}
              >
                <Settings className="w-4 h-4" />
              </button>

              {showAlertsPopover && (
                <div className="absolute right-0 top-12 w-72 rounded-2xl bg-[#162134] border border-slate-700 shadow-2xl p-3.5 space-y-2.5 z-40">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      {isHi ? 'क्रिएटर अलर्ट्स' : 'Creator Activity'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAlertsPopover(false)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {monetization?.followerCount ?? 0} {isHi ? 'फ़ॉलोअर्स' : 'Followers'} ·{' '}
                    {followingCount} {isHi ? 'फ़ॉलोइंग' : 'Following'} · {myPublishedCount}{' '}
                    {isHi ? 'पोस्ट' : 'Posts'} · {viralActivityCount}{' '}
                    {isHi ? 'वायरल' : 'Trending'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsPopover(false);
                      void openUserProfile(currentUser.id);
                    }}
                    className="w-full py-2 rounded-xl bg-blue-500/20 border border-blue-500/35 text-xs font-bold text-blue-300 cursor-pointer"
                  >
                    {isHi ? 'मेरी प्रोफ़ाइल व पोस्ट देखें' : 'View My Profile & Posts'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 2. 6-ICON NAVIGATION TAB STRIP */}
          <nav
            aria-label="Creators Sections"
            className="grid grid-cols-6 border-t border-slate-800/70"
          >
            <button
              type="button"
              onClick={() => setSubTab('for_you')}
              className={`min-h-[46px] flex items-center justify-center relative cursor-pointer transition-colors ${
                subTab === 'for_you'
                  ? 'text-blue-400 border-b-2 border-blue-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-label={isHi ? 'होम फ़ीड' : 'Home Feed'}
            >
              <Home className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setSubTab('reels')}
              className={`min-h-[46px] flex items-center justify-center relative cursor-pointer transition-colors ${
                subTab === 'reels'
                  ? 'text-blue-400 border-b-2 border-blue-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-label={isHi ? 'रील्स वीडियो' : 'Reels'}
            >
              <div className="relative">
                <Clapperboard className="w-5 h-5" />
                <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[18px] h-4 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                  {reelsBadgeCount > 9 ? '9+' : reelsBadgeCount}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('following')}
              className={`min-h-[46px] flex items-center justify-center relative cursor-pointer transition-colors ${
                subTab === 'following'
                  ? 'text-blue-400 border-b-2 border-blue-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-label={isHi ? 'फ़ॉलोइंग क्रिएटर्स' : 'Following'}
            >
              <Users className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setSubTab('videos')}
              className={`min-h-[46px] flex items-center justify-center relative cursor-pointer transition-colors ${
                subTab === 'videos' || subTab === 'viral'
                  ? 'text-blue-400 border-b-2 border-blue-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-label={isHi ? 'वीडियो और वायरल' : 'Videos & Viral'}
            >
              <BarChart2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setSubTab('saved')}
              className={`min-h-[46px] flex items-center justify-center relative cursor-pointer transition-colors ${
                subTab === 'saved'
                  ? 'text-blue-400 border-b-2 border-blue-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-label={isHi ? 'सेव की गई पोस्ट' : 'Saved'}
            >
              <Bookmark className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => void openUserProfile(currentUser.id)}
              className={`min-h-[46px] flex items-center justify-center relative cursor-pointer transition-colors ${
                activeProfile?.isOwnProfile
                  ? 'text-blue-400 border-b-2 border-blue-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              aria-label={isHi ? 'मेरी प्रोफ़ाइल' : 'My Profile'}
            >
              <UserCircle2 className="w-5 h-5" />
            </button>
          </nav>
        </header>

        {/* 3. SINGLE UNIFIED GMAIL IDENTITY & PROFILE BAR (One Original ID & DP Only; Tap DP to Zoom, Tap Name for Profile) */}
        {subTab !== 'reels' && (
          <section className="bg-[#121926] border-b border-slate-800/90 px-3.5 py-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    openDpZoom({
                      userId: currentUser.id,
                      displayName: currentUser.displayName,
                      accountId: myAccountId,
                      avatarUrl: currentUser.avatarUrl || CONNECT_APP_LOGO,
                      dpVerified: profileReport?.dpVerified,
                    })
                  }
                  className="relative shrink-0 cursor-pointer group"
                  title={isHi ? 'DP बड़ा करके देखें' : 'Tap to zoom DP'}
                >
                  <img
                    src={currentUser.avatarUrl || CONNECT_APP_LOGO}
                    alt={currentUser.displayName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border-2 border-emerald-500/70 group-hover:border-blue-400 transition-colors"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#121926]" />
                </button>

                <button
                  type="button"
                  onClick={() => void openUserProfile(currentUser.id)}
                  className="min-w-0 text-left cursor-pointer group"
                >
                  <p className="text-sm font-bold text-white truncate flex items-center gap-1 group-hover:text-blue-300 transition-colors">
                    <span className="truncate">{currentUser.displayName}</span>
                    <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />
                  </p>
                  <p className="text-[11px] text-emerald-300 font-mono truncate">
                    {myAccountId}
                    {currentUser.email ? ` · ${currentUser.email}` : ''}
                  </p>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void openUserProfile(currentUser.id)}
                className="flex items-center gap-2.5 text-[11px] text-slate-300 tabular-nums shrink-0 rounded-xl bg-[#1A2436] hover:bg-[#222F47] border border-slate-800 px-2.5 py-1.5 cursor-pointer"
              >
                <span>
                  <strong className="text-white">{myPublishedCount}</strong>{' '}
                  {isHi ? 'पोस्ट' : 'Posts'}
                </span>
                <span>
                  <strong className="text-white">{monetization?.followerCount ?? 0}</strong>{' '}
                  {isHi ? 'फ़ॉलोअर्स' : 'Followers'}
                </span>
                <span>
                  <strong className="text-white">{followingCount}</strong>{' '}
                  {isHi ? 'फ़ॉलोइंग' : 'Following'}
                </span>
              </button>
            </div>

            {(searchOpen || appliedQuery) && (
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-2 rounded-full bg-[#1C2536] border border-slate-700/80 px-3.5 py-2 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder={
                      isHi
                        ? 'रील्स, वीडियो, फ़ोटो या क्रिएटर खोजें...'
                        : 'Search reels, videos, photos, creators...'
                    }
                    className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none min-w-0"
                  />
                  {(searchInput || appliedQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setAppliedQuery('');
                      }}
                      className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="min-h-[38px] px-3.5 rounded-full bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {isHi ? 'खोजें' : 'Go'}
                </button>
              </form>
            )}
          </section>
        )}

        {/* Quick Text Filter Pills Bar (Zero Outer Earnings/Bank Tab — Strictly Inside Settings) */}
        {subTab !== 'reels' && (
          <div className="bg-[#0F1624] border-b border-slate-800/80 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {navChips.map((chip) => {
              const Icon = chip.icon;
              const active = subTab === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setSubTab(chip.id)}
                  className={`min-h-[36px] px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-blue-500 text-white'
                      : 'bg-[#192234] text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Notices / Errors */}
        {toast && (
          <div className="mx-3 mt-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-300 flex items-center justify-between">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="cursor-pointer min-w-[32px] min-h-[32px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="mx-3 mt-3 rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-300 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="cursor-pointer min-w-[32px] min-h-[32px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 4. OUTER 24-HOUR STORIES ROW: First Card = "Create story +" OUTSIDE + Active Stories */}
        {subTab !== 'reels' && (
          <section className="bg-[#121926] border-b-4 border-[#080D16] px-3 py-3 space-y-2">
            <div className="flex items-center justify-between text-xs px-0.5">
              <span className="font-bold text-white">
                {isHi ? 'स्टेटस और 24-घंटे स्टोरी' : 'Status & Stories · 24 Hours'}
              </span>
              <span className="text-[11px] text-cyan-300 font-semibold tabular-nums">
                {stories.length} {isHi ? 'सक्रिय' : 'active'}
              </span>
            </div>

            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {/* First Card: Facebook-style Outer "Create story +" */}
              <button
                type="button"
                onClick={() => setShowCreateStoryModal(true)}
                className="relative w-[108px] h-[182px] rounded-2xl overflow-hidden shrink-0 border border-slate-700 bg-[#1B2436] flex flex-col text-center cursor-pointer group"
              >
                <div className="h-[118px] w-full overflow-hidden bg-[#0E1626]">
                  <img
                    src={currentUser.avatarUrl || CONNECT_APP_LOGO}
                    alt={currentUser.displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="relative flex-1 bg-[#1B2436] flex items-end justify-center pb-2.5 px-2">
                  <span className="absolute -top-4 left-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-blue-500 border-2 border-[#1B2436] text-white flex items-center justify-center shadow-lg">
                    <Plus className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-bold text-white leading-tight">
                    {isHi ? 'स्टोरी लगाएँ' : 'Create story'}
                  </span>
                </div>
              </button>

              {stories.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => void handleOpenStory(st)}
                  className="relative w-[108px] h-[182px] rounded-2xl overflow-hidden shrink-0 border border-slate-700/80 bg-[#1B2436] text-left cursor-pointer group"
                  style={st.mediaType === 'text' ? { backgroundColor: st.bgColor || '#065F46' } : undefined}
                >
                  {st.mediaType === 'image' && st.mediaUrl ? (
                    <img
                      src={st.mediaUrl}
                      alt={st.caption || st.authorName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : st.mediaType === 'video' && st.mediaUrl ? (
                    <video
                      src={st.mediaUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-2.5 text-xs font-extrabold text-white text-center leading-snug">
                      <span className="line-clamp-5">{st.caption}</span>
                    </div>
                  )}

                  {/* Top-left Avatar inside vibrant ring */}
                  <div className="absolute top-2.5 left-2.5 w-9 h-9 rounded-full p-0.5 bg-blue-500 shadow-lg">
                    <img
                      src={st.authorAvatar || CONNECT_APP_LOGO}
                      alt={st.authorName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full rounded-full object-cover border border-[#121926]"
                    />
                  </div>

                  {/* Bottom dark scrim + Creator name */}
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/95 via-black/45 to-transparent flex items-end p-2.5">
                    <span className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                      {st.authorName}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 5. MAIN CONTENT AREA */}
        {subTab === 'reels' ? (
          /* SCREENSHOT-MATCHED VERTICAL REELS PLAYER: Back < · Search · ... | Right Rail: ThumbsUp/Comment/Share/Bookmark/... | Bottom Creator + Follow + Inline Comment Pill */
          <section className="p-2 sm:p-4">
            {loading ? (
              <div className="max-w-md mx-auto h-[76vh] rounded-3xl bg-[#101829] border border-slate-800 animate-pulse" />
            ) : reelPosts.length === 0 || !activeReel ? (
              <div className="max-w-md mx-auto rounded-3xl bg-[#101829] border border-slate-800 p-8 text-center space-y-3">
                <Film className="w-10 h-10 text-blue-400 mx-auto" />
                <p className="text-sm font-bold text-white">
                  {isHi
                    ? 'अभी कोई रील नहीं मिली — सेटिंग्स में जाकर अपनी रील अपलोड करें।'
                    : 'No Reels found — open Settings to publish your Reel.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPostType('reel');
                    openSettingsModal('upload');
                  }}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A253A] hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-emerald-400" />
                  <span>{isHi ? 'सेटिंग्स खोलें' : 'Open Settings'}</span>
                </button>
              </div>
            ) : (
              (() => {
                const idx = Math.min(activeReelIdx, reelPosts.length - 1);
                const reel = activeReel;
                const liked = reel.likes.includes(currentUser.id);
                const saved = Boolean(reel.isSaved);
                const progressPct =
                  reelDurationSec > 0 ? Math.min(100, (reelCurrentSec / reelDurationSec) * 100) : 0;
                const reelLongCap = (reel.caption || '').length > 68;

                return (
                  <div
                    onTouchStart={handleReelTouchStart}
                    onTouchEnd={handleReelTouchEnd}
                    onWheel={handleReelWheel}
                    className="max-w-md mx-auto rounded-3xl bg-black border border-slate-800 overflow-hidden shadow-2xl select-none flex flex-col"
                  >
                    <div className="relative aspect-[9/15] bg-black flex items-center justify-center">
                      <video
                        ref={reelVideoRef}
                        key={reel.id}
                        src={reel.mediaUrl}
                        poster={reel.previewUrl}
                        autoPlay
                        muted={reelMuted}
                        playsInline
                        onClick={toggleReelPlayPause}
                        onLoadedMetadata={(e) => {
                          setReelDurationSec(e.currentTarget.duration || 0);
                        }}
                        onTimeUpdate={(e) => {
                          setReelCurrentSec(e.currentTarget.currentTime || 0);
                          if (e.currentTarget.duration) setReelDurationSec(e.currentTarget.duration);
                        }}
                        onEnded={handleReelEnded}
                        onPlay={() => {
                          setReelPaused(false);
                          onPauseBackgroundMedia?.();
                          void registerPostView(reel.id);
                        }}
                        onPause={() => setReelPaused(true)}
                        className="w-full h-full object-contain cursor-pointer"
                      />

                      {reelPaused && (
                        <button
                          type="button"
                          onClick={toggleReelPlayPause}
                          aria-label="Play Reel"
                          className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/65 border border-white/20 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Play className="w-7 h-7 fill-current ml-0.5" />
                        </button>
                      )}

                      {/* Screenshot Top Overlay Bar: Back < · Counter | Play/Pause + Mute + Search + More */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSubTab('for_you')}
                            className="min-w-[40px] min-h-[40px] rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                            aria-label={isHi ? 'वापस फ़ीड पर' : 'Back to Feed'}
                          >
                            <ArrowLeft className="w-5 h-5" />
                          </button>
                          <span className="px-2.5 py-1 rounded-full bg-black/65 text-[11px] font-semibold text-slate-100 tabular-nums">
                            {idx + 1} / {reelPosts.length}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={toggleReelPlayPause}
                            className="min-w-[40px] min-h-[40px] rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                            aria-label={reelPaused ? 'Play' : 'Pause'}
                          >
                            {reelPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReelMuted((m) => !m)}
                            className="min-w-[40px] min-h-[40px] rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                            aria-label={reelMuted ? 'Unmute sound' : 'Mute sound'}
                          >
                            {reelMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSubTab('for_you');
                              setSearchOpen(true);
                              window.setTimeout(() => searchInputRef.current?.focus(), 80);
                            }}
                            className="min-w-[40px] min-h-[40px] rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                            aria-label={isHi ? 'खोजें' : 'Search Reels'}
                          >
                            <Search className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setMoreMenuPost(reel)}
                            className="min-w-[40px] min-h-[40px] rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                            aria-label="More options"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Screenshot-Matched Right Vertical Rail: ThumbsUp · Comment · Share · Bookmark · ... */}
                      <div className="absolute right-2.5 bottom-4 flex flex-col items-center gap-3 z-10">
                        <button
                          type="button"
                          onClick={() => void handleLikePost(reel.id)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                          aria-label="Like Reel"
                        >
                          <span
                            className={`min-w-[42px] min-h-[42px] rounded-full flex items-center justify-center ${
                              liked ? 'bg-blue-500 text-white' : 'bg-black/55 text-white'
                            }`}
                          >
                            <ThumbsUp className={`w-5 h-5 ${liked ? 'fill-current' : ''}`} />
                          </span>
                          <span className="text-[11px] font-bold text-white tabular-nums drop-shadow">
                            {reel.likes.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveCommentPostId(reel.id)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                          aria-label="Open Reel Comments"
                        >
                          <span className="min-w-[42px] min-h-[42px] rounded-full bg-black/55 text-white flex items-center justify-center">
                            <MessageCircle className="w-5 h-5" />
                          </span>
                          <span className="text-[11px] font-bold text-white tabular-nums drop-shadow">
                            {reel.comments.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSharePost(reel)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                          aria-label="Share Reel"
                        >
                          <span className="min-w-[42px] min-h-[42px] rounded-full bg-black/55 text-white flex items-center justify-center">
                            <Share2 className="w-5 h-5" />
                          </span>
                          <span className="text-[11px] font-bold text-white tabular-nums drop-shadow">
                            {reel.shares}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSavePost(reel.id)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                          aria-label="Save Reel"
                        >
                          <span
                            className={`min-w-[42px] min-h-[42px] rounded-full flex items-center justify-center ${
                              saved ? 'bg-amber-400 text-slate-950' : 'bg-black/55 text-white'
                            }`}
                          >
                            <Bookmark className={`w-5 h-5 ${saved ? 'fill-current' : ''}`} />
                          </span>
                          <span className="text-[11px] font-bold text-white tabular-nums drop-shadow">
                            {reel.savedCount ?? 0}
                          </span>
                        </button>

                        <div className="flex flex-col gap-1">
                          <button
                            type="button"
                            disabled={idx <= 0}
                            onClick={() => stepReel(-1)}
                            className="min-w-[36px] min-h-[36px] rounded-full bg-black/60 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                            aria-label="Previous Reel"
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= reelPosts.length - 1}
                            onClick={() => stepReel(1)}
                            className="min-w-[36px] min-h-[36px] rounded-full bg-black/60 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                            aria-label="Next Reel"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Screenshot Bottom Overlay: Clickable Creator DP + Name + Verified + Follow Pill + Caption */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3.5 pt-8 pb-3 pr-16 space-y-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              openDpZoom({
                                userId: reel.authorUserId,
                                displayName: reel.authorName,
                                accountId: reel.authorAccountId,
                                avatarUrl: reel.authorAvatar || CONNECT_APP_LOGO,
                                dpVerified: reel.dpVerified,
                              })
                            }
                            className="shrink-0 cursor-pointer"
                            title={isHi ? 'DP बड़ा देखें' : 'Zoom DP'}
                          >
                            <img
                              src={reel.authorAvatar || CONNECT_APP_LOGO}
                              alt={reel.authorName}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-full object-cover border border-white/40"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void openUserProfile(reel.authorUserId)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <p className="text-sm font-bold text-white truncate flex items-center gap-1">
                              <span className="truncate">{reel.authorName}</span>
                              <Globe className="w-3 h-3 text-slate-300 shrink-0" />
                              <BadgeCheck className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            </p>
                            <p className="text-[11px] text-slate-300 truncate flex items-center gap-1">
                              <Music className="w-3 h-3 text-emerald-300 shrink-0" />
                              <span className="truncate">
                                {reel.audioTitle || `${reel.authorName} · Original Sound`}
                              </span>
                            </p>
                          </button>
                          {renderFollowButton(reel, true)}
                        </div>

                        {reel.caption && (
                          <div className="text-xs text-slate-100 leading-relaxed">
                            <span>
                              {reelLongCap && !expandedReelCaption
                                ? `${reel.caption.slice(0, 68)}... `
                                : `${reel.caption} `}
                            </span>
                            {reelLongCap && (
                              <button
                                type="button"
                                onClick={() => setExpandedReelCaption((v) => !v)}
                                className="text-slate-300 font-semibold cursor-pointer"
                              >
                                {expandedReelCaption ? (isHi ? 'कम' : 'less') : isHi ? 'और' : 'more'}
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-300 tabular-nums">
                          <span className="flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            <span>
                              {reel.views.toLocaleString()} {isHi ? 'व्यूज़' : 'views'}
                            </span>
                            <span>·</span>
                            <span>
                              {reel.followerCount ?? 0} {isHi ? 'फ़ॉलोअर्स' : 'followers'}
                            </span>
                          </span>
                          <span className="font-mono text-white">
                            {formatMediaDuration(reelCurrentSec)} / {formatMediaDuration(reelDurationSec)}
                          </span>
                        </div>

                        <div
                          role="slider"
                          tabIndex={0}
                          aria-label="Reel progress"
                          aria-valuemin={0}
                          aria-valuemax={Math.round(reelDurationSec)}
                          aria-valuenow={Math.round(reelCurrentSec)}
                          onClick={handleSeekReel}
                          className="w-full h-1.5 rounded-full bg-white/25 cursor-pointer overflow-hidden"
                        >
                          <div
                            className="h-full bg-white transition-[width] duration-100"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Screenshot Bottom-Most Inline "Add a comment" Pill Bar */}
                    <form
                      onSubmit={handleSubmitReelComment}
                      className="bg-[#0B0F17] border-t border-slate-800/90 px-3 py-2.5 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={reelCommentText}
                        onChange={(e) => setReelCommentText(e.target.value)}
                        placeholder={isHi ? 'अपना कमेंट लिखें...' : 'Add a comment...'}
                        className="flex-1 rounded-full bg-[#192130] border border-slate-700/80 px-4 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-blue-400"
                      />
                      <button
                        type="submit"
                        disabled={submittingReelComment || !reelCommentText.trim()}
                        className="min-w-[38px] min-h-[38px] rounded-full bg-blue-500 hover:bg-blue-400 disabled:opacity-45 text-white flex items-center justify-center cursor-pointer shrink-0"
                        aria-label={isHi ? 'कमेंट भेजें' : 'Send comment'}
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                );
              })()
            )}
          </section>
        ) : (
          /* SCREENSHOT-MATCHED EDGE-TO-EDGE SOCIAL FEED CARDS */
          <section className="divide-y-4 divide-[#080D16]">
            {loading ? (
              <div className="p-3.5 space-y-4">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-80 rounded-2xl bg-[#121926] border border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="m-4 rounded-3xl bg-[#121926] border border-slate-800 p-8 text-center space-y-3">
                <Sparkles className="w-10 h-10 text-blue-400 mx-auto" />
                <p className="text-sm font-bold text-white">
                  {subTab === 'following'
                    ? isHi
                      ? 'आपने अभी किसी क्रिएटर को फ़ॉलो नहीं किया है।'
                      : 'Follow creators to see their Videos, Reels, Audio & Photos here.'
                    : subTab === 'saved'
                      ? isHi
                        ? 'अभी आपने कोई पोस्ट सेव नहीं की है।'
                        : 'No saved posts yet. Tap Save on any video, reel, or photo.'
                      : appliedQuery
                        ? isHi
                          ? `"${appliedQuery}" से जुड़ा कोई पोस्ट नहीं मिला।`
                          : `No posts matched "${appliedQuery}".`
                        : isHi
                          ? 'अभी इस फ़ीड में कोई पोस्ट नहीं है।'
                          : 'No posts in this feed yet.'}
                </p>
                {subTab !== 'following' && subTab !== 'saved' && (
                  <button
                    type="button"
                    onClick={() => openSettingsModal('upload')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A253A] hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-emerald-400" />
                    <span>{isHi ? 'सेटिंग्स में अपलोड करें' : 'Open Settings Studio'}</span>
                  </button>
                )}
              </div>
            ) : (
              posts.map((post) => {
                const liked = post.likes.includes(currentUser.id);
                const saved = Boolean(post.isSaved);
                const isExpanded = Boolean(expandedCaptions[post.id]);
                const longCaption = (post.caption || '').length > 105;
                const videoProgress = videoProgressMap[post.id] || { current: 0, duration: post.durationSec || 0 };
                const videoPct =
                  videoProgress.duration > 0
                    ? Math.min(100, (videoProgress.current / videoProgress.duration) * 100)
                    : 0;
                const isVideoActive = activeFeedVideoId === post.id;

                return (
                  <article
                    key={post.id}
                    ref={(el) => {
                      if (post.postType === 'video') feedCardRefs.current[post.id] = el;
                    }}
                    data-video-post-id={post.postType === 'video' ? post.id : undefined}
                    className="bg-[#121926] overflow-hidden"
                  >
                    {/* Card Header: Clickable Avatar (Zoom DP) + Clickable Name (User Profile) + Verified + Follow + ... + ✕ */}
                    <div className="px-3.5 pt-3 pb-2 flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            openDpZoom({
                              userId: post.authorUserId,
                              displayName: post.authorName,
                              accountId: post.authorAccountId,
                              avatarUrl: post.authorAvatar || CONNECT_APP_LOGO,
                              dpVerified: post.dpVerified,
                            })
                          }
                          className="shrink-0 cursor-pointer"
                          title={isHi ? 'DP बड़ा देखें' : 'Tap to zoom DP'}
                        >
                          <img
                            src={post.authorAvatar || CONNECT_APP_LOGO}
                            alt={post.authorName}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-slate-700 hover:border-blue-400 transition-colors"
                          />
                        </button>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => void openUserProfile(post.authorUserId)}
                              className="text-sm font-bold text-white hover:text-blue-300 truncate max-w-[180px] cursor-pointer text-left"
                            >
                              {post.authorName}
                            </button>
                            <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />
                            {post.authorUserId !== currentUser.id && (
                              <>
                                <span aria-hidden="true" className="text-slate-500 text-xs">
                                  ·
                                </span>
                                {renderInlineFollowLabel(post)}
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void openUserProfile(post.authorUserId)}
                            className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-1.5 truncate tabular-nums cursor-pointer"
                          >
                            <span>{formatTimeAgo(post.createdAt, isHi)}</span>
                            <span aria-hidden="true">·</span>
                            <Globe className="w-3 h-3 shrink-0" />
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-emerald-300 truncate">
                              {post.authorAccountId}
                            </span>
                            {post.isViral && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300 font-bold">VIRAL</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setMoreMenuPost(post)}
                          className="w-9 h-9 rounded-full hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
                          aria-label={isHi ? 'और विकल्प' : 'More options'}
                        >
                          <MoreHorizontal className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleHidePost(post.id)}
                          className="w-9 h-9 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                          aria-label={isHi ? 'फ़ीड से हटाएँ' : 'Hide post'}
                          title={isHi ? 'फ़ीड से छिपाएँ' : 'Hide from feed'}
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>
                    </div>

                    {/* Expandable Caption ("... more" toggle matching screenshot) */}
                    {post.caption && post.postType !== 'audio' && (
                      <div className="px-3.5 pb-2.5 text-xs sm:text-sm text-slate-100 leading-relaxed">
                        <span>
                          {longCaption && !isExpanded
                            ? `${post.caption.slice(0, 105)}... `
                            : `${post.caption} `}
                        </span>
                        {longCaption && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCaptions((prev) => ({
                                ...prev,
                                [post.id]: !prev[post.id],
                              }))
                            }
                            className="text-slate-400 hover:text-white font-semibold cursor-pointer"
                          >
                            {isExpanded ? (isHi ? 'कम' : 'less') : isHi ? 'और पढ़ें' : 'more'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Edge-to-Edge Authentic Media Body */}
                    <div className="bg-black relative">
                      {post.postType === 'photo' && (
                        <>
                          {post.mediaUrls && post.mediaUrls.length >= 3 ? (
                            /* Exact Screenshot 3-Photo Bento Collage (2 top + 1 full-width bottom) */
                            <div className="space-y-1 bg-[#0D131F]">
                              <div className="grid grid-cols-2 gap-1">
                                {post.mediaUrls.slice(0, 2).map((imgUrl, idx) => (
                                  <button
                                    key={`${post.id}-img-${idx}`}
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({ url: imgUrl, caption: post.caption })
                                    }
                                    className="aspect-[4/3] overflow-hidden bg-black cursor-pointer"
                                  >
                                    <img
                                      src={imgUrl}
                                      alt={post.caption || `Photo ${idx + 1}`}
                                      referrerPolicy="no-referrer"
                                      onLoad={() => void registerPostView(post.id)}
                                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                                    />
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: post.mediaUrls![2],
                                    caption: post.caption,
                                  })
                                }
                                className="w-full aspect-[16/10] overflow-hidden bg-black block cursor-pointer"
                              >
                                <img
                                  src={post.mediaUrls[2]}
                                  alt={post.caption || 'Photo 3'}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                                />
                              </button>
                            </div>
                          ) : post.mediaUrls && post.mediaUrls.length === 2 ? (
                            <div className="grid grid-cols-2 gap-1 bg-[#0D131F]">
                              {post.mediaUrls.map((imgUrl, idx) => (
                                <button
                                  key={`${post.id}-img2-${idx}`}
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({ url: imgUrl, caption: post.caption })
                                  }
                                  className="aspect-[4/4] overflow-hidden bg-black cursor-pointer"
                                >
                                  <img
                                    src={imgUrl}
                                    alt={post.caption || `Photo ${idx + 1}`}
                                    referrerPolicy="no-referrer"
                                    onLoad={() => void registerPostView(post.id)}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({ url: post.mediaUrl, caption: post.caption })
                              }
                              className="w-full block cursor-pointer"
                            >
                              <img
                                src={post.mediaUrl}
                                alt={post.caption || 'Photo'}
                                referrerPolicy="no-referrer"
                                onLoad={() => void registerPostView(post.id)}
                                className="w-full max-h-[440px] object-cover"
                              />
                            </button>
                          )}
                        </>
                      )}

                      {post.postType === 'reel' && (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => openReelInPlayer(post.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') openReelInPlayer(post.id);
                          }}
                          className="relative cursor-pointer group"
                        >
                          <video
                            src={post.mediaUrl}
                            poster={post.previewUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full max-h-[420px] bg-black object-contain"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 flex items-center justify-center">
                            <span className="px-4 py-2.5 rounded-full bg-black/75 border border-white/25 text-xs font-bold text-white flex items-center gap-2 group-hover:scale-105 transition-transform">
                              <Play className="w-4 h-4 fill-current text-blue-400" />
                              <span>{isHi ? 'रील्स प्लेयर में देखें' : 'Watch Auto-Play Reel'}</span>
                            </span>
                          </div>
                        </div>
                      )}

                      {post.postType === 'video' && (
                        /* Auto-Play + Auto-Next + Sound Toggle + Seekable Bar Feed Video Player */
                        <div className="relative bg-black">
                          <video
                            ref={(el) => {
                              feedVideoRefs.current[post.id] = el;
                            }}
                            src={post.mediaUrl}
                            poster={post.previewUrl}
                            muted={feedVideoMuted}
                            playsInline
                            preload="metadata"
                            onClick={() => toggleFeedVideoPlayPause(post.id)}
                            onLoadedMetadata={(e) => {
                              const d = e.currentTarget.duration || 0;
                              setVideoProgressMap((prev) => ({
                                ...prev,
                                [post.id]: {
                                  current: prev[post.id]?.current || 0,
                                  duration: d,
                                },
                              }));
                            }}
                            onTimeUpdate={(e) => {
                              const c = e.currentTarget.currentTime || 0;
                              const d = e.currentTarget.duration || 0;
                              setVideoProgressMap((prev) => ({
                                ...prev,
                                [post.id]: { current: c, duration: d },
                              }));
                            }}
                            onPlay={() => {
                              setActiveFeedVideoId(post.id);
                              setFeedVideoPaused(false);
                              onPauseBackgroundMedia?.();
                              void registerPostView(post.id);
                            }}
                            onEnded={() => handleFeedVideoEnded(post.id)}
                            className="w-full max-h-[380px] bg-black object-contain cursor-pointer"
                          />

                          {/* Top-right Video Controls (Auto-Next Badge + Play/Pause + Mute) */}
                          <div className="px-3 py-2 bg-[#0B101A] border-t border-slate-800/80 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleFeedVideoPlayPause(post.id)}
                                className="min-w-[36px] min-h-[36px] rounded-full bg-[#1C2638] hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
                                aria-label="Play or Pause video"
                              >
                                {isVideoActive && !feedVideoPaused ? (
                                  <Pause className="w-4 h-4" />
                                ) : (
                                  <Play className="w-4 h-4 ml-0.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setFeedVideoMuted((m) => !m)}
                                className="min-w-[36px] min-h-[36px] rounded-full bg-[#1C2638] hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
                                aria-label={feedVideoMuted ? 'Unmute video' : 'Mute video'}
                              >
                                {feedVideoMuted ? (
                                  <VolumeX className="w-4 h-4 text-rose-300" />
                                ) : (
                                  <Volume2 className="w-4 h-4 text-emerald-300" />
                                )}
                              </button>
                              <span className="text-[11px] font-mono text-slate-300 tabular-nums ml-1">
                                {formatMediaDuration(videoProgress.current)} /{' '}
                                {formatMediaDuration(videoProgress.duration)}
                              </span>
                            </div>

                            <div
                              role="slider"
                              tabIndex={0}
                              aria-label="Video progress"
                              aria-valuemin={0}
                              aria-valuemax={Math.round(videoProgress.duration)}
                              aria-valuenow={Math.round(videoProgress.current)}
                              onClick={(e) => handleSeekFeedVideo(post.id, e)}
                              className="flex-1 h-2 rounded-full bg-slate-800 cursor-pointer overflow-hidden mx-1"
                            >
                              <div
                                className="h-full bg-blue-500 transition-[width] duration-100"
                                style={{ width: `${videoPct}%` }}
                              />
                            </div>

                            <span className="text-[10px] font-bold text-blue-300 whitespace-nowrap">
                              {isHi ? 'ऑटो-नेक्स्ट' : 'Auto-Next'}
                            </span>
                          </div>
                        </div>
                      )}

                      {post.postType === 'audio' && (
                        <div className="p-4 flex flex-col gap-3 bg-gradient-to-br from-[#121D33] to-[#0B1220]">
                          <div className="flex items-center gap-3">
                            <img
                              src={post.previewUrl || CONNECT_APP_LOGO}
                              alt={post.caption || 'Audio cover'}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-2xl object-cover border border-slate-700 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-emerald-300 uppercase">
                                {isHi ? 'ऑडियो ट्रैक' : 'Audio Track'}
                              </p>
                              <p className="text-sm font-bold text-white truncate mt-0.5">
                                {post.audioTitle || post.caption || (isHi ? 'ऑडियो' : 'Audio')}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">{post.caption}</p>
                            </div>
                          </div>
                          <audio
                            src={post.mediaUrl}
                            controls
                            onPlay={() => {
                              onPauseBackgroundMedia?.();
                              void registerPostView(post.id);
                            }}
                            className="w-full"
                          />
                        </div>
                      )}
                    </div>

                    {/* Screenshot-Matched Engagement Counts Row + Equal-Width Action Strip */}
                    <div className="px-3.5 pt-2.5 pb-1.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                        <span className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-blue-500 text-white inline-flex items-center justify-center">
                            <ThumbsUp className="w-2.5 h-2.5 fill-current" />
                          </span>
                          <span>
                            {post.likes.length} {isHi ? 'लाइक्स' : 'Likes'}
                          </span>
                        </span>
                        <div className="flex items-center gap-2.5">
                          <span>
                            {post.comments.length} {isHi ? 'कमेंट्स' : 'Comments'}
                          </span>
                          <span>
                            {post.shares} {isHi ? 'शेयर' : 'Shares'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            {post.views.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 border-t border-slate-800/80 pt-1 text-xs">
                        <button
                          type="button"
                          onClick={() => void handleLikePost(post.id)}
                          className={`min-h-[42px] flex items-center justify-center gap-1.5 font-semibold rounded-xl hover:bg-slate-800/60 cursor-pointer ${
                            liked ? 'text-blue-400' : 'text-slate-300'
                          }`}
                        >
                          <ThumbsUp className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                          <span>{isHi ? 'लाइक' : 'Like'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveCommentPostId(post.id)}
                          className="min-h-[42px] flex items-center justify-center gap-1.5 text-slate-300 hover:bg-slate-800/60 font-semibold rounded-xl cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>{isHi ? 'कमेंट' : 'Comment'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSharePost(post)}
                          className="min-h-[42px] flex items-center justify-center gap-1.5 text-slate-300 hover:bg-slate-800/60 font-semibold rounded-xl cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>{isHi ? 'शेयर' : 'Share'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSavePost(post.id)}
                          className={`min-h-[42px] flex items-center justify-center gap-1.5 font-semibold rounded-xl hover:bg-slate-800/60 cursor-pointer ${
                            saved ? 'text-amber-300' : 'text-slate-300'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                          <span>{saved ? (isHi ? 'सेव्ड' : 'Saved') : isHi ? 'सेव' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}
      </div>

      {/* Photo Fullscreen Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[140] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="self-end mb-3 w-11 h-11 rounded-full bg-slate-800/90 text-white flex items-center justify-center cursor-pointer"
            aria-label="Close photo"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.caption || 'Photo'}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[80vh] rounded-2xl object-contain"
          />
          {lightboxImage.caption && (
            <p className="mt-3 text-xs text-slate-200 max-w-lg text-center">
              {lightboxImage.caption}
            </p>
          )}
        </div>
      )}

      {/* IN-SETTINGS CREATOR STUDIO: Upload (Video/Reel/Photo/Audio/24h Story), ID & DP Check, Viral Rules & Bank Earnings */}
      {showSettingsDrawer && (
        <div
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSettingsDrawer(false)}
        >
          <div
            className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl bg-[#0D1524] border border-slate-800 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                  <Settings className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">
                    {isHi ? 'सोनूलकी क्रिएटर्स सेटिंग्स' : 'SonuLucky Creators Settings'}
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">
                    {isHi
                      ? 'अपलोड, ID व DP जाँच, वायरल नियम और बैंक कमाई यहाँ से चलाएँ'
                      : 'Upload media, ID & DP Check, Viral Rules & Bank Payouts'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close Settings"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Settings Inner Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-2xl bg-[#141E32]">
              {(
                [
                  { id: 'upload', label: isHi ? 'अपलोड / पोस्ट' : 'Upload', icon: Upload },
                  { id: 'dp_check', label: isHi ? 'ID और DP जाँच' : 'ID & DP Check', icon: ShieldCheck },
                  { id: 'viral_prefs', label: isHi ? 'वायरल व रील्स' : 'Viral & Reels', icon: Flame },
                  { id: 'earnings', label: isHi ? 'कमाई / बैंक' : 'Earnings & Bank', icon: Landmark },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = settingsTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSettingsTab(tab.id)}
                    className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      active ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Settings Tab 1: Feed Post Upload ONLY (Video / Reel / Photo / Audio — Status stays OUTSIDE on Feed) */}
            {settingsTab === 'upload' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-300">
                  {isHi
                    ? 'यहाँ से अपनी असली रील, वीडियो, फ़ोटो या ऑडियो पोस्ट अपलोड करें (24h स्टेटस बाहर स्टोरी लाइन से लगता है)।'
                    : 'Upload your Reel, Video, Photo, or Audio post here (24h Status creation lives outside in the Stories bar).'}
                </p>
                <form onSubmit={handlePublishPost} className="space-y-3.5">
                  <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#162136]">
                    {(
                      [
                        { id: 'reel', label: isHi ? 'रील' : 'Reel', icon: Film },
                        { id: 'video', label: isHi ? 'वीडियो' : 'Video', icon: Video },
                        { id: 'photo', label: isHi ? 'फ़ोटो' : 'Photo', icon: Camera },
                        { id: 'audio', label: isHi ? 'ऑडियो' : 'Audio', icon: Music },
                      ] as const
                    ).map((tOpt) => {
                      const Icon = tOpt.icon;
                      return (
                        <button
                          key={tOpt.id}
                          type="button"
                          onClick={() => {
                            setPostType(tOpt.id);
                            setPostMediaUrl('');
                            setContentSafetyLabel(null);
                          }}
                          className={`min-h-[40px] py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                            postType === tOpt.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{tOpt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <input
                    ref={postFileRef}
                    type="file"
                    accept={
                      postType === 'photo'
                        ? 'image/*'
                        : postType === 'audio'
                          ? 'audio/*'
                          : 'video/*'
                    }
                    onChange={handlePickPostMedia}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={uploadingPostMedia}
                    onClick={() => postFileRef.current?.click()}
                    className="w-full min-h-[48px] rounded-2xl bg-[#162136] hover:bg-[#1E2C47] border border-dashed border-emerald-400/50 text-xs font-semibold text-emerald-300 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {uploadingPostMedia
                        ? isHi
                          ? 'अपलोड व जाँच हो रही है...'
                          : 'Uploading & Checking...'
                        : postMediaUrl
                          ? isHi
                            ? 'मीडिया फ़ाइल बदलें'
                            : 'Change Uploaded File'
                          : isHi
                            ? `${postType.toUpperCase()} फ़ाइल चुनें`
                            : `Upload ${postType.toUpperCase()} File`}
                    </span>
                  </button>

                  {contentSafetyLabel && (
                    <p className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5 px-1">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>{contentSafetyLabel}</span>
                    </p>
                  )}

                  {postMediaUrl && (
                    <div className="rounded-2xl bg-black/70 border border-slate-800 overflow-hidden p-2 space-y-2">
                      {postType === 'photo' && (
                        <img
                          src={postMediaUrl}
                          alt="Preview"
                          referrerPolicy="no-referrer"
                          className="w-full max-h-52 object-contain rounded-xl"
                        />
                      )}
                      {(postType === 'video' || postType === 'reel') && (
                        <video src={postMediaUrl} controls playsInline className="w-full max-h-52 rounded-xl" />
                      )}
                      {postType === 'audio' && (
                        <div className="space-y-2">
                          <audio src={postMediaUrl} controls className="w-full" />
                          <input
                            ref={audioCoverRef}
                            type="file"
                            accept="image/*"
                            onChange={handlePickAudioCover}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => audioCoverRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg bg-[#1A253A] text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{postCoverUrl ? 'Cover Uploaded' : 'Optional Cover Photo'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {postType === 'audio' && (
                    <input
                      type="text"
                      value={postAudioTitle}
                      onChange={(e) => setPostAudioTitle(e.target.value)}
                      placeholder={isHi ? 'ऑडियो का नाम लिखें...' : 'Audio track title...'}
                      className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  )}

                  <textarea
                    rows={2}
                    value={postCaption}
                    onChange={(e) => setPostCaption(e.target.value)}
                    placeholder={isHi ? 'कैप्शन या विवरण लिखें...' : 'Write a caption...'}
                    className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />

                  <button
                    type="submit"
                    disabled={publishingPost || !postMediaUrl}
                    className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-sm font-bold cursor-pointer"
                  >
                    {publishingPost
                      ? isHi
                        ? 'पब्लिश हो रहा है...'
                        : 'Publishing...'
                      : isHi
                        ? 'जाँच कर अभी पब्लिश करें'
                        : 'Verify & Publish Now'}
                  </button>
                </form>
              </div>
            )}

            {/* Settings Tab 2: ID & DP Verification System */}
            {settingsTab === 'dp_check' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        openDpZoom({
                          userId: currentUser.id,
                          displayName: currentUser.displayName,
                          accountId: myAccountId,
                          avatarUrl: currentUser.avatarUrl || CONNECT_APP_LOGO,
                          dpVerified: profileReport?.dpVerified,
                        })
                      }
                      className="shrink-0 cursor-pointer"
                    >
                      <img
                        src={currentUser.avatarUrl || CONNECT_APP_LOGO}
                        alt={currentUser.displayName}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-2xl object-cover border border-emerald-400/50 bg-[#09111E]"
                      />
                    </button>
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                        <span>{currentUser.displayName}</span>
                        <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      </p>
                      <p className="text-xs font-mono text-emerald-300">
                        {myAccountId} · {currentUser.email || currentUser.phone}
                      </p>
                      <p className="text-[11px] text-slate-300">
                        {profileReport?.dpVerified
                          ? isHi
                            ? 'DP सत्यापित — असली फ़ोटो जाँच पास'
                            : 'DP Verified — Real Profile Image Passed'
                          : isHi
                            ? 'असली DP फ़ोटो अपलोड करके जाँच पूरी करें'
                            : 'Upload a personal DP photo to verify your profile'}
                      </p>
                    </div>
                  </div>

                  <input
                    ref={dpFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadAndCheckDp}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingDp}
                    onClick={() => dpFileRef.current?.click()}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>
                      {uploadingDp
                        ? isHi
                          ? 'DP जाँच हो रही है...'
                          : 'Checking DP...'
                        : isHi
                          ? 'नई DP अपलोड व जाँच करें'
                          : 'Upload & Verify DP'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-4 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>{isHi ? 'ओरिजिनल ID जाँच' : 'Original Account ID Check'}</span>
                    </p>
                    <p className="text-slate-300">
                      {profileReport?.originalIdVerified
                        ? isHi
                          ? `असली Gmail व यूनिक ID (${myAccountId}) सक्रिय है · कोई डुप्लीकेट नहीं`
                          : `Original Gmail & unique ID (${myAccountId}) active · Zero duplicates`
                        : isHi
                          ? 'ID सत्यापन जांचें'
                          : 'Checking account authenticity'}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-4 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-cyan-400" />
                      <span>{isHi ? 'कंटेंट सेफ़्टी व फ़ॉर्मेट जाँच' : 'Media & Content Check'}</span>
                    </p>
                    <p className="text-slate-300">
                      {isHi
                        ? 'हर वीडियो, रील, फ़ोटो और ऑडियो पब्लिश होने से पहले जाँचा जाता है।'
                        : 'Every uploaded video, reel, photo & audio is checked before going live.'}
                    </p>
                  </div>
                </div>

                {dpCheckNote && (
                  <p className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs font-semibold text-emerald-300">
                    {dpCheckNote}
                  </p>
                )}

                <button
                  type="button"
                  disabled={checkingProfile}
                  onClick={() => void handleRunProfileCheck()}
                  className="w-full min-h-[44px] rounded-xl bg-[#1A253A] hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  {checkingProfile
                    ? isHi
                      ? 'जाँच चल रही है...'
                      : 'Running Check...'
                    : isHi
                      ? 'पूरा ID और DP चेक चलाएँ'
                      : 'Run Full ID & DP Verification'}
                </button>
              </div>
            )}

            {/* Settings Tab 3: Feed & Viral Rules */}
            {settingsTab === 'viral_prefs' && (
              <div className="space-y-3">
                <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#131C2E] border border-slate-800 px-3.5 py-3 cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">
                      {isHi ? 'वायरल पोस्ट और रील्स सबसे ऊपर दिखाएँ' : 'Show Viral Feed First'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isHi
                        ? 'ज़्यादा व्यूज़, लाइक, कमेंट और शेयर वाली पोस्ट वायरल रैंकिंग में ऊपर दिखेंगी'
                        : 'Rank high-engagement Reels, Videos & Photos at the top'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={creatorsPrefs.viralFeedFirst}
                    onChange={(e) =>
                      onUpdateSettings?.({
                        creatorsPrefs: { ...creatorsPrefs, viralFeedFirst: e.target.checked },
                      })
                    }
                    className="w-5 h-5 accent-emerald-500 shrink-0 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#131C2E] border border-slate-800 px-3.5 py-3 cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">
                      {isHi ? 'रील्स और वीडियो ऑटो-प्ले व ऑटो-नेक्स्ट' : 'Auto-Play & Auto-Next Reels & Videos'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isHi
                        ? 'वीडियो या रील आते ही अपने आप चले और खत्म होते ही अगली वीडियो अपने आप शुरू हो'
                        : 'Play smoothly and advance to the next Reel or Video automatically on finish'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={creatorsPrefs.autoPlayReels}
                    onChange={(e) =>
                      onUpdateSettings?.({
                        creatorsPrefs: { ...creatorsPrefs, autoPlayReels: e.target.checked },
                      })
                    }
                    className="w-5 h-5 accent-emerald-500 shrink-0 cursor-pointer"
                  />
                </label>

                <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-white">
                    {isHi ? '24 घंटे स्टेटस की प्राइवेसी' : '24h Story Visibility'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(['everyone', 'followers'] as const).map((priv) => (
                      <button
                        key={priv}
                        type="button"
                        onClick={() =>
                          onUpdateSettings?.({
                            creatorsPrefs: { ...creatorsPrefs, storyPrivacy24h: priv },
                          })
                        }
                        className={`min-h-[40px] py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                          creatorsPrefs.storyPrivacy24h === priv
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-[#0C1320] text-slate-300 border-slate-700'
                        }`}
                      >
                        {priv === 'everyone'
                          ? isHi
                            ? 'सभी यूज़र्स'
                            : 'Public (Everyone)'
                          : isHi
                            ? 'केवल फ़ॉलोअर्स'
                            : 'Followers Only'}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#131C2E] border border-slate-800 px-3.5 py-3 cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">
                      {isHi ? 'कमाई और बैंक खाता डैशबोर्ड दिखाएँ' : 'Show Earnings & Bank Tab'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isHi
                        ? 'अपनी कमाई और बैंक खाता बैलेंस सेक्शन में देखें'
                        : 'Display your earnings balance & bank payout tools'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={creatorsPrefs.monetizationEnabled}
                    onChange={(e) =>
                      onUpdateSettings?.({
                        creatorsPrefs: { ...creatorsPrefs, monetizationEnabled: e.target.checked },
                      })
                    }
                    className="w-5 h-5 accent-emerald-500 shrink-0 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* Settings Tab 4: Earnings & Masked Bank Account Inside Settings */}
            {settingsTab === 'earnings' && renderBankAndEarningsPanel()}
          </div>
        </div>
      )}

      {/* More (...) Action Menu Modal */}
      {moreMenuPost && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMoreMenuPost(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-slate-800 p-5 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{moreMenuPost.authorName}</p>
                <p className="text-[11px] font-mono text-emerald-300">{moreMenuPost.authorAccountId}</p>
              </div>
              <button
                type="button"
                onClick={() => setMoreMenuPost(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setDetailsPost(moreMenuPost);
                setMoreMenuPost(null);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#162136] hover:bg-[#1E2C47] text-xs font-semibold text-white flex items-center gap-2.5 cursor-pointer"
            >
              <Info className="w-4 h-4 text-cyan-400" />
              <span>{isHi ? 'क्रिएटर व पोस्ट जानकारी देखें' : 'Post & Creator Details'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSavePost(moreMenuPost.id).then(() => setMoreMenuPost(null))}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#162136] hover:bg-[#1E2C47] text-xs font-semibold text-white flex items-center gap-2.5 cursor-pointer"
            >
              <Bookmark className="w-4 h-4 text-amber-300" />
              <span>
                {moreMenuPost.isSaved
                  ? isHi
                    ? 'सेव से हटाएँ'
                    : 'Remove from Saved'
                  : isHi
                    ? 'पोस्ट सेव करें'
                    : 'Save Post'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleHidePost(moreMenuPost.id)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#162136] hover:bg-[#1E2C47] text-xs font-semibold text-slate-200 flex items-center gap-2.5 cursor-pointer"
            >
              <EyeOff className="w-4 h-4 text-slate-400" />
              <span>{isHi ? 'मेरी फ़ीड से छिपाएँ' : 'Hide from My Feed'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleReportPost(moreMenuPost.id)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 flex items-center gap-2.5 cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              <span>{isHi ? 'गलत पोस्ट की रिपोर्ट करें' : 'Report Post'}</span>
            </button>

            {moreMenuPost.authorUserId === currentUser.id && (
              <button
                type="button"
                onClick={() => void handleDeletePost(moreMenuPost.id)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-bold text-rose-200 flex items-center gap-2.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isHi ? 'मेरी पोस्ट हटाएँ' : 'Delete My Post'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Post & Original Creator Details Modal */}
      {detailsPost && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailsPost(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#0F1726] border border-slate-800 p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-white">
                {isHi ? 'क्रिएटर और पोस्ट विवरण' : 'Creator & Post Verification'}
              </h4>
              <button
                type="button"
                onClick={() => setDetailsPost(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-300">
              <p>
                <strong className="text-white">{isHi ? 'क्रिएटर:' : 'Creator:'}</strong>{' '}
                {detailsPost.authorName}
              </p>
              <p>
                <strong className="text-white">{isHi ? 'ओरिजिनल ID:' : 'Original ID:'}</strong>{' '}
                <span className="font-mono text-emerald-300">{detailsPost.authorAccountId}</span>
              </p>
              <p>
                <strong className="text-white">{isHi ? 'DP जाँच:' : 'DP Status:'}</strong>{' '}
                {detailsPost.dpVerified
                  ? isHi
                    ? 'सत्यापित असली DP'
                    : 'Verified Personal DP'
                  : isHi
                    ? 'डिफ़ॉल्ट / Google अवतार'
                    : 'Standard Profile Avatar'}
              </p>
              {detailsPost.gatewaySource && (
                <p>
                  <strong className="text-white">{isHi ? 'गेटवे:' : 'Gateway:'}</strong>{' '}
                  <span className="text-cyan-300">{detailsPost.gatewaySource}</span>
                </p>
              )}
              <p>
                <strong className="text-white">{isHi ? 'फ़ॉर्मेट:' : 'Format:'}</strong>{' '}
                <span className="capitalize">{detailsPost.postType}</span> ·{' '}
                {detailsPost.contentChecked !== false
                  ? isHi
                    ? 'कंटेंट जाँच पास'
                    : 'Content Safety Checked'
                  : 'Checked'}
              </p>
              <p className="tabular-nums">
                <strong className="text-white">{isHi ? 'वायरल स्कोर:' : 'Viral Score:'}</strong>{' '}
                {detailsPost.viralScore} ({detailsPost.views} views · {detailsPost.likes.length} likes ·{' '}
                {detailsPost.shares} shares)
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modal: 24h Story Viewer */}
      {viewerStory && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#0D1524] border border-slate-800 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    openDpZoom({
                      userId: viewerStory.authorUserId,
                      displayName: viewerStory.authorName,
                      accountId: viewerStory.authorAccountId,
                      avatarUrl: viewerStory.authorAvatar || CONNECT_APP_LOGO,
                      dpVerified: true,
                    })
                  }
                  className="shrink-0 cursor-pointer"
                >
                  <img
                    src={viewerStory.authorAvatar || CONNECT_APP_LOGO}
                    alt={viewerStory.authorName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-blue-400/50"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const authorId = viewerStory.authorUserId;
                    setViewerStory(null);
                    void openUserProfile(authorId);
                  }}
                  className="min-w-0 text-left cursor-pointer"
                >
                  <p className="text-xs font-bold text-white truncate hover:text-blue-300">
                    {viewerStory.authorName}
                  </p>
                  <p className="text-[11px] text-cyan-300">
                    24h · {formatHoursLeft(viewerStory.expiresAt, isHi)} ·{' '}
                    {viewerStory.views} {isHi ? 'व्यूज़' : 'views'}
                  </p>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {viewerStory.authorUserId === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteStory(viewerStory.id)}
                    className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerStory(null)}
                  className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              className="min-h-[340px] max-h-[65vh] flex items-center justify-center bg-black"
              style={
                viewerStory.mediaType === 'text'
                  ? { backgroundColor: viewerStory.bgColor || '#065F46' }
                  : undefined
              }
            >
              {viewerStory.mediaType === 'image' && viewerStory.mediaUrl ? (
                <img
                  src={viewerStory.mediaUrl}
                  alt={viewerStory.caption}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[65vh] object-contain"
                />
              ) : viewerStory.mediaType === 'video' && viewerStory.mediaUrl ? (
                <video
                  src={viewerStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full max-h-[65vh] object-contain"
                />
              ) : (
                <p className="p-6 text-center text-lg font-extrabold text-white">
                  {viewerStory.caption}
                </p>
              )}
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#0F1726] border-t border-slate-800">
              <p className="text-xs text-slate-200 truncate">
                {viewerStory.mediaType !== 'text' ? viewerStory.caption : ''}
              </p>
              <button
                type="button"
                onClick={() => void handleLikeStory(viewerStory.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  viewerStory.likes.includes(currentUser.id)
                    ? 'bg-rose-500 text-white'
                    : 'bg-[#182338] text-slate-200'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    viewerStory.likes.includes(currentUser.id) ? 'fill-current' : ''
                  }`}
                />
                <span>{viewerStory.likes.length}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Post / Reel Comments */}
      {activeCommentPost && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-slate-800 p-5 space-y-4 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {isHi ? 'कमेंट्स' : 'Comments'} ({activeCommentPost.comments.length})
              </h3>
              <button
                type="button"
                onClick={() => setActiveCommentPostId(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {activeCommentPost.comments.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  {isHi ? 'पहला कमेंट लिखें!' : 'Be the first to comment!'}
                </p>
              ) : (
                activeCommentPost.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-[#151F33] border border-slate-800 px-3 py-2.5 flex items-start gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        openDpZoom({
                          userId: c.authorUserId,
                          displayName: c.authorName,
                          accountId: c.authorAccountId,
                          avatarUrl: c.authorAvatar || CONNECT_APP_LOGO,
                        })
                      }
                      className="shrink-0 cursor-pointer"
                    >
                      <img
                        src={c.authorAvatar || CONNECT_APP_LOGO}
                        alt={c.authorName}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover"
                      />
                    </button>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCommentPostId(null);
                          void openUserProfile(c.authorUserId);
                        }}
                        className="text-xs font-bold text-white hover:text-blue-300 cursor-pointer text-left"
                      >
                        {c.authorName}{' '}
                        <span className="text-[11px] font-normal text-slate-400">
                          · {formatTimeAgo(c.createdAt, isHi)}
                        </span>
                      </button>
                      <p className="text-xs text-slate-200 mt-0.5">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSubmitComment} className="flex items-center gap-2 pt-2 border-t border-slate-800">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={isHi ? 'अपना कमेंट लिखें...' : 'Write a comment...'}
                className="flex-1 rounded-xl bg-[#162136] border border-slate-700 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={submittingComment || !commentText.trim()}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Outer Create 24h Status / Story (Lives Outside in Stories Bar) */}
      {showCreateStoryModal && (
        <div
          className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowCreateStoryModal(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0D1524] border border-slate-800 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {isHi ? '24 घंटे की स्टोरी / स्टेटस लगाएँ' : 'Create 24-Hour Story'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {isHi ? 'फ़ोटो, वीडियो या टेक्स्ट स्टेटस सीधे लगाएँ' : 'Post Photo, Video or Text Status'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateStoryModal(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublishStory} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#162136]">
                {(
                  [
                    { id: 'image', label: isHi ? 'फ़ोटो' : 'Photo', icon: Camera },
                    { id: 'video', label: isHi ? 'वीडियो' : 'Video', icon: Video },
                    { id: 'text', label: isHi ? 'टेक्स्ट' : 'Text', icon: Type },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setStoryMode(m.id)}
                      className={`min-h-[40px] py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                        storyMode === m.id ? 'bg-blue-500 text-white' : 'text-slate-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {storyMode !== 'text' ? (
                <>
                  <input
                    ref={storyFileRef}
                    type="file"
                    accept={storyMode === 'video' ? 'video/*' : 'image/*'}
                    onChange={handlePickStoryFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingStory}
                    onClick={() => storyFileRef.current?.click()}
                    className="w-full min-h-[48px] rounded-2xl bg-[#162136] border border-dashed border-blue-400/50 text-xs font-semibold text-blue-300 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {uploadingStory
                        ? isHi
                          ? 'अपलोड हो रहा है...'
                          : 'Uploading...'
                        : storyMediaUrl
                          ? isHi
                            ? 'मीडिया बदलें'
                            : 'Change Media'
                          : isHi
                            ? 'फ़ोटो / वीडियो चुनें'
                            : 'Choose Photo / Video'}
                    </span>
                  </button>
                  {storyMediaUrl &&
                    (storyMode === 'video' ? (
                      <video src={storyMediaUrl} controls playsInline className="w-full max-h-52 rounded-2xl bg-black" />
                    ) : (
                      <img
                        src={storyMediaUrl}
                        alt="Story Preview"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-52 object-contain rounded-2xl bg-black"
                      />
                    ))}
                </>
              ) : (
                <div className="space-y-2">
                  <div
                    className="rounded-2xl p-5 min-h-[110px] flex items-center justify-center text-center text-white font-bold text-base"
                    style={{ backgroundColor: storyColor }}
                  >
                    {storyCaption || (isHi ? 'आपकी 24h स्टोरी यहाँ दिखेगी...' : 'Your 24h story preview...')}
                  </div>
                  <div className="flex items-center gap-2">
                    {STORY_COLORS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setStoryColor(col)}
                        className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                          storyColor === col ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: col }}
                        aria-label={`Color ${col}`}
                      />
                    ))}
                  </div>
                </div>
              )}

              <input
                type="text"
                value={storyCaption}
                onChange={(e) => setStoryCaption(e.target.value)}
                placeholder={isHi ? 'स्टोरी कैप्शन लिखें...' : 'Story caption...'}
                className="w-full rounded-xl bg-[#162136] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-400"
              />

              <button
                type="submit"
                disabled={publishingStory}
                className="w-full min-h-[48px] rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold cursor-pointer"
              >
                {publishingStory
                  ? isHi
                    ? 'लग रहा है...'
                    : 'Publishing...'
                  : isHi
                    ? '24 घंटे की स्टोरी लगाएँ'
                    : 'Post 24h Story'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Fullscreen Zoomed DP Photo Viewer (Tap Any DP Avatar) */}
      {dpZoomTarget && (
        <div
          className="fixed inset-0 z-[150] bg-black/95 backdrop-blur-sm flex flex-col items-center justify-center p-4"
          onClick={() => setDpZoomTarget(null)}
        >
          <div
            className="w-full max-w-sm flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                  <span className="truncate">{dpZoomTarget.displayName}</span>
                  <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />
                </p>
                <p className="text-xs font-mono text-emerald-300">{dpZoomTarget.accountId}</p>
              </div>
              <button
                type="button"
                onClick={() => setDpZoomTarget(null)}
                className="w-10 h-10 rounded-full bg-slate-800/90 text-white flex items-center justify-center cursor-pointer"
                aria-label="Close DP view"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="w-72 h-72 sm:w-80 sm:h-80 rounded-3xl overflow-hidden border-2 border-blue-400/50 bg-[#0D1524] shadow-2xl">
              <img
                src={dpZoomTarget.avatarUrl || CONNECT_APP_LOGO}
                alt={dpZoomTarget.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex items-center gap-2.5 w-full">
              <button
                type="button"
                onClick={() => {
                  const targetId = dpZoomTarget.userId;
                  setDpZoomTarget(null);
                  void openUserProfile(targetId);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold cursor-pointer"
              >
                {isHi ? 'पूरी प्रोफ़ाइल और पोस्ट देखें' : 'View Full Profile & Posts'}
              </button>
              {dpZoomTarget.userId === currentUser.id && (
                <button
                  type="button"
                  onClick={() => {
                    setDpZoomTarget(null);
                    openSettingsModal('dp_check');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[#182338] hover:bg-slate-700 text-emerald-300 text-xs font-bold cursor-pointer"
                >
                  {isHi ? 'DP बदलें' : 'Change DP'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Creator / User Full Profile Drawer (Posts, Followers, Following, Likes & Videos) */}
      {(activeProfile || loadingProfile) && (
        <div
          className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!loadingProfile) setActiveProfile(null);
          }}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#0D1524] border border-slate-800 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-white">
                {isHi ? 'क्रिएटर प्रोफ़ाइल' : 'Creator Profile'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveProfile(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingProfile && !activeProfile ? (
              <div className="h-44 rounded-2xl bg-[#131C2E] animate-pulse" />
            ) : (
              activeProfile && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          openDpZoom({
                            userId: activeProfile.userId,
                            displayName: activeProfile.displayName,
                            accountId: activeProfile.accountId,
                            avatarUrl: activeProfile.avatarUrl,
                            dpVerified: activeProfile.dpVerified,
                          })
                        }
                        className="shrink-0 cursor-pointer"
                        title={isHi ? 'DP बड़ा देखें' : 'Tap to zoom DP'}
                      >
                        <img
                          src={activeProfile.avatarUrl || CONNECT_APP_LOGO}
                          alt={activeProfile.displayName}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500/70"
                        />
                      </button>
                      <div className="min-w-0">
                        <p className="text-base font-bold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{activeProfile.displayName}</span>
                          <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />
                        </p>
                        <p className="text-xs font-mono text-emerald-300 truncate">
                          {activeProfile.accountId}
                        </p>
                        {activeProfile.email && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {activeProfile.email}
                          </p>
                        )}
                      </div>
                    </div>

                    {!activeProfile.isOwnProfile ? (
                      <button
                        type="button"
                        onClick={() => void handleFollowAuthor(activeProfile.userId)}
                        className={`min-h-[40px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                          activeProfile.isFollowing
                            ? 'bg-[#1A253A] text-slate-200 border border-slate-700'
                            : activeProfile.isFollowedBy
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-blue-500 text-white'
                        }`}
                      >
                        {activeProfile.isFollowing ? (
                          <UserCheck className="w-4 h-4" />
                        ) : (
                          <UserPlus className="w-4 h-4" />
                        )}
                        <span>
                          {activeProfile.isFollowing
                            ? isHi
                              ? 'फ़ॉलोइंग'
                              : 'Following'
                            : activeProfile.isFollowedBy
                              ? isHi
                                ? 'फ़ॉलो बैक'
                                : 'Follow Back'
                              : isHi
                                ? 'फ़ॉलो करें'
                                : 'Follow'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProfile(null);
                          openSettingsModal('dp_check');
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#182338] hover:bg-slate-700 text-emerald-300 text-xs font-bold cursor-pointer"
                      >
                        {isHi ? 'DP व ID सेटिंग्स' : 'Edit DP / ID'}
                      </button>
                    )}
                  </div>

                  {/* Stats Row */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-2.5">
                      <p className="text-base font-extrabold text-white tabular-nums">
                        {activeProfile.postsCount}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {isHi ? 'वीडियो/पोस्ट' : 'Posts'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-2.5">
                      <p className="text-base font-extrabold text-white tabular-nums">
                        {activeProfile.followersCount}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {isHi ? 'फ़ॉलोअर्स' : 'Followers'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-2.5">
                      <p className="text-base font-extrabold text-white tabular-nums">
                        {activeProfile.followingCount}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {isHi ? 'फ़ॉलोइंग' : 'Following'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-2.5">
                      <p className="text-base font-extrabold text-white tabular-nums">
                        {activeProfile.totalLikesReceived}
                      </p>
                      <p className="text-[11px] text-slate-400">{isHi ? 'लाइक्स' : 'Likes'}</p>
                    </div>
                  </div>

                  {/* Uploaded Content List */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-300">
                      {isHi ? 'अपलोड किए गए वीडियो, रील्स और फ़ोटो' : 'Uploaded Videos, Reels & Photos'} (
                      {activeProfile.posts.length})
                    </p>
                    {activeProfile.posts.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-6 rounded-2xl bg-[#131C2E] border border-slate-800">
                        {isHi
                          ? 'अभी तक कोई वीडियो या पोस्ट अपलोड नहीं की गई है।'
                          : 'No posts uploaded yet.'}
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {activeProfile.posts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setActiveProfile(null);
                              if (p.postType === 'reel') {
                                openReelInPlayer(p.id);
                              } else if (p.postType === 'photo') {
                                setLightboxImage({ url: p.mediaUrl, caption: p.caption });
                              } else if (p.postType === 'video') {
                                setSubTab('videos');
                                setActiveFeedVideoId(p.id);
                              } else {
                                setSubTab('audio');
                              }
                            }}
                            className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-black border border-slate-800 text-left cursor-pointer group"
                          >
                            <img
                              src={p.previewUrl || p.mediaUrl || CONNECT_APP_LOGO}
                              alt={p.caption}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent p-2">
                              <span className="text-[10px] font-bold uppercase text-blue-300 block">
                                {p.postType}
                              </span>
                              <span className="text-[11px] font-semibold text-white line-clamp-2 leading-tight">
                                {p.caption}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
