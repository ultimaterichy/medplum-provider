// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Modal,
  NativeSelect,
  NumberInput,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName } from '@medplum/core';
import type { Invoice, Patient, PaymentReconciliation } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCash,
  IconCheck,
  IconReceipt,
  IconSearch,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

import { DataTable, DataTableColumn } from '../common/DataTable';

export interface PaymentCollectionProps {
  readonly onUpdate?: () => void;
}

interface InvoiceWithPatient {
  invoice: Invoice;
  patient?: Patient;
}

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'pos', label: 'POS/Card' },
  { value: 'transfer', label: 'Bank Transfer' },
  { value: 'paystack', label: 'Paystack (Online)' },
  { value: 'insurance', label: 'Insurance Payment' },
];

export function PaymentCollection(props: PaymentCollectionProps): JSX.Element {
  const { onUpdate } = props;
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<InvoiceWithPatient[]>([]);
  const [payments, setPayments] = useState<PaymentReconciliation[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentModalOpened, { open: openPaymentModal, close: closePaymentModal }] = useDisclosure(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceWithPatient | null>(null);
  const [processing, setProcessing] = useState(false);

  // Payment form state
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [referenceNumber, setReferenceNumber] = useState('');

  // Load unpaid invoices and recent payments
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invoiceList, paymentList] = await Promise.all([
        medplum.searchResources('Invoice', {
          status: 'issued',
          _sort: '-date',
          _count: '50',
        }),
        medplum.searchResources('PaymentReconciliation', {
          _sort: '-created',
          _count: '20',
        }),
      ]);

      const invoicesWithPatient: InvoiceWithPatient[] = await Promise.all(
        invoiceList.map(async (invoice) => {
          const patientId = invoice.subject?.reference?.split('/')[1];
          const patient = patientId
            ? await medplum.readResource('Patient', patientId).catch(() => undefined)
            : undefined;
          return { invoice, patient };
        })
      );

      setInvoices(invoicesWithPatient);
      setPayments(paymentList);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Filter invoices
  const filteredInvoices = useMemo(() => {
    if (!searchTerm) return invoices;
    const term = searchTerm.toLowerCase();
    return invoices.filter((inv) => {
      const patientName = inv.patient?.name?.[0]
        ? formatHumanName(inv.patient.name[0]).toLowerCase()
        : '';
      const invoiceNum = (inv.invoice.identifier?.[0]?.value || '').toLowerCase();
      return patientName.includes(term) || invoiceNum.includes(term);
    });
  }, [invoices, searchTerm]);

  // Open payment modal
  const handleOpenPayment = useCallback((invoice: InvoiceWithPatient) => {
    setSelectedInvoice(invoice);
    setPaymentAmount(invoice.invoice.totalNet?.value || 0);
    setPaymentMethod('cash');
    setReferenceNumber('');
    openPaymentModal();
  }, [openPaymentModal]);

  // Generate receipt number
  const generateReceiptNumber = useCallback(() => {
    const date = new Date();
    const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `RCP-${dateStr}-${random}`;
  }, []);

  // Process payment
  const handleProcessPayment = useCallback(async () => {
    if (!selectedInvoice || paymentAmount <= 0) {
      notifications.show({
        title: 'Invalid Payment',
        message: 'Please enter a valid payment amount',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const now = new Date().toISOString();
      const receiptNumber = generateReceiptNumber();

      // Create PaymentReconciliation
      const payment: PaymentReconciliation = {
        resourceType: 'PaymentReconciliation',
        status: 'active',
        created: now,
        paymentDate: now.split('T')[0],
        paymentAmount: {
          value: paymentAmount,
          currency: 'NGN',
        },
        paymentIdentifier: {
          system: 'https://syntelyx-emr.com/receipt-number',
          value: receiptNumber,
        },
        detail: [
          {
            type: {
              coding: [
                {
                  system: 'https://syntelyx-emr.com/payment-method',
                  code: paymentMethod,
                  display: PAYMENT_METHODS.find((m) => m.value === paymentMethod)?.label,
                },
              ],
            },
            request: createReference(selectedInvoice.invoice),
            amount: {
              value: paymentAmount,
              currency: 'NGN',
            },
          },
        ],
        extension: referenceNumber
          ? [
              {
                url: 'https://syntelyx-emr.com/fhir/StructureDefinition/payment-reference',
                valueString: referenceNumber,
              },
            ]
          : undefined,
      };

      await medplum.createResource(payment);

      // Update invoice status if fully paid
      const invoiceTotal = selectedInvoice.invoice.totalNet?.value || 0;
      if (paymentAmount >= invoiceTotal) {
        await medplum.updateResource({
          ...selectedInvoice.invoice,
          status: 'balanced',
        });
      }

      notifications.show({
        title: 'Payment Recorded',
        message: `Receipt #: ${receiptNumber}`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closePaymentModal();
      loadData();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedInvoice, paymentAmount, paymentMethod, referenceNumber, generateReceiptNumber, medplum, closePaymentModal, loadData, onUpdate]);

  const invoiceColumns: DataTableColumn<InvoiceWithPatient>[] = useMemo(
    () => [
      {
        key: 'invoiceNumber',
        label: 'Invoice #',
        sortable: true,
        render: (item: InvoiceWithPatient) => (
          <Text size="sm" fw={500}>
            {item.invoice.identifier?.[0]?.value || item.invoice.id?.slice(0, 8)}
          </Text>
        ),
      },
      {
        key: 'patient',
        label: 'Patient',
        sortable: true,
        render: (item: InvoiceWithPatient) => (
          <Text size="sm">
            {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown'}
          </Text>
        ),
      },
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (item: InvoiceWithPatient) => <Text size="sm">{item.invoice.date ? formatDate(item.invoice.date) : '-'}</Text>,
      },
      {
        key: 'amount',
        label: 'Amount Due',
        sortable: true,
        render: (item: InvoiceWithPatient) => (
          <Text size="sm" fw={500}>
            ₦{(item.invoice.totalNet?.value || 0).toLocaleString()}
          </Text>
        ),
      },
    ],
    []
  );

  const paymentColumns: DataTableColumn<PaymentReconciliation>[] = useMemo(
    () => [
      {
        key: 'receiptNumber',
        label: 'Receipt #',
        sortable: true,
        render: (payment: PaymentReconciliation) => (
          <Text size="sm" fw={500}>
            {payment.paymentIdentifier?.value || payment.id?.slice(0, 8)}
          </Text>
        ),
      },
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (payment: PaymentReconciliation) => (
          <Text size="sm">
            {payment.paymentDate || payment.created
              ? formatDate(payment.paymentDate || payment.created!)
              : '-'}
          </Text>
        ),
      },
      {
        key: 'method',
        label: 'Method',
        render: (payment: PaymentReconciliation) => (
          <Text size="sm">{payment.detail?.[0]?.type?.coding?.[0]?.display || '-'}</Text>
        ),
      },
      {
        key: 'amount',
        label: 'Amount',
        sortable: true,
        render: (payment: PaymentReconciliation) => (
          <Text size="sm" fw={500} c="green">
            ₦{(payment.paymentAmount?.value || 0).toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: () => (
          <Badge size="sm" color="green" variant="light">
            Completed
          </Badge>
        ),
      },
    ],
    []
  );

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} height={50} />
        ))}
      </Stack>
    );
  }

  return (
    <>
      <Stack gap="md">
        <Title order={4}>Payment Collection</Title>

        {/* Search */}
        <TextInput
          placeholder="Search by patient or invoice #..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        {/* Unpaid Invoices */}
        <Card withBorder padding="md">
          <Title order={5} mb="md">
            Pending Invoices
          </Title>
          <DataTable
            data={filteredInvoices}
            columns={invoiceColumns}
            keyExtractor={(item) => item.invoice.id!}
            loading={loading}
            emptyMessage="No pending invoices"
            renderRowActions={(item) => (
              <Button
                size="xs"
                leftSection={<IconCash size={14} />}
                onClick={() => handleOpenPayment(item)}
              >
                Pay
              </Button>
            )}
            actionsColumnWidth={100}
            showFiltersToggle={false}
          />
        </Card>

        <Divider label="Recent Payments" labelPosition="left" />

        {/* Recent Payments */}
        <Card withBorder padding="md">
          <Title order={5} mb="md">
            Recent Payments
          </Title>
          <DataTable
            data={payments}
            columns={paymentColumns}
            keyExtractor={(item) => item.id!}
            loading={loading}
            emptyMessage="No recent payments"
            showFiltersToggle={false}
          />
        </Card>
      </Stack>

      {/* Payment Modal */}
      <Modal
        opened={paymentModalOpened}
        onClose={closePaymentModal}
        title="Record Payment"
        size="md"
      >
        {selectedInvoice && (
          <Stack gap="md">
            {/* Invoice Info */}
            <Card withBorder padding="sm" bg="gray.0">
              <Group justify="space-between">
                <div>
                  <Text size="sm" c="dimmed">Patient</Text>
                  <Text fw={500}>
                    {selectedInvoice.patient?.name?.[0]
                      ? formatHumanName(selectedInvoice.patient.name[0])
                      : 'Unknown'}
                  </Text>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <Text size="sm" c="dimmed">Invoice Total</Text>
                  <Text fw={700} size="lg">
                    ₦{(selectedInvoice.invoice.totalNet?.value || 0).toLocaleString()}
                  </Text>
                </div>
              </Group>
            </Card>

            <NumberInput
              label="Payment Amount (₦)"
              value={paymentAmount}
              onChange={(val) => setPaymentAmount(typeof val === 'number' ? val : 0)}
              min={0}
              thousandSeparator=","
              required
            />

            <NativeSelect
              label="Payment Method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              data={PAYMENT_METHODS}
              required
            />

            {(paymentMethod === 'pos' || paymentMethod === 'transfer' || paymentMethod === 'paystack') && (
              <TextInput
                label="Reference Number"
                placeholder="Transaction reference..."
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
              />
            )}

            {paymentAmount < (selectedInvoice.invoice.totalNet?.value || 0) && (
              <Card withBorder padding="sm" bg="yellow.0">
                <Text size="sm" c="yellow.8">
                  Partial payment: Balance of ₦
                  {((selectedInvoice.invoice.totalNet?.value || 0) - paymentAmount).toLocaleString()} 
                  will remain due.
                </Text>
              </Card>
            )}

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closePaymentModal}>
                Cancel
              </Button>
              <Button
                color="green"
                leftSection={<IconReceipt size={16} />}
                onClick={handleProcessPayment}
                loading={processing}
              >
                Record Payment
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
