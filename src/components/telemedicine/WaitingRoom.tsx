// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Paper,
  Progress,
  Select,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { Practitioner } from '@medplum/fhirtypes';
import {
  IconAlertCircle,
  IconCamera,
  IconCameraOff,
  IconCheck,
  IconMicrophone,
  IconMicrophoneOff,
  IconPhone,
  IconUser,
  IconVolume,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import type { DeviceState } from '../../types/telemedicine';

export interface WaitingRoomProps {
  readonly appointmentTime: string;
  readonly provider?: Practitioner;
  readonly queuePosition?: number;
  readonly estimatedWaitMinutes?: number;
  readonly onJoinCall: () => void;
  readonly onCancel: () => void;
}

export function WaitingRoom(props: WaitingRoomProps): JSX.Element {
  const { appointmentTime, provider, queuePosition, estimatedWaitMinutes, onJoinCall, onCancel } = props;

  const [deviceState, setDeviceState] = useState<DeviceState>({
    hasCamera: false,
    hasMicrophone: false,
    hasSpeaker: false,
    cameraEnabled: false,
    microphoneEnabled: false,
    availableCameras: [],
    availableMicrophones: [],
    availableSpeakers: [],
  });
  const [isCheckingDevices, setIsCheckingDevices] = useState(true);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [providerReady, setProviderReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    checkDevices();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (queuePosition === 1) {
      const timer = setTimeout(() => setProviderReady(true), 3000);
      return () => clearTimeout(timer);
    }
  }, [queuePosition]);

  const checkDevices = useCallback(async () => {
    setIsCheckingDevices(true);
    setDeviceError(null);

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();

      const cameras = devices.filter((d) => d.kind === 'videoinput');
      const microphones = devices.filter((d) => d.kind === 'audioinput');
      const speakers = devices.filter((d) => d.kind === 'audiooutput');

      setDeviceState((prev) => ({
        ...prev,
        hasCamera: cameras.length > 0,
        hasMicrophone: microphones.length > 0,
        hasSpeaker: speakers.length > 0,
        availableCameras: cameras,
        availableMicrophones: microphones,
        availableSpeakers: speakers,
        selectedCamera: cameras[0]?.deviceId,
        selectedMicrophone: microphones[0]?.deviceId,
        selectedSpeaker: speakers[0]?.deviceId,
      }));

      const stream = await navigator.mediaDevices.getUserMedia({
        video: cameras.length > 0,
        audio: microphones.length > 0,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      setDeviceState((prev) => ({
        ...prev,
        cameraEnabled: stream.getVideoTracks().length > 0,
        microphoneEnabled: stream.getAudioTracks().length > 0,
      }));

      setIsReady(true);
    } catch (error) {
      const err = error as Error;
      if (err.name === 'NotAllowedError') {
        setDeviceError('Please allow camera and microphone access to join the video call.');
      } else if (err.name === 'NotFoundError') {
        setDeviceError('No camera or microphone found. Please connect a device and try again.');
      } else {
        setDeviceError('Unable to access camera or microphone. Please check your device settings.');
      }
    } finally {
      setIsCheckingDevices(false);
    }
  }, []);

  const toggleCamera = useCallback(() => {
    if (streamRef.current) {
      const videoTrack = streamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setDeviceState((prev) => ({ ...prev, cameraEnabled: videoTrack.enabled }));
      }
    }
  }, []);

  const toggleMicrophone = useCallback(() => {
    if (streamRef.current) {
      const audioTrack = streamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setDeviceState((prev) => ({ ...prev, microphoneEnabled: audioTrack.enabled }));
      }
    }
  }, []);

  const handleCameraChange = useCallback(
    async (deviceId: string | null) => {
      if (!deviceId) return;

      if (streamRef.current) {
        streamRef.current.getVideoTracks().forEach((track) => track.stop());
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId } },
          audio: deviceState.microphoneEnabled,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        setDeviceState((prev) => ({
          ...prev,
          selectedCamera: deviceId,
          cameraEnabled: true,
        }));
      } catch {
        setDeviceError('Failed to switch camera');
      }
    },
    [deviceState.microphoneEnabled]
  );

  const canJoin = isReady && providerReady && !deviceError;

  return (
    <Card withBorder shadow="sm" radius="md" p="xl" maw={800} mx="auto">
      <Stack gap="lg">
        <Group justify="space-between">
          <div>
            <Title order={3}>Video Consultation</Title>
            <Text c="dimmed" size="sm">
              Scheduled for {appointmentTime}
            </Text>
          </div>
          {queuePosition !== undefined && (
            <Badge size="lg" variant="light" color={queuePosition === 1 ? 'green' : 'blue'}>
              {queuePosition === 1 ? 'You are next' : `Queue position: ${queuePosition}`}
            </Badge>
          )}
        </Group>

        {provider && (
          <Paper withBorder p="md" radius="md">
            <Group>
              <ThemeIcon size="xl" radius="xl" variant="light">
                <IconUser size={24} />
              </ThemeIcon>
              <div>
                <Text fw={500}>
                  {provider.name?.[0] ? formatHumanName(provider.name[0]) : 'Your Provider'}
                </Text>
                <Text size="sm" c="dimmed">
                  {providerReady ? 'Ready to see you' : 'Preparing for your appointment'}
                </Text>
              </div>
              {providerReady && (
                <Badge color="green" variant="dot" ml="auto">
                  Online
                </Badge>
              )}
            </Group>
          </Paper>
        )}

        {estimatedWaitMinutes !== undefined && estimatedWaitMinutes > 0 && (
          <Alert variant="light" color="blue">
            <Group>
              <Loader size="sm" />
              <Text size="sm">Estimated wait time: {estimatedWaitMinutes} minute(s)</Text>
            </Group>
          </Alert>
        )}

        <Divider label="Device Check" labelPosition="center" />

        {isCheckingDevices ? (
          <Stack align="center" py="xl">
            <Loader size="lg" />
            <Text>Checking your camera and microphone...</Text>
          </Stack>
        ) : deviceError ? (
          <Alert color="red" icon={<IconAlertCircle size={16} />}>
            {deviceError}
            <Button variant="light" size="xs" mt="sm" onClick={checkDevices}>
              Retry
            </Button>
          </Alert>
        ) : (
          <>
            <Box style={{ position: 'relative', borderRadius: 8, overflow: 'hidden' }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: '100%',
                  maxHeight: 300,
                  objectFit: 'cover',
                  background: '#1a1a1a',
                  transform: 'scaleX(-1)',
                }}
              />
              {!deviceState.cameraEnabled && (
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
                  <Stack align="center" gap="xs">
                    <IconCameraOff size={48} color="white" />
                    <Text c="white">Camera is off</Text>
                  </Stack>
                </Box>
              )}

              <Group
                gap="xs"
                style={{
                  position: 'absolute',
                  bottom: 12,
                  left: '50%',
                  transform: 'translateX(-50%)',
                }}
              >
                <Button
                  variant={deviceState.cameraEnabled ? 'light' : 'filled'}
                  color={deviceState.cameraEnabled ? 'gray' : 'red'}
                  leftSection={deviceState.cameraEnabled ? <IconCamera size={16} /> : <IconCameraOff size={16} />}
                  onClick={toggleCamera}
                >
                  {deviceState.cameraEnabled ? 'Camera On' : 'Camera Off'}
                </Button>
                <Button
                  variant={deviceState.microphoneEnabled ? 'light' : 'filled'}
                  color={deviceState.microphoneEnabled ? 'gray' : 'red'}
                  leftSection={
                    deviceState.microphoneEnabled ? <IconMicrophone size={16} /> : <IconMicrophoneOff size={16} />
                  }
                  onClick={toggleMicrophone}
                >
                  {deviceState.microphoneEnabled ? 'Mic On' : 'Mic Off'}
                </Button>
              </Group>
            </Box>

            <Stack gap="xs">
              <Group gap="xs">
                <DeviceCheckItem
                  label="Camera"
                  isAvailable={deviceState.hasCamera}
                  isEnabled={deviceState.cameraEnabled}
                />
                <DeviceCheckItem
                  label="Microphone"
                  isAvailable={deviceState.hasMicrophone}
                  isEnabled={deviceState.microphoneEnabled}
                />
                <DeviceCheckItem label="Speaker" isAvailable={deviceState.hasSpeaker} isEnabled={true} />
              </Group>

              {deviceState.availableCameras.length > 1 && (
                <Select
                  label="Camera"
                  size="xs"
                  value={deviceState.selectedCamera}
                  onChange={handleCameraChange}
                  data={deviceState.availableCameras.map((c) => ({
                    value: c.deviceId,
                    label: c.label || 'Camera',
                  }))}
                />
              )}
            </Stack>
          </>
        )}

        {isReady && !providerReady && (
          <Paper withBorder p="md" radius="md" bg="blue.0">
            <Stack gap="xs">
              <Group gap="xs">
                <Loader size="xs" />
                <Text size="sm" fw={500}>
                  Waiting for your provider...
                </Text>
              </Group>
              <Progress value={33} animated size="sm" />
            </Stack>
          </Paper>
        )}

        <Group justify="space-between" mt="md">
          <Button variant="subtle" color="gray" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            size="lg"
            leftSection={<IconPhone size={20} />}
            disabled={!canJoin}
            onClick={onJoinCall}
            color="green"
          >
            {canJoin ? 'Join Call' : 'Waiting...'}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

interface DeviceCheckItemProps {
  label: string;
  isAvailable: boolean;
  isEnabled: boolean;
}

function DeviceCheckItem({ label, isAvailable, isEnabled }: DeviceCheckItemProps): JSX.Element {
  const icon = label === 'Camera' ? IconCamera : label === 'Microphone' ? IconMicrophone : IconVolume;
  const Icon = icon;

  return (
    <Paper withBorder p="xs" radius="md" style={{ flex: 1 }}>
      <Group gap="xs" justify="center">
        <ThemeIcon
          size="sm"
          radius="xl"
          color={isAvailable && isEnabled ? 'green' : isAvailable ? 'yellow' : 'red'}
          variant="light"
        >
          {isAvailable && isEnabled ? <IconCheck size={12} /> : isAvailable ? <Icon size={12} /> : <IconX size={12} />}
        </ThemeIcon>
        <Text size="xs">{label}</Text>
      </Group>
    </Paper>
  );
}
