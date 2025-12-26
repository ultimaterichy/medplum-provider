// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Card, Group, NativeSelect, Stack, Textarea, TextInput, Title } from '@mantine/core';
import type { Appointment, Patient, Practitioner, Slot } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCalendarPlus } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { PatientBanner } from '../common/PatientBanner';
import { PatientSearch } from '../common/PatientSearch';

export interface AppointmentBookingProps {
  /** Pre-selected patient (optional) */
  readonly patient?: Patient;
  /** Callback when appointment is successfully created */
  readonly onSuccess?: (appointment: Appointment) => void;
  /** Callback when booking is cancelled */
  readonly onCancel?: () => void;
}

interface DepartmentOption {
  value: string;
  label: string;
}

interface DoctorOption {
  value: string;
  label: string;
  practitioner: Practitioner;
}

interface SlotOption {
  value: string;
  label: string;
  slot: Slot;
}

const DEPARTMENTS: DepartmentOption[] = [
  { value: 'general', label: 'General Practice' },
  { value: 'cardiology', label: 'Cardiology' },
  { value: 'pediatrics', label: 'Pediatrics' },
  { value: 'surgery', label: 'Surgery' },
  { value: 'obgyn', label: 'Obstetrics & Gynecology' },
  { value: 'emergency', label: 'Emergency' },
];

const APPOINTMENT_TYPES = [
  { value: 'routine', label: 'Routine Visit' },
  { value: 'followup', label: 'Follow-up' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'new-patient', label: 'New Patient' },
];

export function AppointmentBooking(props: AppointmentBookingProps): JSX.Element {
  const { patient: initialPatient, onSuccess, onCancel } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | undefined>(initialPatient);
  const [department, setDepartment] = useState<string>('');
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>('');
  const [appointmentDate, setAppointmentDate] = useState<string>('');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [appointmentType, setAppointmentType] = useState<string>('routine');
  const [notes, setNotes] = useState<string>('');

  // Fetch doctors when department changes
  useEffect(() => {
    if (!department) {
      setDoctors([]);
      setSelectedDoctor('');
      return;
    }

    const fetchDoctors = async (): Promise<void> => {
      try {
        // Search for all practitioners
        const results = await medplum.searchResources('Practitioner', {
          _count: '100',
          _sort: 'name',
        });

        const doctorOptions: DoctorOption[] = results
          .filter((p) => p.id) // Ensure practitioner has an ID
          .map((practitioner) => {
            const prefix = practitioner.name?.[0]?.prefix?.join(' ') || '';
            const given = practitioner.name?.[0]?.given?.join(' ') || '';
            const family = practitioner.name?.[0]?.family || '';
            const nameParts = [prefix, given, family].filter(Boolean);
            const displayName = nameParts.length > 0 ? nameParts.join(' ') : 'Unknown Doctor';

            return {
              value: practitioner.id as string,
              label: displayName,
              practitioner,
            };
          });

        setDoctors(doctorOptions);
      } catch (error) {
        console.error('Error fetching doctors:', error);
        showErrorNotification(error);
        setDoctors([]);
      }
    };

    fetchDoctors();
  }, [department, medplum]);

  // Fetch available slots when doctor and date change
  useEffect(() => {
    if (!selectedDoctor || !appointmentDate) {
      setSlots([]);
      setSelectedSlot('');
      return;
    }

    const fetchSlots = async (): Promise<void> => {
      try {
        // Search for available slots for the selected practitioner on the selected date
        const startOfDay = `${appointmentDate}T00:00:00Z`;
        const endOfDay = `${appointmentDate}T23:59:59Z`;

        const results = await medplum.searchResources('Slot', `schedule=Schedule?actor=Practitioner/${selectedDoctor}&start=ge${startOfDay}&start=le${endOfDay}&status=free&_count=50`);

        // If no slots found, generate default time slots
        if (results.length === 0) {
          const defaultSlots: SlotOption[] = [];
          const hours = [9, 10, 11, 12, 14, 15, 16];

          hours.forEach((hour) => {
            // Use proper ISO 8601 instant format with Z suffix
            const startTime = `${appointmentDate}T${hour.toString().padStart(2, '0')}:00:00Z`;
            const endTime = `${appointmentDate}T${hour.toString().padStart(2, '0')}:30:00Z`;

            defaultSlots.push({
              value: startTime,
              label: `${hour.toString().padStart(2, '0')}:00 - ${hour.toString().padStart(2, '0')}:30`,
              slot: {
                resourceType: 'Slot',
                status: 'free',
                start: startTime,
                end: endTime,
              } as Slot,
            });
          });

          setSlots(defaultSlots);
        } else {
          const slotOptions: SlotOption[] = results.map((slot) => {
            const startTime = new Date(slot.start || '').toLocaleTimeString('en-NG', {
              hour: '2-digit',
              minute: '2-digit',
            });
            const endTime = new Date(slot.end || '').toLocaleTimeString('en-NG', {
              hour: '2-digit',
              minute: '2-digit',
            });

            return {
              value: slot.id || slot.start || '',
              label: `${startTime} - ${endTime}`,
              slot,
            };
          });

          setSlots(slotOptions);
        }
      } catch (error) {
        console.error('Error fetching slots:', error);
        setSlots([]);
      }
    };

    fetchSlots();
  }, [selectedDoctor, appointmentDate, medplum]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      if (!selectedPatient) {
        showErrorNotification('Please select a patient');
        return;
      }

      if (!selectedDoctor) {
        showErrorNotification('Please select a doctor');
        return;
      }

      if (!selectedSlot) {
        showErrorNotification('Please select a time slot');
        return;
      }

      setLoading(true);
      try {
        const slotData = slots.find((s) => s.value === selectedSlot);
        const doctorData = doctors.find((d) => d.value === selectedDoctor);

        const appointment: Appointment = {
          resourceType: 'Appointment',
          status: 'booked',
          appointmentType: {
            coding: [
              {
                system: 'https://nigeria-emr.com/appointment-type',
                code: appointmentType,
                display: APPOINTMENT_TYPES.find((t) => t.value === appointmentType)?.label,
              },
            ],
          },
          start: slotData?.slot.start,
          end: slotData?.slot.end,
          participant: [
            {
              actor: {
                reference: `Patient/${selectedPatient.id}`,
                display:
                  selectedPatient.name?.[0]?.given?.join(' ') + ' ' + (selectedPatient.name?.[0]?.family || ''),
              },
              status: 'accepted',
            },
            {
              actor: {
                reference: `Practitioner/${selectedDoctor}`,
                display: doctorData?.label,
              },
              status: 'accepted',
            },
          ],
          comment: notes || undefined,
        };

        const createdAppointment = await medplum.createResource(appointment);

        // Update slot status if it exists
        if (slotData?.slot.id) {
          await medplum.updateResource({
            ...slotData.slot,
            status: 'busy',
          });
        }

        onSuccess?.(createdAppointment);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
      }
    },
    [selectedPatient, selectedDoctor, selectedSlot, slots, doctors, appointmentType, notes, medplum, onSuccess]
  );

  // Get minimum date (today)
  const today = new Date().toISOString().split('T')[0];

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="lg">
        {/* Patient Selection */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Title order={4}>Patient</Title>

            {selectedPatient ? (
              <Stack gap="sm">
                <PatientBanner patient={selectedPatient} showAllergies={false} showInsurance />
                <Button variant="subtle" size="xs" onClick={() => setSelectedPatient(undefined)}>
                  Change Patient
                </Button>
              </Stack>
            ) : (
              <PatientSearch onSelect={setSelectedPatient} label="Search Patient" />
            )}
          </Stack>
        </Card>

        {/* Appointment Details */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Title order={4}>Appointment Details</Title>

            <Group grow>
              <NativeSelect
                label="Department"
                data={[{ value: '', label: 'Select department' }, ...DEPARTMENTS]}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                required
              />
              <NativeSelect
                label="Doctor"
                data={[
                  { value: '', label: department ? 'Select doctor' : 'Select department first' },
                  ...doctors.map((d) => ({ value: d.value, label: d.label })),
                ]}
                value={selectedDoctor}
                onChange={(e) => setSelectedDoctor(e.target.value)}
                disabled={!department}
                required
              />
            </Group>

            <Group grow>
              <TextInput
                label="Date"
                type="date"
                min={today}
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                required
              />
              <NativeSelect
                label="Time Slot"
                data={[
                  { value: '', label: appointmentDate ? 'Select time' : 'Select date first' },
                  ...slots.map((s) => ({ value: s.value, label: s.label })),
                ]}
                value={selectedSlot}
                onChange={(e) => setSelectedSlot(e.target.value)}
                disabled={!appointmentDate || slots.length === 0}
                required
              />
            </Group>

            <NativeSelect
              label="Appointment Type"
              data={APPOINTMENT_TYPES}
              value={appointmentType}
              onChange={(e) => setAppointmentType(e.target.value)}
            />

            <Textarea
              label="Notes"
              placeholder="Any additional notes or reason for visit"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              minRows={2}
            />
          </Stack>
        </Card>

        {/* Form Actions */}
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={loading}>
              Cancel
            </Button>
          )}
          <Button type="submit" loading={loading} leftSection={<IconCalendarPlus size={16} />}>
            Book Appointment
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
