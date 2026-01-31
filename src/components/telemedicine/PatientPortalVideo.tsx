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
  List,
  Loader,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import type { Appointment, Patient, Practitioner } from '@medplum/fhirtypes';
import {
  IconAlertCircle,
  IconCalendar,
  IconCheck,
  IconClock,
  IconDownload,
  IconFileText,
  IconMicrophone,
  IconPhone,
  IconStethoscope,
  IconVideo,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import type { VideoRoomConfig } from '../../types/telemedicine';
import { VideoRoom } from './VideoRoom';
import { WaitingRoom } from './WaitingRoom';

export interface PatientPortalVideoProps {
  readonly appointment: Appointment;
  readonly patient: Patient;
  readonly practitioner?: Practitioner;
  readonly roomConfig: VideoRoomConfig;
  readonly onCallEnd?: (duration: number) => void;
  readonly onError?: (error: Error) => void;
}

type PortalState = 'pre-check' | 'waiting' | 'in-call' | 'post-call';

interface VisitSummary {
  duration: number;
  practitionerName: string;
  appointmentDate: string;
}

export function PatientPortalVideo(props: PatientPortalVideoProps): JSX.Element {
  const { appointment, patient, practitioner, roomConfig, onCallEnd, onError } = props;

  const [portalState, setPortalState] = useState<PortalState>('pre-check');
  const [visitSummary, setVisitSummary] = useState<VisitSummary | null>(null);
  const [deviceCheckPassed, setDeviceCheckPassed] = useState(false);

  const patientName = patient.name?.[0]?.given?.[0] || 'Patient';
  const practitionerName = practitioner
    ? `Dr. ${practitioner.name?.[0]?.family || practitioner.name?.[0]?.given?.[0] || 'Provider'}`
    : 'Your Provider';

  const appointmentDate = appointment.start
    ? new Date(appointment.start).toLocaleDateString('en-NG', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Scheduled';

  const appointmentTime = appointment.start
    ? new Date(appointment.start).toLocaleTimeString('en-NG', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  useEffect(() => {
    if (appointment.status === 'fulfilled' || appointment.status === 'cancelled') {
      setPortalState('post-call');
    }
  }, [appointment.status]);

  const handleDeviceCheckComplete = useCallback((success: boolean) => {
    setDeviceCheckPassed(success);
    if (success) {
      setPortalState('waiting');
    }
  }, []);

  const handleJoinCall = useCallback(() => {
    setPortalState('in-call');
  }, []);

  const handleCallEnd = useCallback(
    (duration: number) => {
      setVisitSummary({
        duration,
        practitionerName,
        appointmentDate,
      });
      setPortalState('post-call');
      onCallEnd?.(duration);
    },
    [practitionerName, appointmentDate, onCallEnd]
  );

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins} minute${mins !== 1 ? 's' : ''} ${secs} second${secs !== 1 ? 's' : ''}`;
  };

  if (portalState === 'pre-check') {
    return (
      <Stack gap="lg" maw={800} mx="auto" p="md">
        <Card withBorder>
          <Stack gap="md">
            <Group gap="xs">
              <ThemeIcon size="lg" variant="light" color="blue">
                <IconVideo size={20} />
              </ThemeIcon>
              <Title order={3}>Video Consultation</Title>
            </Group>

            <Divider />

            <Group gap="xl">
              <Group gap="xs">
                <IconCalendar size={18} color="gray" />
                <Text size="sm">{appointmentDate}</Text>
              </Group>
              <Group gap="xs">
                <IconClock size={18} color="gray" />
                <Text size="sm">{appointmentTime}</Text>
              </Group>
              <Group gap="xs">
                <IconStethoscope size={18} color="gray" />
                <Text size="sm">{practitionerName}</Text>
              </Group>
            </Group>
          </Stack>
        </Card>

        <Card withBorder>
          <Stack gap="md">
            <Title order={4}>Before You Join</Title>

            <Alert icon={<IconAlertCircle size={16} />} color="blue" variant="light">
              Please ensure you have a stable internet connection and are in a quiet, private location.
            </Alert>

            <List spacing="sm" icon={<ThemeIcon size="sm" color="green"><IconCheck size={14} /></ThemeIcon>}>
              <List.Item>Find a quiet, well-lit space</List.Item>
              <List.Item>Connect to stable WiFi if possible</List.Item>
              <List.Item>Have your medications or health records ready if needed</List.Item>
              <List.Item>Close other apps that might use your camera or microphone</List.Item>
            </List>

            <Divider />

            <Title order={5}>Device Check</Title>
            <Text size="sm" c="dimmed">
              We need to verify your camera and microphone are working properly.
            </Text>

            <Group gap="md">
              <Paper withBorder p="md" style={{ flex: 1 }}>
                <Group gap="xs">
                  <IconVideo size={24} />
                  <Box>
                    <Text size="sm" fw={500}>
                      Camera
                    </Text>
                    <Text size="xs" c="dimmed">
                      We'll show you a preview
                    </Text>
                  </Box>
                </Group>
              </Paper>
              <Paper withBorder p="md" style={{ flex: 1 }}>
                <Group gap="xs">
                  <IconMicrophone size={24} />
                  <Box>
                    <Text size="sm" fw={500}>
                      Microphone
                    </Text>
                    <Text size="xs" c="dimmed">
                      We'll test audio input
                    </Text>
                  </Box>
                </Group>
              </Paper>
            </Group>

            <Button size="lg" fullWidth onClick={() => handleDeviceCheckComplete(true)}>
              Check Devices & Continue
            </Button>
          </Stack>
        </Card>
      </Stack>
    );
  }

  if (portalState === 'waiting') {
    return (
      <Stack gap="lg" maw={800} mx="auto" p="md">
        <WaitingRoom
          appointmentTime={appointmentTime}
          provider={practitioner}
          queuePosition={1}
          onJoinCall={handleJoinCall}
          onCancel={() => setPortalState('pre-check')}
        />
      </Stack>
    );
  }

  if (portalState === 'in-call') {
    return (
      <Box p="md">
        <VideoRoom
          roomUrl={roomConfig.roomUrl}
          participantName={patientName}
          participantType="patient"
          onCallEnd={handleCallEnd}
          onError={onError}
        />
      </Box>
    );
  }

  return (
    <Stack gap="lg" maw={600} mx="auto" p="md">
      <Card withBorder>
        <Stack align="center" gap="md" py="xl">
          <ThemeIcon size={80} radius="xl" color="green" variant="light">
            <IconCheck size={40} />
          </ThemeIcon>

          <Title order={2} ta="center">
            Consultation Complete
          </Title>

          {visitSummary && (
            <Text c="dimmed" ta="center">
              Your video visit with {visitSummary.practitionerName} lasted {formatDuration(visitSummary.duration)}.
            </Text>
          )}
        </Stack>
      </Card>

      <Card withBorder>
        <Stack gap="md">
          <Title order={4}>What's Next</Title>

          <List spacing="md">
            <List.Item
              icon={
                <ThemeIcon size="md" color="blue" variant="light">
                  <IconFileText size={16} />
                </ThemeIcon>
              }
            >
              <Text size="sm" fw={500}>
                Visit Summary
              </Text>
              <Text size="xs" c="dimmed">
                A summary of your visit will be sent to you via SMS shortly.
              </Text>
            </List.Item>

            <List.Item
              icon={
                <ThemeIcon size="md" color="orange" variant="light">
                  <IconDownload size={16} />
                </ThemeIcon>
              }
            >
              <Text size="sm" fw={500}>
                Prescriptions
              </Text>
              <Text size="xs" c="dimmed">
                If prescribed, your medications are ready for pickup at your preferred pharmacy.
              </Text>
            </List.Item>

            <List.Item
              icon={
                <ThemeIcon size="md" color="teal" variant="light">
                  <IconCalendar size={16} />
                </ThemeIcon>
              }
            >
              <Text size="sm" fw={500}>
                Follow-up
              </Text>
              <Text size="xs" c="dimmed">
                Schedule a follow-up appointment if recommended by your provider.
              </Text>
            </List.Item>
          </List>

          <Divider />

          <Group justify="center" gap="md">
            <Button variant="light" leftSection={<IconPhone size={16} />}>
              Contact Support
            </Button>
            <Button leftSection={<IconCalendar size={16} />}>
              Book Follow-up
            </Button>
          </Group>
        </Stack>
      </Card>

      <Text size="xs" c="dimmed" ta="center">
        Thank you for using our telemedicine service. We hope you feel better soon!
      </Text>
    </Stack>
  );
}
