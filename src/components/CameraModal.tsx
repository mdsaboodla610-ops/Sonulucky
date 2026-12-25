import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Sparkles, Upload, X } from 'lucide-react';
import { apiFetch, uploadMediaBlob } from '../lib/api.ts';
import type { ChatThread } from '../types.ts';

interface CameraModalProps {
  chats: ChatThread[];
  onClose: () => void;
  onSentToChat: (updatedChat: ChatThread) => void;
  onPostedUpdate: () => void;
}

export default function CameraModal({
  chats,
  onClose,
  onSentToChat,
  onPostedUpdate,
}: CameraModalProps) {
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [targetChatId, setTargetChatId] = useState<string>(chats[0]?.id ?? '');
  const [caption, setCaption] = useState('');
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setCameraError('Camera access unavailable. You can upload a photo from your device below.');
      }
    })();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      setCapturedBlob(blob);
      setCapturedUrl(URL.createObjectURL(blob));
    }, 'image/jpeg', 0.9);
  };

  const handleUploadPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturedBlob(file);
    setCapturedUrl(URL.createObjectURL(file));
    setCameraError(null);
  };

  const handleSendToChat = async () => {
    if (!capturedBlob || !targetChatId) return;
    setBusy(true);
    try {
      const uploaded = await uploadMediaBlob(capturedBlob, capturedBlob.type || 'image/jpeg');
      const res = await apiFetch<{ chat: ChatThread }>(`/api/chats/${targetChatId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text: caption.trim() || 'Photo',
          mediaType: 'image',
          mediaUrl: uploaded.url,
          mediaName: 'Camera Photo',
        }),
      });
      onSentToChat(res.chat);
      onClose();
    } catch (err: any) {
      setCameraError(err?.message || 'Failed to send photo.');
    } finally {
      setBusy(false);
    }
  };

  const handlePostToUpdates = async () => {
    if (!capturedBlob) return;
    setBusy(true);
    try {
      const uploaded = await uploadMediaBlob(capturedBlob, capturedBlob.type || 'image/jpeg');
      await apiFetch('/api/updates', {
        method: 'POST',
        body: JSON.stringify({
          caption: caption.trim() || 'Camera Update',
          mediaUrl: uploaded.url,
        }),
      });
      onPostedUpdate();
      onClose();
    } catch (err: any) {
      setCameraError(err?.message || 'Failed to post update.');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzePhoto = async () => {
    if (!capturedBlob) return;
    setBusy(true);
    try {
      const uploaded = await uploadMediaBlob(capturedBlob, capturedBlob.type || 'image/jpeg');
      const res = await apiFetch<{ analysis: string }>('/api/ai/analyze-image', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: uploaded.url,
          prompt: 'Describe what is visible in this photo clearly.',
        }),
      });
      setAnalysis(res.analysis);
    } catch (err: any) {
      setCameraError(err?.message || 'Analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-[#0F1726] border border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Camera className="w-5 h-5 text-emerald-400" />
            <span>Camera &amp; Photo Share</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-2xl overflow-hidden bg-black border border-slate-800 aspect-video flex items-center justify-center">
          {capturedUrl ? (
            <img src={capturedUrl} alt="Captured preview" className="w-full h-full object-contain" />
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          )}
        </div>

        {cameraError && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5">
            {cameraError}
          </p>
        )}

        {!capturedUrl ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleCapture}
              className="flex-1 min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Capture Photo</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadPick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-[#162133] border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Gallery</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add caption (optional)..."
              className="w-full rounded-xl bg-[#162133] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            />

            {chats.length > 0 && (
              <select
                value={targetChatId}
                onChange={(e) => setTargetChatId(e.target.value)}
                className="w-full rounded-xl bg-[#162133] border border-slate-700 px-3.5 py-2.5 text-xs text-white focus:outline-none"
              >
                {chats.map((c) => (
                  <option key={c.id} value={c.id}>
                    Send to: {c.title} ({c.peerPhone})
                  </option>
                ))}
              </select>
            )}

            {analysis && (
              <div className="rounded-xl bg-cyan-950/40 border border-cyan-500/30 p-3 text-xs text-cyan-100">
                {analysis}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy || !targetChatId}
                onClick={() => void handleSendToChat()}
                className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Send Chat</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePostToUpdates()}
                className="py-2.5 rounded-xl bg-[#19253B] hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
              >
                Post Status
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAnalyzePhoto()}
                className="py-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analyze</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
