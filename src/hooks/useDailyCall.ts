// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import Daily from '@daily-co/daily-js';
import type {
  DailyCall,
  DailyEventObjectParticipant,
  DailyEventObjectParticipantLeft,
  DailyEventObjectFatalError,
  DailyEventObjectNetworkQualityEvent,
  DailyEventObjectTrack,
  DailyParticipant,
  DailyTrackState,
} from '@daily-co/daily-js';
import { useCallback, useEffect, useRef, useState } from 'react';

export type CallStatus = 'idle' | 'joining' | 'joined' | 'left' | 'error';
export type NetworkQuality = 'good' | 'low' | 'very-low' | 'unknown';

export interface Participant {
  sessionId: string;
  userName: string;
  isLocal: boolean;
  hasAudio: boolean;
  hasVideo: boolean;
  videoTrack: MediaStreamTrack | null;
  audioTrack: MediaStreamTrack | null;
  networkQuality: NetworkQuality;
}

export interface MediaDevice {
  deviceId: string;
  label: string;
  kind: 'videoinput' | 'audioinput' | 'audiooutput';
}

export interface UseDailyCallOptions {
  roomUrl: string;
  userName: string;
  onError?: (error: Error) => void;
}

export interface UseDailyCallResult {
  status: CallStatus;
  participants: Participant[];
  localParticipant: Participant | null;
  duration: number;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  networkQuality: NetworkQuality;
  cameras: MediaDevice[];
  microphones: MediaDevice[];
  speakers: MediaDevice[];
  selectedCamera: string | null;
  selectedMicrophone: string | null;
  selectedSpeaker: string | null;
  join: () => Promise<void>;
  leave: () => Promise<void>;
  toggleMute: () => void;
  toggleVideo: () => void;
  toggleScreenShare: () => Promise<void>;
  selectCamera: (deviceId: string) => Promise<void>;
  selectMicrophone: (deviceId: string) => Promise<void>;
  selectSpeaker: (deviceId: string) => Promise<void>;
}

function mapNetworkQuality(quality: string | undefined): NetworkQuality {
  if (!quality) return 'unknown';
  if (quality === 'good') return 'good';
  if (quality === 'low') return 'low';
  if (quality === 'very-low') return 'very-low';
  return 'unknown';
}

function extractTrack(trackState: DailyTrackState | undefined): MediaStreamTrack | null {
  if (!trackState) return null;
  if (trackState.state === 'playable' && trackState.persistentTrack) {
    return trackState.persistentTrack;
  }
  return null;
}

function mapParticipant(p: DailyParticipant): Participant {
  const pAny = p as unknown as { networkQualityState?: string };
  return {
    sessionId: p.session_id,
    userName: p.user_name || 'Guest',
    isLocal: p.local,
    hasAudio: p.tracks?.audio?.state === 'playable',
    hasVideo: p.tracks?.video?.state === 'playable',
    videoTrack: extractTrack(p.tracks?.video),
    audioTrack: extractTrack(p.tracks?.audio),
    networkQuality: mapNetworkQuality(pAny.networkQualityState),
  };
}

export function useDailyCall(options: UseDailyCallOptions): UseDailyCallResult {
  const { roomUrl, userName, onError } = options;

  const callObjectRef = useRef<DailyCall | null>(null);
  const startTimeRef = useRef<number>(0);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [status, setStatus] = useState<CallStatus>('idle');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [localParticipant, setLocalParticipant] = useState<Participant | null>(null);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [networkQuality, setNetworkQuality] = useState<NetworkQuality>('unknown');

  const [cameras, setCameras] = useState<MediaDevice[]>([]);
  const [microphones, setMicrophones] = useState<MediaDevice[]>([]);
  const [speakers, setSpeakers] = useState<MediaDevice[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string | null>(null);
  const [selectedMicrophone, setSelectedMicrophone] = useState<string | null>(null);
  const [selectedSpeaker, setSelectedSpeaker] = useState<string | null>(null);

  const updateParticipants = useCallback(() => {
    const call = callObjectRef.current;
    if (!call) return;

    const allParticipants = call.participants();
    const mapped: Participant[] = [];
    let local: Participant | null = null;

    Object.values(allParticipants).forEach((p) => {
      const participant = mapParticipant(p);
      if (p.local) {
        local = participant;
      } else {
        mapped.push(participant);
      }
    });

    setParticipants(mapped);
    setLocalParticipant(local);
  }, []);

  const loadDevices = useCallback(async () => {
    const call = callObjectRef.current;
    if (!call) return;

    try {
      const { devices } = await call.enumerateDevices();
      const cams: MediaDevice[] = [];
      const mics: MediaDevice[] = [];
      const spks: MediaDevice[] = [];

      devices.forEach((d) => {
        if (!d.label) return;
        const device: MediaDevice = {
          deviceId: d.deviceId,
          label: d.label,
          kind: d.kind as MediaDevice['kind'],
        };
        if (d.kind === 'videoinput') cams.push(device);
        else if (d.kind === 'audioinput') mics.push(device);
        else if (d.kind === 'audiooutput') spks.push(device);
      });

      setCameras(cams);
      setMicrophones(mics);
      setSpeakers(spks);

      const inputDevices = await call.getInputDevices();
      const camera = inputDevices.camera as { deviceId?: string } | undefined;
      const mic = inputDevices.mic as { deviceId?: string } | undefined;
      const speaker = inputDevices.speaker as { deviceId?: string } | undefined;
      if (camera?.deviceId) setSelectedCamera(camera.deviceId);
      if (mic?.deviceId) setSelectedMicrophone(mic.deviceId);
      if (speaker?.deviceId) setSelectedSpeaker(speaker.deviceId);
    } catch (err) {
      console.error('Failed to enumerate devices:', err);
    }
  }, []);

  const join = useCallback(async () => {
    if (callObjectRef.current) {
      await callObjectRef.current.destroy();
    }

    setStatus('joining');

    try {
      const call = Daily.createCallObject({
        url: roomUrl,
        userName,
      });

      callObjectRef.current = call;

      call.on('joining-meeting', () => {
        setStatus('joining');
      });

      call.on('joined-meeting', () => {
        setStatus('joined');
        startTimeRef.current = Date.now();
        durationIntervalRef.current = setInterval(() => {
          setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
        }, 1000);
        updateParticipants();
        loadDevices();
      });

      call.on('left-meeting', () => {
        setStatus('left');
        if (durationIntervalRef.current) {
          clearInterval(durationIntervalRef.current);
        }
      });

      call.on('participant-joined', (event: DailyEventObjectParticipant | undefined) => {
        updateParticipants();
      });

      call.on('participant-updated', (event: DailyEventObjectParticipant | undefined) => {
        updateParticipants();
      });

      call.on('participant-left', (event: DailyEventObjectParticipantLeft | undefined) => {
        updateParticipants();
      });

      call.on('track-started', (event: DailyEventObjectTrack | undefined) => {
        updateParticipants();
      });

      call.on('track-stopped', (event: DailyEventObjectTrack | undefined) => {
        updateParticipants();
      });

      call.on('network-quality-change', (event: DailyEventObjectNetworkQualityEvent | undefined) => {
        const eventAny = event as unknown as { quality?: string; threshold?: string };
        if (eventAny?.quality) {
          setNetworkQuality(mapNetworkQuality(eventAny.quality));
        } else if (eventAny?.threshold) {
          setNetworkQuality(mapNetworkQuality(eventAny.threshold));
        }
      });

      call.on('error', (event: DailyEventObjectFatalError | undefined) => {
        setStatus('error');
        if (event?.error) {
          onError?.(new Error(event.error.msg || 'Unknown error'));
        }
      });

      await call.join();
    } catch (err) {
      setStatus('error');
      onError?.(err as Error);
    }
  }, [roomUrl, userName, onError, updateParticipants, loadDevices]);

  const leave = useCallback(async () => {
    const call = callObjectRef.current;
    if (!call) return;

    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
    }

    await call.leave();
    await call.destroy();
    callObjectRef.current = null;
    setStatus('left');
  }, []);

  const toggleMute = useCallback(() => {
    const call = callObjectRef.current;
    if (!call) return;

    const newMuted = !isMuted;
    call.setLocalAudio(!newMuted);
    setIsMuted(newMuted);
  }, [isMuted]);

  const toggleVideo = useCallback(() => {
    const call = callObjectRef.current;
    if (!call) return;

    const newVideoOff = !isVideoOff;
    call.setLocalVideo(!newVideoOff);
    setIsVideoOff(newVideoOff);
  }, [isVideoOff]);

  const toggleScreenShare = useCallback(async () => {
    const call = callObjectRef.current;
    if (!call) return;

    if (isScreenSharing) {
      await call.stopScreenShare();
      setIsScreenSharing(false);
    } else {
      await call.startScreenShare();
      setIsScreenSharing(true);
    }
  }, [isScreenSharing]);

  const selectCamera = useCallback(async (deviceId: string) => {
    const call = callObjectRef.current;
    if (!call) return;

    await call.setInputDevicesAsync({ videoDeviceId: deviceId });
    setSelectedCamera(deviceId);
  }, []);

  const selectMicrophone = useCallback(async (deviceId: string) => {
    const call = callObjectRef.current;
    if (!call) return;

    await call.setInputDevicesAsync({ audioDeviceId: deviceId });
    setSelectedMicrophone(deviceId);
  }, []);

  const selectSpeaker = useCallback(async (deviceId: string) => {
    const call = callObjectRef.current;
    if (!call) return;

    await call.setOutputDeviceAsync({ outputDeviceId: deviceId });
    setSelectedSpeaker(deviceId);
  }, []);

  useEffect(() => {
    return () => {
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
      }
      if (callObjectRef.current) {
        callObjectRef.current.destroy();
      }
    };
  }, []);

  return {
    status,
    participants,
    localParticipant,
    duration,
    isMuted,
    isVideoOff,
    isScreenSharing,
    networkQuality,
    cameras,
    microphones,
    speakers,
    selectedCamera,
    selectedMicrophone,
    selectedSpeaker,
    join,
    leave,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
    selectCamera,
    selectMicrophone,
    selectSpeaker,
  };
}
