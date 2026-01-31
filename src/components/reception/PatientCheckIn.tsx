// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Alert, Badge, Box, Button, Card, Group, Modal, Radio, Stack, Text, Textarea, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { formatHumanName } from '@medplum/core';
import type { Appointment, Encounter, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertCircle, IconCheck, IconClock, IconUser } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import {
  DEFAULT_TRIAGE_LEVEL,
  FHIR_EXTENSIONS,
  TRIAGE_EXTENSIONS,
  TRIAGE_LEVELS,
  type TriageLevel,
} from '../../types/syntelyx-emr';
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
  status: Appointment['status'];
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

  // Triage modal state
  const [triageModalOpened, { open: openTriageModal, close: closeTriageModal }] = useDisclosure(false);
  const [selectedTriageLevel, setSelectedTriageLevel] = useState<TriageLevel>(DEFAULT_TRIAGE_LEVEL);
  const [triageNotes, setTriageNotes] = useState('');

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

        // Search for appointments that are booked, pending, or proposed (not yet checked in)
        // Using object format for search params for better reliability
        const results = await medplum.searchResources('Appointment', {
          patient: `Patient/${selectedPatient.id}`,
          date: `ge${startOfDay}`,
          'status:not': 'fulfilled,cancelled,noshow',
          _sort: 'date',
          _count: '20',
        });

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
            status: appointment.status,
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

  // Open triage modal
  const handleStartCheckIn = useCallback(() => {
    if (!selectedPatient || !selectedAppointment) {
      showErrorNotification('Please select a patient and appointment');
      return;
    }
    setSelectedTriageLevel(DEFAULT_TRIAGE_LEVEL);
    setTriageNotes('');
    openTriageModal();
  }, [selectedPatient, selectedAppointment, openTriageModal]);

  // Perform actual check-in with triage
  const handleCheckInWithTriage = useCallback(async () => {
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
      const triageInfo = TRIAGE_LEVELS[selectedTriageLevel];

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
        priority: {
          coding: [
            {
              system: 'https://syntelyx-emr.com/triage-level',
              code: selectedTriageLevel,
              display: triageInfo.name,
            },
          ],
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
          {
            url: FHIR_EXTENSIONS.PRIORITY,
            valueCode: selectedTriageLevel,
          },
          {
            url: TRIAGE_EXTENSIONS.LEVEL,
            valueCode: selectedTriageLevel,
          },
          {
            url: TRIAGE_EXTENSIONS.TARGET_MINUTES,
            valueInteger: triageInfo.targetMinutes,
          },
          ...(triageNotes.trim()
            ? [
                {
                  url: TRIAGE_EXTENSIONS.NOTES,
                  valueString: triageNotes.trim(),
                },
              ]
            : []),
          {
            url: TRIAGE_EXTENSIONS.TIMESTAMP,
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

      // Close modal and show success
      closeTriageModal();

      // Show success notification
      notifications.show({
        title: 'Check-In Complete',
        message: `${selectedPatient.name?.[0] ? formatHumanName(selectedPatient.name[0]) : 'Patient'} has been checked in with queue number ${queueNumber}`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      // Reset selection
      setSelectedAppointment(undefined);

      // Refresh appointments list
      setAppointments((prev) =>
        prev.map((appt) =>
          appt.appointment.id === selectedAppointment.appointment.id
            ? { ...appt, status: 'arrived' as const }
            : appt
        )
      );

      onSuccess?.(createdEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [
    selectedPatient,
    selectedAppointment,
    medplum,
    onSuccess,
    selectedTriageLevel,
    triageNotes,
    closeTriageModal,
  ]);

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
                {appointments.map((appt) => {
                  const isAlreadyArrived = appt.status === 'arrived';
                  const canCheckIn = appt.status === 'booked' || appt.status === 'pending' || appt.status === 'proposed';

                  return (
                    <Card
                      key={appt.appointment.id}
                      padding="sm"
                      radius="sm"
                      withBorder
                      style={{
                        cursor: canCheckIn ? 'pointer' : 'default',
                        borderColor:
                          selectedAppointment?.appointment.id === appt.appointment.id
                            ? 'var(--mantine-color-blue-6)'
                            : undefined,
                        backgroundColor:
                          selectedAppointment?.appointment.id === appt.appointment.id
                            ? 'var(--mantine-color-blue-light)'
                            : isAlreadyArrived
                              ? 'var(--mantine-color-gray-0)'
                              : undefined,
                        opacity: isAlreadyArrived ? 0.7 : 1,
                      }}
                      onClick={() => canCheckIn && setSelectedAppointment(appt)}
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
                          {isAlreadyArrived ? (
                            <Badge color="green" size="sm">
                              Arrived
                            </Badge>
                          ) : appt.status === 'booked' ? (
                            <Badge color="blue" size="sm">
                              Booked
                            </Badge>
                          ) : (
                            <Badge color="gray" size="sm">
                              {appt.status}
                            </Badge>
                          )}
                          {selectedAppointment?.appointment.id === appt.appointment.id && canCheckIn && (
                            <IconCheck size={20} color="var(--mantine-color-blue-6)" />
                          )}
                        </Group>
                      </Group>
                    </Card>
                  );
                })}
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
              <Button onClick={handleStartCheckIn} loading={loading} leftSection={<IconCheck size={16} />}>
                Complete Check-In
              </Button>
            </Group>
          </Stack>
        </Card>
      )}

      {/* Triage Modal */}
      <Modal
        opened={triageModalOpened}
        onClose={closeTriageModal}
        title="Patient Check-In & Triage"
        size="lg"
      >
        {selectedPatient && selectedAppointment && (
          <Stack gap="md">
            {/* Patient Info */}
            <Card withBorder padding="sm">
              <Group gap="md">
                <IconUser size={24} />
                <div>
                  <Text fw={600}>
                    {selectedPatient.name?.[0] ? formatHumanName(selectedPatient.name[0]) : 'Unknown Patient'}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {selectedAppointment.time} • {selectedAppointment.doctorName}
                    {selectedAppointment.type && ` • ${selectedAppointment.type}`}
                  </Text>
                </div>
              </Group>
            </Card>

            {/* Triage Level Selection */}
            <div>
              <Text fw={600} mb="sm">
                Triage Priority
              </Text>
              <Radio.Group
                value={selectedTriageLevel}
                onChange={(value) => setSelectedTriageLevel(value as TriageLevel)}
              >
                <Stack gap="xs">
                  {(['green', 'blue', 'yellow', 'orange', 'red'] as TriageLevel[]).map((level) => {
                    const info = TRIAGE_LEVELS[level];
                    return (
                      <Card
                        key={level}
                        withBorder
                        padding="sm"
                        style={{
                          cursor: 'pointer',
                          borderColor:
                            selectedTriageLevel === level ? info.color : 'var(--mantine-color-gray-3)',
                          borderWidth: selectedTriageLevel === level ? 2 : 1,
                          backgroundColor: selectedTriageLevel === level ? info.backgroundColor : undefined,
                        }}
                        onClick={() => setSelectedTriageLevel(level)}
                      >
                        <Group justify="space-between">
                          <Group gap="sm">
                            <Radio value={level} />
                            <Box
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: '50%',
                                backgroundColor: info.color,
                              }}
                            />
                            <div>
                              <Text fw={500}>{info.name}</Text>
                              <Text size="xs" c="dimmed">
                                {info.description}
                              </Text>
                            </div>
                          </Group>
                          <Badge color="gray" variant="light" size="sm">
                            {info.targetMinutes === 0 ? 'Immediate' : `${info.targetMinutes} min`}
                          </Badge>
                        </Group>
                      </Card>
                    );
                  })}
                </Stack>
              </Radio.Group>
            </div>

            {/* Triage Notes */}
            <Textarea
              label="Triage Notes (Optional)"
              placeholder="Brief notes about patient's condition, chief complaint, or reason for visit..."
              minRows={2}
              value={triageNotes}
              onChange={(e) => setTriageNotes(e.currentTarget.value)}
            />

            {/* Actions */}
            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeTriageModal} disabled={loading}>
                Cancel
              </Button>
              <Button
                color="green"
                leftSection={<IconCheck size={16} />}
                onClick={handleCheckInWithTriage}
                loading={loading}
              >
                Complete Check-In
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
