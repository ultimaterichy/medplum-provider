// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Alert,
  Badge,
  Card,
  Divider,
  Group,
  Loader,
  Progress,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { Encounter, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertTriangle, IconArrowsSort, IconClock, IconRefresh } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, TRIAGE_LEVELS, type TriageLevel } from '../../../types/syntelyx-emr';
import { showErrorNotification } from '../../../utils/notifications';
import { PriorityIndicator } from '../../common/PriorityIndicator';

const TRIAGE_ORDER: TriageLevel[] = ['red', 'orange', 'yellow', 'green', 'blue'];
const TRIAGE_PRIORITY = TRIAGE_ORDER.reduce<Record<TriageLevel, number>>((acc, level, index) => {
  acc[level] = index;
  return acc;
}, {} as Record<TriageLevel, number>);

interface EmergencyQueueItem {
  readonly id: string;
  readonly encounter: Encounter;
  readonly patientName: string;
  readonly patientAge?: string;
  readonly chiefComplaint?: string;
  readonly status: Encounter['status'];
  readonly triageLevel: TriageLevel;
  readonly targetMinutes: number;
  readonly waitMinutes: number;
  readonly queueNumber?: number;
  readonly arrivalMode?: string;
  readonly overdue: boolean;
}

const STATUS_STYLES: Record<string, { readonly label: string; readonly color: string }> = {
  planned: { label: 'Planned', color: 'gray' },
  arrived: { label: 'Waiting', color: 'blue' },
  triaged: { label: 'Triaged', color: 'cyan' },
  'in-progress': { label: 'In progress', color: 'yellow' },
  onleave: { label: 'On hold', color: 'orange' },
  finished: { label: 'Completed', color: 'green' },
  cancelled: { label: 'Cancelled', color: 'red' },
};

export interface EmergencyQueueProps {
  /** Section title */
  readonly title?: string;
  /** Auto refresh interval in ms */
  readonly autoRefreshMs?: number;
}

export function EmergencyQueue(props: EmergencyQueueProps): JSX.Element {
  const { title = 'Emergency Queue', autoRefreshMs = 30000 } = props;

  const medplum = useMedplum();
  const [queueItems, setQueueItems] = useState<EmergencyQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | undefined>();

  const fetchQueue = useCallback(async (options: { silent?: boolean } = {}) => {
    if (!options.silent) {
      setRefreshing(true);
    }
    try {
      const encounters = await medplum.searchResources('Encounter', {
        class: 'EMER',
        _count: '50',
        _sort: '-_lastUpdated',
      });

      const activeEncounters = encounters.filter(
        (encounter) => encounter.status !== 'finished' && encounter.status !== 'cancelled'
      );

      const items = await Promise.all(
        activeEncounters.map(async (encounter) => {
          let patient: Patient | undefined;
          if (encounter.subject?.reference?.startsWith('Patient/')) {
            patient = await medplum.readReference<Patient>(encounter.subject as { reference: string });
          }
          const extensions = encounter.extension ?? [];
          const triageExtension = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.TRIAGE_LEVEL);
          const queueExtension = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.QUEUE_NUMBER);
          const targetExtension = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.TRIAGE_TARGET_MINUTES);
          const arrivalExtension = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.ARRIVAL_MODE);

          const triageLevel = (triageExtension?.valueCode as TriageLevel) || 'green';
          const targetMinutes = targetExtension?.valueInteger ?? TRIAGE_LEVELS[triageLevel].targetMinutes;

          const waitMinutes = encounter.period?.start
            ? Math.max(0, Math.floor((Date.now() - new Date(encounter.period.start).getTime()) / 60000))
            : 0;

          const queueItem: EmergencyQueueItem = {
            id: encounter.id as string,
            encounter,
            patientName: patient?.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown patient',
            patientAge: patient?.birthDate
              ? `${new Date().getFullYear() - new Date(patient.birthDate).getFullYear()} yrs`
              : undefined,
            chiefComplaint: encounter.reasonCode?.[0]?.text,
            status: encounter.status,
            triageLevel,
            targetMinutes,
            waitMinutes,
            queueNumber: queueExtension?.valueInteger,
            arrivalMode: arrivalExtension?.valueString,
            overdue: waitMinutes > targetMinutes,
          };

          return queueItem;
        })
      );

      items.sort((a, b) => {
        const priorityDiff = TRIAGE_PRIORITY[a.triageLevel] - TRIAGE_PRIORITY[b.triageLevel];
        if (priorityDiff !== 0) {
          return priorityDiff;
        }
        if (a.waitMinutes !== b.waitMinutes) {
          return b.waitMinutes - a.waitMinutes;
        }
        return (a.queueNumber ?? 0) - (b.queueNumber ?? 0);
      });

      setQueueItems(items);
      setLastUpdated(new Date());
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
      if (!options.silent) {
        setRefreshing(false);
      }
    }
  }, [medplum]);

  useEffect(() => {
    fetchQueue({ silent: true }).catch(showErrorNotification);

    if (autoRefreshMs <= 0 || typeof window === 'undefined') {
      return;
    }

    const interval = window.setInterval(() => {
      fetchQueue({ silent: true }).catch(showErrorNotification);
    }, autoRefreshMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [autoRefreshMs, fetchQueue]);

  const overdueCount = queueItems.filter((item) => item.overdue).length;
  const priorityBreakdown = useMemo(() => {
    return TRIAGE_ORDER.map((level) => ({
      level,
      count: queueItems.filter((item) => item.triageLevel === level).length,
    }));
  }, [queueItems]);

  const formatWaitTime = (minutes: number): string => {
    if (minutes < 1) {
      return '<1m';
    }
    if (minutes < 60) {
      return `${minutes}m`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes}m`;
  };

  const handleEscalate = useCallback(
    async (item: EmergencyQueueItem) => {
      try {
        const currentIndex = TRIAGE_ORDER.indexOf(item.triageLevel);
        if (currentIndex <= 0) {
          return;
        }
        const newLevel = TRIAGE_ORDER[currentIndex - 1];
        const updatedExtensions = [
          ...(item.encounter.extension ?? []).filter(
            (ext) =>
              ext.url !== FHIR_EXTENSIONS.TRIAGE_LEVEL && ext.url !== FHIR_EXTENSIONS.TRIAGE_TARGET_MINUTES
          ),
          {
            url: FHIR_EXTENSIONS.TRIAGE_LEVEL,
            valueCode: newLevel,
          },
          {
            url: FHIR_EXTENSIONS.TRIAGE_TARGET_MINUTES,
            valueInteger: TRIAGE_LEVELS[newLevel].targetMinutes,
          },
        ];

        const updatedEncounter = await medplum.updateResource<Encounter>({
          ...item.encounter,
          extension: updatedExtensions,
        });

        setQueueItems((prev) =>
          prev.map((queueItem) =>
            queueItem.id === item.id
              ? {
                  ...queueItem,
                  encounter: updatedEncounter,
                  triageLevel: newLevel,
                  targetMinutes: TRIAGE_LEVELS[newLevel].targetMinutes,
                  overdue: queueItem.waitMinutes > TRIAGE_LEVELS[newLevel].targetMinutes,
                }
              : queueItem
          )
        );
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  return (
    <Stack gap="md">
      <Card withBorder padding="lg" shadow="sm">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={3}>{title}</Title>
            <Text size="sm" c="dimmed">
              Real-time triage queue, sorted by priority and wait time.
            </Text>
          </div>

          <Group gap="xs">
            <Text size="xs" c="dimmed">
              {lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : 'Loading...'}
            </Text>
            <ActionIcon variant="light" onClick={() => fetchQueue()} disabled={refreshing} aria-label="Refresh queue">
              {refreshing ? <Loader size="xs" /> : <IconRefresh size={16} />}
            </ActionIcon>
          </Group>
        </Group>

        <Divider my="md" />

        <Group gap="md">
          {priorityBreakdown.map((bucket) => (
            <Stack key={bucket.level} gap={2} style={{ minWidth: 80 }}>
              <PriorityIndicator level={bucket.level} compact size="xs" />
              <Text fw={600}>{bucket.count}</Text>
            </Stack>
          ))}
        </Group>

        {overdueCount > 0 && (
          <Alert
            color="red"
            icon={<IconAlertTriangle size={16} />}
            mt="md"
            title="Escalation needed"
            variant="light"
          >
            {overdueCount} patient{overdueCount === 1 ? '' : 's'} exceeded target wait time. Consider reprioritizing or
            moving resources.
          </Alert>
        )}
      </Card>

      {loading ? (
        <Group justify="center" py="xl">
          <Loader />
        </Group>
      ) : queueItems.length === 0 ? (
        <Card withBorder padding="lg">
          <Text c="dimmed">No patients currently waiting in the emergency queue.</Text>
        </Card>
      ) : (
        queueItems.map((item) => {
          const statusStyle = STATUS_STYLES[item.status ?? 'arrived'] ?? { label: item.status ?? 'Queued', color: 'gray' };
          const percentage = Math.min(100, Math.round((item.waitMinutes / item.targetMinutes) * 100));

          return (
            <Card key={item.id} withBorder padding="md" shadow="sm">
              <Stack gap="xs">
                <Group justify="space-between" align="flex-start">
                  <Group gap="md">
                    <Stack gap={0}>
                      <Text fw={700}>{item.queueNumber ? `#${item.queueNumber}` : '#—'}</Text>
                      <Badge color={statusStyle.color} variant="light" size="sm">
                        {statusStyle.label}
                      </Badge>
                    </Stack>
                    <div>
                      <Text fw={600}>{item.patientName}</Text>
                      <Text size="xs" c="dimmed">
                        {item.patientAge || 'Age unknown'}
                      </Text>
                    </div>
                  </Group>

                  <PriorityIndicator level={item.triageLevel} />
                </Group>

                <Group gap="md">
                  <Group gap={4}>
                    <IconClock size={16} />
                    <Text size="sm">
                      Waiting {formatWaitTime(item.waitMinutes)} (target{' '}
                      {item.targetMinutes === 0 ? 'Immediate' : `${item.targetMinutes}m`})
                    </Text>
                  </Group>
                  {item.arrivalMode && (
                    <Text size="sm" c="dimmed">
                      Arrival: {item.arrivalMode}
                    </Text>
                  )}
                </Group>

                {item.chiefComplaint && (
                  <Text size="sm" c="dimmed">
                    {item.chiefComplaint}
                  </Text>
                )}

                <Tooltip
                  label={`Elapsed ${item.waitMinutes} minutes of ${item.targetMinutes} minute target`}
                  position="bottom-start"
                >
                  <Progress
                    value={item.targetMinutes === 0 ? 100 : percentage}
                    color={item.overdue ? 'red' : 'teal'}
                    size="sm"
                  />
                </Tooltip>

                {item.overdue && (
                  <Alert
                    color="red"
                    icon={<IconAlertTriangle size={18} />}
                    title="Target exceeded"
                    variant="light"
                    withCloseButton={false}
                  >
                    Waiting {formatWaitTime(item.waitMinutes)} which exceeds the {item.targetMinutes} minute target.
                    <Group gap="xs" mt="xs">
                      <ActionIcon
                        size="sm"
                        variant="light"
                        color="red"
                        onClick={() => {
                          void handleEscalate(item);
                        }}
                        aria-label="Escalate priority"
                      >
                        <IconArrowsSort size={14} />
                      </ActionIcon>
                      <Text size="xs" c="dimmed">
                        Escalate to next priority level
                      </Text>
                    </Group>
                  </Alert>
                )}
              </Stack>
            </Card>
          );
        })
      )}
    </Stack>
  );
}
