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
  NumberInput,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference } from '@medplum/core';
import type { Encounter, Observation, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertCircle, IconCheck, IconHeartbeat } from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

export interface VitalsEntryProps {
  /** The patient to record vitals for */
  readonly patient: Patient;
  /** The encounter context (optional) */
  readonly encounter?: Encounter;
  /** Callback when vitals are saved */
  readonly onSuccess?: (observations: Observation[]) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
  /** Whether to show in compact mode */
  readonly compact?: boolean;
}

interface VitalsFormData {
  bloodPressureSystolic: number | undefined;
  bloodPressureDiastolic: number | undefined;
  temperature: number | undefined;
  temperatureUnit: 'C' | 'F';
  pulseRate: number | undefined;
  respiratoryRate: number | undefined;
  oxygenSaturation: number | undefined;
  weight: number | undefined;
  weightUnit: 'kg' | 'lb';
  height: number | undefined;
  heightUnit: 'cm' | 'in';
  painScale: number | undefined;
  bloodGlucose: number | undefined;
}

interface VitalRange {
  low?: number;
  high?: number;
  criticalLow?: number;
  criticalHigh?: number;
}

const VITAL_RANGES: Record<string, VitalRange> = {
  systolic: { low: 90, high: 140, criticalLow: 80, criticalHigh: 180 },
  diastolic: { low: 60, high: 90, criticalLow: 50, criticalHigh: 120 },
  temperature: { low: 36.1, high: 37.2, criticalLow: 35, criticalHigh: 39 },
  pulseRate: { low: 60, high: 100, criticalLow: 40, criticalHigh: 150 },
  respiratoryRate: { low: 12, high: 20, criticalLow: 8, criticalHigh: 30 },
  oxygenSaturation: { low: 95, high: 100, criticalLow: 90, criticalHigh: 100 },
  bloodGlucose: { low: 70, high: 140, criticalLow: 50, criticalHigh: 400 },
};

function getVitalStatus(value: number | undefined, range: VitalRange): 'normal' | 'warning' | 'critical' | undefined {
  if (value === undefined) return undefined;
  if (range.criticalLow !== undefined && value < range.criticalLow) return 'critical';
  if (range.criticalHigh !== undefined && value > range.criticalHigh) return 'critical';
  if (range.low !== undefined && value < range.low) return 'warning';
  if (range.high !== undefined && value > range.high) return 'warning';
  return 'normal';
}

function getStatusColor(status: 'normal' | 'warning' | 'critical' | undefined): string {
  switch (status) {
    case 'critical':
      return 'red';
    case 'warning':
      return 'yellow';
    case 'normal':
      return 'green';
    default:
      return 'gray';
  }
}

export function VitalsEntry(props: VitalsEntryProps): JSX.Element {
  const { patient, encounter, onSuccess, onCancel, compact } = props;

  const medplum = useMedplum();
  const [saving, setSaving] = useState(false);
  const [vitals, setVitals] = useState<VitalsFormData>({
    bloodPressureSystolic: undefined,
    bloodPressureDiastolic: undefined,
    temperature: undefined,
    temperatureUnit: 'C',
    pulseRate: undefined,
    respiratoryRate: undefined,
    oxygenSaturation: undefined,
    weight: undefined,
    weightUnit: 'kg',
    height: undefined,
    heightUnit: 'cm',
    painScale: undefined,
    bloodGlucose: undefined,
  });

  // Calculate BMI
  const bmi = useMemo(() => {
    if (!vitals.weight || !vitals.height) return undefined;

    let weightKg = vitals.weight;
    let heightM = vitals.height / 100;

    if (vitals.weightUnit === 'lb') {
      weightKg = vitals.weight * 0.453592;
    }
    if (vitals.heightUnit === 'in') {
      heightM = vitals.height * 0.0254;
    }

    const calculatedBmi = weightKg / (heightM * heightM);
    return Math.round(calculatedBmi * 10) / 10;
  }, [vitals.weight, vitals.height, vitals.weightUnit, vitals.heightUnit]);

  // Check for abnormal values
  const abnormalValues = useMemo(() => {
    const abnormal: string[] = [];

    const systolicStatus = getVitalStatus(vitals.bloodPressureSystolic, VITAL_RANGES.systolic);
    const diastolicStatus = getVitalStatus(vitals.bloodPressureDiastolic, VITAL_RANGES.diastolic);
    if (systolicStatus === 'critical' || diastolicStatus === 'critical') {
      abnormal.push('Blood Pressure (Critical)');
    } else if (systolicStatus === 'warning' || diastolicStatus === 'warning') {
      abnormal.push('Blood Pressure');
    }

    let tempC = vitals.temperature;
    if (vitals.temperatureUnit === 'F' && tempC) {
      tempC = (tempC - 32) * (5 / 9);
    }
    const tempStatus = getVitalStatus(tempC, VITAL_RANGES.temperature);
    if (tempStatus === 'critical') abnormal.push('Temperature (Critical)');
    else if (tempStatus === 'warning') abnormal.push('Temperature');

    const pulseStatus = getVitalStatus(vitals.pulseRate, VITAL_RANGES.pulseRate);
    if (pulseStatus === 'critical') abnormal.push('Pulse Rate (Critical)');
    else if (pulseStatus === 'warning') abnormal.push('Pulse Rate');

    const rrStatus = getVitalStatus(vitals.respiratoryRate, VITAL_RANGES.respiratoryRate);
    if (rrStatus === 'critical') abnormal.push('Respiratory Rate (Critical)');
    else if (rrStatus === 'warning') abnormal.push('Respiratory Rate');

    const spo2Status = getVitalStatus(vitals.oxygenSaturation, VITAL_RANGES.oxygenSaturation);
    if (spo2Status === 'critical') abnormal.push('Oxygen Saturation (Critical)');
    else if (spo2Status === 'warning') abnormal.push('Oxygen Saturation');

    const bgStatus = getVitalStatus(vitals.bloodGlucose, VITAL_RANGES.bloodGlucose);
    if (bgStatus === 'critical') abnormal.push('Blood Glucose (Critical)');
    else if (bgStatus === 'warning') abnormal.push('Blood Glucose');

    return abnormal;
  }, [vitals]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const observations: Observation[] = [];
      const patientRef = createReference(patient);
      const encounterRef = encounter ? { reference: `Encounter/${encounter.id}` } : undefined;
      const profile = medplum.getProfile();
      const performerRef = profile ? [createReference(profile as Practitioner)] : undefined;

      const createObservation = (
        code: string,
        display: string,
        value: number,
        unit: string,
        unitCode: string
      ): Observation => ({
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
          coding: [{ system: 'http://loinc.org', code, display }],
          text: display,
        },
        subject: patientRef,
        encounter: encounterRef,
        effectiveDateTime: now,
        performer: performerRef,
        valueQuantity: {
          value,
          unit,
          system: 'http://unitsofmeasure.org',
          code: unitCode,
        },
      });

      // Blood Pressure
      if (vitals.bloodPressureSystolic && vitals.bloodPressureDiastolic) {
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
            coding: [{ system: 'http://loinc.org', code: '85354-9', display: 'Blood pressure panel' }],
            text: 'Blood pressure',
          },
          subject: patientRef,
          encounter: encounterRef,
          effectiveDateTime: now,
          performer: performerRef,
          component: [
            {
              code: {
                coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }],
              },
              valueQuantity: { value: vitals.bloodPressureSystolic, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
            },
            {
              code: {
                coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic blood pressure' }],
              },
              valueQuantity: { value: vitals.bloodPressureDiastolic, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
            },
          ],
        });
      }

      // Temperature
      if (vitals.temperature) {
        let tempValue = vitals.temperature;
        let tempUnit = vitals.temperatureUnit === 'C' ? 'Cel' : '[degF]';
        let tempDisplay = vitals.temperatureUnit === 'C' ? '°C' : '°F';
        observations.push(createObservation('8310-5', 'Body temperature', tempValue, tempDisplay, tempUnit));
      }

      // Pulse Rate
      if (vitals.pulseRate) {
        observations.push(createObservation('8867-4', 'Heart rate', vitals.pulseRate, '/min', '/min'));
      }

      // Respiratory Rate
      if (vitals.respiratoryRate) {
        observations.push(createObservation('9279-1', 'Respiratory rate', vitals.respiratoryRate, '/min', '/min'));
      }

      // Oxygen Saturation
      if (vitals.oxygenSaturation) {
        observations.push(createObservation('59408-5', 'Oxygen saturation', vitals.oxygenSaturation, '%', '%'));
      }

      // Weight
      if (vitals.weight) {
        const weightUnit = vitals.weightUnit === 'kg' ? 'kg' : '[lb_av]';
        const weightDisplay = vitals.weightUnit === 'kg' ? 'kg' : 'lb';
        observations.push(createObservation('29463-7', 'Body weight', vitals.weight, weightDisplay, weightUnit));
      }

      // Height
      if (vitals.height) {
        const heightUnit = vitals.heightUnit === 'cm' ? 'cm' : '[in_i]';
        const heightDisplay = vitals.heightUnit === 'cm' ? 'cm' : 'in';
        observations.push(createObservation('8302-2', 'Body height', vitals.height, heightDisplay, heightUnit));
      }

      // BMI
      if (bmi) {
        observations.push(createObservation('39156-5', 'Body mass index', bmi, 'kg/m2', 'kg/m2'));
      }

      // Pain Scale
      if (vitals.painScale !== undefined) {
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
            coding: [{ system: 'http://loinc.org', code: '72514-3', display: 'Pain severity' }],
            text: 'Pain scale (0-10)',
          },
          subject: patientRef,
          encounter: encounterRef,
          effectiveDateTime: now,
          performer: performerRef,
          valueInteger: vitals.painScale,
        });
      }

      // Blood Glucose
      if (vitals.bloodGlucose) {
        observations.push(createObservation('2339-0', 'Glucose [Mass/volume] in Blood', vitals.bloodGlucose, 'mg/dL', 'mg/dL'));
      }

      // Save all observations
      const savedObservations = await Promise.all(observations.map((obs) => medplum.createResource(obs)));

      notifications.show({
        title: 'Vitals Saved',
        message: `${savedObservations.length} vital sign observations recorded`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.(savedObservations);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [vitals, bmi, patient, encounter, medplum, onSuccess]);

  const hasAnyValue = Object.values(vitals).some((v) => v !== undefined && v !== '');

  return (
    <Card shadow="sm" padding="md" radius="md" withBorder>
      <Stack gap="md">
        <Group justify="space-between">
          <Group gap="xs">
            <IconHeartbeat size={24} />
            <Title order={4}>Vital Signs</Title>
          </Group>
          {bmi && (
            <Badge size="lg" variant="light">
              BMI: {bmi}
            </Badge>
          )}
        </Group>

        {abnormalValues.length > 0 && (
          <Alert icon={<IconAlertCircle size={16} />} color="red" title="Abnormal Values Detected">
            {abnormalValues.join(', ')}
          </Alert>
        )}

        <Paper p="md" radius="md" bg="gray.0">
          <Text size="xs" fw={600} c="dimmed" tt="uppercase" mb="sm">
            Primary Vitals
          </Text>
          <SimpleGrid cols={compact ? 2 : 3} spacing="lg">
            <Box>
              <Text size="sm" fw={500} mb={6}>
                Blood Pressure
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap={4} wrap="nowrap">
                  <NumberInput
                    placeholder="120"
                    value={vitals.bloodPressureSystolic}
                    onChange={(val) => setVitals({ ...vitals, bloodPressureSystolic: val === '' ? undefined : Number(val) })}
                    min={50}
                    max={250}
                    size="md"
                    hideControls
                    style={{ width: 55 }}
                    styles={{
                      input: {
                        textAlign: 'center',
                        fontWeight: 600,
                        fontSize: 18,
                        padding: 4,
                        border: 'none',
                        background: 'transparent',
                        color: getStatusColor(getVitalStatus(vitals.bloodPressureSystolic, VITAL_RANGES.systolic)) !== 'gray'
                          ? `var(--mantine-color-${getStatusColor(getVitalStatus(vitals.bloodPressureSystolic, VITAL_RANGES.systolic))}-6)`
                          : undefined,
                      },
                    }}
                  />
                  <Text size="lg" fw={300} c="dimmed">/</Text>
                  <NumberInput
                    placeholder="80"
                    value={vitals.bloodPressureDiastolic}
                    onChange={(val) => setVitals({ ...vitals, bloodPressureDiastolic: val === '' ? undefined : Number(val) })}
                    min={30}
                    max={150}
                    size="md"
                    hideControls
                    style={{ width: 50 }}
                    styles={{
                      input: {
                        textAlign: 'center',
                        fontWeight: 600,
                        fontSize: 18,
                        padding: 4,
                        border: 'none',
                        background: 'transparent',
                        color: getStatusColor(getVitalStatus(vitals.bloodPressureDiastolic, VITAL_RANGES.diastolic)) !== 'gray'
                          ? `var(--mantine-color-${getStatusColor(getVitalStatus(vitals.bloodPressureDiastolic, VITAL_RANGES.diastolic))}-6)`
                          : undefined,
                      },
                    }}
                  />
                  <Text size="sm" c="dimmed" fw={500}>mmHg</Text>
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                Heart Rate
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="72"
                    value={vitals.pulseRate}
                    onChange={(val) => setVitals({ ...vitals, pulseRate: val === '' ? undefined : Number(val) })}
                    min={20}
                    max={250}
                    size="md"
                    hideControls
                    style={{ width: 55 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <Text size="sm" c="dimmed" fw={500}>bpm</Text>
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                Temperature
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="37.0"
                    value={vitals.temperature}
                    onChange={(val) => setVitals({ ...vitals, temperature: val === '' ? undefined : Number(val) })}
                    min={30}
                    max={45}
                    decimalScale={1}
                    size="md"
                    hideControls
                    style={{ width: 55 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <SegmentedControl
                    size="xs"
                    value={vitals.temperatureUnit}
                    onChange={(val) => setVitals({ ...vitals, temperatureUnit: val as 'C' | 'F' })}
                    data={[{ label: '°C', value: 'C' }, { label: '°F', value: 'F' }]}
                  />
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                Respiratory Rate
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="16"
                    value={vitals.respiratoryRate}
                    onChange={(val) => setVitals({ ...vitals, respiratoryRate: val === '' ? undefined : Number(val) })}
                    min={4}
                    max={60}
                    size="md"
                    hideControls
                    style={{ width: 50 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <Text size="sm" c="dimmed" fw={500}>/min</Text>
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                SpO₂
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="98"
                    value={vitals.oxygenSaturation}
                    onChange={(val) => setVitals({ ...vitals, oxygenSaturation: val === '' ? undefined : Number(val) })}
                    min={50}
                    max={100}
                    size="md"
                    hideControls
                    style={{ width: 50 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <Text size="sm" c="dimmed" fw={500}>%</Text>
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                Pain Scale
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="0"
                    value={vitals.painScale}
                    onChange={(val) => setVitals({ ...vitals, painScale: val === '' ? undefined : Number(val) })}
                    min={0}
                    max={10}
                    size="md"
                    hideControls
                    style={{ width: 40 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <Text size="sm" c="dimmed" fw={500}>/ 10</Text>
                </Group>
              </Paper>
            </Box>
          </SimpleGrid>
        </Paper>

        <Divider />

        <Paper p="md" radius="md" bg="gray.0">
          <Text size="xs" fw={600} c="dimmed" tt="uppercase" mb="sm">
            Measurements
          </Text>
          <SimpleGrid cols={compact ? 2 : 3} spacing="lg">
            <Box>
              <Text size="sm" fw={500} mb={6}>
                Weight
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="70"
                    value={vitals.weight}
                    onChange={(val) => setVitals({ ...vitals, weight: val === '' ? undefined : Number(val) })}
                    min={0}
                    max={500}
                    decimalScale={1}
                    size="md"
                    hideControls
                    style={{ width: 60 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <SegmentedControl
                    size="xs"
                    value={vitals.weightUnit}
                    onChange={(val) => setVitals({ ...vitals, weightUnit: val as 'kg' | 'lb' })}
                    data={[{ label: 'kg', value: 'kg' }, { label: 'lb', value: 'lb' }]}
                  />
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                Height
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="170"
                    value={vitals.height}
                    onChange={(val) => setVitals({ ...vitals, height: val === '' ? undefined : Number(val) })}
                    min={0}
                    max={300}
                    decimalScale={1}
                    size="md"
                    hideControls
                    style={{ width: 60 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <SegmentedControl
                    size="xs"
                    value={vitals.heightUnit}
                    onChange={(val) => setVitals({ ...vitals, heightUnit: val as 'cm' | 'in' })}
                    data={[{ label: 'cm', value: 'cm' }, { label: 'in', value: 'in' }]}
                  />
                </Group>
              </Paper>
            </Box>

            <Box>
              <Text size="sm" fw={500} mb={6}>
                Blood Glucose
              </Text>
              <Paper withBorder p="xs" radius="md" bg="white">
                <Group gap="xs" wrap="nowrap">
                  <NumberInput
                    placeholder="100"
                    value={vitals.bloodGlucose}
                    onChange={(val) => setVitals({ ...vitals, bloodGlucose: val === '' ? undefined : Number(val) })}
                    min={10}
                    max={800}
                    size="md"
                    hideControls
                    style={{ width: 60 }}
                    styles={{ input: { textAlign: 'center', fontWeight: 600, fontSize: 18, border: 'none', background: 'transparent', padding: 4 } }}
                  />
                  <Text size="sm" c="dimmed" fw={500}>mg/dL</Text>
                </Group>
              </Paper>
            </Box>
          </SimpleGrid>
        </Paper>

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button onClick={handleSave} loading={saving} disabled={!hasAnyValue}>
            Save Vitals
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
