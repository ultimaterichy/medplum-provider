// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Alert,
  Button,
  Card,
  Divider,
  Group,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { createReference } from '@medplum/core';
import type {
  Device,
  Encounter,
  Extension,
  Flag,
  Observation,
  Organization,
  Patient,
  Practitioner,
  PractitionerRole,
  Reference,
  Resource,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertTriangle, IconAmbulance, IconHeartbeat } from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, TRIAGE_LEVELS, type TriageLevel } from '../../../types/syntelyx-emr';
import { showErrorNotification } from '../../../utils/notifications';
import { PatientBanner } from '../../common/PatientBanner';
import { PatientSearch } from '../../common/PatientSearch';
import { PriorityIndicator } from '../../common/PriorityIndicator';

type PatientMode = 'existing' | 'new';

interface QuickRegistrationValues {
  readonly firstName: string;
  readonly lastName: string;
  readonly gender: 'female' | 'male' | 'other' | 'unknown';
  readonly dateOfBirth: string;
  readonly phone: string;
}

interface VitalSigns {
  readonly temperature: string;
  readonly heartRate: string;
  readonly bloodPressure: string;
  readonly respiratoryRate: string;
  readonly oxygenSaturation: string;
}

interface TriageAssessment {
  readonly painScore: number;
  readonly consciousness: 'alert' | 'voice' | 'pain' | 'unresponsive';
  readonly trauma: boolean;
  readonly notes: string;
}

const initialRegistrationValues: QuickRegistrationValues = {
  firstName: '',
  lastName: '',
  gender: 'unknown',
  dateOfBirth: '',
  phone: '',
};

const initialVitalSigns: VitalSigns = {
  temperature: '',
  heartRate: '',
  bloodPressure: '',
  respiratoryRate: '',
  oxygenSaturation: '',
};

const initialAssessment: TriageAssessment = {
  painScore: 0,
  consciousness: 'alert',
  trauma: false,
  notes: '',
};

function generateQueueNumber(): number {
  return Math.floor(Math.random() * 900) + 100;
}

type FlagAuthorResource = Practitioner | PractitionerRole | Organization | Device | Patient;

function isFlagAuthorResource(resource: Resource | undefined): resource is FlagAuthorResource {
  if (!resource) {
    return false;
  }

  return (
    resource.resourceType === 'Practitioner' ||
    resource.resourceType === 'PractitionerRole' ||
    resource.resourceType === 'Organization' ||
    resource.resourceType === 'Device' ||
    resource.resourceType === 'Patient'
  );
}

export interface TriageFormProps {
  /** Optional patient if triage initiated from an existing chart */
  readonly defaultPatient?: Patient;
  /** Callback once triage flow is completed */
  readonly onComplete?: (encounter: Encounter) => void;
}

export function TriageForm(props: TriageFormProps): JSX.Element {
  const { defaultPatient, onComplete } = props;

  const medplum = useMedplum();
  const [patientMode, setPatientMode] = useState<PatientMode>(defaultPatient ? 'existing' : 'new');
  const [selectedPatient, setSelectedPatient] = useState<Patient | undefined>(defaultPatient);
  const [registrationValues, setRegistrationValues] = useState<QuickRegistrationValues>(initialRegistrationValues);
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [symptomDuration, setSymptomDuration] = useState('');
  const [arrivalMode, setArrivalMode] = useState('Walk-in');
  const [vitals, setVitals] = useState<VitalSigns>(initialVitalSigns);
  const [assessment, setAssessment] = useState<TriageAssessment>(initialAssessment);
  const [selectedPriority, setSelectedPriority] = useState<TriageLevel>('yellow');
  const [loading, setLoading] = useState(false);

  const priorityOptions = useMemo(() => Object.values(TRIAGE_LEVELS), []);

  const updateRegistration = useCallback(
    <K extends keyof QuickRegistrationValues>(field: K, value: QuickRegistrationValues[K]) => {
      setRegistrationValues((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const updateVitals = useCallback(
    <K extends keyof VitalSigns>(field: K, value: VitalSigns[K]) => {
      setVitals((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const updateAssessment = useCallback(
    <K extends keyof TriageAssessment>(field: K, value: TriageAssessment[K]) => {
      setAssessment((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const validateForm = useCallback((): boolean => {
    if (patientMode === 'existing' && !selectedPatient) {
      showErrorNotification('Please select an existing patient');
      return false;
    }

    if (patientMode === 'new') {
      if (!registrationValues.firstName || !registrationValues.lastName) {
        showErrorNotification('Please provide a first and last name for the new patient');
        return false;
      }
      if (!registrationValues.phone) {
        showErrorNotification('Please enter a phone number for the new patient');
        return false;
      }
    }

    if (!chiefComplaint.trim()) {
      showErrorNotification('Chief complaint is required for triage');
      return false;
    }

    return true;
  }, [chiefComplaint, patientMode, registrationValues, selectedPatient]);

  const buildVitalObservations = useCallback(
    (encounterId: string, patientRef: Reference<Patient>, effectiveDateTime: string): Observation[] => {
      const observations: Observation[] = [];

      const maybeAddQuantity = (
        value: string,
        code: string,
        display: string,
        unit: string,
        unitCode: string
      ): void => {
        if (!value) {
          return;
        }
        const numericValue = Number(value);
        if (Number.isNaN(numericValue)) {
          return;
        }

        observations.push({
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'vital-signs',
                  display: 'Vital Signs',
                },
              ],
            },
          ],
          code: {
            coding: [
              {
                system: 'http://loinc.org',
                code,
                display,
              },
            ],
            text: display,
          },
          subject: patientRef,
          encounter: {
            reference: `Encounter/${encounterId}`,
          },
          effectiveDateTime,
          valueQuantity: {
            value: numericValue,
            unit,
            system: 'http://unitsofmeasure.org',
            code: unitCode,
          },
        });
      };

      const maybeAddStringValue = (value: string, display: string): void => {
        if (!value) {
          return;
        }

        observations.push({
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'vital-signs',
                  display: 'Vital Signs',
                },
              ],
            },
          ],
          code: {
            text: display,
          },
          subject: patientRef,
          encounter: {
            reference: `Encounter/${encounterId}`,
          },
          effectiveDateTime,
          valueString: value,
        });
      };

      maybeAddQuantity(vitals.temperature, '8310-5', 'Body temperature', '°C', 'Cel');
      maybeAddQuantity(vitals.heartRate, '8867-4', 'Heart rate', 'bpm', '/min');
      maybeAddQuantity(vitals.respiratoryRate, '9279-1', 'Respiratory rate', 'breaths/min', '/min');
      maybeAddQuantity(vitals.oxygenSaturation, '59408-5', 'Oxygen saturation', '%', '%');
      maybeAddStringValue(vitals.bloodPressure, 'Blood pressure (manual entry)');

      return observations;
    },
    [vitals]
  );

  const handleSubmit = useCallback(async () => {
    if (!validateForm()) {
      return;
    }

    setLoading(true);
    try {
      let patientResource: Patient | undefined = selectedPatient;

      if (!patientResource) {
        const newPatient: Patient = {
          resourceType: 'Patient',
          active: true,
          name: [
            {
              use: 'official',
              family: registrationValues.lastName,
              given: [registrationValues.firstName],
            },
          ],
          telecom: [
            {
              system: 'phone',
              value: registrationValues.phone,
            },
          ],
          gender: registrationValues.gender,
          birthDate: registrationValues.dateOfBirth || undefined,
        };

        patientResource = await medplum.createResource(newPatient);
        setSelectedPatient(patientResource);
      }

      if (!patientResource?.id) {
        throw new Error('Unable to determine patient ID for triage encounter');
      }

      const now = new Date().toISOString();
      const queueNumber = generateQueueNumber();
      const priorityConfig = TRIAGE_LEVELS[selectedPriority];
      const patientReference = createReference<Patient>(patientResource);

      const baseExtensions = [
        {
          url: FHIR_EXTENSIONS.QUEUE_NUMBER,
          valueInteger: queueNumber,
        },
        {
          url: FHIR_EXTENSIONS.TRIAGE_LEVEL,
          valueCode: selectedPriority,
        },
        {
          url: FHIR_EXTENSIONS.TRIAGE_TARGET_MINUTES,
          valueInteger: priorityConfig.targetMinutes,
        },
        {
          url: FHIR_EXTENSIONS.ARRIVAL_MODE,
          valueString: arrivalMode,
        },
        symptomDuration
          ? {
              url: FHIR_EXTENSIONS.SYMPTOM_DURATION,
              valueString: symptomDuration,
            }
          : undefined,
        assessment.notes
          ? {
              url: FHIR_EXTENSIONS.TRIAGE_NOTES,
              valueString: assessment.notes,
            }
          : undefined,
      ].filter((ext): ext is NonNullable<typeof ext> => Boolean(ext));

      const encounterInput: Encounter = {
        resourceType: 'Encounter',
        status: 'arrived',
        class: {
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'EMER',
          display: 'emergency',
        },
        subject: patientReference,
        period: {
          start: now,
        },
        reasonCode: [
          {
            text: chiefComplaint.trim(),
          },
        ],
      };

      if (baseExtensions.length > 0) {
        encounterInput.extension = baseExtensions;
      }

      if (assessment.painScore > 0) {
        (encounterInput.extension ??= []).push({
          url: FHIR_EXTENSIONS.PAIN_SCORE,
          valueInteger: assessment.painScore,
        });
      }

      if (assessment.consciousness) {
        (encounterInput.extension ??= []).push({
          url: FHIR_EXTENSIONS.LEVEL_OF_CONSCIOUSNESS,
          valueString: assessment.consciousness,
        });
      }

      const createdEncounter = await medplum.createResource(encounterInput);

      const vitalObservations = buildVitalObservations(createdEncounter.id as string, patientReference, now);
      if (vitalObservations.length > 0) {
        await Promise.all(vitalObservations.map((obs) => medplum.createResource(obs)));
      }

      const profile = medplum.getProfile() as Resource | undefined;
      const authorReference = isFlagAuthorResource(profile) ? createReference<FlagAuthorResource>(profile) : undefined;
      const flag: Flag = {
        resourceType: 'Flag',
        status: 'active',
        subject: patientReference,
        encounter: {
          reference: `Encounter/${createdEncounter.id}`,
        },
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/flag-category',
                code: 'safety',
                display: 'Safety',
              },
            ],
            text: 'Triage Priority',
          },
        ],
        code: {
          text: `Emergency priority: ${priorityConfig.name}`,
        },
        period: {
          start: now,
        },
        author: authorReference,
        extension: [
          {
            url: FHIR_EXTENSIONS.TRIAGE_LEVEL,
            valueCode: selectedPriority,
          } as Extension,
          ...(assessment.notes
            ? [
                {
                  url: FHIR_EXTENSIONS.TRIAGE_FLAG_NOTE,
                  valueString: assessment.notes,
                } as Extension,
              ]
            : []),
        ],
      };

      await medplum.createResource(flag);

      onComplete?.(createdEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [
    arrivalMode,
    assessment.consciousness,
    assessment.notes,
    assessment.painScore,
    buildVitalObservations,
    chiefComplaint,
    medplum,
    onComplete,
    patientMode,
    registrationValues.dateOfBirth,
    registrationValues.firstName,
    registrationValues.gender,
    registrationValues.lastName,
    registrationValues.phone,
    selectedPatient,
    symptomDuration,
    selectedPriority,
  ]);

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group justify="space-between">
            <div>
              <Title order={3}>Quick Registration</Title>
              <Text c="dimmed" size="sm">
                Capture minimal demographics before full registration.
              </Text>
            </div>

            <SegmentedControl
              value={patientMode}
              onChange={(value) => setPatientMode(value as PatientMode)}
              data={[
                { label: 'Existing', value: 'existing' },
                { label: 'New', value: 'new' },
              ]}
            />
          </Group>

          {patientMode === 'existing' ? (
            selectedPatient ? (
              <Stack gap="xs">
                <PatientBanner patient={selectedPatient} />
                <Button variant="subtle" size="xs" onClick={() => setSelectedPatient(undefined)}>
                  Choose different patient
                </Button>
              </Stack>
            ) : (
              <PatientSearch onSelect={setSelectedPatient} label="Search patient by name, MRN, or phone" />
            )
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput
                label="First Name"
                required
                value={registrationValues.firstName}
                onChange={(event) => updateRegistration('firstName', event.currentTarget.value)}
              />
              <TextInput
                label="Last Name"
                required
                value={registrationValues.lastName}
                onChange={(event) => updateRegistration('lastName', event.currentTarget.value)}
              />
              <TextInput
                label="Gender"
                placeholder="male / female / other / unknown"
                value={registrationValues.gender}
                onChange={(event) =>
                  updateRegistration('gender', event.currentTarget.value as QuickRegistrationValues['gender'])
                }
              />
              <TextInput
                label="Date of Birth"
                type="date"
                value={registrationValues.dateOfBirth}
                onChange={(event) => updateRegistration('dateOfBirth', event.currentTarget.value)}
              />
              <TextInput
                label="Mobile Number"
                required
                value={registrationValues.phone}
                onChange={(event) => updateRegistration('phone', event.currentTarget.value)}
              />
            </SimpleGrid>
          )}
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={3}>Chief Complaint</Title>
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <TextInput
              label="Arrival mode"
              value={arrivalMode}
              onChange={(event) => setArrivalMode(event.currentTarget.value)}
            />
            <TextInput
              label="Primary symptom duration"
              placeholder="e.g. 2 hours"
              value={symptomDuration}
              onChange={(event) => setSymptomDuration(event.currentTarget.value)}
            />
          </SimpleGrid>
          <Textarea
            label="Chief complaint"
            required
            minRows={2}
            value={chiefComplaint}
            onChange={(event) => setChiefComplaint(event.currentTarget.value)}
          />
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconHeartbeat size={20} />
            <Title order={3}>Vital Signs</Title>
          </Group>
          <SimpleGrid cols={{ base: 1, md: 3 }}>
            <TextInput
              label="Temperature (°C)"
              placeholder="36.8"
              value={vitals.temperature}
              onChange={(event) => updateVitals('temperature', event.currentTarget.value)}
            />
            <TextInput
              label="Heart rate (bpm)"
              placeholder="98"
              value={vitals.heartRate}
              onChange={(event) => updateVitals('heartRate', event.currentTarget.value)}
            />
            <TextInput
              label="Blood pressure"
              placeholder="120/80"
              value={vitals.bloodPressure}
              onChange={(event) => updateVitals('bloodPressure', event.currentTarget.value)}
            />
            <TextInput
              label="Respiratory rate"
              placeholder="18"
              value={vitals.respiratoryRate}
              onChange={(event) => updateVitals('respiratoryRate', event.currentTarget.value)}
            />
            <TextInput
              label="Oxygen saturation (%)"
              placeholder="99"
              value={vitals.oxygenSaturation}
              onChange={(event) => updateVitals('oxygenSaturation', event.currentTarget.value)}
            />
          </SimpleGrid>
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Title order={3}>Triage Assessment</Title>
          <SimpleGrid cols={{ base: 1, md: 3 }}>
            <TextInput
              label="Pain score (0-10)"
              type="number"
              min={0}
              max={10}
              value={assessment.painScore.toString()}
              onChange={(event) => updateAssessment('painScore', Number(event.currentTarget.value) || 0)}
            />
            <TextInput
              label="Level of consciousness"
              placeholder="alert / voice / pain / unresponsive"
              value={assessment.consciousness}
              onChange={(event) =>
                updateAssessment('consciousness', event.currentTarget.value as TriageAssessment['consciousness'])
              }
            />
            <TextInput
              label="Trauma indicator"
              placeholder="yes/no"
              value={assessment.trauma ? 'yes' : 'no'}
              onChange={(event) => updateAssessment('trauma', event.currentTarget.value.toLowerCase() === 'yes')}
            />
          </SimpleGrid>
          <Textarea
            label="Assessment notes"
            minRows={2}
            value={assessment.notes}
            onChange={(event) => updateAssessment('notes', event.currentTarget.value)}
          />
        </Stack>
      </Card>

      <Card withBorder padding="lg" shadow="sm">
        <Stack gap="md">
          <Group gap="xs">
            <IconAmbulance size={20} />
            <Title order={3}>Priority Assignment</Title>
          </Group>
          <Text size="sm" c="dimmed">
            Select the South African Triage Scale level. This drives queue ordering and escalation alerts.
          </Text>
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            {priorityOptions.map((option) => (
              <Card
                key={option.level}
                withBorder
                padding="md"
                style={{
                  borderColor: option.level === selectedPriority ? option.color : undefined,
                  backgroundColor: option.level === selectedPriority ? `${option.color}1A` : undefined,
                  cursor: 'pointer',
                }}
                onClick={() => setSelectedPriority(option.level)}
              >
                <Stack gap={4}>
                  <PriorityIndicator level={option.level} />
                  <Text size="sm">{option.description}</Text>
                  <Divider />
                  <Text size="xs" c="dimmed">
                    Target wait: {option.targetMinutes === 0 ? 'Immediate' : `< ${option.targetMinutes} min`}
                  </Text>
                </Stack>
              </Card>
            ))}
          </SimpleGrid>
          {(selectedPriority === 'red' || selectedPriority === 'orange') && (
            <Alert color="red" icon={<IconAlertTriangle size={18} />}>
              Escalate immediately: patients triaged as {TRIAGE_LEVELS[selectedPriority].name} must be seen without delay.
            </Alert>
          )}
        </Stack>
      </Card>

      <Group justify="flex-end">
        <Button loading={loading} onClick={() => handleSubmit()} leftSection={<IconAmbulance size={18} />}>
          Triage Patient
        </Button>
      </Group>
    </Stack>
  );
}
