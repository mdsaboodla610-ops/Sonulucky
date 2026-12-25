import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCheck,
  Contact,
  Disc,
  ExternalLink,
  FileAudio,
  Image as ImageIcon,
  MapPin,
  Mic,
  Navigation,
  Paperclip,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Trash2,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaBlob } from '../lib/api.ts';
import LocationPickerModal from './LocationPickerModal.tsx';
import type {
  ChatFilter,
  ChatMessage,
  ChatThread,
  ContactCardPayload,
  GroupMemberEntry,
  LocationPayload,
  RegisteredContact,
  User,
  UserSettings,
} from '../types.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';

interface ChatsSectionProps {
  currentUser: User;
  chats: ChatThread[];
  activeChatId: string | null;
  searchQuery: string;
  onlinePhones: string[];
  settings: UserSettings;
  onSearchQueryChange: (q: string) => void;
  onSelectChat: (id: string | null) => void;
  onChatsUpdated: (updater: (prev: ChatThread[]) => ChatThread[]) => void;
  onStartCall: (peerName: string, peerPhone: string, callType: 'voice' | 'video') => void;
  onStartGroupCall: (
    groupTitle: string,
    participantPhones: string[],
    callType: 'voice' | 'video',
    targetChatId?: string
  ) => void;
  onOpenSettings?: () => void;
}

function formatChatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function renderTick(status: 'sent' | 'delivered' | 'read') {
  if (status === 'read') {
    return (
      <span title="Read (Blue Double Tick)" className="inline-flex items-center">
        <CheckCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span title="Delivered" className="inline-flex items-center">
        <CheckCheck className="w-3.5 h-3.5 text-slate-300 shrink-0" />
      </span>
    );
  }
  return (
    <span title="Sent (Single White Tick)" className="inline-flex items-center">
      <Check className="w-3.5 h-3.5 text-white shrink-0" />
    </span>
  );
}

export default function ChatsSection({
  currentUser,
  chats,
  activeChatId,
  searchQuery,
  onlinePhones,
  settings,
  onSearchQueryChange,
  onSelectChat,
  onChatsUpdated,
  onStartCall,
  onStartGroupCall,
  onOpenSettings,
}: ChatsSectionProps) {
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Registered Connect Directory & Device Contact Sync
  const [registeredContacts, setRegisteredContacts] = useState<RegisteredContact[]>([]);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  // New Chat / Group Modal
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newIsGroup, setNewIsGroup] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGroupPhones, setNewGroupPhones] = useState('');
  const [selectedGroupPhones, setSelectedGroupPhones] = useState<string[]>([]);
  const [creatingChat, setCreatingChat] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Share Contact Number Modal
  const [showContactShareModal, setShowContactShareModal] = useState(false);
  const [shareContactPhone, setShareContactPhone] = useState('');
  const [shareContactName, setShareContactName] = useState('');
  const [sharingContact, setSharingContact] = useState(false);
  const [shareContactError, setShareContactError] = useState<string | null>(null);

  // Poll / Voting Modal (Group & Chat Voting)
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [sendingPoll, setSendingPoll] = useState(false);

  // Group Members Manager Modal (supports up to 100,000 members with paginated search)
  const [showGroupMembersModal, setShowGroupMembersModal] = useState(false);
  const [groupMembers, setGroupMembers] = useState<GroupMemberEntry[]>([]);
  const [groupTotalMembers, setGroupTotalMembers] = useState(0);
  const [groupPage, setGroupPage] = useState(1);
  const [groupTotalPages, setGroupTotalPages] = useState(1);
  const [groupSearch, setGroupSearch] = useState('');
  const [groupBulkInput, setGroupBulkInput] = useState('');
  const [groupStrictRegistered, setGroupStrictRegistered] = useState(true);
  const [loadingGroupMembers, setLoadingGroupMembers] = useState(false);
  const [groupActionStatus, setGroupActionStatus] = useState<string | null>(null);

  // Location Picker Modal + Live GPS Watchers
  const [showLocationModal, setShowLocationModal] = useState(false);
  const liveWatchersRef = useRef<Map<string, number>>(new Map());
  const lastLivePushRef = useRef<Map<string, { at: number; lat: number; lng: number }>>(new Map());

  // Voice Note Recording
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Per-message AI states
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [analysisMap, setAnalysisMap] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!recording) {
      setRecordSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      for (const watchId of liveWatchersRef.current.values()) {
        navigator.geolocation?.clearWatch(watchId);
      }
      liveWatchersRef.current.clear();
    };
  }, []);

  const loadRegisteredContacts = async () => {
    try {
      const res = await apiFetch<{ contacts: RegisteredContact[] }>('/api/contacts/registered');
      setRegisteredContacts(res.contacts);
    } catch {
      // ignore
    }
  };

  const handleSyncDeviceContacts = async () => {
    setSyncStatus(null);
    const navContacts = (navigator as any).contacts;
    if (!navContacts || typeof navContacts.select !== 'function') {
      setSyncStatus(
        'Phone Contact Picker is available on supported Android/mobile browsers. Enter any registered 10-digit Connect number below.'
      );
      return;
    }
    setSyncingContacts(true);
    try {
      const picked = (await navContacts.select(['name', 'tel'], { multiple: true })) as Array<{
        name?: string[];
        tel?: string[];
      }>;
      const rawPhones: string[] = [];
      for (const entry of picked) {
        for (const t of entry.tel || []) {
          if (t) rawPhones.push(t);
        }
      }
      if (rawPhones.length === 0) {
        setSyncStatus('No phone numbers selected from device contacts.');
        return;
      }
      const res = await apiFetch<{ contacts: RegisteredContact[] }>('/api/contacts/lookup', {
        method: 'POST',
        body: JSON.stringify({ phones: rawPhones }),
      });
      const registeredMatches = res.contacts.filter(
        (c) => c.isRegistered && c.phone !== currentUser.phone
      );
      if (registeredMatches.length > 0) {
        setRegisteredContacts((prev) => {
          const map = new Map<string, RegisteredContact>();
          for (const item of [...registeredMatches, ...prev]) {
            map.set(item.phone, item);
          }
          return Array.from(map.values());
        });
        setSyncStatus(
          `Synced ${rawPhones.length} phone number(s) · ${registeredMatches.length} registered on Connect.`
        );
      } else {
        setSyncStatus(
          `Checked ${rawPhones.length} phone number(s) · none are registered on Connect yet.`
        );
      }
    } catch {
      setSyncStatus('Contact sync cancelled.');
    } finally {
      setSyncingContacts(false);
    }
  };

  useEffect(() => {
    if (showNewChatModal || showContactShareModal) {
      void loadRegisteredContacts();
    }
  }, [showNewChatModal, showContactShareModal]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filter === 'unread' && chat.unreadCount === 0) return false;
      if (filter === 'favourites' && !chat.isFavourite) return false;
      if (filter === 'groups' && !chat.isGroup) return false;
      if (!q) return true;
      const inTitle = chat.title.toLowerCase().includes(q);
      const inPhone = chat.peerPhone.toLowerCase().includes(q);
      const inLast = chat.lastMessageText.toLowerCase().includes(q);
      const inMessages = chat.messages.some((m) => m.text.toLowerCase().includes(q));
      return inTitle || inPhone || inLast || inMessages;
    });
  }, [chats, filter, searchQuery]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.messages.length]);

  const loadGroupMembers = async (chatId: string, pageNum = 1, query = '') => {
    setLoadingGroupMembers(true);
    try {
      const res = await apiFetch<{
        members: GroupMemberEntry[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/groups/${chatId}/members?page=${pageNum}&limit=50&q=${encodeURIComponent(query)}`);
      setGroupMembers(res.members);
      setGroupTotalMembers(res.total);
      setGroupPage(res.page);
      setGroupTotalPages(res.totalPages);
    } catch (err: any) {
      setGroupActionStatus(err?.message || 'Could not load group members.');
    } finally {
      setLoadingGroupMembers(false);
    }
  };

  useEffect(() => {
    if (showGroupMembersModal && activeChat?.isGroup) {
      void loadGroupMembers(activeChat.id, groupPage, groupSearch);
    }
  }, [showGroupMembersModal, activeChat?.id, groupPage, groupSearch]);

  const handleOpenChat = async (chat: ChatThread) => {
    onSelectChat(chat.id);
    if (chat.unreadCount > 0) {
      try {
        const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${chat.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ unreadCount: 0 }),
        });
        onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
      } catch {
        // ignore read sync error
      }
    }
  };

  const submitTextMessage = async () => {
    if (!activeChat || !messageText.trim() || sending) return;
    const text = messageText.trim();
    setMessageText('');
    setSending(true);
    setChatError(null);
    try {
      const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${activeChat.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text, mediaType: 'text' }),
      });
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
    } catch (err: any) {
      setChatError(err?.message || 'Failed to send message.');
      setMessageText(text);
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTextMessage();
  };

  const startLiveLocationWatcher = (
    chatId: string,
    messageId: string,
    initialLocation: LocationPayload
  ) => {
    if (!navigator.geolocation || !initialLocation.isLive || !initialLocation.liveExpiresAt) return;
    const expiresAtMs = new Date(initialLocation.liveExpiresAt).getTime();

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        if (settings.liveLocationGuard && Date.now() >= expiresAtMs) {
          navigator.geolocation.clearWatch(watchId);
          liveWatchersRef.current.delete(messageId);
          try {
            await apiFetch(`/api/chats/${chatId}/messages/${messageId}/location`, {
              method: 'PATCH',
              body: JSON.stringify({
                location: { ...initialLocation, isLive: false, updatedAt: new Date().toISOString() },
              }),
            });
          } catch {
            // ignore
          }
          return;
        }

        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const last = lastLivePushRef.current.get(messageId);
        const now = Date.now();
        if (last && now - last.at < 12000 && Math.abs(last.lat - lat) < 0.00025 && Math.abs(last.lng - lng) < 0.00025) {
          return;
        }
        lastLivePushRef.current.set(messageId, { at: now, lat, lng });

        let nextLoc: LocationPayload = {
          ...initialLocation,
          lat,
          lng,
          updatedAt: new Date().toISOString(),
        };
        try {
          const rev = await apiFetch<LocationPayload>(`/api/location/reverse?lat=${lat}&lng=${lng}`);
          nextLoc = {
            ...nextLoc,
            address: rev.address || nextLoc.address,
            area: rev.area || nextLoc.area,
            city: rev.city || nextLoc.city,
            state: rev.state || nextLoc.state,
            pinCode: rev.pinCode && rev.pinCode !== '000000' ? rev.pinCode : nextLoc.pinCode,
          };
        } catch {
          // keep previous address/pinCode with updated coordinates
        }

        try {
          const updated = await apiFetch<{ chat: ChatThread }>(
            `/api/chats/${chatId}/messages/${messageId}/location`,
            {
              method: 'PATCH',
              body: JSON.stringify({ location: nextLoc }),
            }
          );
          onChatsUpdated((prev) => prev.map((c) => (c.id === updated.chat.id ? updated.chat : c)));
        } catch {
          // ignore transient live sync errors
        }
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    liveWatchersRef.current.set(messageId, watchId);
  };

  const handleStopLiveLocation = async (chatId: string, msg: ChatMessage) => {
    const watchId = liveWatchersRef.current.get(msg.id);
    if (watchId !== undefined) {
      navigator.geolocation?.clearWatch(watchId);
      liveWatchersRef.current.delete(msg.id);
    }
    if (!msg.location) return;
    try {
      const updated = await apiFetch<{ chat: ChatThread }>(
        `/api/chats/${chatId}/messages/${msg.id}/location`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            location: { ...msg.location, isLive: false, updatedAt: new Date().toISOString() },
          }),
        }
      );
      onChatsUpdated((prev) => prev.map((c) => (c.id === updated.chat.id ? updated.chat : c)));
    } catch {
      // ignore
    }
  };

  const handleSendLocation = async (location: LocationPayload) => {
    if (!activeChat) return;
    setSending(true);
    setChatError(null);
    try {
      const label = location.area || location.city || 'Location Pin';
      const summaryText = `${location.isLive ? 'Live Location' : 'Location'}: ${label} (PIN ${location.pinCode})`;
      const res = await apiFetch<{ chat: ChatThread; message?: ChatMessage }>(
        `/api/chats/${activeChat.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            text: summaryText,
            mediaType: 'location',
            location,
          }),
        }
      );
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
      const sentMsg = res.message || res.chat.messages[res.chat.messages.length - 1];
      if (location.isLive && sentMsg) {
        startLiveLocationWatcher(activeChat.id, sentMsg.id, location);
      }
    } catch (err: any) {
      setChatError(err?.message || 'Failed to send location.');
      throw err;
    } finally {
      setSending(false);
    }
  };

  const handleSendContactCard = async (contact: ContactCardPayload) => {
    if (!activeChat) return;
    setSharingContact(true);
    setShareContactError(null);
    try {
      const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${activeChat.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text: `Shared Contact: ${contact.name} (${contact.phone})`,
          mediaType: 'contact',
          contactCard: contact,
        }),
      });
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
      setShowContactShareModal(false);
      setShareContactPhone('');
      setShareContactName('');
    } catch (err: any) {
      setShareContactError(err?.message || 'Could not share contact.');
    } finally {
      setSharingContact(false);
    }
  };

  const handleShareCustomContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = shareContactPhone.trim();
    const digits = raw.replace(/\D/g, '');
    const isEmailOrId = raw.includes('@') || /^sl-/i.test(raw);
    if (!isEmailOrId && digits.length < 10) {
      setShareContactError('Enter a registered Gmail ID, SL Account ID, or 10-digit number.');
      return;
    }
    setSharingContact(true);
    setShareContactError(null);
    try {
      const lookupRes = await apiFetch<{ contacts: RegisteredContact[] }>('/api/contacts/lookup', {
        method: 'POST',
        body: JSON.stringify({ phones: [isEmailOrId ? raw.toLowerCase() : digits.slice(-10)] }),
      });
      const match = lookupRes.contacts[0];
      if (!match || !match.isRegistered) {
        setShareContactError('Only registered sonuluckyapp users can be shared.');
        setSharingContact(false);
        return;
      }
      await handleSendContactCard({
        name: shareContactName.trim() || match.displayName,
        phone: match.phone,
        avatarUrl: match.avatarUrl,
        isRegistered: true,
      });
    } catch (err: any) {
      setShareContactError(err?.message || 'Contact verification failed.');
      setSharingContact(false);
    }
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeChat) return;
    setSending(true);
    setChatError(null);
    try {
      const uploaded = await uploadMediaBlob(file, file.type);
      const mediaType: 'image' | 'audio' | 'video' = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'video';
      const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${activeChat.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text: file.name,
          mediaType,
          mediaUrl: uploaded.url,
          mediaName: file.name,
        }),
      });
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
    } catch (err: any) {
      setChatError(err?.message || 'Attachment upload failed.');
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (!activeChat) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setSending(true);
        try {
          const uploaded = await uploadMediaBlob(blob, blob.type);
          const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${activeChat.id}/messages`, {
            method: 'POST',
            body: JSON.stringify({
              text: 'Voice Note',
              mediaType: 'audio',
              mediaUrl: uploaded.url,
              mediaName: 'Voice Note',
            }),
          });
          onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
        } catch (err: any) {
          setChatError(err?.message || 'Voice note failed to send.');
        } finally {
          setSending(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setChatError('Microphone permission is required to record voice notes.');
    }
  };

  const handleTranscribe = async (msg: ChatMessage) => {
    if (!activeChat || !msg.mediaUrl) return;
    setTranscribingId(msg.id);
    try {
      const res = await apiFetch<{ transcript: string }>('/api/ai/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: msg.mediaUrl,
          chatId: activeChat.id,
          messageId: msg.id,
        }),
      });
      onChatsUpdated((prev) =>
        prev.map((c) =>
          c.id !== activeChat.id
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msg.id ? { ...m, transcript: res.transcript } : m
                ),
              }
        )
      );
    } catch (err: any) {
      setChatError(err?.message || 'Transcription failed.');
    } finally {
      setTranscribingId(null);
    }
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    const content = msg.transcript || msg.text;
    if (!content.trim()) return;
    setSpeakingId(msg.id);
    try {
      const res = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: content, voiceName: settings.aiVoiceName }),
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      await audio.play();
    } catch (err: any) {
      setSpeakingId(null);
      setChatError(err?.message || 'Speech playback failed.');
    }
  };

  const handleAnalyzeImage = async (msg: ChatMessage) => {
    if (!msg.mediaUrl) return;
    setAnalyzingId(msg.id);
    try {
      const res = await apiFetch<{ analysis: string }>('/api/ai/analyze-image', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: msg.mediaUrl,
          prompt: 'Describe key details in this photo clearly.',
        }),
      });
      setAnalysisMap((prev) => ({ ...prev, [msg.id]: res.analysis }));
    } catch (err: any) {
      setChatError(err?.message || 'Image analysis failed.');
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleToggleFavourite = async (chat: ChatThread) => {
    try {
      const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${chat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavourite: !chat.isFavourite }),
      });
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
    } catch {
      // ignore
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    try {
      await apiFetch(`/api/chats/${chatId}`, { method: 'DELETE' });
      onChatsUpdated((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChatId === chatId) onSelectChat(null);
    } catch {
      // ignore
    }
  };

  const handleOpenDirectRegistered = async (contact: RegisteredContact) => {
    setCreatingChat(true);
    setModalError(null);
    try {
      const res = await apiFetch<{ chat: ChatThread }>('/api/chats', {
        method: 'POST',
        body: JSON.stringify({
          title: contact.displayName,
          peerPhone: contact.phone,
          isGroup: false,
        }),
      });
      onChatsUpdated((prev) => [res.chat, ...prev.filter((c) => c.id !== res.chat.id)]);
      onSelectChat(res.chat.id);
      setShowNewChatModal(false);
    } catch (err: any) {
      setModalError(err?.message || 'Could not open conversation.');
    } finally {
      setCreatingChat(false);
    }
  };

  const toggleSelectedGroupPhone = (phone: string) => {
    setSelectedGroupPhones((prev) =>
      prev.includes(phone) ? prev.filter((p) => p !== phone) : [...prev, phone]
    );
  };

  const handleCreateChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingChat(true);
    setModalError(null);
    try {
      const typedMembers = newGroupPhones
        .split(/[\s,;|\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const members = newIsGroup
        ? Array.from(new Set([...selectedGroupPhones, ...typedMembers]))
        : undefined;
      const rawSingle = newPhone.trim();
      let formattedSingle = rawSingle;
      if (!newIsGroup) {
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawSingle);
        const isAccountId = /^sl-[a-z0-9]+$/i.test(rawSingle);
        if (!isEmail && !isAccountId) {
          const digitsOnly = rawSingle.replace(/\D/g, '');
          if (digitsOnly.length < 7 || digitsOnly.length > 15) {
            setModalError('Enter a valid Gmail ID (e.g. friend@gmail.com), SL Account ID, or mobile number.');
            setCreatingChat(false);
            return;
          }
          formattedSingle = rawSingle.startsWith('+')
            ? `+${digitsOnly}`
            : `${currentUser.dialCode || '+91'} ${digitsOnly}`;
        } else {
          formattedSingle = rawSingle.toLowerCase();
        }
      }
      const res = await apiFetch<{ chat: ChatThread }>('/api/chats', {
        method: 'POST',
        body: JSON.stringify({
          title: newIsGroup
            ? newName.trim() || 'Connect Group'
            : formattedSingle,
          peerPhone: newIsGroup ? members?.[0] || currentUser.phone : formattedSingle,
          isGroup: newIsGroup,
          memberPhones: members,
        }),
      });
      onChatsUpdated((prev) => [res.chat, ...prev.filter((c) => c.id !== res.chat.id)]);
      onSelectChat(res.chat.id);
      setShowNewChatModal(false);
      setNewName('');
      setNewPhone('');
      setNewGroupPhones('');
      setSelectedGroupPhones([]);
    } catch (err: any) {
      setModalError(err?.message || 'Could not create chat.');
    } finally {
      setCreatingChat(false);
    }
  };

  const handleSendPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat) return;
    const question = pollQuestion.trim();
    const cleaned = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!question || cleaned.length < 2) return;
    setSendingPoll(true);
    try {
      const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${activeChat.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text: question,
          mediaType: 'poll',
          poll: {
            question,
            allowMultiple: pollAllowMultiple,
            options: cleaned.map((text, idx) => ({ id: `opt_${idx + 1}`, text, votes: [] })),
          },
        }),
      });
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
      setShowPollModal(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollAllowMultiple(false);
    } catch (err: any) {
      setChatError(err?.message || 'Could not create poll.');
    } finally {
      setSendingPoll(false);
    }
  };

  const handleVotePoll = async (chatId: string, messageId: string, optionId: string) => {
    try {
      const res = await apiFetch<{ chat: ChatThread }>(
        `/api/chats/${chatId}/messages/${messageId}/vote`,
        {
          method: 'POST',
          body: JSON.stringify({ optionId }),
        }
      );
      onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
    } catch {
      // ignore
    }
  };

  const handleBulkAddGroupMembers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat?.isGroup || !groupBulkInput.trim()) return;
    const phones = groupBulkInput
      .split(/[\s,;|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (phones.length === 0) return;
    setLoadingGroupMembers(true);
    setGroupActionStatus(null);
    try {
      const res = await apiFetch<{
        added: number;
        duplicatesSkipped: number;
        invalidSkipped: number;
        unregisteredSkipped: number;
        totalCount: number;
        capacityReached: boolean;
        chat?: ChatThread;
      }>(`/api/groups/${activeChat.id}/members/bulk`, {
        method: 'POST',
        body: JSON.stringify({ phones, strictRegistered: groupStrictRegistered }),
      });
      if (res.chat) {
        onChatsUpdated((prev) => prev.map((c) => (c.id === res.chat!.id ? res.chat! : c)));
      }
      setGroupBulkInput('');
      setGroupActionStatus(
        `Added ${res.added} real member(s) · Total: ${res.totalCount.toLocaleString()} · Duplicates skipped: ${res.duplicatesSkipped}${
          res.unregisteredSkipped ? ` · Unregistered skipped: ${res.unregisteredSkipped}` : ''
        }${res.invalidSkipped ? ` · Invalid/fake skipped: ${res.invalidSkipped}` : ''}`
      );
      await loadGroupMembers(activeChat.id, 1, groupSearch);
    } catch (err: any) {
      setGroupActionStatus(err?.message || 'Failed to add members.');
      setLoadingGroupMembers(false);
    }
  };

  const handleRemoveGroupMember = async (phone: string) => {
    if (!activeChat?.isGroup) return;
    try {
      const res = await apiFetch<{ totalCount: number }>(
        `/api/groups/${activeChat.id}/members`,
        {
          method: 'DELETE',
          body: JSON.stringify({ phone }),
        }
      );
      onChatsUpdated((prev) =>
        prev.map((c) =>
          c.id === activeChat.id
            ? {
                ...c,
                memberPhones: c.memberPhones.filter((p) => p !== phone),
                memberCount: res.totalCount,
              }
            : c
        )
      );
      await loadGroupMembers(activeChat.id, groupPage, groupSearch);
    } catch (err: any) {
      setGroupActionStatus(err?.message || 'Could not remove member.');
    }
  };

  const activeFontSize = settings.chatPrefs?.fontSize || settings.fontSize;
  const activeWallpaper = settings.chatPrefs?.chatWallpaper || settings.chatWallpaper;

  const textSizeClass =
    activeFontSize === 'small'
      ? 'text-xs'
      : activeFontSize === 'large'
        ? 'text-base'
        : 'text-sm';

  const wallpaperBgClass =
    activeWallpaper === 'aurora'
      ? 'bg-gradient-to-b from-[#08131E] via-[#09101E] to-[#080D16]'
      : activeWallpaper === 'slate'
        ? 'bg-[#0C1320]'
        : 'bg-[#080D16]';

  const isActivePeerOnline = Boolean(
    activeChat && !activeChat.isGroup && onlinePhones.includes(activeChat.peerPhone)
  );

  return (
    <div className="relative flex-1 flex flex-col lg:flex-row h-full min-h-0 overflow-hidden">
      {/* Left Column: Filter Tabs, Search Bar, Chat List */}
      <div
        className={`${
          activeChat ? 'hidden lg:flex' : 'flex'
        } flex-col w-full lg:w-[390px] xl:w-[420px] shrink-0 border-r border-slate-800/80 bg-[#0B111E] h-full min-h-0`}
      >
        <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: 'Unread' },
                { id: 'favourites', label: 'Favourites' },
                { id: 'groups', label: 'Groups' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#151E30] text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-[#151E30] border border-slate-800 hover:border-emerald-500/50 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
              title="Chats Settings"
              aria-label="Chats Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Search Input */}
        <div className="px-4 pb-3">
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#141D2E] border border-slate-800 px-3.5 py-2.5 focus-within:border-emerald-500/60 transition-colors">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search Connect chats, numbers, or messages..."
              className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Chat List */}
        <div className="flex-1 overflow-y-auto px-3 pb-24 lg:pb-6 space-y-2">
          {filteredChats.length === 0 ? (
            <div className="mt-10 text-center px-6 py-8 rounded-2xl border border-dashed border-slate-800 bg-[#101827]">
              <p className="text-sm font-medium text-slate-300">No Connect chats yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Tap &ldquo;New Chat / Contact&rdquo; below to message any registered Gmail ID or SL Account ID, or start a group up to 100,000 members.
              </p>
            </div>
          ) : (
            filteredChats.map((chat) => {
              const isSelected = chat.id === activeChatId;
              const isPeerOnline = !chat.isGroup && onlinePhones.includes(chat.peerPhone);
              const lastMsg = chat.messages[chat.messages.length - 1];
              const isMyLastMessage = !lastMsg || lastMsg.senderPhone === currentUser.phone;
              const totalCount = chat.memberCount ?? chat.memberPhones.length;

              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => void handleOpenChat(chat)}
                  className={`w-full text-left flex items-center gap-3.5 p-3 rounded-2xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#172338] border-emerald-500/40'
                      : 'bg-[#121A2A] hover:bg-[#162033] border-slate-800/80'
                  }`}
                >
                  <div className="relative shrink-0">
                    <img
                      src={chat.avatarUrl || CONNECT_APP_LOGO}
                      alt={chat.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-2xl object-cover bg-[#09111E]"
                    />
                    {chat.isGroup ? (
                      <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center border-2 border-[#121A2A]">
                        <Users className="w-3 h-3" />
                      </span>
                    ) : isPeerOnline ? (
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[#121A2A]"
                        title="Online"
                      />
                    ) : null}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {chat.title}{' '}
                        <span className="text-xs font-normal text-slate-400 tabular-nums">
                          {chat.isGroup ? `(${totalCount.toLocaleString()})` : `(${chat.peerPhone})`}
                        </span>
                      </p>
                      <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {formatChatTime(chat.lastMessageAt)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-400 truncate flex items-center gap-1">
                        {isMyLastMessage && renderTick(chat.lastMessageStatus)}
                        <span className="truncate">{chat.lastMessageText}</span>
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {chat.isFavourite && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />}
                        {chat.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-bold flex items-center justify-center tabular-nums">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Floating Action Button */}
        <div className="p-4 pt-0 lg:pb-4 absolute bottom-20 right-4 lg:static z-20 flex justify-end">
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setShowNewChatModal(true);
            }}
            className="min-h-[48px] px-5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs tracking-wide uppercase flex items-center gap-2 shadow-lg shadow-emerald-950/60 transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Chat / Contact</span>
          </button>
        </div>
      </div>

      {/* Right Column: Active Conversation Thread */}
      <div
        className={`${
          activeChat ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col ${wallpaperBgClass} h-full min-h-0`}
      >
        {!activeChat ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <img
              src={CONNECT_APP_LOGO}
              alt="Connect"
              className="w-16 h-16 rounded-2xl object-cover border border-emerald-500/40 mb-4"
            />
            <h2 className="text-lg font-semibold text-white">Welcome to Connect</h2>
            <p className="text-sm text-slate-400 max-w-sm mt-1.5">
              Message real registered numbers with Single White &amp; Blue Double ticks, share locations with auto PIN codes, send photos, videos, contact numbers, call recordings, or host 10-person HD calls.
            </p>
            <button
              type="button"
              onClick={() => setShowNewChatModal(true)}
              className="mt-5 px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              Start New Chat
            </button>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0D1422] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectChat(null)}
                  className="lg:hidden min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-300 cursor-pointer"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="relative shrink-0">
                  <img
                    src={activeChat.avatarUrl || CONNECT_APP_LOGO}
                    alt={activeChat.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl object-cover bg-[#09111E]"
                  />
                  {isActivePeerOnline && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#0D1422]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-white truncate">{activeChat.title}</h2>
                  <p className="text-xs text-slate-400 tabular-nums truncate flex items-center gap-1.5">
                    <span>
                      {activeChat.isGroup
                        ? `${(activeChat.memberCount ?? activeChat.memberPhones.length).toLocaleString()} members (Max 100k)`
                        : activeChat.peerPhone}
                    </span>
                    {isActivePeerOnline && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-emerald-400 font-semibold">Online</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeChat.isGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setGroupPage(1);
                      setGroupSearch('');
                      setGroupActionStatus(null);
                      setShowGroupMembersModal(true);
                    }}
                    className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-[#151F32] hover:bg-slate-800 text-emerald-300 flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer"
                    title="Manage Group Members (Up to 100,000)"
                  >
                    <Users className="w-4 h-4" />
                    <span className="hidden sm:inline">
                      {(activeChat.memberCount ?? activeChat.memberPhones.length).toLocaleString()}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (activeChat.isGroup) {
                      onStartGroupCall(
                        activeChat.title,
                        activeChat.memberPhones.filter((p) => p !== currentUser.phone).slice(0, 9),
                        'voice',
                        activeChat.id
                      );
                    } else {
                      onStartCall(activeChat.title, activeChat.peerPhone, 'voice');
                    }
                  }}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-emerald-400 flex items-center justify-center transition-colors cursor-pointer"
                  title={activeChat.isGroup ? 'Group Voice Call (Up to 10)' : 'Voice Call'}
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeChat.isGroup) {
                      onStartGroupCall(
                        activeChat.title,
                        activeChat.memberPhones.filter((p) => p !== currentUser.phone).slice(0, 9),
                        'video',
                        activeChat.id
                      );
                    } else {
                      onStartCall(activeChat.title, activeChat.peerPhone, 'video');
                    }
                  }}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-cyan-400 flex items-center justify-center transition-colors cursor-pointer"
                  title={activeChat.isGroup ? 'Group Video Call (Up to 10)' : 'Video Call'}
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleFavourite(activeChat)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
                  title="Toggle Favourite"
                >
                  <Star
                    className={`w-4 h-4 ${
                      activeChat.isFavourite ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteChat(activeChat.id)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#151F32] hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer"
                  title="Delete Chat"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Message Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {activeChat.messages.map((msg) => {
                const isMine = msg.senderPhone === currentUser.phone;
                const loc = msg.location;
                const card = msg.contactCard;
                const isLiveActive = Boolean(
                  loc?.isLive &&
                    (!loc.liveExpiresAt || new Date(loc.liveExpiresAt).getTime() > Date.now())
                );
                const miniMapUrl = loc
                  ? `https://www.openstreetmap.org/export/embed.html?bbox=${loc.lng - 0.006}%2C${
                      loc.lat - 0.006
                    }%2C${loc.lng + 0.006}%2C${loc.lat + 0.006}&layer=mapnik&marker=${loc.lat}%2C${loc.lng}`
                  : '';

                return (
                  <div key={msg.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 border ${
                        isMine
                          ? 'bg-emerald-600/20 border-emerald-500/30 text-slate-100'
                          : 'bg-[#131C2D] border-slate-800 text-slate-100'
                      }`}
                    >
                      {activeChat.isGroup && !isMine && (
                        <p className="text-[11px] font-semibold text-emerald-400 mb-1">
                          {msg.senderName} · {msg.senderPhone}
                        </p>
                      )}

                      {msg.mediaType === 'image' && msg.mediaUrl && (
                        <div className="mb-2 space-y-2">
                          <img
                            src={msg.mediaUrl}
                            alt={msg.mediaName || 'Shared photo'}
                            referrerPolicy="no-referrer"
                            className="rounded-xl max-h-64 w-auto object-cover border border-slate-700/60"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAnalyzeImage(msg)}
                            disabled={analyzingId === msg.id}
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>{analyzingId === msg.id ? 'Analyzing photo...' : 'Analyze Photo'}</span>
                          </button>
                          {analysisMap[msg.id] && (
                            <p className="text-xs text-cyan-100 bg-cyan-950/50 border border-cyan-500/30 rounded-xl p-2.5">
                              {analysisMap[msg.id]}
                            </p>
                          )}
                        </div>
                      )}

                      {msg.mediaType === 'video' && msg.mediaUrl && (
                        <video
                          src={msg.mediaUrl}
                          controls
                          className="mb-2 rounded-xl max-h-64 w-full bg-black"
                        />
                      )}

                      {(msg.mediaType === 'audio' || msg.mediaType === 'call_recording') && msg.mediaUrl && (
                        <div className="mb-2 space-y-2">
                          {msg.mediaType === 'call_recording' && (
                            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] font-bold text-rose-300">
                              <Disc className="w-3 h-3" />
                              <span>{msg.mediaName || 'Connect Call Recording'}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            <FileAudio className="w-4 h-4 text-emerald-400 shrink-0" />
                            <audio src={msg.mediaUrl} controls className="h-8 max-w-[230px]" />
                          </div>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => void handleTranscribe(msg)}
                              disabled={transcribingId === msg.id}
                              className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                            >
                              {transcribingId === msg.id
                                ? 'Transcribing...'
                                : msg.transcript
                                  ? 'Re-transcribe'
                                  : 'Transcribe Audio'}
                            </button>
                          </div>
                          {msg.transcript && (
                            <p className="text-xs text-slate-200 bg-slate-900/70 border border-slate-700/60 rounded-xl p-2.5">
                              {msg.transcript}
                            </p>
                          )}
                        </div>
                      )}

                      {msg.mediaType === 'contact' && card && (
                        <div className="mb-2 rounded-xl bg-[#0D1626] border border-cyan-500/30 p-3 min-w-[230px] space-y-2.5">
                          <div className="flex items-center gap-3">
                            <img
                              src={card.avatarUrl || CONNECT_APP_LOGO}
                              alt={card.name}
                              className="w-10 h-10 rounded-full object-cover border border-cyan-400/40 bg-[#09111E]"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">{card.name}</p>
                              <p className="text-xs text-cyan-300 font-mono tabular-nums">{card.phone}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenDirectRegistered({
                                  phone: card.phone,
                                  displayName: card.name,
                                  avatarUrl: card.avatarUrl || CONNECT_APP_LOGO,
                                  isRegistered: true,
                                })
                              }
                              className="flex-1 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-bold cursor-pointer"
                            >
                              Message
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartCall(card.name, card.phone, 'voice')}
                              className="flex-1 py-1.5 rounded-lg bg-[#182438] text-emerald-300 border border-emerald-500/30 text-[11px] font-bold cursor-pointer"
                            >
                              Call
                            </button>
                          </div>
                        </div>
                      )}

                      {msg.mediaType === 'location' && loc && (
                        <div className="mb-2 space-y-2 min-w-[240px] sm:min-w-[280px]">
                          <div className="relative h-36 rounded-xl overflow-hidden border border-slate-700/70 bg-black">
                            <iframe
                              title="Shared Location Map"
                              src={miniMapUrl}
                              className="w-full h-full border-0 pointer-events-none"
                            />
                            <div className="absolute top-2 left-2 flex items-center gap-1.5">
                              {isLiveActive && (
                                <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold flex items-center gap-1 shadow">
                                  <Radio className="w-3 h-3 animate-pulse" />
                                  <span>LIVE</span>
                                </span>
                              )}
                              {loc.pinCode && loc.pinCode !== '000000' && (
                                <span className="px-2 py-0.5 rounded-md bg-[#090F1A]/90 border border-emerald-500/50 text-emerald-300 font-mono text-[10px] font-bold shadow">
                                  PIN {loc.pinCode}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-emerald-300 flex items-center gap-1">
                                <Navigation className="w-3.5 h-3.5" />
                                <span>{loc.area || loc.city || 'Location Shared'}</span>
                              </span>
                              <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">
                                PIN: {loc.pinCode}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 leading-snug">{loc.address}</p>
                            <div className="flex items-center justify-between gap-2 pt-1">
                              <a
                                href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=16/${loc.lat}/${loc.lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 underline"
                              >
                                <span>Open Full Map</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              {isMine && isLiveActive && (
                                <button
                                  type="button"
                                  onClick={() => void handleStopLiveLocation(activeChat.id, msg)}
                                  className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-semibold cursor-pointer"
                                >
                                  Stop Live
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {msg.mediaType === 'poll' && msg.poll && (() => {
                        const totalVotes = msg.poll.options.reduce(
                          (sum, o) => sum + (Array.isArray(o.votes) ? o.votes.length : 0),
                          0
                        );
                        return (
                          <div className="min-w-[230px] sm:min-w-[270px] space-y-2.5">
                            <div className="flex items-start gap-2">
                              <BarChart3 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-sm font-bold text-white leading-snug">
                                  {msg.poll.question}
                                </p>
                                <p className="text-[10px] text-slate-400">
                                  {msg.poll.allowMultiple ? 'Select one or more' : 'Tap to vote'} · {totalVotes}{' '}
                                  vote{totalVotes === 1 ? '' : 's'}
                                </p>
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              {msg.poll.options.map((opt) => {
                                const voters = Array.isArray(opt.votes) ? opt.votes : [];
                                const voted = voters.includes(currentUser.phone);
                                const pct = totalVotes > 0 ? Math.round((voters.length / totalVotes) * 100) : 0;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => void handleVotePoll(activeChat.id, msg.id, opt.id)}
                                    className={`relative w-full text-left rounded-xl border px-3 py-2 overflow-hidden transition-colors cursor-pointer ${
                                      voted
                                        ? 'border-emerald-400/70 bg-emerald-500/15'
                                        : 'border-slate-700/80 bg-[#0D1626] hover:border-slate-500'
                                    }`}
                                  >
                                    <div
                                      className={`absolute inset-y-0 left-0 transition-all ${
                                        voted ? 'bg-emerald-500/25' : 'bg-slate-600/20'
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                    <div className="relative flex items-center justify-between gap-2 text-xs">
                                      <span className="font-medium text-white flex items-center gap-1.5 min-w-0">
                                        {voted && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                                        <span className="truncate">{opt.text}</span>
                                      </span>
                                      <span className="text-[11px] font-semibold text-emerald-300 tabular-nums shrink-0">
                                        {voters.length} ({pct}%)
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {msg.text && msg.mediaType === 'text' && (
                        <p className={`${textSizeClass} whitespace-pre-wrap break-words leading-relaxed`}>
                          {msg.text}
                        </p>
                      )}

                      <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] text-slate-400 tabular-nums">
                        {msg.text && msg.mediaType !== 'location' && msg.mediaType !== 'contact' && (
                          <button
                            type="button"
                            onClick={() => void handleSpeakMessage(msg)}
                            disabled={speakingId === msg.id}
                            className="hover:text-emerald-300 transition-colors cursor-pointer"
                            title="Listen aloud"
                          >
                            <Volume2 className={`w-3.5 h-3.5 ${speakingId === msg.id ? 'text-emerald-400' : ''}`} />
                          </button>
                        )}
                        <span>{formatChatTime(msg.createdAt)}</span>
                        {isMine && renderTick(msg.status)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {chatError && (
              <div className="mx-4 mb-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300 flex items-center justify-between">
                <span>{chatError}</span>
                <button type="button" onClick={() => setChatError(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSendText}
              className="p-3 pb-20 lg:pb-3 border-t border-slate-800/80 bg-[#0D1422] flex items-center gap-1.5 sm:gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,audio/*"
                onChange={handleAttachFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-w-[38px] min-h-[44px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Attach photo, video, or audio"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowLocationModal(true)}
                className="min-w-[38px] min-h-[44px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-emerald-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Send Location + Auto PIN Code"
              >
                <MapPin className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShareContactError(null);
                  setShowContactShareModal(true);
                }}
                className="min-w-[38px] min-h-[44px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-cyan-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Share Verified Contact Number"
              >
                <Contact className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowPollModal(true)}
                className="min-w-[38px] min-h-[44px] rounded-xl bg-[#151F32] hover:bg-slate-800 text-amber-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Create Voting Poll"
              >
                <BarChart3 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => void toggleVoiceRecording()}
                className={`min-w-[38px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  recording
                    ? 'bg-rose-500 text-white'
                    : 'bg-[#151F32] hover:bg-slate-800 text-slate-300'
                }`}
                title={recording ? 'Stop recording' : 'Record voice note'}
              >
                {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
              </button>

              {recording ? (
                <div className="flex-1 px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-200 tabular-nums">
                  Recording voice note... {recordSeconds}s (tap stop to send)
                </div>
              ) : (
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !settings.enterToSend) {
                      e.preventDefault();
                    }
                  }}
                  placeholder={`Message ${activeChat.title}...`}
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#151F32] border border-slate-800 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              )}

              <button
                type="submit"
                disabled={sending || !messageText.trim()}
                className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Location Picker Modal */}
      {showLocationModal && (
        <LocationPickerModal
          onClose={() => setShowLocationModal(false)}
          onSendLocation={handleSendLocation}
        />
      )}

      {/* Share Contact Number Modal */}
      {showContactShareModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#0F1726] border border-slate-800 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Contact className="w-5 h-5 text-cyan-400" />
                <span>Share Registered Number</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowContactShareModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {registeredContacts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-300">Tap Registered Contact to Share</p>
                <div className="max-h-44 overflow-y-auto space-y-1.5">
                  {registeredContacts.map((c) => (
                    <button
                      key={c.phone}
                      type="button"
                      disabled={sharingContact}
                      onClick={() =>
                        void handleSendContactCard({
                          name: c.displayName,
                          phone: c.phone,
                          avatarUrl: c.avatarUrl,
                          isRegistered: true,
                        })
                      }
                      className="w-full flex items-center justify-between gap-3 rounded-xl bg-[#162133] hover:bg-[#1D2B42] border border-slate-800 px-3 py-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={c.avatarUrl || CONNECT_APP_LOGO}
                          alt={c.displayName}
                          className="w-8 h-8 rounded-full object-cover"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{c.displayName}</p>
                          <p className="text-[11px] text-cyan-300 font-mono tabular-nums">{c.phone}</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-400">Send</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleShareCustomContact} className="space-y-3 pt-2 border-t border-slate-800">
              <p className="text-xs font-semibold text-slate-300">Or Enter Real Registered Mobile</p>
              <input
                type="text"
                value={shareContactName}
                onChange={(e) => setShareContactName(e.target.value)}
                placeholder="Contact label (optional)"
                className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
              />
              <input
                type="text"
                maxLength={120}
                value={shareContactPhone}
                onChange={(e) => setShareContactPhone(e.target.value.slice(0, 120))}
                placeholder="Gmail ID or SL Account ID"
                required
                className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2 text-sm text-white font-mono focus:outline-none focus:border-cyan-500"
              />
              {shareContactError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
                  {shareContactError}
                </p>
              )}
              <button
                type="submit"
                disabled={sharingContact}
                className="w-full min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                {sharingContact ? 'Verifying & Sending...' : 'Verify & Share Contact'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Group Members Manager Modal (Up to 100,000 Members) */}
      {showGroupMembersModal && activeChat?.isGroup && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-3xl bg-[#0F1726] border border-slate-800 p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-400" />
                  <span>{activeChat.title} Members</span>
                </h3>
                <p className="text-xs text-slate-400">
                  {groupTotalMembers.toLocaleString()} / 100,000 capacity · Your number ({currentUser.phone}) included
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupMembersModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkAddGroupMembers} className="space-y-2.5 rounded-2xl bg-[#131C2D] border border-slate-800 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-300">
                  Add Members by Gmail ID or Account ID (comma separated)
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={groupStrictRegistered}
                    onChange={(e) => setGroupStrictRegistered(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Registered users only</span>
                </label>
              </div>
              <textarea
                rows={2}
                value={groupBulkInput}
                onChange={(e) => setGroupBulkInput(e.target.value)}
                placeholder="Enter Gmail IDs or SL Account IDs..."
                className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={loadingGroupMembers || !groupBulkInput.trim()}
                className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 text-slate-950 font-bold text-xs cursor-pointer"
              >
                {loadingGroupMembers ? 'Verifying & Adding...' : 'Add Verified Members'}
              </button>
              {groupActionStatus && (
                <p className="text-[11px] text-emerald-300">{groupActionStatus}</p>
              )}
            </form>

            <div className="flex items-center gap-2 rounded-xl bg-[#162133] border border-slate-800 px-3 py-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={groupSearch}
                onChange={(e) => {
                  setGroupPage(1);
                  setGroupSearch(e.target.value);
                }}
                placeholder="Search members by name or phone..."
                className="flex-1 bg-transparent text-xs text-white focus:outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[150px]">
              {groupMembers.map((m) => (
                <div
                  key={m.phone}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#131C2D] border border-slate-800 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={m.avatarUrl || CONNECT_APP_LOGO}
                      alt={m.displayName}
                      className="w-8 h-8 rounded-full object-cover"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                        <span>{m.displayName}</span>
                        {m.isCreator && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                            Admin
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums">{m.phone}</p>
                    </div>
                  </div>
                  {!m.isCreator && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveGroupMember(m.phone)}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer"
                      title="Remove Member"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {groupTotalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-400 pt-1 border-t border-slate-800">
                <button
                  type="button"
                  disabled={groupPage <= 1}
                  onClick={() => setGroupPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg bg-[#162133] disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="tabular-nums">
                  Page {groupPage} of {groupTotalPages}
                </span>
                <button
                  type="button"
                  disabled={groupPage >= groupTotalPages}
                  onClick={() => setGroupPage((p) => Math.min(groupTotalPages, p + 1))}
                  className="px-3 py-1 rounded-lg bg-[#162133] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: New Chat / Contact */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#0F1726] border border-slate-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-400" />
                <span>New Chat / Group</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#172133]">
              <button
                type="button"
                onClick={() => {
                  setNewIsGroup(false);
                  setModalError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  !newIsGroup ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Direct Gmail / ID Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewIsGroup(true);
                  setModalError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  newIsGroup ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Group (Up to 100k)
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {newIsGroup
                      ? `Select Registered Members (${selectedGroupPhones.length} checked)`
                      : 'Registered Connect Users'}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => void handleSyncDeviceContacts()}
                  disabled={syncingContacts}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingContacts ? 'animate-spin' : ''}`} />
                  <span>Sync Phone Contacts</span>
                </button>
              </div>

              {syncStatus && (
                <p className="text-[11px] text-cyan-200 bg-cyan-500/10 border border-cyan-500/30 rounded-xl px-3 py-2">
                  {syncStatus}
                </p>
              )}

              {registeredContacts.length === 0 ? (
                <p className="text-[11px] text-slate-400 rounded-xl bg-[#162133] border border-slate-800 px-3 py-2.5">
                  Other registered Connect users will appear here automatically. You can also enter their Gmail ID or SL Account ID below.
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {registeredContacts.map((c) =>
                    newIsGroup ? (
                      <label
                        key={c.phone}
                        className={`w-full flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 cursor-pointer transition-colors ${
                          selectedGroupPhones.includes(c.phone)
                            ? 'bg-emerald-500/15 border-emerald-500/50'
                            : 'bg-[#162133] hover:bg-[#1E2C45] border-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={selectedGroupPhones.includes(c.phone)}
                            onChange={() => toggleSelectedGroupPhone(c.phone)}
                            className="accent-emerald-500 w-4 h-4 shrink-0"
                          />
                          <img
                            src={c.avatarUrl || CONNECT_APP_LOGO}
                            alt={c.displayName}
                            className="w-8 h-8 rounded-full object-cover"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{c.displayName}</p>
                            <p className="text-[11px] text-emerald-300 font-mono tabular-nums">{c.phone}</p>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-400">
                          {selectedGroupPhones.includes(c.phone) ? 'Selected' : 'Add'}
                        </span>
                      </label>
                    ) : (
                      <button
                        key={c.phone}
                        type="button"
                        disabled={creatingChat}
                        onClick={() => void handleOpenDirectRegistered(c)}
                        className="w-full flex items-center justify-between gap-2.5 rounded-xl bg-[#162133] hover:bg-[#1E2C45] border border-slate-800 px-3 py-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={c.avatarUrl || CONNECT_APP_LOGO}
                            alt={c.displayName}
                            className="w-8 h-8 rounded-full object-cover"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{c.displayName}</p>
                            <p className="text-[11px] text-emerald-300 font-mono tabular-nums">{c.phone}</p>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-400">Chat</span>
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleCreateChat} className="space-y-4">
              {newIsGroup ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Group Name
                    </label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Family / Friends Group"
                      required
                      className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Add Member Gmail IDs or Numbers (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={newGroupPhones}
                      onChange={(e) => setNewGroupPhones(e.target.value)}
                      placeholder="Comma-separated Gmail IDs or SL Account IDs..."
                      className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Friend&apos;s Gmail ID or Account ID
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value.slice(0, 120))}
                    placeholder="e.g. friend@gmail.com or SL-A1B2C3D4"
                    required
                    className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              {modalError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
                  {modalError}
                </p>
              )}

              <button
                type="submit"
                disabled={creatingChat}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                {creatingChat
                  ? 'Creating...'
                  : newIsGroup
                    ? 'Create Group'
                    : 'Open Conversation'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create Voting Poll */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSendPoll}
            className="w-full max-w-md rounded-3xl bg-[#0F1726] border border-slate-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-amber-400" />
                <span>Create Poll / Voting</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Question</label>
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a question..."
                required
                className="w-full rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">Options</label>
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Option ${idx + 1}`}
                    required={idx < 2}
                    className="flex-1 rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                      className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer pt-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Option</span>
                </button>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pollAllowMultiple}
                onChange={(e) => setPollAllowMultiple(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
              <span>Allow multiple answers</span>
            </label>

            <button
              type="submit"
              disabled={
                sendingPoll ||
                !pollQuestion.trim() ||
                pollOptions.filter((o) => o.trim()).length < 2
              }
              className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {sendingPoll ? 'Sending Poll...' : 'Send Poll'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
