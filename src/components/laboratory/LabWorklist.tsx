// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Menu,
  Modal,
  NativeSelect,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { formatHumanName, getDisplayString } from '@medplum/core';
import type { DiagnosticReport, Patient, Practitioner, ServiceRequest, Specimen } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconClock,
  IconDotsVertical,
  IconFlask,
  IconPlayerPlay,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';
import { ResultEntry } from './ResultEntry';

export interface OrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  specimen?: Specimen;
  report?: DiagnosticReport;
}

export interface LabWorklistProps {
  readonly orders: OrderWithDetails[];
  readonly loading?: boolean;
  readonly onUpdate?: () => void;
  readonly showActions?: boolean;
  readonly showResults?: boolean;
  readonly onNewOrder?: () => void;
}

const PRIORITY_COLORS: Record<string, string> = {
  stat: 'red',
  urgent: 'orange',
  routine: 'blue',
  asap: 'yellow',
};

const STATUS_COLORS: Record<string, string> = {
  active: 'blue',
  completed: 'green',
  cancelled: 'gray',
  'entered-in-error': 'red',
};

export function LabWorklist(props: LabWorklistProps): JSX.Element {
  const { orders, loading, onUpdate, showActions, showResults, onNewOrder } = props;
  const medplum = useMedplum();

  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [resultsModalOpened, { open: openResultsModal, close: closeResultsModal }] = useDisclosure(false);
  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(null);

  const handleOpenResults = useCallback((order: OrderWithDetails) => {
    setSelectedOrder(order);
    openResultsModal();
  }, [openResultsModal]);

  const handleResultsSaved = useCallback(() => {
    closeResultsModal();
    setSelectedOrder(null);
    onUpdate?.();
  }, [closeResultsModal, onUpdate]);

  // Filter orders
  const filteredOrders = useMemo(() => {
    let filtered = orders;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((o) => {
        const patientName = o.patient?.name?.[0]
          ? formatHumanName(o.patient.name[0]).toLowerCase()
          : '';
        const testName = getDisplayString(o.order).toLowerCase();
        return patientName.includes(term) || testName.includes(term);
      });
    }

    if (priorityFilter !== 'all') {
      filtered = filtered.filter((o) => o.order.priority === priorityFilter);
    }

    // Sort by priority (stat first) and then by time
    return filtered.sort((a, b) => {
      const priorityOrder: Record<string, number> = { stat: 0, urgent: 1, asap: 2, routine: 3 };
      const aPriority = priorityOrder[a.order.priority || 'routine'] || 3;
      const bPriority = priorityOrder[b.order.priority || 'routine'] || 3;
      if (aPriority !== bPriority) return aPriority - bPriority;

      // Then by authored date
      const aTime = new Date(a.order.authoredOn || 0).getTime();
      const bTime = new Date(b.order.authoredOn || 0).getTime();
      return aTime - bTime;
    });
  }, [orders, searchTerm, priorityFilter]);

  const handleStartProcessing = useCallback(
    async (order: OrderWithDetails) => {
      setProcessingId(order.order.id!);
      try {
        // Update the ServiceRequest status
        await medplum.updateResource({
          ...order.order,
          status: 'active',
          extension: [
            ...(order.order.extension || []),
            {
              url: 'https://syntelyx-emr.com/fhir/StructureDefinition/processing-started',
              valueDateTime: new Date().toISOString(),
            },
          ],
        });

        notifications.show({
          title: 'Processing Started',
          message: 'Order marked as in processing',
          color: 'green',
          icon: <IconCheck size={16} />,
        });

        onUpdate?.();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, onUpdate]
  );

  const handleCancelOrder = useCallback(
    async (order: OrderWithDetails) => {
      setProcessingId(order.order.id!);
      try {
        await medplum.updateResource({
          ...order.order,
          status: 'revoked',
        });

        notifications.show({
          title: 'Order Cancelled',
          message: 'Lab order has been cancelled',
          color: 'yellow',
        });

        onUpdate?.();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, onUpdate]
  );

  const getWaitTime = useCallback((order: ServiceRequest): string => {
    if (!order.authoredOn) return '-';
    const orderedTime = new Date(order.authoredOn).getTime();
    const now = Date.now();
    const diffMinutes = Math.floor((now - orderedTime) / (1000 * 60));

    if (diffMinutes < 60) return `${diffMinutes}m`;
    const hours = Math.floor(diffMinutes / 60);
    const mins = diffMinutes % 60;
    return `${hours}h ${mins}m`;
  }, []);

  const columns: DataTableColumn<OrderWithDetails>[] = [
    {
      key: 'patient',
      label: 'Patient',
      render: (item) => (
        <div>
          <Text size="sm" fw={500}>
            {item.patient?.name?.[0]
              ? formatHumanName(item.patient.name[0])
              : 'Unknown Patient'}
          </Text>
          <Text size="xs" c="dimmed">
            {item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
              item.patient?.id?.slice(0, 8)}
          </Text>
        </div>
      ),
    },
    {
      key: 'test',
      label: 'Test',
      render: (item) => <Text size="sm">{getDisplayString(item.order)}</Text>,
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (item) => (
        <Badge
          size="sm"
          color={PRIORITY_COLORS[item.order.priority || 'routine']}
          variant="filled"
        >
          {(item.order.priority || 'routine').toUpperCase()}
        </Badge>
      ),
    },
    {
      key: 'requester',
      label: 'Ordered By',
      render: (item) => (
        <Text size="sm">
          {item.requester?.name?.[0]
            ? formatHumanName(item.requester.name[0])
            : '-'}
        </Text>
      ),
    },
    {
      key: 'waitTime',
      label: 'Wait Time',
      render: (item) => (
        <Group gap="xs">
          <IconClock size={14} />
          <Text size="sm">{getWaitTime(item.order)}</Text>
        </Group>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (item) => (
        <Badge
          size="sm"
          color={STATUS_COLORS[item.order.status || 'active']}
          variant="light"
        >
          {item.order.status}
        </Badge>
      ),
    },
  ];

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} height={60} />
        ))}
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      {/* Filters */}
      <Group>
        <TextInput
          placeholder="Search by patient or test..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ flex: 1 }}
        />
        <NativeSelect
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          data={[
            { value: 'all', label: 'All Priorities' },
            { value: 'stat', label: 'STAT' },
            { value: 'urgent', label: 'Urgent' },
            { value: 'routine', label: 'Routine' },
          ]}
          style={{ width: 150 }}
        />
      </Group>

      <DataTable
        data={filteredOrders}
        columns={columns}
        keyExtractor={(item) => item.order.id!}
        onNewClick={onNewOrder}
        newButtonLabel="New..."
        onRefresh={onUpdate}
        emptyMessage="No orders in this queue"
        renderRowActions={
          (showActions || showResults)
            ? (item) => (
                <Group gap="xs">
                  {showActions && (
                    <>
                      <Tooltip label="Start Processing">
                        <ActionIcon
                          color="green"
                          variant="light"
                          onClick={() => handleStartProcessing(item)}
                          loading={processingId === item.order.id}
                        >
                          <IconPlayerPlay size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Menu position="bottom-end">
                        <Menu.Target>
                          <ActionIcon variant="subtle">
                            <IconDotsVertical size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<IconX size={14} />}
                            color="red"
                            onClick={() => handleCancelOrder(item)}
                          >
                            Cancel Order
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </>
                  )}
                  {showResults && (
                    <Button size="xs" variant="light" onClick={() => handleOpenResults(item)}>
                      Enter Results
                    </Button>
                  )}
                </Group>
              )
            : undefined
        }
      />

      <Modal
        opened={resultsModalOpened}
        onClose={closeResultsModal}
        title="Enter Lab Results"
        size="xl"
      >
        {selectedOrder && (
          <ResultEntry
            order={selectedOrder}
            onSuccess={handleResultsSaved}
            onCancel={closeResultsModal}
          />
        )}
      </Modal>
    </Stack>
  );
}
