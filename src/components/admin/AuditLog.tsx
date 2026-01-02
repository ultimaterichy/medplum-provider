// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Group,
  NativeSelect,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { formatDate, formatHumanName } from '@medplum/core';
import type { AuditEvent, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconActivity,
  IconAlertCircle,
  IconCheck,
  IconEdit,
  IconEye,
  IconPlus,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const ACTION_TYPES: Record<string, { label: string; color: string; icon: ReactNode }> = {
  C: { label: 'Create', color: 'green', icon: <IconPlus size={14} /> },
  R: { label: 'Read', color: 'blue', icon: <IconEye size={14} /> },
  U: { label: 'Update', color: 'yellow', icon: <IconEdit size={14} /> },
  D: { label: 'Delete', color: 'red', icon: <IconTrash size={14} /> },
  E: { label: 'Execute', color: 'violet', icon: <IconActivity size={14} /> },
};

const OUTCOME_TYPES: Record<string, { label: string; color: string }> = {
  '0': { label: 'Success', color: 'green' },
  '4': { label: 'Minor Failure', color: 'yellow' },
  '8': { label: 'Serious Failure', color: 'orange' },
  '12': { label: 'Major Failure', color: 'red' },
};

interface AuditEventWithDetails {
  event: AuditEvent;
  actorName: string;
}

export function AuditLog(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<AuditEventWithDetails[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [outcomeFilter, setOutcomeFilter] = useState('all');
  const [_practitionerCache, setPractitionerCache] = useState<Record<string, Practitioner>>({});

  const loadAuditEvents = useCallback(async () => {
    setLoading(true);
    try {
      const auditEvents = await medplum.searchResources('AuditEvent', {
        _sort: '-_lastUpdated',
        _count: '100',
      });

      const practitionerIds = new Set<string>();
      auditEvents.forEach((event) => {
        event.agent?.forEach((agent) => {
          const ref = agent.who?.reference;
          if (ref?.startsWith('Practitioner/')) {
            practitionerIds.add(ref.split('/')[1]);
          }
        });
      });

      const practitioners: Record<string, Practitioner> = {};
      await Promise.all(
        Array.from(practitionerIds).map(async (id) => {
          try {
            const practitioner = await medplum.readResource('Practitioner', id);
            practitioners[id] = practitioner;
          } catch {
          }
        })
      );
      setPractitionerCache(practitioners);

      const eventsWithDetails: AuditEventWithDetails[] = auditEvents.map((event) => {
        const primaryAgent = event.agent?.[0];
        let actorName = 'System';

        if (primaryAgent?.who?.reference) {
          const [, id] = primaryAgent.who.reference.split('/');
          if (practitioners[id]) {
            actorName = practitioners[id].name?.[0]
              ? formatHumanName(practitioners[id].name![0])
              : primaryAgent.who.display || 'Unknown';
          } else if (primaryAgent.who.display) {
            actorName = primaryAgent.who.display;
          }
        } else if (primaryAgent?.who?.display) {
          actorName = primaryAgent.who.display;
        }

        return { event, actorName };
      });

      setEvents(eventsWithDetails);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadAuditEvents();
  }, [loadAuditEvents]);

  const getResourceInfo = (event: AuditEvent): { type: string; id: string } => {
    const entity = event.entity?.[0];
    if (entity?.what?.reference) {
      const [type, id] = entity.what.reference.split('/');
      return { type, id: id?.substring(0, 8) || '' };
    }
    return { type: '-', id: '' };
  };

  const getActionInfo = (event: AuditEvent) => {
    const action = event.action || 'R';
    return ACTION_TYPES[action] || ACTION_TYPES.R;
  };

  const getOutcomeInfo = (event: AuditEvent) => {
    const outcome = event.outcome || '0';
    return OUTCOME_TYPES[outcome] || OUTCOME_TYPES['0'];
  };

  const filteredEvents = useMemo(() => {
    let filtered = events;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((e) => {
        const resourceInfo = getResourceInfo(e.event);
        return (
          e.actorName.toLowerCase().includes(term) ||
          resourceInfo.type.toLowerCase().includes(term) ||
          e.event.type?.display?.toLowerCase().includes(term)
        );
      });
    }

    if (actionFilter !== 'all') {
      filtered = filtered.filter((e) => e.event.action === actionFilter);
    }

    if (outcomeFilter !== 'all') {
      filtered = filtered.filter((e) => e.event.outcome === outcomeFilter);
    }

    return filtered;
  }, [events, searchTerm, actionFilter, outcomeFilter]);

  const formatTimeAgo = (timestamp: string): string => {
    const now = Date.now();
    const then = new Date(timestamp).getTime();
    const diffSeconds = Math.floor((now - then) / 1000);

    if (diffSeconds < 60) return 'Just now';
    if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
    if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
    if (diffSeconds < 604800) return `${Math.floor(diffSeconds / 86400)}d ago`;
    return formatDate(timestamp);
  };

  const columns: DataTableColumn<AuditEventWithDetails>[] = [
    {
      key: 'recorded',
      label: 'Time',
      sortable: true,
      render: (item) => (
        <Text size="sm">
          {item.event.recorded ? formatTimeAgo(item.event.recorded) : '-'}
        </Text>
      ),
    },
    {
      key: 'actor',
      label: 'User',
      render: (item) => (
        <Text size="sm" fw={500}>
          {item.actorName}
        </Text>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      render: (item) => {
        const actionInfo = getActionInfo(item.event);
        return (
          <Badge
            size="sm"
            color={actionInfo.color}
            variant="light"
            leftSection={actionInfo.icon}
          >
            {actionInfo.label}
          </Badge>
        );
      },
    },
    {
      key: 'resource',
      label: 'Resource',
      render: (item) => {
        const resourceInfo = getResourceInfo(item.event);
        return (
          <Group gap="xs">
            <Badge size="sm" variant="outline">
              {resourceInfo.type}
            </Badge>
            {resourceInfo.id && (
              <Text size="xs" c="dimmed" ff="monospace">
                {resourceInfo.id}
              </Text>
            )}
          </Group>
        );
      },
    },
    {
      key: 'outcome',
      label: 'Outcome',
      render: (item) => {
        const outcomeInfo = getOutcomeInfo(item.event);
        return (
          <Badge
            size="sm"
            color={outcomeInfo.color}
            variant="light"
            leftSection={
              outcomeInfo.color === 'green' ? (
                <IconCheck size={12} />
              ) : (
                <IconAlertCircle size={12} />
              )
            }
          >
            {outcomeInfo.label}
          </Badge>
        );
      },
    },
  ];

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} height={40} />
        ))}
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={4}>Audit Log</Title>
        <Text size="sm" c="dimmed">
          Last 100 events
        </Text>
      </Group>

      <Group>
        <TextInput
          placeholder="Search by user or resource..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ flex: 1 }}
        />
        <NativeSelect
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          data={[
            { value: 'all', label: 'All Actions' },
            { value: 'C', label: 'Create' },
            { value: 'R', label: 'Read' },
            { value: 'U', label: 'Update' },
            { value: 'D', label: 'Delete' },
            { value: 'E', label: 'Execute' },
          ]}
          style={{ width: 130 }}
        />
        <NativeSelect
          value={outcomeFilter}
          onChange={(e) => setOutcomeFilter(e.target.value)}
          data={[
            { value: 'all', label: 'All Outcomes' },
            { value: '0', label: 'Success' },
            { value: '4', label: 'Minor Failure' },
            { value: '8', label: 'Serious Failure' },
            { value: '12', label: 'Major Failure' },
          ]}
          style={{ width: 140 }}
        />
      </Group>

      <DataTable
        data={filteredEvents}
        columns={columns}
        keyExtractor={(item) => item.event.id || ''}
        loading={loading}
        onRefresh={loadAuditEvents}
        emptyMessage="No audit events found"
      />
    </Stack>
  );
}
