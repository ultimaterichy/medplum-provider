// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Container, Grid, Stack, Title } from '@mantine/core';
import { formatHumanName, getReferenceString } from '@medplum/core';
import type { Appointment, Patient, Practitioner } from '@medplum/fhirtypes';
import { Loading, useMedplum, useMedplumProfile } from '@medplum/react';
import { IconArrowLeft } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate, useParams } from 'react-router';
import { VideoRoom, WaitingRoom } from '../../components/telemedicine';
import type { VideoRoomConfig } from '../../types/telemedicine';
import { showErrorNotification } from '../../utils/notifications';

type CallPhase = 'loading' | 'waiting' | 'in-call' | 'ended';

export function VideoCallPage(): JSX.Element {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const medplum = useMedplum();
  const profile = useMedplumProfile() as Practitioner | undefined;
  const navigate = useNavigate();

  const [phase, setPhase] = useState<CallPhase>('loading');
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [roomConfig, setRoomConfig] = useState<VideoRoomConfig | null>(null);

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
        setRoomConfig({
          roomUrl: existingRoomUrl,
          roomName: `appointment-${appointmentId}`,
        });
      } else {
        const newRoomUrl = `https://your-domain.daily.co/appointment-${appointmentId}`;
        setRoomConfig({
          roomUrl: newRoomUrl,
          roomName: `appointment-${appointmentId}`,
        });

        await medplum.updateResource({
          ...apt,
          extension: [
            ...(apt.extension || []),
            {
              url: 'https://nigeria-emr.com/fhir/StructureDefinition/telemedicine-room-url',
              valueString: newRoomUrl,
            },
          ],
        });
      }

      setPhase('waiting');
    } catch (error) {
      showErrorNotification(error);
      navigate('/telemedicine');
    }
  }, [appointmentId, medplum, navigate]);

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
                url: 'https://nigeria-emr.com/fhir/StructureDefinition/telemedicine-call-duration',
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

  const handleCancel = useCallback(() => {
    navigate('/telemedicine');
  }, [navigate]);

  if (phase === 'loading') {
    return <Loading />;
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

        {phase === 'in-call' && roomConfig && (
          <Grid>
            <Grid.Col span={12}>
              <VideoRoom
                roomConfig={roomConfig}
                participantName={participantName}
                participantType="provider"
                onCallEnd={handleCallEnd}
              />
            </Grid.Col>
          </Grid>
        )}

        {phase === 'ended' && (
          <Stack align="center" py="xl">
            <Title order={3}>Call Ended</Title>
            <p>Redirecting to dashboard...</p>
          </Stack>
        )}
      </Stack>
    </Container>
  );
}
