import React, { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { Mic, MicOff, PhoneOff, Users, Video, VideoOff, X } from 'lucide-react';

const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export function CallModal({ mode = 'video', socket, onClose }) {
  const [status, setStatus] = useState('Connecting to call room…');
  const [audioOn, setAudioOn] = useState(true);
  const [videoOn, setVideoOn] = useState(mode === 'video');
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState([]);
  const livekitRoomRef = useRef(null);
  const localMediaRef = useRef(null);
  const localStreamRef = useRef(null);
  const peersRef = useRef(new Map());
  const remoteContainerRef = useRef(null);
  const callModeRef = useRef('webrtc');

  useEffect(() => {
    let alive = true;

    async function setupWebRtc() {
      callModeRef.current = 'webrtc';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
        if (!alive) { stream.getTracks().forEach(t => t.stop()); return; }
        localStreamRef.current = stream;
        if (localMediaRef.current) localMediaRef.current.srcObject = stream;
        setStatus(`Connected · ${mode === 'voice' ? 'Voice' : 'Video'} room (WebRTC)`);
      } catch {
        setStatus('Allow microphone/camera access to speak in the call.');
      }

      const createPeer = (remoteId, remoteName, initiator) => {
        if (peersRef.current.has(remoteId)) return peersRef.current.get(remoteId);
        const pc = new RTCPeerConnection(RTC_CONFIG);
        peersRef.current.set(remoteId, pc);
        localStreamRef.current?.getTracks().forEach(t => pc.addTrack(t, localStreamRef.current));

        pc.onicecandidate = e => {
          if (e.candidate) socket?.emit('webrtc:signal', { to: remoteId, signal: { candidate: e.candidate } });
        };
        pc.ontrack = e => {
          const [stream] = e.streams;
          if (!stream) return;
          setRemoteStreams(prev => {
            if (prev.some(item => item.id === remoteId)) return prev;
            return [...prev, { id: remoteId, name: remoteName || 'Member', stream }];
          });
        };
        if (initiator) {
          pc.createOffer().then(offer => pc.setLocalDescription(offer)).then(() => {
            socket?.emit('webrtc:signal', { to: remoteId, signal: { sdp: pc.localDescription } });
          }).catch(() => {});
        }
        return pc;
      };

      const onJoined = ({ socketId, name }) => createPeer(socketId, name, true);
      const onLeft = ({ socketId }) => {
        peersRef.current.get(socketId)?.close();
        peersRef.current.delete(socketId);
        setRemoteStreams(prev => prev.filter(item => item.id !== socketId));
      };
      const onSignal = async ({ from, name, signal }) => {
        const pc = createPeer(from, name, false);
        if (signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          if (signal.sdp.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket?.emit('webrtc:signal', { to: from, signal: { sdp: pc.localDescription } });
          }
        } else if (signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
        }
      };
      const onParticipants = list => setParticipants(list.map(p => p.name));

      socket?.on('webrtc:peer-joined', onJoined);
      socket?.on('webrtc:peer-left', onLeft);
      socket?.on('webrtc:signal', onSignal);
      socket?.on('call:participants', onParticipants);
      socket?.emit('call:join', { mode });

      return () => {
        socket?.off('webrtc:peer-joined', onJoined);
        socket?.off('webrtc:peer-left', onLeft);
        socket?.off('webrtc:signal', onSignal);
        socket?.off('call:participants', onParticipants);
        socket?.emit('call:leave');
        peersRef.current.forEach(pc => pc.close());
        peersRef.current.clear();
        localStreamRef.current?.getTracks().forEach(t => t.stop());
      };
    }

    let cleanupWebRtc = null;

    (async () => {
      try {
        const r = await fetch('/api/livekit/token', { method: 'POST', credentials: 'include' });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Could not start call.');
        if (!alive) return;
        if (data.mode === 'livekit' && data.token && data.url) {
          callModeRef.current = 'livekit';
          const room = new Room({ adaptiveStream: true, dynacast: true });
          livekitRoomRef.current = room;
          const attach = (track, participant) => {
            const el = track.attach();
            el.dataset.identity = participant.identity;
            remoteContainerRef.current?.appendChild(el);
          };
          const detach = track => track.detach().forEach(el => el.remove());
          room.on(RoomEvent.TrackSubscribed, (track, _pub, p) => attach(track, p));
          room.on(RoomEvent.TrackUnsubscribed, detach);
          room.on(RoomEvent.LocalTrackPublished, pub => { if (pub.track) attach(pub.track, room.localParticipant); });
          room.on(RoomEvent.ParticipantConnected, () => setParticipants([...room.remoteParticipants.values()].map(p => p.name || p.identity)));
          room.on(RoomEvent.ParticipantDisconnected, () => setParticipants([...room.remoteParticipants.values()].map(p => p.name || p.identity)));
          await room.connect(data.url, data.token);
          await room.localParticipant.setMicrophoneEnabled(true).catch(() => setAudioOn(false));
          if (mode === 'video') await room.localParticipant.setCameraEnabled(true).catch(() => setVideoOn(false));
          setStatus('Connected · LiveKit Room');
          socket?.emit('call:join', { mode });
        } else {
          cleanupWebRtc = await setupWebRtc();
        }
      } catch (err) {
        if (alive) setStatus(err.message || 'Call unavailable.');
      }
    })();

    return () => {
      alive = false;
      cleanupWebRtc?.();
      livekitRoomRef.current?.disconnect();
      socket?.emit('call:leave');
    };
  }, [mode, socket]);

  const toggleMic = async () => {
    const next = !audioOn;
    if (callModeRef.current === 'livekit' && livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => {});
    } else {
      localStreamRef.current?.getAudioTracks().forEach(t => { t.enabled = next; });
    }
    setAudioOn(next);
  };

  const toggleCam = async () => {
    const next = !videoOn;
    if (callModeRef.current === 'livekit' && livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setCameraEnabled(next).catch(() => {});
    } else {
      localStreamRef.current?.getVideoTracks().forEach(t => { t.enabled = next; });
    }
    setVideoOn(next);
  };

  return (
    <div className="call-modal" role="dialog" aria-modal="true" aria-label="Voice and video call">
      <div className="call-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="eyebrow">NAGEENA CALL ROOM</div>
            <h2 style={{ fontFamily: 'var(--font-serif)', margin: '6px 0 4px' }}>{mode === 'voice' ? 'Voice Call' : 'Video Call'}</h2>
            <small style={{ color: 'var(--text-muted)' }}>{status} · {participants.length || 1} active</small>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close call"><X size={18} /></button>
        </div>

        <div className="call-grid" ref={remoteContainerRef}>
          <div style={{ textAlign: 'center', color: '#fff' }}>
            <video ref={localMediaRef} autoPlay muted playsInline style={{ display: videoOn ? 'block' : 'none' }} />
            {!videoOn && <div style={{ padding: 24 }}><Users size={34} color="#E8B4B8" /><p style={{ margin: '8px 0 0', fontSize: 13 }}>You ({audioOn ? 'Mic on' : 'Muted'})</p></div>}
          </div>
          {remoteStreams.map(item => (
            <div key={item.id} style={{ textAlign: 'center', color: '#fff' }}>
              <video
                autoPlay
                playsInline
                ref={el => { if (el && el.srcObject !== item.stream) el.srcObject = item.stream; }}
              />
              <small>{item.name}</small>
            </div>
          ))}
        </div>

        <div className="call-controls">
          <button type="button" className={`btn btn-sm ${audioOn ? 'btn-primary' : 'btn-outline'}`} onClick={toggleMic}>
            {audioOn ? <Mic size={15} /> : <MicOff size={15} />} {audioOn ? 'Mute Mic' : 'Unmute Mic'}
          </button>
          <button type="button" className={`btn btn-sm ${videoOn ? 'btn-primary' : 'btn-outline'}`} onClick={toggleCam}>
            {videoOn ? <Video size={15} /> : <VideoOff size={15} />} {videoOn ? 'Camera Off' : 'Camera On'}
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={onClose}>
            <PhoneOff size={15} /> Leave Call
          </button>
        </div>
      </div>
    </div>
  );
}
