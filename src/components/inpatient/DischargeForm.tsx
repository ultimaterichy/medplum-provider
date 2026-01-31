// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { createReference, formatHumanName } from '@medplum/core';
import type { Appointment, Encounter, Location, MedicationRequest, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertCircle, IconCalendar, IconDoorExit, IconPill } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, type BedStatus } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';
import { PatientBanner } from '../common/PatientBanner';

type DischargeDestination = 'home' | 'other-facility' | 'against-advice' | 'deceased' | 'other';

interface MedicationToDischarge {
  readonly id: string;
  readonly request: MedicationRequest;
  readonly name: string;
  readonly dosage: string;
  readonly selected: boolean;
}

const DISCHARGE_DESTINATIONS: { value: DischargeDestination; label: string }[] = [
  { value: 'home', label: 'Home' },
  { value: 'other-facility', label: 'Transfer to Another Facility' },
  { value: 'against-advice', label: 'Left Against Medical Advice' },
  { value: 'deceased', label: 'Deceased' },
  { value: 'other', label: 'Other' },
];

export interface DischargeFormProps {
  /** The encounter to discharge */
  readonly encounter: Encounter;
  /** The patient being discharged */
  readonly patient: Patient;
  /** Callback when discharge is successful */
  readonly onSuccess?: (encounter: Encounter) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

export function DischargeForm(props: DischargeFormProps): JSX.Element {
  const { encounter, patient, onSuccess, onCancel } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(false);
  const [loadingMedications, setLoadingMedications] = useState(true);

  // Form state
  const [dischargeDiagnosis, setDischargeDiagnosis] = useState(encounter.reasonCode?.[0]?.text || '');
  const [dischargeSummary, setDischargeSummary] = useState('');
  const [medications, setMedications] = useState<MedicationToDischarge[]>([]);
  const [followUpDate, setFollowUpDate] = useState<Date | null>(null);
  const [followUpDoctor, setFollowUpDoctor] = useState<string | null>(null);
  const [patientInstructions, setPatientInstructions] = useState('');
  const [dischargeDestination, setDischargeDestination] = useState<DischargeDestination>('home');

  // Available doctors for follow-up
  const [availableDoctors, setAvailableDoctors] = useState<{ value: string; label: string }[]>([]);

  // Get bed info from encounter extensions
  const extensions = encounter.extension ?? [];
  const bedNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_NUMBER);
  const wardExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.WARD_NAME);
  const bedNumber = bedNumberExt?.valueString || 'Unknown';
  const ward = wardExt?.valueString || 'Unknown';

  // Fetch active medications
  useEffect(() => {
    const fetchMedications = async (): Promise<void> => {
      try {
        const requests = await medplum.searchResources('MedicationRequest', {
          subject: `Patient/${patient.id}`,
          status: 'active',
          _count: '50',
        });

        const medList: MedicationToDischarge[] = requests.map((request) => ({
          id: request.id as string,
          request,
          name: request.medicationCodeableConcept?.text || 'Unknown medication',
          dosage: request.dosageInstruction?.[0]?.text || '',
          selected: true, // Default to continuing all medications
        }));

        setMedications(medList);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoadingMedications(false);
      }
    };

    fetchMedications();
  }, [medplum, patient.id]);

  // Fetch available doctors
  useEffect(() => {
    const fetchDoctors = async (): Promise<void> => {
      try {
        const practitioners = await medplum.searchResources('Practitioner', {
          active: 'true',
          _count: '100',
        });

        setAvailableDoctors(
          practitioners.map((p) => ({
            value: p.id as string,
            label: p.name?.[0] ? formatHumanName(p.name[0]) : 'Unknown',
          }))
        );
      } catch (error) {
        showErrorNotification(error);
      }
    };

    fetchDoctors();
  }, [medplum]);

  const toggleMedication = useCallback((id: string) => {
    setMedications((prev) =>
      prev.map((med) => (med.id === id ? { ...med, selected: !med.selected } : med))
    );
  }, []);

  const validateForm = useCallback((): boolean => {
    if (!dischargeDiagnosis.trim()) {
      showErrorNotification('Please enter a discharge diagnosis');
      return false;
    }
    if (!dischargeSummary.trim()) {
      showErrorNotification('Please enter a discharge summary');
      return false;
    }
    return true;
  }, [dischargeDiagnosis, dischargeSummary]);

  const handleSubmit = useCallback(async () => {
    if (!validateForm()) {
      return;
    }

    setLoading(true);
    try {
      const now = new Date().toISOString();

      // Build discharge extensions
      const dischargeExtensions = [
        ...(encounter.extension ?? []),
        {
          url: FHIR_EXTENSIONS.DISCHARGE_DESTINATION,
          valueCode: dischargeDestination,
        },
      ];

      // Update encounter status to finished
      const updatedEncounter: Encounter = {
        ...encounter,
        status: 'finished',
        period: {
          ...encounter.period,
          end: now,
        },
        hospitalization: {
          ...encounter.hospitalization,
          dischargeDisposition: {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/discharge-disposition',
                code: dischargeDestination,
                display: DISCHARGE_DESTINATIONS.find((d) => d.value === dischargeDestination)?.label,
              },
            ],
            text: dischargeDiagnosis.trim(),
          },
        },
        extension: dischargeExtensions,
      };

      await medplum.updateResource(updatedEncounter);

      // Release the bed - find and update the location
      const locationRef = encounter.location?.[0]?.location?.reference;
      if (locationRef) {
        const locationId = locationRef.replace('Location/', '');
        const location = await medplum.readResource('Location', locationId);

        const updatedLocationExtensions = [
          ...(location.extension ?? []).filter((ext) => ext.url !== FHIR_EXTENSIONS.BED_STATUS),
          {
            url: FHIR_EXTENSIONS.BED_STATUS,
            valueCode: 'cleaning' as BedStatus, // Set to cleaning after discharge
          },
        ];

        await medplum.updateResource<Location>({
          ...location,
          extension: updatedLocationExtensions,
        });
      }

      // Update medication statuses - stop non-selected, keep selected
      for (const med of medications) {
        if (!med.selected) {
          // Stop this medication
          await medplum.updateResource<MedicationRequest>({
            ...med.request,
            status: 'stopped',
          });
        }
      }

      // Create follow-up appointment if scheduled
      if (followUpDate && followUpDoctor) {
        const appointment: Appointment = {
          resourceType: 'Appointment',
          status: 'booked',
          appointmentType: {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v2-0276',
                code: 'FOLLOWUP',
                display: 'Follow-up',
              },
            ],
            text: 'Post-discharge follow-up',
          },
          description: `Follow-up after discharge from ${ward}`,
          start: followUpDate.toISOString(),
          end: new Date(followUpDate.getTime() + 30 * 60 * 1000).toISOString(), // 30 min appointment
          participant: [
            {
              actor: createReference<Patient>(patient),
              status: 'accepted',
            },
            {
              actor: { reference: `Practitioner/${followUpDoctor}` },
              status: 'accepted',
            },
          ],
        };

        await medplum.createResource(appointment);
      }

      onSuccess?.(updatedEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [
    validateForm,
    encounter,
    dischargeDestination,
    dischargeDiagnosis,
    medications,
    followUpDate,
    followUpDoctor,
    ward,
    patient,
    medplum,
    onSuccess,
  ]);

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconDoorExit size={20} />
            <Title order={3}>Patient Discharge</Title>
          </Group>
          <Text size="sm" c="dimmed">
            Complete the discharge process for the patient.
          </Text>
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={4}>Patient Information</Title>
          <PatientBanner patient={patient} />
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <div>
              <Text size="sm" c="dimmed">
                Ward
              </Text>
              <Text fw={500}>{ward}</Text>
            </div>
            <div>
              <Text size="sm" c="dimmed">
                Bed
              </Text>
              <Text fw={500}>{bedNumber}</Text>
            </div>
            <div>
              <Text size="sm" c="dimmed">
                Admitted
              </Text>
              <Text fw={500}>
                {encounter.period?.start ? new Date(encounter.period.start).toLocaleDateString() : 'Unknown'}
              </Text>
            </div>
          </SimpleGrid>
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={4}>Discharge Details</Title>

          <Textarea
            label="Discharge Diagnosis"
            placeholder="Enter the final diagnosis at discharge"
            required
            minRows={2}
            value={dischargeDiagnosis}
            onChange={(e) => setDischargeDiagnosis(e.currentTarget.value)}
          />

          <Textarea
            label="Discharge Summary"
            placeholder="Summarize the hospital stay, treatment provided, and outcomes"
            required
            minRows={4}
            value={dischargeSummary}
            onChange={(e) => setDischargeSummary(e.currentTarget.value)}
          />

          <NativeSelect
            label="Discharge Destination"
            required
            data={DISCHARGE_DESTINATIONS}
            value={dischargeDestination}
            onChange={(e) => setDischargeDestination((e.currentTarget.value as DischargeDestination) || 'home')}
          />
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconPill size={20} />
            <Title order={4}>Medications to Continue</Title>
          </Group>

          {loadingMedications ? (
            <Text c="dimmed">Loading medications...</Text>
          ) : medications.length === 0 ? (
            <Text c="dimmed">No active medications found.</Text>
          ) : (
            <Stack gap="xs">
              {medications.map((med) => (
                <Checkbox
                  key={med.id}
                  checked={med.selected}
                  onChange={() => toggleMedication(med.id)}
                  label={
                    <Group gap="xs">
                      <Text>{med.name}</Text>
                      {med.dosage && (
                        <Text size="sm" c="dimmed">
                          ({med.dosage})
                        </Text>
                      )}
                    </Group>
                  }
                />
              ))}
            </Stack>
          )}
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconCalendar size={20} />
            <Title order={4}>Follow-up Appointment</Title>
          </Group>

          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label="Follow-up Date"
              type="date"
              value={followUpDate ? followUpDate.toISOString().split('T')[0] : ''}
              onChange={(e) => setFollowUpDate(e.currentTarget.value ? new Date(e.currentTarget.value) : null)}
              min={new Date().toISOString().split('T')[0]}
            />

            <NativeSelect
              label="Follow-up Doctor"
              value={followUpDoctor || ''}
              onChange={(e) => setFollowUpDoctor(e.currentTarget.value || null)}
              data={[{ value: '', label: 'Select doctor' }, ...(availableDoctors || [])]}
            />
          </SimpleGrid>

          {!followUpDate && (
            <Alert color="yellow" icon={<IconAlertCircle size={16} />}>
              No follow-up appointment scheduled. Consider scheduling one for continuity of care.
            </Alert>
          )}
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={4}>Patient Instructions</Title>

          <Textarea
            label="Discharge Instructions"
            placeholder="Enter instructions for the patient to follow at home..."
            minRows={4}
            value={patientInstructions}
            onChange={(e) => setPatientInstructions(e.currentTarget.value)}
          />
        </Stack>
      </Card>

      <Divider />

      <Group justify="flex-end" gap="md">
        {onCancel && (
          <Button variant="subtle" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button loading={loading} onClick={handleSubmit} color="green" leftSection={<IconDoorExit size={18} />}>
          Complete Discharge
        </Button>
      </Group>
    </Stack>
  );
}
