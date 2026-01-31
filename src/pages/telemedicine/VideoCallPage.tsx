// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Alert, Button, Container, Grid, Stack, Text, Title } from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { Appointment, Patient, Practitioner } from '@medplum/fhirtypes';
import { Loading, useMedplum, useMedplumProfile } from '@medplum/react';
import { IconAlertCircle, IconArrowLeft } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate, useParams } from 'react-router';
import { VideoRoom, WaitingRoom } from '../../components/telemedicine';
import { showErrorNotification } from '../../utils/notifications';
import { getOrCreateRoom, buildRoomUrl, isDailyConfigured } from '../../services/daily';

type CallPhase = 'loading' | 'waiting' | 'in-call' | 'ended' | 'error';

export function VideoCallPage(): JSX.Element {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const medplum = useMedplum();
  const profile = useMedplumProfile() as Practitioner | undefined;
  const navigate = useNavigate();

  const [phase, setPhase] = useState<CallPhase>('loading');
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [roomUrl, setRoomUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!appointmentId) {
      navigate('/telemedicine');
      return;
    }
    loadAppointment();
  }, [appointmentId]);

  const loadAppointment = useCallback(async () => {
    if (!appointmentId) return;

    try {
      const apt = await medplum.readResource('Appointment', appointmentId);
      setAppointment(apt);

      const patientRef = apt.participant?.find((p) => p.actor?.reference?.startsWith('Patient/'));
      if (patientRef?.actor?.reference) {
        const patientId = patientRef.actor.reference.split('/')[1];
        const patientResource = await medplum.readResource('Patient', patientId);
        setPatient(patientResource);
      }

      const existingRoomUrl = apt.extension?.find((e) => e.url?.includes('telemedicine-room-url'))?.valueString;

      if (existingRoomUrl) {
        setRoomUrl(existingRoomUrl);
      } else if (isDailyConfigured()) {
        const roomName = `appointment-${appointmentId}`;
        const room = await getOrCreateRoom(roomName, {
          expiryMinutes: 120,
          maxParticipants: 10,
          enableChat: true,
          enableScreenshare: true,
        });

        const newRoomUrl = room.url;
        setRoomUrl(newRoomUrl);

        await medplum.updateResource({
          ...apt,
          extension: [
            ...(apt.extension || []),
            {
              url: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-room-url',
              valueString: newRoomUrl,
            },
          ],
        });
      } else {
        const fallbackUrl = buildRoomUrl(`appointment-${appointmentId}`);
        setRoomUrl(fallbackUrl);
        setErrorMessage('Daily.co API key not configured. Using fallback URL which may not work.');
      }

      setPhase('waiting');
    } catch (error) {
      console.error('Failed to load appointment:', error);
      setPhase('error');
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load appointment');
    }
  }, [appointmentId, medplum]);

  const handleJoinCall = useCallback(() => {
    setPhase('in-call');
  }, []);

  const handleCallEnd = useCallback(
    async (duration: number) => {
      setPhase('ended');

      if (appointment) {
        try {
          await medplum.updateResource({
            ...appointment,
            status: 'fulfilled',
            extension: [
              ...(appointment.extension || []),
              {
                url: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-call-duration',
                valueInteger: duration,
              },
            ],
          });
        } catch (error) {
          showErrorNotification(error);
        }
      }

      setTimeout(() => navigate('/telemedicine'), 3000);
    },
    [appointment, medplum, navigate]
  );

  const handleCallError = useCallback((error: Error) => {
    console.error('Call error:', error);
    showErrorNotification(error);
  }, []);

  const handleCancel = useCallback(() => {
    navigate('/telemedicine');
  }, [navigate]);

  if (phase === 'loading') {
    return <Loading />;
  }

  if (phase === 'error') {
    return (
      <Container fluid py="md">
        <Stack gap="lg">
          <Button
            variant="subtle"
            leftSection={<IconArrowLeft size={16} />}
            onClick={() => navigate('/telemedicine')}
            w="fit-content"
          >
            Back to Telemedicine
          </Button>
          <Alert icon={<IconAlertCircle size={16} />} title="Error" color="red">
            {errorMessage || 'An error occurred while loading the video call.'}
          </Alert>
          <Button onClick={loadAppointment}>Retry</Button>
        </Stack>
      </Container>
    );
  }

  const participantName = profile?.name?.[0] ? formatHumanName(profile.name[0]) : 'Provider';
  const appointmentTime = appointment?.start
    ? new Date(appointment.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <Container fluid py="md">
      <Stack gap="lg">
        <Button
          variant="subtle"
          leftSection={<IconArrowLeft size={16} />}
          onClick={() => navigate('/telemedicine')}
          w="fit-content"
        >
          Back to Telemedicine
        </Button>

        {errorMessage && (
          <Alert icon={<IconAlertCircle size={16} />} title="Warning" color="yellow">
            {errorMessage}
          </Alert>
        )}

        {phase === 'waiting' && (
          <WaitingRoom
            appointmentTime={appointmentTime}
            provider={profile}
            queuePosition={1}
            estimatedWaitMinutes={0}
            onJoinCall={handleJoinCall}
            onCancel={handleCancel}
          />
        )}

        {phase === 'in-call' && roomUrl && (
          <Grid>
            <Grid.Col span={12}>
              <VideoRoom
                roomUrl={roomUrl}
                participantName={participantName}
                participantType="provider"
                onCallEnd={handleCallEnd}
                onError={handleCallError}
              />
            </Grid.Col>
          </Grid>
        )}

        {phase === 'ended' && (
          <Stack align="center" py="xl">
            <Title order={3}>Call Ended</Title>
            <Text c="dimmed">Redirecting to dashboard...</Text>
          </Stack>
        )}
      </Stack>
    </Container>
  );
}
