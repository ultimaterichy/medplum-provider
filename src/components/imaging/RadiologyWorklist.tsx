// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Menu,
  Modal,
  NativeSelect,
  Paper,
  Skeleton,
  Stack,
  Stepper,
  Tabs,
  Text,
  TextInput,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName, getReferenceString } from '@medplum/core';
import type {
  ChargeItem,
  DiagnosticReport,
  ImagingStudy,
  Invoice,
  Patient,
  Practitioner,
  ServiceRequest,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCamera,
  IconCheck,
  IconClock,
  IconDotsVertical,
  IconFileDescription,
  IconPlayerPlay,
  IconPlus,
  IconRadar2,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { ImagingOrderForm } from '../clinical/ImagingOrderForm';
import { RadiologyReport } from './RadiologyReport';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const SERVICE_CATEGORY_SYSTEM = 'https://syntelyx-emr.com/service-category';

type PaymentStatus = 'unpaid' | 'invoiced' | 'paid' | 'no-charge';

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string }> = {
  paid: { label: 'Paid', color: 'green' },
  invoiced: { label: 'Invoiced', color: 'yellow' },
  unpaid: { label: 'Unpaid', color: 'red' },
  'no-charge': { label: 'No Charge', color: 'gray' },
};

interface ImagingOrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  study?: ImagingStudy;
  report?: DiagnosticReport;
  paymentStatus: PaymentStatus;
}

interface RadiologyStats {
  ordersReceived: number;
  studiesCompleted: number;
  pendingReports: number;
  completedToday: number;
}

const MODALITY_OPTIONS = [
  { value: 'all', label: 'All Modalities' },
  { value: 'XR', label: 'X-Ray' },
  { value: 'US', label: 'Ultrasound' },
  { value: 'CT', label: 'CT Scan' },
  { value: 'MR', label: 'MRI' },
  { value: 'NM', label: 'Nuclear Medicine' },
];

const PRIORITY_COLORS: Record<string, string> = {
  stat: 'red',
  urgent: 'orange',
  routine: 'blue',
  asap: 'yellow',
};

export function RadiologyWorklist(): JSX.Element {
  const medplum = useMedplum();
  const [activeTab, setActiveTab] = useState<string | null>('pending');
  const [orders, setOrders] = useState<ImagingOrderWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState<ImagingOrderWithDetails | null>(null);
  const [reportModalOpened, { open: openReportModal, close: closeReportModal }] = useDisclosure(false);
  const [newOrderModalOpened, { open: openNewOrderModal, close: closeNewOrderModal }] = useDisclosure(false);
  const [newOrderStep, setNewOrderStep] = useState(0);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [patientSearchTerm, setPatientSearchTerm] = useState('');
  const [patientSearchResults, setPatientSearchResults] = useState<Patient[]>([]);
  const [searchingPatients, setSearchingPatients] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [stats, setStats] = useState<RadiologyStats>({
    ordersReceived: 0,
    studiesCompleted: 0,
    pendingReports: 0,
    completedToday: 0,
  });

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      const [serviceRequests, allChargeItems, allInvoices] = await Promise.all([
        medplum.searchResources('ServiceRequest', {
          category: `${SERVICE_CATEGORY_SYSTEM}|radiology`,
          _sort: '-_lastUpdated',
          _count: '200',
        }),
        medplum.searchResources('ChargeItem', { _count: '500' }),
        medplum.searchResources('Invoice', { _count: '500' }),
      ]);

      const chargeItemsByOrder = new Map<string, ChargeItem>();
      for (const ci of allChargeItems) {
        const orderRef = ci.supportingInformation?.[0]?.reference;
        if (orderRef) {
          chargeItemsByOrder.set(orderRef, ci);
        }
      }

      const invoicesByChargeItem = new Map<string, Invoice>();
      for (const inv of allInvoices) {
        for (const lineItem of inv.lineItem || []) {
          const chargeRef = lineItem.chargeItemReference?.reference;
          if (chargeRef) {
            invoicesByChargeItem.set(chargeRef, inv);
          }
        }
      }

      const getPaymentStatus = (order: ServiceRequest): PaymentStatus => {
        if (!order.id) return 'no-charge';
        const orderRef = `ServiceRequest/${order.id}`;
        const chargeItem = chargeItemsByOrder.get(orderRef);

        if (!chargeItem) return 'no-charge';
        if (chargeItem.status === 'billable') return 'unpaid';
        if (chargeItem.status === 'not-billable') return 'no-charge';

        if (chargeItem.status === 'billed' && chargeItem.id) {
          const chargeRef = `ChargeItem/${chargeItem.id}`;
          const invoice = invoicesByChargeItem.get(chargeRef);
          if (invoice?.status === 'balanced') return 'paid';
          return 'invoiced';
        }

        return 'unpaid';
      };

      const ordersWithDetails: ImagingOrderWithDetails[] = await Promise.all(
        serviceRequests.map(async (order) => {
          const patientId = order.subject?.reference?.split('/')[1];
          const requesterId = order.requester?.reference?.split('/')[1];

          const [patient, requester, studies, reports] = await Promise.all([
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            requesterId ? medplum.readResource('Practitioner', requesterId).catch(() => undefined) : undefined,
            medplum.searchResources('ImagingStudy', {
              basedon: getReferenceString(order),
              _count: '1',
            }),
            medplum.searchResources('DiagnosticReport', {
              'based-on': getReferenceString(order),
              category: 'RAD',
              _count: '1',
            }),
          ]);

          return {
            order,
            patient,
            requester,
            study: studies[0],
            report: reports[0],
            paymentStatus: getPaymentStatus(order),
          };
        })
      );

      setOrders(ordersWithDetails);

      // Calculate stats
      const todayOrders = ordersWithDetails.filter((o) => o.order.authoredOn?.startsWith(todayStr));
      const completed = ordersWithDetails.filter((o) => o.study);
      const pendingReports = ordersWithDetails.filter((o) => o.study && !o.report);
      const completedToday = ordersWithDetails.filter(
        (o) => o.report?.status === 'final' && o.report?.issued?.startsWith(todayStr)
      );

      setStats({
        ordersReceived: todayOrders.length,
        studiesCompleted: completed.filter((o) => o.study?.started?.startsWith(todayStr)).length,
        pendingReports: pendingReports.length,
        completedToday: completedToday.length,
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    let filtered = orders;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((o) => {
        const patientName = o.patient?.name?.[0]
          ? formatHumanName(o.patient.name[0]).toLowerCase()
          : '';
        const studyDesc = o.order.code?.text?.toLowerCase() || '';
        return patientName.includes(term) || studyDesc.includes(term);
      });
    }

    if (modalityFilter !== 'all') {
      filtered = filtered.filter((o) => {
        const modality = getModality(o.order);
        return modality === modalityFilter;
      });
    }

    return filtered;
  }, [orders, searchTerm, modalityFilter]);

  const categorizedOrders = useMemo(() => {
    const pending = filteredOrders.filter(
      (o) => o.order.status === 'active' && !o.study
    );
    const inProgress = filteredOrders.filter(
      (o) => o.study && !o.report
    );
    const pendingValidation = filteredOrders.filter(
      (o) => o.report?.status === 'preliminary'
    );
    const completed = filteredOrders.filter(
      (o) => o.report?.status === 'final'
    );

    return { pending, inProgress, pendingValidation, completed };
  }, [filteredOrders]);

  const handleStartStudy = useCallback(
    async (order: ImagingOrderWithDetails) => {
      setProcessingId(order.order.id!);
      try {
        const now = new Date().toISOString();

        // Create ImagingStudy
        const study: ImagingStudy = {
          resourceType: 'ImagingStudy',
          status: 'available',
          subject: order.patient ? createReference(order.patient) : { reference: order.order.subject?.reference },
          started: now,
          basedOn: [createReference(order.order)],
          modality: [
            {
              system: 'http://dicom.nema.org/resources/ontology/DCM',
              code: getModality(order.order),
            },
          ],
          description: order.order.code?.text,
        };

        await medplum.createResource(study);

        // Update ServiceRequest
        await medplum.updateResource({
          ...order.order,
          status: 'active',
        });

        notifications.show({
          title: 'Study Started',
          message: 'Imaging study has been initiated',
          color: 'green',
          icon: <IconCheck size={16} />,
        });

        loadOrders();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, loadOrders]
  );

  const handleCompleteStudy = useCallback(
    async (order: ImagingOrderWithDetails) => {
      if (!order.study) return;

      setProcessingId(order.order.id!);
      try {
        // Update ImagingStudy status
        await medplum.updateResource({
          ...order.study,
          status: 'available',
        });

        notifications.show({
          title: 'Study Completed',
          message: 'Ready for reporting',
          color: 'green',
        });

        loadOrders();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, loadOrders]
  );

  const handleOpenReport = useCallback((order: ImagingOrderWithDetails) => {
    setSelectedOrder(order);
    openReportModal();
  }, [openReportModal]);

  const handlePatientSearch = useCallback(async () => {
    if (!patientSearchTerm || patientSearchTerm.length < 2) {
      setPatientSearchResults([]);
      return;
    }

    setSearchingPatients(true);
    try {
      const results = await medplum.searchResources('Patient', {
        _filter: `name co "${patientSearchTerm}" or identifier eq "${patientSearchTerm}"`,
        _count: '10',
        _sort: '-_lastUpdated',
      });
      setPatientSearchResults(results);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSearchingPatients(false);
    }
  }, [medplum, patientSearchTerm]);

  useEffect(() => {
    const timer = setTimeout(() => {
      handlePatientSearch();
    }, 300);
    return () => clearTimeout(timer);
  }, [patientSearchTerm, handlePatientSearch]);

  const handleSelectPatient = useCallback((patient: Patient) => {
    setSelectedPatient(patient);
    setNewOrderStep(1);
  }, []);

  const handleCloseNewOrderModal = useCallback(() => {
    closeNewOrderModal();
    setNewOrderStep(0);
    setSelectedPatient(null);
    setPatientSearchTerm('');
    setPatientSearchResults([]);
  }, [closeNewOrderModal]);

  const handleNewOrderSuccess = useCallback(() => {
    handleCloseNewOrderModal();
    loadOrders();
  }, [handleCloseNewOrderModal, loadOrders]);

  const handleCancelOrder = useCallback(
    async (order: ImagingOrderWithDetails) => {
      setProcessingId(order.order.id!);
      try {
        await medplum.updateResource({
          ...order.order,
          status: 'revoked',
        });

        notifications.show({
          title: 'Order Cancelled',
          message: 'Imaging order has been cancelled',
          color: 'yellow',
        });

        loadOrders();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, loadOrders]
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

  return (
    <>
      <Stack gap="lg">
        {/* Header */}
        <Group justify="space-between">
          <Group gap="xs">
            <ThemeIcon size="lg" variant="light" color="violet">
              <IconRadar2 size={24} />
            </ThemeIcon>
            <Title order={2}>Radiology Worklist</Title>
          </Group>
          <Group>
            <Button leftSection={<IconPlus size={16} />} onClick={openNewOrderModal}>
              New Order
            </Button>
            <Text c="dimmed">{formatDate(new Date().toISOString())}</Text>
          </Group>
        </Group>

        {/* Stats Cards */}
        <Grid>
          <Grid.Col span={{ base: 6, md: 3 }}>
            <StatsCard
              title="Orders Today"
              value={stats.ordersReceived}
              color="blue"
              icon={<IconCamera size={24} />}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, md: 3 }}>
            <StatsCard
              title="Studies Done"
              value={stats.studiesCompleted}
              color="cyan"
              icon={<IconRadar2 size={24} />}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, md: 3 }}>
            <StatsCard
              title="Pending Reports"
              value={stats.pendingReports}
              color="orange"
              icon={<IconFileDescription size={24} />}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, md: 3 }}>
            <StatsCard
              title="Completed"
              value={stats.completedToday}
              color="green"
              icon={<IconCheck size={24} />}
            />
          </Grid.Col>
        </Grid>

        {/* Filters */}
        <Group>
          <TextInput
            placeholder="Search by patient or study..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value)}
            data={MODALITY_OPTIONS}
            style={{ width: 160 }}
          />
        </Group>

        {/* Worklist Tabs */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Tabs value={activeTab} onChange={setActiveTab}>
            <Tabs.List>
              <Tabs.Tab value="pending" leftSection={<IconClock size={16} />}>
                Pending
                {categorizedOrders.pending.length > 0 && (
                  <Badge size="xs" ml="xs" color="blue">
                    {categorizedOrders.pending.length}
                  </Badge>
                )}
              </Tabs.Tab>
              <Tabs.Tab value="inProgress" leftSection={<IconCamera size={16} />}>
                In Progress
                {categorizedOrders.inProgress.length > 0 && (
                  <Badge size="xs" ml="xs" color="yellow">
                    {categorizedOrders.inProgress.length}
                  </Badge>
                )}
              </Tabs.Tab>
              <Tabs.Tab value="reporting" leftSection={<IconFileDescription size={16} />}>
                Reporting
                {categorizedOrders.pendingValidation.length > 0 && (
                  <Badge size="xs" ml="xs" color="orange">
                    {categorizedOrders.pendingValidation.length}
                  </Badge>
                )}
              </Tabs.Tab>
              <Tabs.Tab value="completed" leftSection={<IconCheck size={16} />}>
                Completed
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="pending" pt="md">
              <OrdersTable
                orders={categorizedOrders.pending}
                loading={loading}
                processingId={processingId}
                getWaitTime={getWaitTime}
                onStart={handleStartStudy}
                onCancel={handleCancelOrder}
              />
            </Tabs.Panel>

            <Tabs.Panel value="inProgress" pt="md">
              <OrdersTable
                orders={categorizedOrders.inProgress}
                loading={loading}
                processingId={processingId}
                getWaitTime={getWaitTime}
                onComplete={handleCompleteStudy}
                onReport={handleOpenReport}
              />
            </Tabs.Panel>

            <Tabs.Panel value="reporting" pt="md">
              <OrdersTable
                orders={categorizedOrders.pendingValidation}
                loading={loading}
                processingId={processingId}
                getWaitTime={getWaitTime}
                onReport={handleOpenReport}
                showReportStatus
              />
            </Tabs.Panel>

            <Tabs.Panel value="completed" pt="md">
              <OrdersTable
                orders={categorizedOrders.completed.slice(0, 20)}
                loading={loading}
                processingId={processingId}
                getWaitTime={getWaitTime}
                showReportStatus
              />
            </Tabs.Panel>
          </Tabs>
        </Card>
      </Stack>

      {/* Report Modal */}
      <Modal
        opened={reportModalOpened}
        onClose={closeReportModal}
        title={selectedOrder?.report ? 'Edit Radiology Report' : 'Create Radiology Report'}
        size="xl"
      >
        {selectedOrder && (
          <RadiologyReport
            order={selectedOrder}
            onSuccess={() => {
              closeReportModal();
              loadOrders();
            }}
            onCancel={closeReportModal}
          />
        )}
      </Modal>

      {/* New Order Modal */}
      <Modal
        opened={newOrderModalOpened}
        onClose={handleCloseNewOrderModal}
        title="New Imaging Order"
        size="xl"
      >
        <Stepper active={newOrderStep} size="sm" mb="lg">
          <Stepper.Step label="Select Patient" />
          <Stepper.Step label="Order Details" />
        </Stepper>

        {newOrderStep === 0 && (
          <Stack gap="md">
            <TextInput
              placeholder="Search by patient name or MRN..."
              leftSection={<IconSearch size={16} />}
              value={patientSearchTerm}
              onChange={(e) => setPatientSearchTerm(e.target.value)}
              autoFocus
            />

            {searchingPatients && (
              <Stack gap="xs">
                <Skeleton height={50} />
                <Skeleton height={50} />
              </Stack>
            )}

            {!searchingPatients && patientSearchResults.length > 0 && (
              <Stack gap="xs">
                {patientSearchResults.map((patient) => (
                  <Card
                    key={patient.id}
                    withBorder
                    padding="sm"
                    style={{ cursor: 'pointer' }}
                    onClick={() => handleSelectPatient(patient)}
                  >
                    <Group justify="space-between">
                      <div>
                        <Text fw={500}>
                          {patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown'}
                        </Text>
                        <Text size="xs" c="dimmed">
                          MRN: {patient.identifier?.find((i) => i.system?.includes('mrn'))?.value || patient.id?.slice(0, 8)}
                        </Text>
                      </div>
                      <Text size="sm" c="dimmed">
                        {patient.birthDate}
                      </Text>
                    </Group>
                  </Card>
                ))}
              </Stack>
            )}

            {!searchingPatients && patientSearchTerm.length >= 2 && patientSearchResults.length === 0 && (
              <Text c="dimmed" ta="center" py="xl">
                No patients found
              </Text>
            )}

            {patientSearchTerm.length < 2 && (
              <Text c="dimmed" ta="center" py="xl">
                Enter at least 2 characters to search
              </Text>
            )}
          </Stack>
        )}

        {newOrderStep === 1 && selectedPatient && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="gray.0">
              <Group justify="space-between">
                <div>
                  <Text fw={500}>
                    {selectedPatient.name?.[0] ? formatHumanName(selectedPatient.name[0]) : 'Unknown'}
                  </Text>
                  <Text size="xs" c="dimmed">
                    MRN: {selectedPatient.identifier?.find((i) => i.system?.includes('mrn'))?.value || selectedPatient.id?.slice(0, 8)}
                  </Text>
                </div>
                <Button variant="subtle" size="xs" onClick={() => setNewOrderStep(0)}>
                  Change Patient
                </Button>
              </Group>
            </Card>

            <ImagingOrderForm
              patient={selectedPatient}
              onSuccess={handleNewOrderSuccess}
              onCancel={handleCloseNewOrderModal}
              compact
            />
          </Stack>
        )}
      </Modal>
    </>
  );
}

// Helper components
interface StatsCardProps {
  title: string;
  value: number;
  color: string;
  icon: React.ReactNode;
}

function StatsCard({ title, value, color, icon }: StatsCardProps): JSX.Element {
  return (
    <Paper shadow="sm" radius="md" p="md" withBorder>
      <Group justify="space-between">
        <div>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            {title}
          </Text>
          <Text fw={700} size="xl">
            {value}
          </Text>
        </div>
        <ThemeIcon size={48} radius="md" variant="light" color={color}>
          {icon}
        </ThemeIcon>
      </Group>
    </Paper>
  );
}

interface OrdersTableProps {
  orders: ImagingOrderWithDetails[];
  loading: boolean;
  processingId: string | null;
  getWaitTime: (order: ServiceRequest) => string;
  onStart?: (order: ImagingOrderWithDetails) => void;
  onComplete?: (order: ImagingOrderWithDetails) => void;
  onReport?: (order: ImagingOrderWithDetails) => void;
  onCancel?: (order: ImagingOrderWithDetails) => void;
  showReportStatus?: boolean;
}

function OrdersTable(props: OrdersTableProps): JSX.Element {
  const {
    orders,
    loading,
    processingId,
    getWaitTime,
    onStart,
    onComplete,
    onReport,
    onCancel,
    showReportStatus,
  } = props;

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} height={60} />
        ))}
      </Stack>
    );
  }

  const columns: DataTableColumn<ImagingOrderWithDetails>[] = [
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
      key: 'study',
      label: 'Study',
      render: (item) => (
        <>
          <Text size="sm">{item.order.code?.text || 'Imaging Study'}</Text>
          <Text size="xs" c="dimmed">
            {item.order.bodySite?.[0]?.text || item.order.bodySite?.[0]?.coding?.[0]?.display}
          </Text>
        </>
      ),
    },
    {
      key: 'modality',
      label: 'Modality',
      render: (item) => <Badge variant="light">{getModality(item.order)}</Badge>,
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
      key: 'payment',
      label: 'Payment',
      render: (item) => {
        const config = PAYMENT_STATUS_CONFIG[item.paymentStatus];
        return (
          <Badge size="sm" color={config.color} variant="light">
            {config.label}
          </Badge>
        );
      },
    },
  ];

  if (showReportStatus) {
    columns.push({
      key: 'reportStatus',
      label: 'Report',
      render: (item) => (
        <Badge
          size="sm"
          color={item.report?.status === 'final' ? 'green' : 'orange'}
          variant="light"
        >
          {item.report?.status === 'final' ? 'Final' : 'Pending'}
        </Badge>
      ),
    });
  }

  return (
    <DataTable
      data={orders}
      columns={columns}
      keyExtractor={(item) => item.order.id || ''}
      emptyMessage="No orders in this category"
      renderRowActions={(item) => {
        const canStart = item.paymentStatus === 'paid' || item.paymentStatus === 'no-charge';
        return (
        <Group gap="xs">
          {onStart && (
            <Button
              size="xs"
              variant="filled"
              color="green"
              leftSection={<IconPlayerPlay size={14} />}
              onClick={() => onStart(item)}
              loading={processingId === item.order.id}
              disabled={!canStart}
              title={!canStart ? 'Payment required before starting' : undefined}
            >
              Start
            </Button>
          )}
          {onComplete && (
            <Button
              size="xs"
              variant="filled"
              color="blue"
              leftSection={<IconCheck size={14} />}
              onClick={() => onComplete(item)}
              loading={processingId === item.order.id}
            >
              Complete
            </Button>
          )}
          {onReport && (
            <Button
              size="xs"
              variant="light"
              leftSection={<IconFileDescription size={14} />}
              onClick={() => onReport(item)}
            >
              Report
            </Button>
          )}
          {onCancel && (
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
                  onClick={() => onCancel(item)}
                >
                  Cancel Order
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
        );
      }}
      actionsColumnWidth={140}
    />
  );
}

function getModality(order: ServiceRequest): string {
  // Try to get modality from order code or category
  const code = order.code?.coding?.[0]?.code?.toUpperCase() || '';
  if (code.includes('XR') || code.includes('XRAY') || code.includes('RADIOGRAPH')) return 'XR';
  if (code.includes('US') || code.includes('ULTRASOUND') || code.includes('SONO')) return 'US';
  if (code.includes('CT') || code.includes('CAT')) return 'CT';
  if (code.includes('MR') || code.includes('MRI')) return 'MR';
  if (code.includes('NM') || code.includes('NUCLEAR')) return 'NM';

  // Default based on description
  const desc = (order.code?.text || '').toLowerCase();
  if (desc.includes('x-ray') || desc.includes('xray') || desc.includes('radiograph')) return 'XR';
  if (desc.includes('ultrasound') || desc.includes('sonograph')) return 'US';
  if (desc.includes('ct ') || desc.includes('computed tomography')) return 'CT';
  if (desc.includes('mri') || desc.includes('magnetic resonance')) return 'MR';

  return 'XR'; // Default
}
