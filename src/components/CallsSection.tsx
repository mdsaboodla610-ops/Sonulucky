import React, { useEffect, useState } from 'react';
import {
  Disc,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Send,
  Users,
  Video,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { CallRecord, ChatThread, RegisteredContact } from '../types.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';

interface CallsSectionProps {
  chats: ChatThread[];
  onlinePhones: string[];
  refreshSignal?: number;
  onStartCall: (peerName: string, peerPhone: string, callType: 'voice' | 'video') => void;
  onStartGroupCall: (
    groupTitle: string,
    participantPhones: string[],
    callType: 'voice' | 'video',
    targetChatId?: string
  ) => void;
  onShareRecordingToChat: (chatId: string, recordingUrl: string, label: string) => Promise<void>;
}

function formatCallDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function CallsSection({
  chats,
  onlinePhones,
  refreshSignal = 0,
  onStartCall,
  onStartGroupCall,
  onShareRecordingToChat,
}: CallsSectionProps) {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [registeredContacts, setRegisteredContacts] = useState<RegisteredContact[]>([]);
  const [selectedGroupPhones, setSelectedGroupPhones] = useState<string[]>([]);
  const [groupCallTitle, setGroupCallTitle] = useState('');
  const [dialInput, setDialInput] = useState('');
  const [sharingCallId, setSharingCallId] = useState<string | null>(null);
  const [shareTargetChatId, setShareTargetChatId] = useState<Record<string, string>>({});
  const [sharedFeedback, setSharedFeedback] = useState<string | null>(null);

  const loadCallsAndContacts = async () => {
    try {
      const [callsRes, contactsRes] = await Promise.all([
        apiFetch<{ calls: CallRecord[] }>('/api/calls'),
        apiFetch<{ contacts: RegisteredContact[] }>('/api/contacts/registered'),
      ]);
      setCalls(callsRes.calls);
      setRegisteredContacts(contactsRes.contacts);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadCallsAndContacts();
  }, [refreshSignal]);

  const toggleGroupParticipant = (phone: string) => {
    setSelectedGroupPhones((prev) => {
      if (prev.includes(phone)) return prev.filter((p) => p !== phone);
      if (prev.length >= 9) return prev; // creator + 9 = 10 participants
      return [...prev, phone];
    });
  };

  const handleSendRecording = async (call: CallRecord) => {
    if (!call.recordingUrl) return;
    const targetId = shareTargetChatId[call.id] || chats[0]?.id;
    if (!targetId) return;
    setSharingCallId(call.id);
    try {
      await onShareRecordingToChat(
        targetId,
        call.recordingUrl,
        `Call Recording: ${call.peerName} (${formatCallDuration(call.durationSec)})`
      );
      setSharedFeedback('Call recording shared to chat!');
      window.setTimeout(() => setSharedFeedback(null), 3000);
    } finally {
      setSharingCallId(null);
    }
  };

  const directContacts = chats.filter((c) => !c.isGroup);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24 lg:pb-8 space-y-6 max-w-5xl mx-auto w-full">
      {/* Direct Mobile Dialer */}
      <div className="rounded-3xl bg-[#11192A] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-emerald-400" />
              <span>Dial Connect Number</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Real WebRTC Audio &amp; Video calls with live ringtone, call recording, and clear voice
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={120}
            value={dialInput}
            onChange={(e) => setDialInput(e.target.value.slice(0, 120))}
            placeholder="Gmail ID or SL Account ID (e.g. friend@gmail.com)"
            className="flex-1 rounded-xl bg-[#172133] border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            disabled={!dialInput.trim()}
            onClick={() => onStartCall(dialInput.trim(), dialInput.trim().toLowerCase(), 'voice')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 flex items-center justify-center cursor-pointer"
            title="Voice Call"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!dialInput.trim()}
            onClick={() => onStartCall(dialInput.trim(), dialInput.trim().toLowerCase(), 'video')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 flex items-center justify-center cursor-pointer"
            title="Video Call"
          >
            <Video className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Group Call Card (6–10 Participants) */}
      <section className="rounded-3xl bg-[#11192A] border border-emerald-500/25 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-400" />
              <span>Group Audio &amp; Video Call (6–10 People)</span>
            </h3>
            <p className="text-xs text-slate-400">
              Select up to 9 registered Connect contacts ({selectedGroupPhones.length + 1}/10 selected) for a multi-person HD call
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedGroupPhones.length === 0}
              onClick={() =>
                onStartGroupCall(
                  groupCallTitle.trim() || `Connect Group Call (${selectedGroupPhones.length + 1})`,
                  selectedGroupPhones,
                  'voice'
                )
              }
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Group Audio</span>
            </button>
            <button
              type="button"
              disabled={selectedGroupPhones.length === 0}
              onClick={() =>
                onStartGroupCall(
                  groupCallTitle.trim() || `Connect Group Video (${selectedGroupPhones.length + 1})`,
                  selectedGroupPhones,
                  'video'
                )
              }
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Group Video</span>
            </button>
          </div>
        </div>

        <input
          type="text"
          value={groupCallTitle}
          onChange={(e) => setGroupCallTitle(e.target.value)}
          placeholder="Optional Group Call Room Name (e.g. Family Meetup)"
          className="w-full rounded-xl bg-[#162133] border border-slate-700 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
        />

        {registeredContacts.length === 0 ? (
          <p className="text-xs text-slate-400">
            Other registered Connect contacts will appear here once they sign in with their Gmail ID.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
            {registeredContacts.map((c) => {
              const selected = selectedGroupPhones.includes(c.phone);
              const isOnline = onlinePhones.includes(c.phone);
              return (
                <button
                  key={c.phone}
                  type="button"
                  onClick={() => toggleGroupParticipant(c.phone)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-500/20 border-emerald-400 text-white'
                      : 'bg-[#162133] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <img
                    src={c.avatarUrl || CONNECT_APP_LOGO}
                    alt={c.displayName}
                    className="w-8 h-8 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate">{c.displayName}</p>
                    <p className="text-[10px] text-slate-400 font-mono truncate flex items-center gap-1">
                      <span>{c.phone}</span>
                      {isOnline && <span className="text-emerald-400">· Online</span>}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Contacts Quick Call */}
      {directContacts.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-300">Contacts</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {directContacts.slice(0, 8).map((c) => {
              const isOnline = onlinePhones.includes(c.peerPhone);
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#11192A] border border-slate-800 p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <img
                        src={c.avatarUrl || CONNECT_APP_LOGO}
                        alt={c.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover bg-[#09111E]"
                      />
                      {isOnline && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#11192A]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{c.title}</p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                        <span>{c.peerPhone}</span>
                        {isOnline && <span className="text-emerald-400 font-sans font-semibold">· Online</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartCall(c.title, c.peerPhone, 'voice')}
                      className="w-9 h-9 rounded-xl bg-[#172236] hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 flex items-center justify-center cursor-pointer"
                      title="Voice Call"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(c.title, c.peerPhone, 'video')}
                      className="w-9 h-9 rounded-xl bg-[#172236] hover:bg-cyan-500 hover:text-slate-950 text-cyan-400 flex items-center justify-center cursor-pointer"
                      title="Video Call"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Call History & Call Recordings */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-300">Recent Call History &amp; Recordings</h3>
          {sharedFeedback && <span className="text-xs text-emerald-400">{sharedFeedback}</span>}
        </div>
        {calls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-[#101827] p-6 text-center text-xs text-slate-400">
            No recent calls yet. Enter a Gmail ID or SL Account ID above, or start a 6–10 person group call.
          </div>
        ) : (
          <div className="space-y-2">
            {calls.map((call) => (
              <div
                key={call.id}
                className="rounded-2xl bg-[#11192A] border border-slate-800 px-4 py-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        call.direction === 'missed'
                          ? 'bg-rose-500/15 text-rose-400'
                          : 'bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      {call.direction === 'missed' ? (
                        <PhoneMissed className="w-4 h-4" />
                      ) : call.direction === 'incoming' ? (
                        <PhoneIncoming className="w-4 h-4" />
                      ) : (
                        <PhoneOutgoing className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">{call.peerName}</p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums">
                        {call.peerPhone} · {call.callType.replace('_', ' ')}
                        {call.participantCount ? ` (${call.participantCount} people)` : ''} ·{' '}
                        {formatCallDuration(call.durationSec)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {new Date(call.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                {call.recordingUrl && (
                  <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Disc className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <audio src={call.recordingUrl} controls className="h-8 max-w-[240px]" />
                    </div>
                    {chats.length > 0 && (
                      <div className="flex items-center gap-2">
                        <select
                          value={shareTargetChatId[call.id] || chats[0]?.id || ''}
                          onChange={(e) =>
                            setShareTargetChatId((prev) => ({ ...prev, [call.id]: e.target.value }))
                          }
                          className="rounded-lg bg-[#162133] border border-slate-700 px-2 py-1 text-xs text-slate-200"
                        >
                          {chats.map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              {ch.title}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={sharingCallId === call.id}
                          onClick={() => void handleSendRecording(call)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>{sharingCallId === call.id ? 'Sending...' : 'Send to Chat'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
