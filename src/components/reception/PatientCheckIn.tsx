// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Alert, Button, Card, Group, Stack, Text, Title } from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { Appointment, Encounter, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertCircle, IconCheck, IconClock, IconUser } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/nigeria-emr';
import { showErrorNotification } from '../../utils/notifications';
import { PatientBanner } from '../common/PatientBanner';
import { PatientSearch } from '../common/PatientSearch';

export interface PatientCheckInProps {
  /** Callback when check-in is successful */
  readonly onSuccess?: (encounter: Encounter) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

interface AppointmentDisplay {
  appointment: Appointment;
  doctorName: string;
  time: string;
  type: string;
}

function generateQueueNumber(): number {
  // Simple queue number generation - in production this should be more sophisticated
  return Math.floor(Math.random() * 900) + 100;
}

export function PatientCheckIn(props: PatientCheckInProps): JSX.Element {
  const { onSuccess, onCancel } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | undefined>();
  const [appointments, setAppointments] = useState<AppointmentDisplay[]>([]);
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentDisplay | undefined>();
  const [loadingAppointments, setLoadingAppointments] = useState(false);

  // Fetch today's appointments for selected patient
  useEffect(() => {
    if (!selectedPatient?.id) {
      setAppointments([]);
      setSelectedAppointment(undefined);
      return;
    }

    const fetchAppointments = async (): Promise<void> => {
      setLoadingAppointments(true);
      try {
        const today = new Date().toISOString().split('T')[0];
        const startOfDay = `${today}T00:00:00Z`;
        const endOfDay = `${today}T23:59:59Z`;

        const results = await medplum.searchResources(
          'Appointment',
          `patient=Patient/${selectedPatient.id}&date=ge${startOfDay}&date=le${endOfDay}&status=booked`
        );

        const appointmentDisplays: AppointmentDisplay[] = results.map((appointment) => {
          const practitionerParticipant = appointment.participant?.find((p) =>
            p.actor?.reference?.startsWith('Practitioner/')
          );
          const doctorName = practitionerParticipant?.actor?.display || 'Unknown Doctor';
          const time = appointment.start
            ? new Date(appointment.start).toLocaleTimeString('en-NG', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Unknown time';
          const type = appointment.appointmentType?.coding?.[0]?.display || 'General';

          return {
            appointment,
            doctorName,
            time,
            type,
          };
        });

        setAppointments(appointmentDisplays);
      } catch (error) {
        console.error('Error fetching appointments:', error);
        setAppointments([]);
      } finally {
        setLoadingAppointments(false);
      }
    };

    fetchAppointments();
  }, [selectedPatient, medplum]);

  const handleCheckIn = useCallback(async () => {
    if (!selectedPatient || !selectedAppointment) {
      showErrorNotification('Please select a patient and appointment');
      return;
    }

    setLoading(true);
    try {
      // Update appointment status to arrived
      await medplum.updateResource({
        ...selectedAppointment.appointment,
        status: 'arrived',
      });

      // Create encounter for this visit
      const queueNumber = generateQueueNumber();
      const encounter: Encounter = {
        resourceType: 'Encounter',
        status: 'arrived',
        class: {
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'AMB',
          display: 'ambulatory',
        },
        subject: {
          reference: `Patient/${selectedPatient.id}`,
          display: selectedPatient.name?.[0] ? formatHumanName(selectedPatient.name[0]) : undefined,
        },
        appointment: [
          {
            reference: `Appointment/${selectedAppointment.appointment.id}`,
          },
        ],
        period: {
          start: new Date().toISOString(),
        },
        extension: [
          {
            url: FHIR_EXTENSIONS.QUEUE_NUMBER,
            valueInteger: queueNumber,
          },
          {
            url: FHIR_EXTENSIONS.CHECK_IN_TIME,
            valueDateTime: new Date().toISOString(),
          },
        ],
      };

      // Add practitioner from appointment
      const practitionerParticipant = selectedAppointment.appointment.participant?.find((p) =>
        p.actor?.reference?.startsWith('Practitioner/')
      );
      if (practitionerParticipant?.actor?.reference) {
        encounter.participant = [
          {
            individual: {
              reference: practitionerParticipant.actor.reference,
              display: practitionerParticipant.actor.display,
            },
          },
        ];
      }

      const createdEncounter = await medplum.createResource(encounter);

      onSuccess?.(createdEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [selectedPatient, selectedAppointment, medplum, onSuccess]);

  return (
    <Stack gap="lg">
      {/* Patient Selection */}
      <Card shadow="sm" padding="md" radius="md" withBorder>
        <Stack gap="md">
          <Title order={4}>Patient Check-In</Title>

          {selectedPatient ? (
            <Stack gap="sm">
              <PatientBanner patient={selectedPatient} />
              <Button variant="subtle" size="xs" onClick={() => setSelectedPatient(undefined)}>
                Search Different Patient
              </Button>
            </Stack>
          ) : (
            <PatientSearch onSelect={setSelectedPatient} label="Search Patient by Name, MRN, or Phone" />
          )}
        </Stack>
      </Card>

      {/* Appointments */}
      {selectedPatient && (
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Title order={4}>Today&apos;s Appointments</Title>

            {loadingAppointments ? (
              <Text c="dimmed">Loading appointments...</Text>
            ) : appointments.length === 0 ? (
              <Alert icon={<IconAlertCircle size={16} />} color="yellow">
                No appointments found for today. Patient may need to book an appointment first.
              </Alert>
            ) : (
              <Stack gap="sm">
                {appointments.map((appt) => (
                  <Card
                    key={appt.appointment.id}
                    padding="sm"
                    radius="sm"
                    withBorder
                    style={{
                      cursor: 'pointer',
                      borderColor:
                        selectedAppointment?.appointment.id === appt.appointment.id
                          ? 'var(--mantine-color-blue-6)'
                          : undefined,
                      backgroundColor:
                        selectedAppointment?.appointment.id === appt.appointment.id
                          ? 'var(--mantine-color-blue-light)'
                          : undefined,
                    }}
                    onClick={() => setSelectedAppointment(appt)}
                  >
                    <Group justify="space-between">
                      <Group gap="sm">
                        <IconClock size={20} />
                        <div>
                          <Text fw={500}>{appt.time}</Text>
                          <Text size="sm" c="dimmed">
                            {appt.doctorName}
                          </Text>
                        </div>
                      </Group>
                      <Group gap="xs">
                        <Text size="sm" c="dimmed">
                          {appt.type}
                        </Text>
                        {selectedAppointment?.appointment.id === appt.appointment.id && (
                          <IconCheck size={20} color="var(--mantine-color-blue-6)" />
                        )}
                      </Group>
                    </Group>
                  </Card>
                ))}
              </Stack>
            )}
          </Stack>
        </Card>
      )}

      {/* Check-in Actions */}
      {selectedPatient && selectedAppointment && (
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Group gap="xs">
              <IconUser size={20} />
              <Title order={4}>Confirm Check-In</Title>
            </Group>

            <Text size="sm">
              Checking in <strong>{selectedPatient.name?.[0] ? formatHumanName(selectedPatient.name[0]) : 'Patient'}</strong>{' '}
              for appointment at <strong>{selectedAppointment.time}</strong> with{' '}
              <strong>{selectedAppointment.doctorName}</strong>
            </Text>

            <Group justify="flex-end">
              {onCancel && (
                <Button variant="subtle" onClick={onCancel} disabled={loading}>
                  Cancel
                </Button>
              )}
              <Button onClick={handleCheckIn} loading={loading} leftSection={<IconCheck size={16} />}>
                Complete Check-In
              </Button>
            </Group>
          </Stack>
        </Card>
      )}
    </Stack>
  );
}
