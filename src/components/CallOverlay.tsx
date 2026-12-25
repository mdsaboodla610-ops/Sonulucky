import React, { useEffect, useRef, useState } from 'react';
import {
  Disc,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Square,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { uploadMediaBlob } from '../lib/api.ts';
import { CallTonePlayer } from '../lib/audioSynth.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';

export interface ActiveCallSession {
  callId: string;
  mode?: 'direct' | 'group';
  roomId?: string;
  direction: 'outgoing' | 'incoming';
  peerName: string;
  peerPhone: string;
  peerAvatar?: string;
  participantPhones?: string[];
  targetChatId?: string;
  callType: 'voice' | 'video';
  offerSdp?: RTCSessionDescriptionInit;
}

interface RemotePeerState {
  phone: string;
  name: string;
  avatar?: string;
  stream: MediaStream;
  connected: boolean;
}

interface CallOverlayProps {
  session: ActiveCallSession | null;
  wsRef: React.MutableRefObject<WebSocket | null>;
  ringtoneEnabled: boolean;
  highQualityCalls: boolean;
  onSignalHandlerChange: (handler: ((msg: any) => void) | null) => void;
  onCloseCall: (summary: {
    peerName: string;
    peerPhone: string;
    callType: 'voice' | 'video' | 'group_voice' | 'group_video';
    direction: 'outgoing' | 'incoming' | 'missed';
    durationSec: number;
    participantCount?: number;
    recordingUrl?: string;
    targetChatId?: string;
  }) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function RemoteVideoTile({
  peer,
  isVideoCall,
  speakerOn,
}: {
  peer: RemotePeerState;
  isVideoCall: boolean;
  speakerOn: boolean;
}) {
  const vidRef = useRef<HTMLVideoElement | null>(null);
  const audRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (vidRef.current) {
      vidRef.current.srcObject = peer.stream;
    }
    if (audRef.current) {
      audRef.current.srcObject = peer.stream;
      audRef.current.muted = !speakerOn;
      void audRef.current.play().catch(() => undefined);
    }
  }, [peer.stream, speakerOn]);

  return (
    <div className="relative rounded-2xl overflow-hidden bg-[#0E1626] border border-slate-800 flex flex-col items-center justify-center min-h-[140px]">
      <audio ref={audRef} autoPlay playsInline className="hidden" />
      {isVideoCall ? (
        <video ref={vidRef} autoPlay playsInline muted className="w-full h-full object-cover" />
      ) : (
        <div className="flex flex-col items-center justify-center p-4 gap-2">
          <img
            src={peer.avatar || CONNECT_APP_LOGO}
            alt={peer.name}
            className="w-16 h-16 rounded-full object-cover border-2 border-emerald-400/50 bg-[#09111E]"
          />
          <p className="text-xs font-semibold text-white truncate max-w-[140px]">{peer.name}</p>
        </div>
      )}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-sm">
        <span className="text-[11px] font-semibold text-white truncate">{peer.name}</span>
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            peer.connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
          }`}
        />
      </div>
    </div>
  );
}

export default function CallOverlay({
  session,
  wsRef,
  ringtoneEnabled,
  highQualityCalls,
  onSignalHandlerChange,
  onCloseCall,
}: CallOverlayProps) {
  const isGroup = session?.mode === 'group' && Boolean(session.roomId);

  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected' | 'offline' | 'rejected'>('ringing');
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [recordingCall, setRecordingCall] = useState(false);
  const [savingRecording, setSavingRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemotePeerState[]>([]);

  // 1:1 WebRTC Refs
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  // Group Mesh WebRTC Refs (up to 10 participants)
  const roomPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const roomPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const remoteStreamsMapRef = useRef<Map<string, MediaStream>>(new Map());

  // Local media & call recording refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const toneRef = useRef<CallTonePlayer | null>(null);
  const connectedAtRef = useRef<number | null>(null);
  const endedRef = useRef(false);

  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const recDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recConnectedStreamsRef = useRef<Set<string>>(new Set());
  const callRecorderRef = useRef<MediaRecorder | null>(null);
  const callChunksRef = useRef<Blob[]>([]);
  const uploadedRecordingUrlRef = useRef<string | undefined>(undefined);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const attachStreamToRecorderMix = (key: string, stream: MediaStream) => {
    if (!recAudioCtxRef.current || !recDestRef.current) return;
    if (recConnectedStreamsRef.current.has(key)) return;
    if (stream.getAudioTracks().length === 0) return;
    try {
      const src = recAudioCtxRef.current.createMediaStreamSource(stream);
      src.connect(recDestRef.current);
      recConnectedStreamsRef.current.add(key);
    } catch {
      // ignore audio graph errors
    }
  };

  const stopCallRecordingAndUpload = async (): Promise<string | undefined> => {
    const rec = callRecorderRef.current;
    if (!rec || rec.state === 'inactive') return uploadedRecordingUrlRef.current;

    setSavingRecording(true);
    const url = await new Promise<string | undefined>((resolve) => {
      rec.onstop = async () => {
        try {
          const blob = new Blob(callChunksRef.current, { type: rec.mimeType || 'audio/webm' });
          if (blob.size > 0) {
            const up = await uploadMediaBlob(blob, blob.type);
            uploadedRecordingUrlRef.current = up.url;
            resolve(up.url);
            return;
          }
        } catch {
          // ignore
        }
        resolve(undefined);
      };
      try {
        rec.stop();
      } catch {
        resolve(undefined);
      }
    });

    setRecordingCall(false);
    setSavingRecording(false);
    return url;
  };

  const toggleCallRecording = async () => {
    if (recordingCall) {
      await stopCallRecordingAndUpload();
      return;
    }

    if (!localStreamRef.current) {
      setError('Start or accept the call before recording audio.');
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      recAudioCtxRef.current = ctx;
      recDestRef.current = dest;
      recConnectedStreamsRef.current.clear();

      attachStreamToRecorderMix('local', localStreamRef.current);
      if (remoteStreamRef.current) {
        attachStreamToRecorderMix('direct-remote', remoteStreamRef.current);
      }
      for (const [phone, rStream] of remoteStreamsMapRef.current.entries()) {
        attachStreamToRecorderMix(`peer-${phone}`, rStream);
      }

      const recorder = new MediaRecorder(dest.stream);
      callChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) callChunksRef.current.push(ev.data);
      };
      recorder.start(500);
      callRecorderRef.current = recorder;
      setRecordingCall(true);
    } catch {
      setError('Call recording is not supported on this browser.');
    }
  };

  const cleanupMedia = () => {
    toneRef.current?.stop();

    if (callRecorderRef.current && callRecorderRef.current.state !== 'inactive') {
      try {
        callRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    callRecorderRef.current = null;
    if (recAudioCtxRef.current) {
      void recAudioCtxRef.current.close().catch(() => undefined);
      recAudioCtxRef.current = null;
      recDestRef.current = null;
    }
    recConnectedStreamsRef.current.clear();

    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }

    for (const pc of roomPcsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    roomPcsRef.current.clear();
    roomPendingIceRef.current.clear();
    remoteStreamsMapRef.current.clear();
    setRemotePeers([]);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
  };

  const finishCall = async (overrideDirection?: 'outgoing' | 'incoming' | 'missed') => {
    if (!session || endedRef.current) return;
    endedRef.current = true;
    const durationSec = connectedAtRef.current
      ? Math.max(1, Math.floor((Date.now() - connectedAtRef.current) / 1000))
      : 0;
    const recUrl = recordingCall ? await stopCallRecordingAndUpload() : uploadedRecordingUrlRef.current;
    const activeParticipantCount = isGroup ? Math.max(2, remoteStreamsMapRef.current.size + 1) : 2;
    cleanupMedia();

    onCloseCall({
      peerName: session.peerName,
      peerPhone: session.peerPhone,
      callType: isGroup
        ? session.callType === 'video'
          ? 'group_video'
          : 'group_voice'
        : session.callType,
      direction: overrideDirection || session.direction,
      durationSec,
      participantCount: isGroup ? activeParticipantCount : undefined,
      recordingUrl: recUrl,
      targetChatId: session.targetChatId,
    });
  };

  const sendSignal = (type: string, payload: unknown, targetPhone?: string) => {
    if (!session || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type,
        targetPhone: targetPhone || session.peerPhone,
        roomId: session.roomId,
        payload,
      })
    );
  };

  const getLocalMedia = async (callType: 'voice' | 'video') => {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video:
        callType === 'video'
          ? { facingMode: 'user', width: { ideal: highQualityCalls ? 1280 : 640 } }
          : false,
    });
  };

  // --- 1:1 PeerConnection ---
  const createPeerConnection = (localStream: MediaStream) => {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    pc.ontrack = (event) => {
      const incoming = event.streams?.[0];
      if (incoming) {
        incoming.getTracks().forEach((t) => remoteStream.addTrack(t));
      } else {
        remoteStream.addTrack(event.track);
      }
      attachStreamToRecorderMix('direct-remote', remoteStream);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        void remoteAudioRef.current.play().catch(() => undefined);
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && session) {
        sendSignal('call:ice', {
          callId: session.callId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        toneRef.current?.stop();
        if (!connectedAtRef.current) connectedAtRef.current = Date.now();
        setStatus('connected');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setError('Connection interrupted. Please check network.');
      }
    };

    return pc;
  };

  // --- Group Mesh PeerConnection (up to 10 participants) ---
  const getOrCreateRoomPeer = (
    peerPhone: string,
    peerName: string,
    peerAvatar: string | undefined,
    localStream: MediaStream
  ) => {
    const existing = roomPcsRef.current.get(peerPhone);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    roomPcsRef.current.set(peerPhone, pc);
    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

    const rStream = new MediaStream();
    remoteStreamsMapRef.current.set(peerPhone, rStream);
    setRemotePeers((prev) => [
      ...prev.filter((p) => p.phone !== peerPhone),
      { phone: peerPhone, name: peerName, avatar: peerAvatar, stream: rStream, connected: false },
    ]);

    pc.ontrack = (event) => {
      const incoming = event.streams?.[0];
      if (incoming) {
        incoming.getTracks().forEach((t) => rStream.addTrack(t));
      } else {
        rStream.addTrack(event.track);
      }
      attachStreamToRecorderMix(`peer-${peerPhone}`, rStream);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && session?.roomId) {
        sendSignal(
          'call:room-ice',
          { candidate: event.candidate.toJSON() },
          peerPhone
        );
      }
    };

    pc.onconnectionstatechange = () => {
      const isConn = pc.connectionState === 'connected';
      if (isConn) {
        toneRef.current?.stop();
        if (!connectedAtRef.current) connectedAtRef.current = Date.now();
        setStatus('connected');
      }
      setRemotePeers((prev) =>
        prev.map((p) => (p.phone === peerPhone ? { ...p, connected: isConn } : p))
      );
    };

    return pc;
  };

  const flushPendingIce = async (pc: RTCPeerConnection, queue: RTCIceCandidateInit[]) => {
    while (queue.length > 0) {
      const cand = queue.shift();
      if (cand) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore
        }
      }
    }
  };

  const joinGroupRoom = async () => {
    if (!session?.roomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const stream = localStreamRef.current || (await getLocalMedia(session.callType));
    localStreamRef.current = stream;
    if (localVideoRef.current && session.callType === 'video') {
      localVideoRef.current.srcObject = stream;
    }

    wsRef.current.send(
      JSON.stringify({
        type: 'call:room-join',
        roomId: session.roomId,
        callType: session.callType,
      })
    );

    if (session.direction === 'outgoing' && session.participantPhones?.length) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:room-invite',
          roomId: session.roomId,
          callType: session.callType,
          groupTitle: session.peerName,
          targetPhones: session.participantPhones,
        })
      );
    }
  };

  useEffect(() => {
    if (!session) return;
    endedRef.current = false;
    connectedAtRef.current = null;
    uploadedRecordingUrlRef.current = undefined;
    setRecordingCall(false);
    setSeconds(0);
    setMuted(false);
    setCameraOn(session.callType === 'video');
    setSpeakerOn(true);
    setError(null);
    setRemotePeers([]);
    setStatus('ringing');

    if (!toneRef.current) toneRef.current = new CallTonePlayer();

    if (isGroup) {
      if (session.direction === 'incoming') {
        if (ringtoneEnabled) toneRef.current.start('incoming');
      } else {
        if (ringtoneEnabled) toneRef.current.start('ringback');
        void joinGroupRoom().catch((err: any) => {
          toneRef.current?.stop();
          setError(err?.message || 'Microphone/Camera permission denied.');
        });
      }
    } else if (session.direction === 'incoming') {
      if (ringtoneEnabled) toneRef.current.start('incoming');
    } else {
      if (ringtoneEnabled) toneRef.current.start('ringback');
      void (async () => {
        try {
          const stream = await getLocalMedia(session.callType);
          localStreamRef.current = stream;
          if (localVideoRef.current && session.callType === 'video') {
            localVideoRef.current.srcObject = stream;
          }
          const pc = createPeerConnection(stream);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal('call:offer', {
            callId: session.callId,
            callType: session.callType,
            sdp: offer,
          });
        } catch (err: any) {
          toneRef.current?.stop();
          setError(err?.message || 'Microphone/Camera permission denied.');
        }
      })();
    }

    const handleSignal = async (msg: any) => {
      if (!session || endedRef.current) return;

      // Group Room Signaling (up to 10 participants)
      if (isGroup && msg.roomId === session.roomId) {
        const localStream = localStreamRef.current;
        if (msg.type === 'call:room-full') {
          setError(msg.error || 'Group call room is full (max 10 participants).');
          return;
        }
        if (msg.type === 'call:room-peers' && Array.isArray(msg.peers) && localStream) {
          if (msg.peers.length === 0 && !connectedAtRef.current) {
            setStatus('ringing');
          }
          for (const peer of msg.peers) {
            const pc = getOrCreateRoomPeer(peer.phone, peer.name, peer.avatar, localStream);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal('call:room-offer', { sdp: offer }, peer.phone);
          }
          return;
        }
        if (msg.type === 'call:room-peer-joined' && msg.fromPhone && localStream) {
          toneRef.current?.stop();
          if (!connectedAtRef.current) connectedAtRef.current = Date.now();
          setStatus('connected');
          getOrCreateRoomPeer(msg.fromPhone, msg.fromName || msg.fromPhone, msg.fromAvatar, localStream);
          return;
        }
        if (msg.type === 'call:room-offer' && msg.fromPhone && msg.payload?.sdp && localStream) {
          toneRef.current?.stop();
          const pc = getOrCreateRoomPeer(msg.fromPhone, msg.fromName || msg.fromPhone, msg.fromAvatar, localStream);
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          const q = roomPendingIceRef.current.get(msg.fromPhone) || [];
          await flushPendingIce(pc, q);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal('call:room-answer', { sdp: answer }, msg.fromPhone);
          if (!connectedAtRef.current) connectedAtRef.current = Date.now();
          setStatus('connected');
          return;
        }
        if (msg.type === 'call:room-answer' && msg.fromPhone && msg.payload?.sdp) {
          const pc = roomPcsRef.current.get(msg.fromPhone);
          if (pc) {
            toneRef.current?.stop();
            await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
            const q = roomPendingIceRef.current.get(msg.fromPhone) || [];
            await flushPendingIce(pc, q);
            if (!connectedAtRef.current) connectedAtRef.current = Date.now();
            setStatus('connected');
          }
          return;
        }
        if (msg.type === 'call:room-ice' && msg.fromPhone && msg.payload?.candidate) {
          const pc = roomPcsRef.current.get(msg.fromPhone);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.payload.candidate));
            } catch {
              // ignore
            }
          } else {
            const q = roomPendingIceRef.current.get(msg.fromPhone) || [];
            q.push(msg.payload.candidate);
            roomPendingIceRef.current.set(msg.fromPhone, q);
          }
          return;
        }
        if (msg.type === 'call:room-peer-left' && msg.fromPhone) {
          const pc = roomPcsRef.current.get(msg.fromPhone);
          if (pc) {
            try {
              pc.close();
            } catch {
              // ignore
            }
            roomPcsRef.current.delete(msg.fromPhone);
          }
          remoteStreamsMapRef.current.delete(msg.fromPhone);
          setRemotePeers((prev) => prev.filter((p) => p.phone !== msg.fromPhone));
          return;
        }
        return;
      }

      // 1:1 Direct Signaling
      const msgCallId = msg?.payload?.callId;
      if (msgCallId && msgCallId !== session.callId) return;

      if (msg.type === 'call:answer' && msg.payload?.sdp && pcRef.current) {
        toneRef.current?.stop();
        setStatus('connecting');
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          await flushPendingIce(pcRef.current, pendingIceRef.current);
          if (!connectedAtRef.current) connectedAtRef.current = Date.now();
          setStatus('connected');
        } catch (err: any) {
          setError(err?.message || 'Failed to establish media connection.');
        }
      } else if (msg.type === 'call:ice' && msg.payload?.candidate) {
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.payload.candidate));
          } catch {
            // ignore
          }
        } else {
          pendingIceRef.current.push(msg.payload.candidate);
        }
      } else if (msg.type === 'call:peer_offline') {
        toneRef.current?.stop();
        setStatus('offline');
      } else if (msg.type === 'call:reject') {
        toneRef.current?.stop();
        setStatus('rejected');
        window.setTimeout(() => void finishCall('outgoing'), 1400);
      } else if (msg.type === 'call:hangup') {
        void finishCall(
          session.direction === 'incoming' && !connectedAtRef.current ? 'missed' : session.direction
        );
      }
    };

    onSignalHandlerChange(handleSignal);

    return () => {
      onSignalHandlerChange(null);
      if (isGroup && session.roomId && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'call:room-leave', roomId: session.roomId }));
      }
      cleanupMedia();
    };
  }, [session?.callId]);

  useEffect(() => {
    if (status !== 'connected') return;
    const t = window.setInterval(() => {
      if (connectedAtRef.current) {
        setSeconds(Math.floor((Date.now() - connectedAtRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(t);
  }, [status]);

  const handleAcceptIncoming = async () => {
    if (!session) return;
    toneRef.current?.stop();
    setStatus('connecting');
    try {
      if (isGroup) {
        await joinGroupRoom();
        if (!connectedAtRef.current) connectedAtRef.current = Date.now();
        setStatus('connected');
        return;
      }

      if (!session.offerSdp) return;
      const stream = await getLocalMedia(session.callType);
      localStreamRef.current = stream;
      if (localVideoRef.current && session.callType === 'video') {
        localVideoRef.current.srcObject = stream;
      }
      const pc = createPeerConnection(stream);
      await pc.setRemoteDescription(new RTCSessionDescription(session.offerSdp));
      await flushPendingIce(pc, pendingIceRef.current);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal('call:answer', {
        callId: session.callId,
        sdp: answer,
      });
      if (!connectedAtRef.current) connectedAtRef.current = Date.now();
      setStatus('connected');
    } catch (err: any) {
      setError(err?.message || 'Microphone/Camera permission denied.');
    }
  };

  const handleDeclineIncoming = () => {
    if (!session) return;
    if (!isGroup) {
      sendSignal('call:reject', { callId: session.callId });
    }
    void finishCall('missed');
  };

  const handleHangup = () => {
    if (!session) return;
    if (isGroup && session.roomId) {
      wsRef.current?.send(JSON.stringify({ type: 'call:room-leave', roomId: session.roomId }));
    } else {
      sendSignal('call:hangup', { callId: session.callId });
    }
    void finishCall(session.direction);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !cameraOn;
    setCameraOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (remoteAudioRef.current) remoteAudioRef.current.muted = !next;
    if (remoteVideoRef.current) remoteVideoRef.current.muted = !next;
  };

  if (!session) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#060A13]/95 backdrop-blur-md flex flex-col items-center justify-between p-5 sm:p-8">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Info */}
      <div className="w-full max-w-lg text-center space-y-2 pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
          {isGroup ? (
            <Users className="w-3.5 h-3.5" />
          ) : session.callType === 'video' ? (
            <Video className="w-3.5 h-3.5" />
          ) : (
            <Phone className="w-3.5 h-3.5" />
          )}
          <span>
            {isGroup
              ? `Connect Group ${session.callType === 'video' ? 'Video' : 'Voice'} Call (${remotePeers.length + 1}/10)`
              : session.callType === 'video'
                ? 'Connect HD Video Call'
                : 'Connect HD Voice Call'}
          </span>
        </span>
        <h2 className="text-2xl font-bold text-white">{session.peerName}</h2>
        <p className="text-xs text-slate-400 font-mono tabular-nums">
          {isGroup
            ? `${Math.max(remotePeers.length + 1, session.participantPhones?.length || 2)} participants (Max 10)`
            : session.peerPhone}
        </p>
        <div className="flex items-center justify-center gap-3">
          <p className="text-sm font-medium text-emerald-400 tabular-nums">
            {status === 'ringing'
              ? session.direction === 'incoming'
                ? 'Incoming Call — Ringing...'
                : isGroup
                  ? 'Waiting for group members to join...'
                  : 'Ringing...'
              : status === 'connecting'
                ? 'Connecting secure audio/video...'
                : status === 'offline'
                  ? 'Contact is offline right now'
                  : status === 'rejected'
                    ? 'Call declined'
                    : formatDuration(seconds)}
          </p>
          {recordingCall && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
              <Disc className="w-3 h-3 animate-pulse" />
              <span>REC</span>
            </span>
          )}
        </div>
      </div>

      {/* Media Canvas */}
      <div className="w-full max-w-4xl flex-1 my-4 flex items-center justify-center relative min-h-[260px]">
        {isGroup ? (
          <div className="w-full h-full max-h-[60vh] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 overflow-y-auto p-1">
            {/* Local Participant Tile */}
            <div className="relative rounded-2xl overflow-hidden bg-[#0E1626] border-2 border-emerald-500/40 flex flex-col items-center justify-center min-h-[140px]">
              {session.callType === 'video' ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center p-4 gap-2">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-300 font-bold text-lg">
                    You
                  </div>
                  <p className="text-xs font-semibold text-white">You (Host)</p>
                </div>
              )}
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between px-2.5 py-1 rounded-lg bg-black/60">
                <span className="text-[11px] font-semibold text-emerald-300">You</span>
                {muted && <MicOff className="w-3 h-3 text-amber-400" />}
              </div>
            </div>

            {remotePeers.map((peer) => (
              <RemoteVideoTile
                key={peer.phone}
                peer={peer}
                isVideoCall={session.callType === 'video'}
                speakerOn={speakerOn}
              />
            ))}

            {remotePeers.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-[#0D1524] flex flex-col items-center justify-center p-4 text-center min-h-[140px]">
                <Users className="w-8 h-8 text-slate-500 mb-2" />
                <p className="text-xs text-slate-400">
                  Inviting {session.participantPhones?.length || 0} Connect contacts...
                </p>
              </div>
            )}
          </div>
        ) : session.callType === 'video' ? (
          <div className="relative w-full h-full max-h-[60vh] rounded-3xl overflow-hidden bg-[#0E1626] border border-slate-800 shadow-2xl flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            {status !== 'connected' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0B1220]/70">
                <img
                  src={session.peerAvatar || CONNECT_APP_LOGO}
                  alt={session.peerName}
                  className="w-24 h-24 rounded-full object-cover border-2 border-emerald-400/60 bg-[#09111E]"
                />
                <p className="text-xs text-slate-300">
                  {status === 'offline' ? 'User is not connected right now' : 'Waiting for video stream...'}
                </p>
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-3 right-3 w-28 sm:w-36 aspect-video rounded-2xl object-cover bg-black border-2 border-emerald-500/50 shadow-lg"
            />
          </div>
        ) : (
          <div className="relative flex flex-col items-center justify-center">
            <div
              className={`w-36 h-36 rounded-full p-1.5 border-2 ${
                status === 'connected'
                  ? 'border-emerald-400 shadow-[0_0_40px_rgba(16,185,129,0.3)]'
                  : 'border-emerald-500/40 animate-pulse'
              }`}
            >
              <img
                src={session.peerAvatar || CONNECT_APP_LOGO}
                alt={session.peerName}
                className="w-full h-full rounded-full object-cover bg-[#09111E]"
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-3 max-w-md w-full rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-200 text-center">
          {error}
        </div>
      )}

      {savingRecording && (
        <div className="mb-2 text-xs text-emerald-300">Saving encrypted call recording...</div>
      )}

      {/* Call Controls */}
      <div className="w-full max-w-md pb-4">
        {session.direction === 'incoming' && status === 'ringing' ? (
          <div className="flex items-center justify-center gap-10">
            <button
              type="button"
              onClick={handleDeclineIncoming}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <span className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg">
                <PhoneOff className="w-6 h-6" />
              </span>
              <span className="text-xs font-semibold text-rose-300">Decline</span>
            </button>

            <button
              type="button"
              onClick={() => void handleAcceptIncoming()}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <span className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg animate-bounce">
                {session.callType === 'video' ? <Video className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
              </span>
              <span className="text-xs font-semibold text-emerald-300">Accept</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
            <button
              type="button"
              onClick={toggleMute}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                muted ? 'bg-amber-500 text-slate-950' : 'bg-[#172236] hover:bg-slate-700 text-white'
              }`}
              title={muted ? 'Unmute Mic' : 'Mute Mic'}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {session.callType === 'video' && (
              <button
                type="button"
                onClick={toggleCamera}
                className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  !cameraOn ? 'bg-amber-500 text-slate-950' : 'bg-[#172236] hover:bg-slate-700 text-white'
                }`}
                title="Toggle Camera"
              >
                {cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </button>
            )}

            <button
              type="button"
              onClick={toggleSpeaker}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                !speakerOn ? 'bg-amber-500 text-slate-950' : 'bg-[#172236] hover:bg-slate-700 text-white'
              }`}
              title="Toggle Speaker"
            >
              {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>

            <button
              type="button"
              disabled={savingRecording}
              onClick={() => void toggleCallRecording()}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                recordingCall
                  ? 'bg-rose-500 text-white ring-2 ring-rose-300'
                  : 'bg-[#172236] hover:bg-slate-700 text-rose-300'
              }`}
              title={recordingCall ? 'Stop Call Recording' : 'Record Call Audio'}
            >
              {recordingCall ? <Square className="w-4 h-4 fill-current" /> : <Disc className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={handleHangup}
              className="w-16 h-12 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer shadow-lg"
              title="End Call"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
