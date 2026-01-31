// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Button,
  Card,
  Divider,
  Group,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { createReference, formatHumanName } from '@medplum/core';
import type { Encounter, Extension, Location, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconBed, IconUserPlus } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, type BedStatus } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';
import { PatientBanner } from '../common/PatientBanner';
import { PatientSearch } from '../common/PatientSearch';

type AdmissionType = 'elective' | 'emergency' | 'transfer';

interface AvailableBed {
  readonly id: string;
  readonly location: Location;
  readonly bedNumber: string;
  readonly ward: string;
}

interface AvailableDoctor {
  readonly id: string;
  readonly practitioner: Practitioner;
  readonly name: string;
  readonly specialty?: string;
}

const ADMISSION_TYPES: { value: AdmissionType; label: string }[] = [
  { value: 'elective', label: 'Elective (Planned)' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'transfer', label: 'Transfer from Another Facility' },
];

export interface AdmissionFormProps {
  /** Pre-selected patient (optional) */
  readonly defaultPatient?: Patient;
  /** Callback when admission is successful */
  readonly onSuccess?: (encounter: Encounter) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

export function AdmissionForm(props: AdmissionFormProps): JSX.Element {
  const { defaultPatient, onSuccess, onCancel } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | undefined>(defaultPatient);
  const [availableBeds, setAvailableBeds] = useState<AvailableBed[]>([]);
  const [availableDoctors, setAvailableDoctors] = useState<AvailableDoctor[]>([]);
  const [loadingBeds, setLoadingBeds] = useState(false);
  const [loadingDoctors, setLoadingDoctors] = useState(false);

  // Form state
  const [admittingDiagnosis, setAdmittingDiagnosis] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);
  const [admissionType, setAdmissionType] = useState<AdmissionType>('elective');
  const [expectedDurationDays, setExpectedDurationDays] = useState<number | string>(3);
  const [expectedDischargeDate, setExpectedDischargeDate] = useState<Date | null>(null);
  const [specialRequirements, setSpecialRequirements] = useState('');

  // Fetch available beds
  useEffect(() => {
    const fetchBeds = async (): Promise<void> => {
      setLoadingBeds(true);
      try {
        const locations = await medplum.searchResources('Location', {
          type: 'bd',
          _count: '200',
        });

        const beds: AvailableBed[] = [];
        for (const location of locations) {
          const extensions = location.extension ?? [];
          const statusExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_STATUS);
          const status = (statusExt?.valueCode as BedStatus) || 'available';

          if (status === 'available') {
            const bedNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_NUMBER);
            const wardExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.WARD_NAME);

            beds.push({
              id: location.id as string,
              location,
              bedNumber: bedNumberExt?.valueString || location.name || 'Unknown',
              ward: wardExt?.valueString || location.partOf?.display || 'Unknown Ward',
            });
          }
        }

        beds.sort((a, b) => {
          if (a.ward !== b.ward) {
            return a.ward.localeCompare(b.ward);
          }
          return a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true });
        });

        setAvailableBeds(beds);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoadingBeds(false);
      }
    };

    fetchBeds();
  }, [medplum]);

  // Fetch available doctors
  useEffect(() => {
    const fetchDoctors = async (): Promise<void> => {
      setLoadingDoctors(true);
      try {
        const practitioners = await medplum.searchResources('Practitioner', {
          active: 'true',
          _count: '100',
        });

        const doctors: AvailableDoctor[] = practitioners.map((practitioner) => ({
          id: practitioner.id as string,
          practitioner,
          name: practitioner.name?.[0] ? formatHumanName(practitioner.name[0]) : 'Unknown',
          specialty: practitioner.qualification?.[0]?.code?.text,
        }));

        doctors.sort((a, b) => a.name.localeCompare(b.name));
        setAvailableDoctors(doctors);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoadingDoctors(false);
      }
    };

    fetchDoctors();
  }, [medplum]);

  // Calculate expected discharge date based on duration
  useEffect(() => {
    if (typeof expectedDurationDays === 'number' && expectedDurationDays > 0) {
      const date = new Date();
      date.setDate(date.getDate() + expectedDurationDays);
      setExpectedDischargeDate(date);
    }
  }, [expectedDurationDays]);

  const validateForm = useCallback((): boolean => {
    if (!selectedPatient) {
      showErrorNotification('Please select a patient');
      return false;
    }
    if (!admittingDiagnosis.trim()) {
      showErrorNotification('Please enter an admitting diagnosis');
      return false;
    }
    if (!selectedDoctorId) {
      showErrorNotification('Please select an attending doctor');
      return false;
    }
    if (!selectedBedId) {
      showErrorNotification('Please select a bed');
      return false;
    }
    return true;
  }, [selectedPatient, admittingDiagnosis, selectedDoctorId, selectedBedId]);

  const handleSubmit = useCallback(async () => {
    if (!validateForm()) {
      return;
    }

    setLoading(true);
    try {
      const selectedDoctor = availableDoctors.find((d) => d.id === selectedDoctorId);
      const selectedBed = availableBeds.find((b) => b.id === selectedBedId);

      if (!selectedDoctor || !selectedBed || !selectedPatient) {
        throw new Error('Missing required selections');
      }

      const now = new Date().toISOString();
      const patientReference = createReference<Patient>(selectedPatient);
      const practitionerReference = createReference<Practitioner>(selectedDoctor.practitioner);

      // Build extensions
      const extensions: Extension[] = [
        {
          url: FHIR_EXTENSIONS.ADMISSION_TYPE,
          valueCode: admissionType,
        },
        {
          url: FHIR_EXTENSIONS.BED_NUMBER,
          valueString: selectedBed.bedNumber,
        },
        {
          url: FHIR_EXTENSIONS.WARD_NAME,
          valueString: selectedBed.ward,
        },
      ];

      if (expectedDischargeDate) {
        extensions.push({
          url: FHIR_EXTENSIONS.EXPECTED_DISCHARGE,
          valueDateTime: expectedDischargeDate.toISOString(),
        });
      }

      if (specialRequirements.trim()) {
        extensions.push({
          url: FHIR_EXTENSIONS.SPECIAL_REQUIREMENTS,
          valueString: specialRequirements.trim(),
        });
      }

      // Create the inpatient encounter
      const encounter: Encounter = {
        resourceType: 'Encounter',
        status: 'in-progress',
        class: {
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'IMP',
          display: 'inpatient encounter',
        },
        subject: patientReference,
        participant: [
          {
            type: [
              {
                coding: [
                  {
                    system: 'http://terminology.hl7.org/CodeSystem/v3-ParticipationType',
                    code: 'ATND',
                    display: 'attender',
                  },
                ],
              },
            ],
            individual: practitionerReference,
          },
        ],
        period: {
          start: now,
        },
        location: [
          {
            location: {
              reference: `Location/${selectedBed.id}`,
              display: `${selectedBed.ward} - ${selectedBed.bedNumber}`,
            },
            status: 'active',
          },
        ],
        reasonCode: [
          {
            text: admittingDiagnosis.trim(),
          },
        ],
        extension: extensions,
      };

      const createdEncounter = await medplum.createResource(encounter);

      // Update bed status to occupied
      const updatedBedExtensions = [
        ...(selectedBed.location.extension ?? []).filter((ext) => ext.url !== FHIR_EXTENSIONS.BED_STATUS),
        {
          url: FHIR_EXTENSIONS.BED_STATUS,
          valueCode: 'occupied',
        },
      ];

      await medplum.updateResource<Location>({
        ...selectedBed.location,
        extension: updatedBedExtensions,
      });

      onSuccess?.(createdEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [
    validateForm,
    availableDoctors,
    availableBeds,
    selectedPatient,
    selectedDoctorId,
    selectedBedId,
    admittingDiagnosis,
    admissionType,
    expectedDischargeDate,
    specialRequirements,
    medplum,
    onSuccess,
  ]);

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconUserPlus size={20} />
            <Title order={3}>Patient Admission</Title>
          </Group>
          <Text size="sm" c="dimmed">
            Complete the form below to admit a patient to an inpatient ward.
          </Text>
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={4}>Patient Selection</Title>

          {selectedPatient ? (
            <Stack gap="xs">
              <PatientBanner patient={selectedPatient} />
              <Button variant="subtle" size="xs" onClick={() => setSelectedPatient(undefined)}>
                Choose different patient
              </Button>
            </Stack>
          ) : (
            <PatientSearch onSelect={setSelectedPatient} label="Search patient by name, MRN, or phone" />
          )}
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={4}>Admission Details</Title>

          <Textarea
            label="Admitting Diagnosis"
            placeholder="Enter the primary diagnosis for admission"
            required
            minRows={2}
            value={admittingDiagnosis}
            onChange={(e) => setAdmittingDiagnosis(e.currentTarget.value)}
          />

          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <NativeSelect
              label="Attending Doctor"
              required
              disabled={loadingDoctors}
              value={selectedDoctorId || ''}
              onChange={(e) => setSelectedDoctorId(e.currentTarget.value || null)}
              data={[
                { value: '', label: loadingDoctors ? 'Loading doctors...' : 'Select a doctor' },
                ...(availableDoctors || []).map((d) => ({
                  value: d.id,
                  label: d.specialty ? `${d.name} (${d.specialty})` : d.name,
                })),
              ]}
            />

            <NativeSelect
              label="Admission Type"
              required
              data={ADMISSION_TYPES}
              value={admissionType}
              onChange={(e) => setAdmissionType((e.currentTarget.value as AdmissionType) || 'elective')}
            />
          </SimpleGrid>
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconBed size={20} />
            <Title order={4}>Bed Assignment</Title>
          </Group>

          <NativeSelect
            label="Select Bed"
            required
            disabled={loadingBeds}
            value={selectedBedId || ''}
            onChange={(e) => setSelectedBedId(e.currentTarget.value || null)}
            data={[
              { value: '', label: loadingBeds ? 'Loading available beds...' : 'Select an available bed' },
              ...(availableBeds || []).map((b) => ({
                value: b.id,
                label: `${b.ward} - Bed ${b.bedNumber}`,
              })),
            ]}
          />

          {availableBeds.length === 0 && !loadingBeds && (
            <Text size="sm" c="red">
              No beds are currently available. Please check bed management.
            </Text>
          )}
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={4}>Expected Stay</Title>

          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <NumberInput
              label="Expected Duration (days)"
              placeholder="Enter number of days"
              min={1}
              max={365}
              value={expectedDurationDays}
              onChange={setExpectedDurationDays}
            />

            <TextInput
              label="Expected Discharge Date"
              type="date"
              value={expectedDischargeDate ? expectedDischargeDate.toISOString().split('T')[0] : ''}
              onChange={(e) => setExpectedDischargeDate(e.currentTarget.value ? new Date(e.currentTarget.value) : null)}
              min={new Date().toISOString().split('T')[0]}
            />
          </SimpleGrid>

          <Textarea
            label="Special Requirements"
            placeholder="e.g., Isolation precautions, dietary restrictions, mobility assistance"
            minRows={2}
            value={specialRequirements}
            onChange={(e) => setSpecialRequirements(e.currentTarget.value)}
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
        <Button loading={loading} onClick={handleSubmit} leftSection={<IconUserPlus size={18} />}>
          Admit Patient
        </Button>
      </Group>
    </Stack>
  );
}
