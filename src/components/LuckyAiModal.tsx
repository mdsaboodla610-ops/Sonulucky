import React, { useRef, useState } from 'react';
import { Bolt, ExternalLink, Globe, Send, Sparkles, Volume2, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { GroundingSource } from '../types.ts';

interface LuckyAiModalProps {
  assistantName?: string;
  voiceName?: string;
  onClose: () => void;
}

interface ThreadMsg {
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
}

export default function LuckyAiModal({
  assistantName = 'Connect AI',
  voiceName = 'Kore',
  onClose,
}: LuckyAiModalProps) {
  const [messages, setMessages] = useState<ThreadMsg[]>([
    {
      role: 'model',
      text: `Namaste! I am ${assistantName}. Ask any question, translate messages, or tap Search to fetch live web information on demand.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'search' | 'fast'>('fast');
  const [loading, setLoading] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const userMsg: ThreadMsg = { role: 'user', text: input.trim() };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await apiFetch<{ text: string; sources: GroundingSource[] }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          mode,
        }),
      });
      setMessages((prev) => [...prev, { role: 'model', text: res.text, sources: res.sources }]);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err: any) {
      setError(
        err?.message ||
          `${assistantName} is temporarily busy due to high request volume. Please try again in a few seconds.`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSpeak = async (text: string, idx: number) => {
    if (!text.trim()) return;
    setSpeakingIdx(idx);
    try {
      const res = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: text.slice(0, 800), voiceName }),
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audio.onended = () => setSpeakingIdx(null);
      audio.onerror = () => setSpeakingIdx(null);
      await audio.play();
    } catch (err: any) {
      setSpeakingIdx(null);
      setError(err?.message || 'Voice playback unavailable right now.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl h-[82vh] rounded-3xl bg-[#0D1522] border border-cyan-500/30 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">{assistantName}</h3>
              <p className="text-[11px] text-slate-400">
                Voice: {voiceName} · On-Demand Smart Assistant
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-0.5 rounded-xl bg-[#162133] border border-slate-800">
              <button
                type="button"
                onClick={() => setMode('fast')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                  mode === 'fast' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                <Bolt className="w-3 h-3" />
                <span>Fast</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('search')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                  mode === 'search' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>Search</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                  m.role === 'user'
                    ? 'bg-emerald-600/25 border border-emerald-500/30 text-white'
                    : 'bg-[#141E30] border border-slate-800 text-slate-100'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.role === 'model' && (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => void handleSpeak(m.text, idx)}
                      disabled={speakingIdx === idx}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{speakingIdx === idx ? 'Speaking...' : 'Listen'}</span>
                    </button>
                  </div>
                )}
                {m.sources && m.sources.length > 0 && (
                  <div className="pt-2 border-t border-slate-700/60 flex flex-wrap gap-2">
                    {m.sources.map((s) => (
                      <a
                        key={s.uri}
                        href={s.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-cyan-300 underline"
                      >
                        <span>{s.title}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-xs text-cyan-300 px-2">{assistantName} is thinking...</div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="mx-4 mb-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-rose-200 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="p-3 border-t border-slate-800 flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask ${assistantName} anything...`}
            className="flex-1 min-h-[44px] rounded-xl bg-[#162133] border border-slate-700 px-4 text-sm text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 text-slate-950 flex items-center justify-center cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
