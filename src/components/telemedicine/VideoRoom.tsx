// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Loader,
  Menu,
  Paper,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { useInterval } from '@mantine/hooks';
import {
  IconMicrophone,
  IconMicrophoneOff,
  IconVideo,
  IconVideoOff,
  IconScreenShare,
  IconScreenShareOff,
  IconPhoneOff,
  IconSettings,
  IconMaximize,
  IconMessageCircle,
  IconUsers,
  IconWifi,
  IconWifi1,
  IconWifi2,
} from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import type { CallParticipant, CallState, CallStatus, VideoRoomConfig } from '../../types/telemedicine';

export interface VideoRoomProps {
  readonly roomConfig: VideoRoomConfig;
  readonly participantName: string;
  readonly participantType: 'provider' | 'patient';
  readonly onCallEnd: (duration: number) => void;
  readonly onError?: (error: Error) => void;
}

const NETWORK_QUALITY_ICONS = {
  good: IconWifi,
  fair: IconWifi2,
  poor: IconWifi1,
  unknown: IconWifi,
};

export function VideoRoom(props: VideoRoomProps): JSX.Element {
  const { roomConfig, participantName, participantType, onCallEnd, onError } = props;

  const [callState, setCallState] = useState<CallState>({
    status: 'connecting',
    participants: [],
    duration: 0,
    isRecording: false,
    isScreenSharing: false,
    networkQuality: 'unknown',
  });

  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const callStartTime = useRef<number>(0);

  const interval = useInterval(() => {
    if (callState.status === 'connected' && callStartTime.current > 0) {
      setCallState((prev) => ({
        ...prev,
        duration: Math.floor((Date.now() - callStartTime.current) / 1000),
      }));
    }
  }, 1000);

  useEffect(() => {
    initializeCall();
    return () => {
      cleanupCall();
      interval.stop();
    };
  }, [roomConfig.roomUrl]);

  const initializeCall = useCallback(async () => {
    try {
      setCallState((prev) => ({ ...prev, status: 'connecting' }));

      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      setTimeout(() => {
        setCallState((prev) => ({
          ...prev,
          status: 'connected',
          networkQuality: 'good',
          localParticipant: {
            id: 'local',
            name: participantName,
            type: participantType,
            isLocal: true,
            hasVideo: true,
            hasAudio: true,
            isSpeaking: false,
            joinedAt: new Date(),
          },
        }));
        callStartTime.current = Date.now();
        interval.start();
      }, 2000);
    } catch (error) {
      setCallState((prev) => ({ ...prev, status: 'error' }));
      onError?.(error as Error);
    }
  }, [roomConfig.roomUrl, participantName, participantType, onError, interval]);

  const cleanupCall = useCallback(() => {
    if (localVideoRef.current?.srcObject) {
      const stream = localVideoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    if (localVideoRef.current?.srcObject) {
      const stream = localVideoRef.current.srcObject as MediaStream;
      stream.getAudioTracks().forEach((track) => {
        track.enabled = isMuted;
      });
    }
    setIsMuted(!isMuted);
  }, [isMuted]);

  const handleToggleVideo = useCallback(() => {
    if (localVideoRef.current?.srcObject) {
      const stream = localVideoRef.current.srcObject as MediaStream;
      stream.getVideoTracks().forEach((track) => {
        track.enabled = isVideoOff;
      });
    }
    setIsVideoOff(!isVideoOff);
  }, [isVideoOff]);

  const handleToggleScreenShare = useCallback(async () => {
    if (callState.isScreenSharing) {
      setCallState((prev) => ({ ...prev, isScreenSharing: false }));
    } else {
      try {
        await navigator.mediaDevices.getDisplayMedia({ video: true });
        setCallState((prev) => ({ ...prev, isScreenSharing: true }));
      } catch { }
    }
  }, [callState.isScreenSharing]);

  const handleEndCall = useCallback(() => {
    interval.stop();
    cleanupCall();
    setCallState((prev) => ({ ...prev, status: 'ended' }));
    onCallEnd(callState.duration);
  }, [cleanupCall, onCallEnd, callState.duration, interval]);

  const formatDuration = (seconds: number): string => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const NetworkIcon = NETWORK_QUALITY_ICONS[callState.networkQuality];

  if (callState.status === 'connecting') {
    return (
      <Card withBorder h="100%" mih={500}>
        <Stack align="center" justify="center" h="100%">
          <Loader size="xl" />
          <Text size="lg">Connecting to video call...</Text>
          <Text size="sm" c="dimmed">
            Please allow camera and microphone access
          </Text>
        </Stack>
      </Card>
    );
  }

  if (callState.status === 'error') {
    return (
      <Card withBorder h="100%" mih={500}>
        <Stack align="center" justify="center" h="100%">
          <Text size="lg" c="red">
            Failed to connect to video call
          </Text>
          <Text size="sm" c="dimmed">
            Please check your camera and microphone permissions
          </Text>
          <Button onClick={initializeCall} mt="md">
            Retry Connection
          </Button>
        </Stack>
      </Card>
    );
  }

  if (callState.status === 'ended') {
    return (
      <Card withBorder h="100%" mih={500}>
        <Stack align="center" justify="center" h="100%">
          <Text size="lg">Call Ended</Text>
          <Text size="sm" c="dimmed">
            Duration: {formatDuration(callState.duration)}
          </Text>
        </Stack>
      </Card>
    );
  }

  return (
    <Card withBorder p={0} h="100%" mih={500} style={{ position: 'relative', overflow: 'hidden' }}>
      <Box
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 80,
          background: '#1a1a1a',
        }}
      >
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />

        {!remoteVideoRef.current?.srcObject && (
          <Stack
            align="center"
            justify="center"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          >
            <Text c="white" size="lg">
              Waiting for other participant...
            </Text>
          </Stack>
        )}

        <Paper
          shadow="md"
          radius="md"
          style={{
            position: 'absolute',
            bottom: 16,
            right: 16,
            width: 180,
            height: 135,
            overflow: 'hidden',
            border: '2px solid white',
          }}
        >
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: 'scaleX(-1)',
            }}
          />
          {isVideoOff && (
            <Box
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: '#333',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IconVideoOff size={32} color="white" />
            </Box>
          )}
        </Paper>

        <Group
          justify="space-between"
          p="md"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            background: 'linear-gradient(to bottom, rgba(0,0,0,0.7), transparent)',
          }}
        >
          <Group gap="xs">
            <Badge color="red" variant="filled" size="lg">
              {formatDuration(callState.duration)}
            </Badge>
            {callState.isRecording && (
              <Badge color="red" variant="dot">
                Recording
              </Badge>
            )}
          </Group>
          <Group gap="xs">
            <Tooltip label={`Network: ${callState.networkQuality}`}>
              <ActionIcon
                variant="transparent"
                color={callState.networkQuality === 'poor' ? 'red' : 'white'}
              >
                <NetworkIcon size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Participants">
              <ActionIcon
                variant={showParticipants ? 'filled' : 'transparent'}
                color="white"
                onClick={() => setShowParticipants(!showParticipants)}
              >
                <IconUsers size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Chat">
              <ActionIcon
                variant={showChat ? 'filled' : 'transparent'}
                color="white"
                onClick={() => setShowChat(!showChat)}
              >
                <IconMessageCircle size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Fullscreen">
              <ActionIcon variant="transparent" color="white">
                <IconMaximize size={20} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </Box>

      <Group
        justify="center"
        gap="lg"
        p="md"
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 80,
          background: '#f8f9fa',
          borderTop: '1px solid #dee2e6',
        }}
      >
        <Tooltip label={isMuted ? 'Unmute' : 'Mute'}>
          <ActionIcon
            size="xl"
            radius="xl"
            variant={isMuted ? 'filled' : 'light'}
            color={isMuted ? 'red' : 'gray'}
            onClick={handleToggleMute}
          >
            {isMuted ? <IconMicrophoneOff size={24} /> : <IconMicrophone size={24} />}
          </ActionIcon>
        </Tooltip>

        <Tooltip label={isVideoOff ? 'Turn on camera' : 'Turn off camera'}>
          <ActionIcon
            size="xl"
            radius="xl"
            variant={isVideoOff ? 'filled' : 'light'}
            color={isVideoOff ? 'red' : 'gray'}
            onClick={handleToggleVideo}
          >
            {isVideoOff ? <IconVideoOff size={24} /> : <IconVideo size={24} />}
          </ActionIcon>
        </Tooltip>

        <Tooltip label={callState.isScreenSharing ? 'Stop sharing' : 'Share screen'}>
          <ActionIcon
            size="xl"
            radius="xl"
            variant={callState.isScreenSharing ? 'filled' : 'light'}
            color={callState.isScreenSharing ? 'blue' : 'gray'}
            onClick={handleToggleScreenShare}
          >
            {callState.isScreenSharing ? <IconScreenShareOff size={24} /> : <IconScreenShare size={24} />}
          </ActionIcon>
        </Tooltip>

        <Menu position="top">
          <Menu.Target>
            <Tooltip label="Settings">
              <ActionIcon size="xl" radius="xl" variant="light" color="gray">
                <IconSettings size={24} />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Audio/Video Settings</Menu.Label>
            <Menu.Item>Select Camera</Menu.Item>
            <Menu.Item>Select Microphone</Menu.Item>
            <Menu.Item>Select Speaker</Menu.Item>
          </Menu.Dropdown>
        </Menu>

        <Tooltip label="End Call">
          <ActionIcon size="xl" radius="xl" variant="filled" color="red" onClick={handleEndCall}>
            <IconPhoneOff size={24} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Card>
  );
}
