// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  useDaily,
  useDevices,
  useLocalParticipant,
  useLocalSessionId,
  useMeetingState,
  useNetwork,
  useParticipantIds,
  useScreenShare,
  useAppMessage,
} from '@daily-co/daily-react';
import type { DailyEventObjectAppMessage } from '@daily-co/daily-js';
import { useCallback, useEffect, useRef, useState } from 'react';

export type CallStatus = 'idle' | 'joining' | 'joined' | 'left' | 'error';
export type NetworkQuality = 'good' | 'low' | 'very-low' | 'unknown';

export interface ChatMessage {
  id: string;
  senderSessionId: string;
  senderName: string;
  message: string;
  timestamp: Date;
  isLocal: boolean;
}

export interface MediaDevice {
  deviceId: string;
  label: string;
  kind: 'videoinput' | 'audioinput' | 'audiooutput';
}

function mapMeetingState(state: string | null): CallStatus {
  switch (state) {
    case 'joining-meeting':
      return 'joining';
    case 'joined-meeting':
      return 'joined';
    case 'left-meeting':
      return 'left';
    case 'error':
      return 'error';
    default:
      return 'idle';
  }
}

function mapNetworkQuality(threshold: string | undefined): NetworkQuality {
  if (!threshold) return 'unknown';
  if (threshold === 'good') return 'good';
  if (threshold === 'low') return 'low';
  if (threshold === 'very-low') return 'very-low';
  return 'unknown';
}

export function useDailyCall() {
  const daily = useDaily();
  const meetingState = useMeetingState();
  const localParticipant = useLocalParticipant();
  const localSessionId = useLocalSessionId();
  const remoteParticipantIds = useParticipantIds({ filter: 'remote' });
  const network = useNetwork();
  const { isSharingScreen, startScreenShare, stopScreenShare } = useScreenShare();
  const {
    cameras,
    microphones,
    speakers,
    setCamera,
    setMicrophone,
    setSpeaker,
    currentCam,
    currentMic,
    currentSpeaker,
  } = useDevices();

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [duration, setDuration] = useState(0);
  const messageIdCounterRef = useRef(0);
  const startTimeRef = useRef<number>(0);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const status = mapMeetingState(meetingState);
  const networkQuality = mapNetworkQuality(network?.threshold);

  const isMuted = localParticipant?.tracks?.audio?.state === 'off' || 
                  localParticipant?.tracks?.audio?.state === 'blocked';
  const isVideoOff = localParticipant?.tracks?.video?.state === 'off' || 
                     localParticipant?.tracks?.video?.state === 'blocked';

  useEffect(() => {
    if (status === 'joined' && startTimeRef.current === 0) {
      startTimeRef.current = Date.now();
      durationIntervalRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 1000);
    }

    if (status === 'left' && durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }

    return () => {
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
      }
    };
  }, [status]);

  const handleAppMessage = useCallback((event: DailyEventObjectAppMessage) => {
    if (!event?.data || !event.fromId) return;
    const data = event.data as { type?: string; message?: string; senderName?: string };
    if (data.type !== 'chat' || !data.message) return;

    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}-${messageIdCounterRef.current++}`,
      senderSessionId: event.fromId,
      senderName: data.senderName || 'Guest',
      message: data.message,
      timestamp: new Date(),
      isLocal: false,
    };

    setChatMessages((prev) => [...prev, newMessage]);
    setUnreadMessageCount((prev) => prev + 1);
  }, []);

  const sendAppMessage = useAppMessage({ onAppMessage: handleAppMessage });

  const join = useCallback(async () => {
    if (!daily) return;
    await daily.join();
  }, [daily]);

  const leave = useCallback(async () => {
    if (!daily) return;
    await daily.leave();
  }, [daily]);

  const toggleMute = useCallback(() => {
    if (!daily) return;
    daily.setLocalAudio(isMuted);
  }, [daily, isMuted]);

  const toggleVideo = useCallback(() => {
    if (!daily) return;
    daily.setLocalVideo(isVideoOff);
  }, [daily, isVideoOff]);

  const toggleScreenShare = useCallback(async () => {
    if (isSharingScreen) {
      stopScreenShare();
    } else {
      startScreenShare();
    }
  }, [isSharingScreen, startScreenShare, stopScreenShare]);

  const selectCamera = useCallback(
    async (deviceId: string) => {
      setCamera(deviceId);
    },
    [setCamera]
  );

  const selectMicrophone = useCallback(
    async (deviceId: string) => {
      setMicrophone(deviceId);
    },
    [setMicrophone]
  );

  const selectSpeaker = useCallback(
    async (deviceId: string) => {
      setSpeaker(deviceId);
    },
    [setSpeaker]
  );

  const sendChatMessage = useCallback(
    (message: string) => {
      if (!message.trim()) return;

      sendAppMessage(
        { type: 'chat', message: message.trim(), senderName: localParticipant?.user_name || 'Guest' },
        '*'
      );

      const newMessage: ChatMessage = {
        id: `msg-${Date.now()}-${messageIdCounterRef.current++}`,
        senderSessionId: localSessionId || 'local',
        senderName: localParticipant?.user_name || 'You',
        message: message.trim(),
        timestamp: new Date(),
        isLocal: true,
      };

      setChatMessages((prev) => [...prev, newMessage]);
    },
    [sendAppMessage, localParticipant?.user_name, localSessionId]
  );

  const markMessagesRead = useCallback(() => {
    setUnreadMessageCount(0);
  }, []);

  const mappedCameras: MediaDevice[] = cameras.map((c) => ({
    deviceId: c.device.deviceId,
    label: c.device.label,
    kind: 'videoinput' as const,
  }));

  const mappedMicrophones: MediaDevice[] = microphones.map((m) => ({
    deviceId: m.device.deviceId,
    label: m.device.label,
    kind: 'audioinput' as const,
  }));

  const mappedSpeakers: MediaDevice[] = speakers.map((s) => ({
    deviceId: s.device.deviceId,
    label: s.device.label,
    kind: 'audiooutput' as const,
  }));

  return {
    daily,
    status,
    localSessionId,
    remoteParticipantIds,
    duration,
    isMuted,
    isVideoOff,
    isScreenSharing: isSharingScreen,
    networkQuality,
    cameras: mappedCameras,
    microphones: mappedMicrophones,
    speakers: mappedSpeakers,
    selectedCamera: currentCam?.device.deviceId || null,
    selectedMicrophone: currentMic?.device.deviceId || null,
    selectedSpeaker: currentSpeaker?.device.deviceId || null,
    chatMessages,
    unreadMessageCount,
    join,
    leave,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
    selectCamera,
    selectMicrophone,
    selectSpeaker,
    sendChatMessage,
    markMessagesRead,
  };
}
