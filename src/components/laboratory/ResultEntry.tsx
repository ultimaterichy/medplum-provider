// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  NativeSelect,
  NumberInput,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName, getDisplayString } from '@medplum/core';
import type {
  DiagnosticReport,
  Observation,
  Patient,
  Practitioner,
  ServiceRequest,
  Specimen,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconFlask, IconPlus, IconTrash } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

export interface OrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  specimen?: Specimen;
  report?: DiagnosticReport;
}

export interface ResultEntryProps {
  /** The lab order to enter results for */
  readonly order: OrderWithDetails;
  /** Callback when results are saved */
  readonly onSuccess?: () => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

interface ResultItem {
  id: string;
  parameterName: string;
  value: string;
  unit: string;
  referenceRangeLow?: number;
  referenceRangeHigh?: number;
  interpretation: string;
  comments: string;
}

const INTERPRETATION_OPTIONS = [
  { value: 'N', label: 'Normal' },
  { value: 'L', label: 'Low' },
  { value: 'H', label: 'High' },
  { value: 'LL', label: 'Critically Low' },
  { value: 'HH', label: 'Critically High' },
  { value: 'A', label: 'Abnormal' },
];

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

function createEmptyResult(): ResultItem {
  return {
    id: generateId(),
    parameterName: '',
    value: '',
    unit: '',
    interpretation: 'N',
    comments: '',
  };
}

export function ResultEntry(props: ResultEntryProps): JSX.Element {
  const { order, onSuccess, onCancel } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<ResultItem[]>([createEmptyResult()]);
  const [overallConclusion, setOverallConclusion] = useState('');
  const [status, setStatus] = useState<'preliminary' | 'final'>('preliminary');

  const handleAddResult = useCallback(() => {
    setResults((prev) => [...prev, createEmptyResult()]);
  }, []);

  const handleRemoveResult = useCallback((id: string) => {
    setResults((prev) => {
      const filtered = prev.filter((r) => r.id !== id);
      return filtered.length === 0 ? [createEmptyResult()] : filtered;
    });
  }, []);

  const handleResultChange = useCallback(
    <K extends keyof ResultItem>(id: string, field: K, value: ResultItem[K]) => {
      setResults((prev) =>
        prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
      );
    },
    []
  );

  // Auto-calculate interpretation based on reference range
  const calculateInterpretation = useCallback(
    (result: ResultItem): string => {
      const numValue = parseFloat(result.value);
      if (isNaN(numValue)) return 'N';

      const { referenceRangeLow, referenceRangeHigh } = result;

      if (referenceRangeLow !== undefined && referenceRangeHigh !== undefined) {
        // Check for critical values (20% beyond normal)
        const criticalLow = referenceRangeLow - (referenceRangeHigh - referenceRangeLow) * 0.2;
        const criticalHigh = referenceRangeHigh + (referenceRangeHigh - referenceRangeLow) * 0.2;

        if (numValue < criticalLow) return 'LL';
        if (numValue > criticalHigh) return 'HH';
        if (numValue < referenceRangeLow) return 'L';
        if (numValue > referenceRangeHigh) return 'H';
      }

      return 'N';
    },
    []
  );

  const handleValueChange = useCallback(
    (id: string, value: string) => {
      setResults((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const updated = { ...r, value };
          // Auto-calculate interpretation if reference range is set
          if (r.referenceRangeLow !== undefined || r.referenceRangeHigh !== undefined) {
            updated.interpretation = calculateInterpretation(updated);
          }
          return updated;
        })
      );
    },
    [calculateInterpretation]
  );

  const handleSave = useCallback(async () => {
    const validResults = results.filter((r) => r.parameterName && r.value);

    if (validResults.length === 0) {
      notifications.show({
        title: 'No Results',
        message: 'Please enter at least one result',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();
      const patientRef = order.patient ? createReference(order.patient) : undefined;
      const orderRef = createReference(order.order);
      const specimenRef = order.specimen ? createReference(order.specimen) : undefined;

      // Create Observations for each result
      const observations: Observation[] = [];
      for (const result of validResults) {
        const observation: Observation = {
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'laboratory',
                  display: 'Laboratory',
                },
              ],
            },
          ],
          code: {
            text: result.parameterName,
          },
          subject: patientRef,
          effectiveDateTime: now,
          performer: profile
            ? [createReference(profile as Practitioner)]
            : undefined,
          basedOn: [orderRef],
          specimen: specimenRef,
          interpretation: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                  code: result.interpretation,
                  display: INTERPRETATION_OPTIONS.find((o) => o.value === result.interpretation)?.label,
                },
              ],
            },
          ],
          note: result.comments ? [{ text: result.comments }] : undefined,
        };

        // Set value based on type
        const numValue = parseFloat(result.value);
        if (!isNaN(numValue) && result.unit) {
          observation.valueQuantity = {
            value: numValue,
            unit: result.unit,
            system: 'http://unitsofmeasure.org',
          };
        } else {
          observation.valueString = result.value;
        }

        // Set reference range
        if (result.referenceRangeLow !== undefined || result.referenceRangeHigh !== undefined) {
          observation.referenceRange = [
            {
              low: result.referenceRangeLow !== undefined
                ? { value: result.referenceRangeLow, unit: result.unit }
                : undefined,
              high: result.referenceRangeHigh !== undefined
                ? { value: result.referenceRangeHigh, unit: result.unit }
                : undefined,
            },
          ];
        }

        const created = await medplum.createResource(observation);
        observations.push(created);
      }

      // Create or update DiagnosticReport
      const report: DiagnosticReport = {
        resourceType: 'DiagnosticReport',
        status,
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
                code: 'LAB',
                display: 'Laboratory',
              },
            ],
          },
        ],
        code: order.order.code || { text: getDisplayString(order.order) },
        subject: patientRef,
        effectiveDateTime: now,
        issued: now,
        performer: profile
          ? [createReference(profile as Practitioner)]
          : undefined,
        basedOn: [orderRef],
        specimen: specimenRef ? [specimenRef] : undefined,
        result: observations.map((obs) => createReference(obs)),
        conclusion: overallConclusion || undefined,
      };

      await medplum.createResource(report);

      // Update ServiceRequest status
      if (status === 'final') {
        await medplum.updateResource({
          ...order.order,
          status: 'completed',
        });
      }

      notifications.show({
        title: 'Results Saved',
        message: status === 'preliminary'
          ? 'Results saved as preliminary - pending validation'
          : 'Results finalized',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [results, status, overallConclusion, order, medplum, onSuccess]);

  const hasCriticalValues = results.some(
    (r) => r.interpretation === 'LL' || r.interpretation === 'HH'
  );

  return (
    <Card shadow="sm" padding="lg" radius="md" withBorder>
      <Stack gap="md">
        {/* Header */}
        <Group justify="space-between">
          <Group gap="xs">
            <IconFlask size={24} />
            <Title order={4}>Enter Lab Results</Title>
          </Group>
          {hasCriticalValues && (
            <Badge color="red" size="lg" variant="filled">
              Critical Values Present
            </Badge>
          )}
        </Group>

        {/* Order Info */}
        <Card withBorder padding="sm" bg="gray.0">
          <Group justify="space-between">
            <div>
              <Text size="sm" fw={500}>
                {order.patient?.name?.[0]
                  ? formatHumanName(order.patient.name[0])
                  : 'Unknown Patient'}
              </Text>
              <Text size="xs" c="dimmed">
                Test: {getDisplayString(order.order)}
              </Text>
              {order.specimen && (
                <Text size="xs" c="dimmed">
                  Specimen: {order.specimen.identifier?.[0]?.value || order.specimen.id}
                </Text>
              )}
            </div>
            <Badge color={order.order.priority === 'stat' ? 'red' : 'blue'}>
              {order.order.priority?.toUpperCase() || 'ROUTINE'}
            </Badge>
          </Group>
        </Card>

        <Divider label="Results" labelPosition="left" />

        {/* Results Entry */}
        <Stack gap="sm">
          {results.map((result, index) => (
            <Card key={result.id} withBorder padding="sm">
              <Stack gap="xs">
                <Group align="flex-end">
                  <TextInput
                    label={index === 0 ? 'Parameter Name' : undefined}
                    placeholder="e.g., Hemoglobin, WBC Count"
                    value={result.parameterName}
                    onChange={(e) => handleResultChange(result.id, 'parameterName', e.target.value)}
                    style={{ flex: 2 }}
                    required
                  />
                  <TextInput
                    label={index === 0 ? 'Value' : undefined}
                    placeholder="Result value"
                    value={result.value}
                    onChange={(e) => handleValueChange(result.id, e.target.value)}
                    style={{ flex: 1 }}
                    required
                  />
                  <TextInput
                    label={index === 0 ? 'Unit' : undefined}
                    placeholder="e.g., g/dL"
                    value={result.unit}
                    onChange={(e) => handleResultChange(result.id, 'unit', e.target.value)}
                    style={{ width: 100 }}
                  />
                  <Button
                    variant="subtle"
                    color="red"
                    size="sm"
                    onClick={() => handleRemoveResult(result.id)}
                    disabled={results.length === 1}
                  >
                    <IconTrash size={16} />
                  </Button>
                </Group>

                <Group>
                  <NumberInput
                    label="Ref. Low"
                    placeholder="Min"
                    value={result.referenceRangeLow}
                    onChange={(val) =>
                      handleResultChange(result.id, 'referenceRangeLow', val as number | undefined)
                    }
                    size="xs"
                    style={{ width: 100 }}
                  />
                  <NumberInput
                    label="Ref. High"
                    placeholder="Max"
                    value={result.referenceRangeHigh}
                    onChange={(val) =>
                      handleResultChange(result.id, 'referenceRangeHigh', val as number | undefined)
                    }
                    size="xs"
                    style={{ width: 100 }}
                  />
                  <NativeSelect
                    label="Interpretation"
                    value={result.interpretation}
                    onChange={(e) => handleResultChange(result.id, 'interpretation', e.target.value)}
                    data={INTERPRETATION_OPTIONS}
                    size="xs"
                    style={{ width: 150 }}
                  />
                  <TextInput
                    label="Comments"
                    placeholder="Optional comments"
                    value={result.comments}
                    onChange={(e) => handleResultChange(result.id, 'comments', e.target.value)}
                    size="xs"
                    style={{ flex: 1 }}
                  />
                </Group>
              </Stack>
            </Card>
          ))}

          <Button
            variant="light"
            leftSection={<IconPlus size={16} />}
            onClick={handleAddResult}
          >
            Add Result Parameter
          </Button>
        </Stack>

        {/* Overall Conclusion */}
        <Textarea
          label="Overall Conclusion / Comments"
          placeholder="Summary or interpretation of results..."
          value={overallConclusion}
          onChange={(e) => setOverallConclusion(e.target.value)}
          rows={3}
        />

        {/* Status Selection */}
        <NativeSelect
          label="Result Status"
          description="Preliminary results require validation before release"
          value={status}
          onChange={(e) => setStatus(e.target.value as 'preliminary' | 'final')}
          data={[
            { value: 'preliminary', label: 'Preliminary (Pending Validation)' },
            { value: 'final', label: 'Final (Direct Release)' },
          ]}
        />

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button
            onClick={handleSave}
            loading={saving}
            color={hasCriticalValues ? 'red' : 'blue'}
          >
            {status === 'preliminary' ? 'Save for Validation' : 'Finalize Results'}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
