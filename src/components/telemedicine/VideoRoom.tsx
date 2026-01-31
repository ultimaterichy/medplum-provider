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
  IconCheck,
} from '@tabler/icons-react';
import { useCallback, useEffect, useRef } from 'react';
import type { JSX } from 'react';
import { useDailyCall } from '../../hooks/useDailyCall';
import type { NetworkQuality, Participant } from '../../hooks/useDailyCall';

export interface VideoRoomProps {
  readonly roomUrl: string;
  readonly participantName: string;
  readonly participantType: 'provider' | 'patient';
  readonly onCallEnd: (duration: number) => void;
  readonly onError?: (error: Error) => void;
}

const NETWORK_QUALITY_ICONS: Record<NetworkQuality, typeof IconWifi> = {
  good: IconWifi,
  low: IconWifi2,
  'very-low': IconWifi1,
  unknown: IconWifi,
};

const NETWORK_QUALITY_COLORS: Record<NetworkQuality, string> = {
  good: 'green',
  low: 'yellow',
  'very-low': 'red',
  unknown: 'gray',
};

function ParticipantVideo({ participant, isLarge }: { participant: Participant; isLarge: boolean }): JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && participant.videoTrack) {
      const stream = new MediaStream([participant.videoTrack]);
      videoRef.current.srcObject = stream;
    } else if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [participant.videoTrack]);

  if (!participant.hasVideo) {
    return (
      <Box
        style={{
          width: '100%',
          height: '100%',
          background: '#333',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Stack align="center" gap="xs">
          <IconVideoOff size={isLarge ? 48 : 24} color="white" />
          <Text c="white" size={isLarge ? 'lg' : 'xs'}>
            {participant.userName}
          </Text>
        </Stack>
      </Box>
    );
  }

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={participant.isLocal}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transform: participant.isLocal ? 'scaleX(-1)' : undefined,
      }}
    />
  );
}

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VideoRoom(props: VideoRoomProps): JSX.Element {
  const { roomUrl, participantName, onCallEnd, onError } = props;

  const {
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
  } = useDailyCall({
    roomUrl,
    userName: participantName,
    onError,
  });

  useEffect(() => {
    join();
  }, [join]);

  const handleEndCall = useCallback(async () => {
    await leave();
    onCallEnd(duration);
  }, [leave, onCallEnd, duration]);

  const NetworkIcon = NETWORK_QUALITY_ICONS[networkQuality];
  const networkColor = NETWORK_QUALITY_COLORS[networkQuality];

  if (status === 'joining' || status === 'idle') {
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

  if (status === 'error') {
    return (
      <Card withBorder h="100%" mih={500}>
        <Stack align="center" justify="center" h="100%">
          <Text size="lg" c="red">
            Failed to connect to video call
          </Text>
          <Text size="sm" c="dimmed">
            Please check your camera and microphone permissions
          </Text>
          <Button onClick={() => join()} mt="md">
            Retry Connection
          </Button>
        </Stack>
      </Card>
    );
  }

  if (status === 'left') {
    return (
      <Card withBorder h="100%" mih={500}>
        <Stack align="center" justify="center" h="100%">
          <Text size="lg">Call Ended</Text>
          <Text size="sm" c="dimmed">
            Duration: {formatDuration(duration)}
          </Text>
        </Stack>
      </Card>
    );
  }

  const remoteParticipant = participants[0];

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
        {remoteParticipant ? (
          <ParticipantVideo participant={remoteParticipant} isLarge />
        ) : (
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
            <Loader color="white" size="lg" />
            <Text c="white" size="lg">
              Waiting for other participant...
            </Text>
          </Stack>
        )}

        {localParticipant && (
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
            <ParticipantVideo participant={localParticipant} isLarge={false} />
            <Badge
              size="xs"
              style={{
                position: 'absolute',
                bottom: 4,
                left: 4,
              }}
            >
              You
            </Badge>
          </Paper>
        )}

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
              {formatDuration(duration)}
            </Badge>
            <Badge color="blue" variant="light" size="sm">
              {participants.length + 1} participant{participants.length !== 0 ? 's' : ''}
            </Badge>
          </Group>
          <Group gap="xs">
            <Tooltip label={`Network: ${networkQuality}`}>
              <ActionIcon variant="transparent" color={networkColor}>
                <NetworkIcon size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Participants">
              <ActionIcon variant="transparent" color="white">
                <IconUsers size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Chat">
              <ActionIcon variant="transparent" color="white">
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
            onClick={toggleMute}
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
            onClick={toggleVideo}
          >
            {isVideoOff ? <IconVideoOff size={24} /> : <IconVideo size={24} />}
          </ActionIcon>
        </Tooltip>

        <Tooltip label={isScreenSharing ? 'Stop sharing' : 'Share screen'}>
          <ActionIcon
            size="xl"
            radius="xl"
            variant={isScreenSharing ? 'filled' : 'light'}
            color={isScreenSharing ? 'blue' : 'gray'}
            onClick={toggleScreenShare}
          >
            {isScreenSharing ? <IconScreenShareOff size={24} /> : <IconScreenShare size={24} />}
          </ActionIcon>
        </Tooltip>

        <Menu position="top" shadow="md">
          <Menu.Target>
            <Tooltip label="Settings">
              <ActionIcon size="xl" radius="xl" variant="light" color="gray">
                <IconSettings size={24} />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Camera</Menu.Label>
            {cameras.map((cam) => (
              <Menu.Item
                key={cam.deviceId}
                onClick={() => selectCamera(cam.deviceId)}
                rightSection={selectedCamera === cam.deviceId ? <IconCheck size={14} /> : null}
              >
                {cam.label}
              </Menu.Item>
            ))}
            {cameras.length === 0 && (
              <Menu.Item disabled>No cameras found</Menu.Item>
            )}

            <Menu.Divider />
            <Menu.Label>Microphone</Menu.Label>
            {microphones.map((mic) => (
              <Menu.Item
                key={mic.deviceId}
                onClick={() => selectMicrophone(mic.deviceId)}
                rightSection={selectedMicrophone === mic.deviceId ? <IconCheck size={14} /> : null}
              >
                {mic.label}
              </Menu.Item>
            ))}
            {microphones.length === 0 && (
              <Menu.Item disabled>No microphones found</Menu.Item>
            )}

            <Menu.Divider />
            <Menu.Label>Speaker</Menu.Label>
            {speakers.map((spk) => (
              <Menu.Item
                key={spk.deviceId}
                onClick={() => selectSpeaker(spk.deviceId)}
                rightSection={selectedSpeaker === spk.deviceId ? <IconCheck size={14} /> : null}
              >
                {spk.label}
              </Menu.Item>
            ))}
            {speakers.length === 0 && (
              <Menu.Item disabled>No speakers found</Menu.Item>
            )}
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
