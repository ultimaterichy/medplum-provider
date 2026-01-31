// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  NumberInput,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName, getReferenceString } from '@medplum/core';
import type {
  ActivityDefinition,
  ChargeItem,
  Encounter,
  Invoice,
  Medication,
  Patient,
  Practitioner,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface ChargeItemWithDetails {
  chargeItem: ChargeItem;
  patient?: Patient;
  encounter?: Encounter;
}

type StatusFilter = 'all' | 'billable' | 'billed' | 'not-billable';

export interface ChargeCaptureProps {
  readonly onUpdate?: () => void;
}

export function ChargeCapture(props: ChargeCaptureProps): JSX.Element {
  const { onUpdate } = props;
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [charges, setCharges] = useState<ChargeItemWithDetails[]>([]);
  const [services, setServices] = useState<ActivityDefinition[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('billable');
  const [selectedCharges, setSelectedCharges] = useState<Set<string>>(new Set());
  const [addModalOpened, { open: openAddModal, close: closeAddModal }] = useDisclosure(false);
  const [invoiceModalOpened, { open: openInvoiceModal, close: closeInvoiceModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | null>(null);
  const [selectedService, setSelectedService] = useState('');
  const [quantity, setQuantity] = useState<number>(1);
  const [price, setPrice] = useState<number>(0);
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [encounterResults, setEncounterResults] = useState<Encounter[]>([]);

  const loadCharges = useCallback(async () => {
    setLoading(true);
    try {
      const allChargeItems = await medplum.searchResources('ChargeItem', {
        _sort: '-_lastUpdated',
        _count: '500',
      });

      const chargesWithDetails: ChargeItemWithDetails[] = await Promise.all(
        allChargeItems.map(async (item) => {
          const patientId = item.subject?.reference?.split('/')[1];
          const encounterId = item.context?.reference?.split('/')[1];

          const [patient, encounter] = await Promise.all([
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            encounterId ? medplum.readResource('Encounter', encounterId).catch(() => undefined) : undefined,
          ]);

          return { chargeItem: item, patient, encounter };
        })
      );

      setCharges(chargesWithDetails);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  const loadServices = useCallback(async () => {
    try {
      const definitions = await medplum.searchResources('ActivityDefinition', {
        status: 'active',
        _count: '200',
      });
      setServices(definitions);
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum]);

  useEffect(() => {
    loadCharges();
    loadServices();
  }, [loadCharges, loadServices]);

  const filteredCharges = useMemo(() => {
    let result = charges;

    if (statusFilter !== 'all') {
      result = result.filter((c) => c.chargeItem.status === statusFilter);
    }

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter((c) => {
        const patientName = c.patient?.name?.[0] ? formatHumanName(c.patient.name[0]).toLowerCase() : '';
        const serviceName = (c.chargeItem.code?.text || c.chargeItem.code?.coding?.[0]?.display || '').toLowerCase();
        return patientName.includes(term) || serviceName.includes(term);
      });
    }

    return result;
  }, [charges, statusFilter, searchTerm]);

  const selectedTotal = useMemo(() => {
    return filteredCharges
      .filter((c) => selectedCharges.has(c.chargeItem.id!))
      .reduce((sum, c) => sum + (c.chargeItem.priceOverride?.value || 0), 0);
  }, [filteredCharges, selectedCharges]);

  const syncMissingCharges = useCallback(async () => {
    setSyncing(true);
    try {
      const [
        activeMedRequests,
        activeServiceRequests,
        cancelledMedRequests,
        revokedServiceRequests,
        allChargeItems,
        medications,
        activityDefinitions,
      ] = await Promise.all([
        medplum.searchResources('MedicationRequest', { status: 'active', _count: '500' }),
        medplum.searchResources('ServiceRequest', { status: 'active', _count: '500' }),
        medplum.searchResources('MedicationRequest', { status: 'cancelled', _count: '500' }),
        medplum.searchResources('ServiceRequest', { status: 'revoked', _count: '500' }),
        medplum.searchResources('ChargeItem', { _count: '500' }),
        medplum.searchResources('Medication', { _count: '500' }),
        medplum.searchResources('ActivityDefinition', { _count: '500' }),
      ]);

      const existingOrderRefs = new Set(
        allChargeItems
          .flatMap((ci) => ci.supportingInformation?.map((s) => s.reference) || [])
          .filter(Boolean)
      );

      const medMap = new Map(medications.map((m) => [m.id, m]));
      const actDefMap = new Map(activityDefinitions.map((a) => [a.id, a]));

      const profile = medplum.getProfile();
      let created = 0;
      let cancelled = 0;

      const cancelledOrderRefs = new Set([
        ...cancelledMedRequests.map((rx) => getReferenceString(rx)),
        ...revokedServiceRequests.map((sr) => getReferenceString(sr)),
      ]);

      for (const charge of allChargeItems) {
        if (charge.status !== 'billable') continue;

        const linkedRef = charge.supportingInformation?.[0]?.reference;
        if (linkedRef && cancelledOrderRefs.has(linkedRef)) {
          await medplum.updateResource({ ...charge, status: 'not-billable' });
          cancelled++;
        }
      }

      for (const rx of activeMedRequests) {
        const rxRef = getReferenceString(rx);
        if (existingOrderRefs.has(rxRef)) continue;

        const medRef = rx.medicationReference?.reference;
        const medId = medRef?.split('/')[1];
        const medication = medId ? medMap.get(medId) : undefined;
        const priceExt = medication?.extension?.find(
          (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/unit-price'
        );
        const unitPrice = priceExt?.valueMoney?.value || 0;
        if (unitPrice === 0) continue;

        const qty = rx.dispenseRequest?.quantity?.value || 1;
        const patientId = rx.subject?.reference?.split('/')[1];
        const patient = patientId ? await medplum.readResource('Patient', patientId).catch(() => undefined) : undefined;
        if (!patient) continue;

        const encounterId = rx.encounter?.reference?.split('/')[1];
        const encounter = encounterId
          ? await medplum.readResource('Encounter', encounterId).catch(() => undefined)
          : undefined;

        const chargeItem: ChargeItem = {
          resourceType: 'ChargeItem',
          status: 'billable',
          code: rx.medicationCodeableConcept || { text: rx.medicationReference?.display || 'Medication' },
          subject: createReference(patient),
          context: encounter ? createReference(encounter) : undefined,
          occurrenceDateTime: rx.authoredOn || new Date().toISOString(),
          quantity: { value: qty },
          priceOverride: { value: unitPrice * qty, currency: 'NGN' },
          enterer: profile ? createReference(profile as Practitioner) : undefined,
          supportingInformation: [{ reference: rxRef }],
        };

        await medplum.createResource(chargeItem);
        created++;
      }

      for (const sr of activeServiceRequests) {
        const srRef = getReferenceString(sr);
        if (existingOrderRefs.has(srRef)) continue;

        const actDefRef = sr.instantiatesCanonical?.[0];
        const actDefId = actDefRef?.split('/')[1];
        const actDef = actDefId ? actDefMap.get(actDefId) : undefined;
        const priceExt = actDef?.extension?.find(
          (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/service-price'
        );
        const unitPrice = priceExt?.valueMoney?.value || 0;
        if (unitPrice === 0) continue;

        const patientId = sr.subject?.reference?.split('/')[1];
        const patient = patientId ? await medplum.readResource('Patient', patientId).catch(() => undefined) : undefined;
        if (!patient) continue;

        const encounterId = sr.encounter?.reference?.split('/')[1];
        const encounter = encounterId
          ? await medplum.readResource('Encounter', encounterId).catch(() => undefined)
          : undefined;

        const chargeItem: ChargeItem = {
          resourceType: 'ChargeItem',
          status: 'billable',
          code: sr.code || { text: 'Service' },
          subject: createReference(patient),
          context: encounter ? createReference(encounter) : undefined,
          occurrenceDateTime: sr.authoredOn || new Date().toISOString(),
          quantity: { value: 1 },
          priceOverride: { value: unitPrice, currency: 'NGN' },
          enterer: profile ? createReference(profile as Practitioner) : undefined,
          supportingInformation: [{ reference: srRef }],
        };

        await medplum.createResource(chargeItem);
        created++;
      }

      if (created > 0 || cancelled > 0) {
        const messages: string[] = [];
        if (created > 0) messages.push(`Created ${created} charge(s)`);
        if (cancelled > 0) messages.push(`Cancelled ${cancelled} orphaned charge(s)`);

        notifications.show({
          title: 'Sync Complete',
          message: messages.join(', '),
          color: 'green',
          icon: <IconCheck size={16} />,
        });
        loadCharges();
        onUpdate?.();
      } else {
        notifications.show({
          title: 'All Synced',
          message: 'No changes needed - charges are up to date',
          color: 'blue',
        });
      }
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSyncing(false);
    }
  }, [medplum, loadCharges, onUpdate]);

  const handlePatientSearch = useCallback(
    async (term: string) => {
      setPatientSearch(term);
      if (term.length < 2) {
        setPatientResults([]);
        return;
      }

      try {
        const patients = await medplum.searchResources('Patient', {
          name: term,
          _count: '5',
        });
        setPatientResults(patients);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  const handleSelectPatient = useCallback(
    async (patient: Patient) => {
      setSelectedPatient(patient);
      setPatientResults([]);
      setPatientSearch(patient.name?.[0] ? formatHumanName(patient.name[0]) : '');

      try {
        const encounters = await medplum.searchResources('Encounter', {
          patient: `Patient/${patient.id}`,
          status: 'in-progress,arrived',
          _sort: '-date',
          _count: '10',
        });
        setEncounterResults(encounters);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  const handleServiceSelect = useCallback(
    (serviceId: string) => {
      setSelectedService(serviceId);
      const service = services.find((s) => s.id === serviceId);
      if (service) {
        const priceExt = service.extension?.find(
          (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/service-price'
        );
        setPrice(priceExt?.valueMoney?.value || 0);
      }
    },
    [services]
  );

  const handleAddCharge = useCallback(async () => {
    if (!selectedPatient || !selectedService) {
      notifications.show({
        title: 'Missing Information',
        message: 'Please select a patient and service',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const service = services.find((s) => s.id === selectedService);
      const now = new Date().toISOString();

      const chargeItem: ChargeItem = {
        resourceType: 'ChargeItem',
        status: 'billable',
        code: service?.code || { text: 'Service' },
        subject: createReference(selectedPatient),
        context: selectedEncounter ? createReference(selectedEncounter) : undefined,
        occurrenceDateTime: now,
        quantity: { value: quantity },
        priceOverride: {
          value: price * quantity,
          currency: 'NGN',
        },
        factorOverride: quantity,
      };

      await medplum.createResource(chargeItem);

      notifications.show({
        title: 'Charge Added',
        message: 'Service charge has been captured',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeAddModal();
      loadCharges();
      onUpdate?.();

      setSelectedPatient(null);
      setSelectedEncounter(null);
      setSelectedService('');
      setQuantity(1);
      setPrice(0);
      setPatientSearch('');
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [
    selectedPatient,
    selectedEncounter,
    selectedService,
    quantity,
    price,
    services,
    medplum,
    closeAddModal,
    loadCharges,
    onUpdate,
  ]);

  const handleDeleteCharge = useCallback(
    async (chargeId: string) => {
      try {
        await medplum.deleteResource('ChargeItem', chargeId);
        notifications.show({
          title: 'Charge Deleted',
          message: 'Charge has been removed',
          color: 'yellow',
        });
        loadCharges();
        onUpdate?.();
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, loadCharges, onUpdate]
  );

  const handleSelectAll = useCallback(() => {
    const billableCharges = filteredCharges.filter((c) => c.chargeItem.status === 'billable');
    if (selectedCharges.size === billableCharges.length && billableCharges.length > 0) {
      setSelectedCharges(new Set());
    } else {
      setSelectedCharges(new Set(billableCharges.map((c) => c.chargeItem.id!)));
    }
  }, [filteredCharges, selectedCharges.size]);

  const handleToggleCharge = useCallback((chargeId: string) => {
    setSelectedCharges((prev) => {
      const next = new Set(prev);
      if (next.has(chargeId)) {
        next.delete(chargeId);
      } else {
        next.add(chargeId);
      }
      return next;
    });
  }, []);

  const generateInvoiceNumber = useCallback(() => {
    const date = new Date();
    const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const random = Math.floor(Math.random() * 10000)
      .toString()
      .padStart(4, '0');
    return `INV-${dateStr}-${random}`;
  }, []);

  const handleGenerateInvoice = useCallback(async () => {
    if (selectedCharges.size === 0) return;

    setProcessing(true);
    try {
      const profile = medplum.getProfile();
      const chargesToProcess = filteredCharges.filter(
        (c) => selectedCharges.has(c.chargeItem.id!) && c.chargeItem.status === 'billable'
      );

      const chargesByPatient = new Map<string, ChargeItemWithDetails[]>();
      for (const charge of chargesToProcess) {
        const patientId = charge.patient?.id || 'unknown';
        const existing = chargesByPatient.get(patientId) || [];
        existing.push(charge);
        chargesByPatient.set(patientId, existing);
      }

      let invoicesCreated = 0;

      for (const [patientId, patientCharges] of chargesByPatient) {
        if (patientId === 'unknown') continue;

        const patient = patientCharges[0].patient;
        if (!patient) continue;

        const invoiceNumber = generateInvoiceNumber();
        const totalAmount = patientCharges.reduce((sum, c) => sum + (c.chargeItem.priceOverride?.value || 0), 0);

        const invoice: Invoice = {
          resourceType: 'Invoice',
          status: 'issued',
          identifier: [
            {
              system: 'https://syntelyx-emr.com/invoice-number',
              value: invoiceNumber,
            },
          ],
          subject: createReference(patient),
          date: new Date().toISOString(),
          participant: profile ? [{ actor: createReference(profile as Practitioner) }] : undefined,
          lineItem: patientCharges.map((charge) => ({
            chargeItemReference: createReference(charge.chargeItem),
            priceComponent: [
              {
                type: 'base',
                amount: charge.chargeItem.priceOverride,
              },
            ],
          })),
          totalNet: {
            value: totalAmount,
            currency: 'NGN',
          },
          totalGross: {
            value: totalAmount,
            currency: 'NGN',
          },
        };

        await medplum.createResource(invoice);

        for (const charge of patientCharges) {
          await medplum.updateResource({
            ...charge.chargeItem,
            status: 'billed',
          });
        }

        invoicesCreated++;
      }

      notifications.show({
        title: 'Invoices Generated',
        message: `${invoicesCreated} invoice(s) created for ₦${selectedTotal.toLocaleString()}`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      setSelectedCharges(new Set());
      closeInvoiceModal();
      loadCharges();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [
    selectedCharges,
    filteredCharges,
    selectedTotal,
    medplum,
    generateInvoiceNumber,
    closeInvoiceModal,
    loadCharges,
    onUpdate,
  ]);

  const getStatusBadgeColor = (status: string): string => {
    switch (status) {
      case 'billable':
        return 'blue';
      case 'billed':
        return 'green';
      case 'not-billable':
        return 'red';
      case 'planned':
        return 'gray';
      default:
        return 'gray';
    }
  };

  const billableChargesCount = filteredCharges.filter((c) => c.chargeItem.status === 'billable').length;
  const allBillableSelected = billableChargesCount > 0 && selectedCharges.size === billableChargesCount;
  const someBillableSelected = selectedCharges.size > 0 && selectedCharges.size < billableChargesCount;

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
        <Group justify="space-between">
          <Title order={4}>Charges</Title>
          <Badge size="lg" variant="light">
            {filteredCharges.length} charge{filteredCharges.length !== 1 ? 's' : ''}
          </Badge>
        </Group>

        <Group>
          <TextInput
            placeholder="Search by patient or service..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <Select
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter((val as StatusFilter) || 'billable');
              setSelectedCharges(new Set());
            }}
            data={[
              { value: 'all', label: 'All Statuses' },
              { value: 'billable', label: 'Billable' },
              { value: 'billed', label: 'Billed' },
              { value: 'not-billable', label: 'Not Billable' },
            ]}
            w={150}
          />
          <Tooltip
            label="Creates charges for orders without them. Cancels charges linked to cancelled orders."
            multiline
            w={280}
          >
            <Button variant="light" leftSection={<IconRefresh size={16} />} onClick={syncMissingCharges} loading={syncing}>
              Sync
            </Button>
          </Tooltip>
          <Button leftSection={<IconPlus size={16} />} variant="light" onClick={openAddModal}>
            Add Charge
          </Button>
          {selectedCharges.size > 0 && (
            <Button leftSection={<IconReceipt size={16} />} onClick={openInvoiceModal}>
              Generate Invoice ({selectedCharges.size})
            </Button>
          )}
        </Group>

        {filteredCharges.length === 0 ? (
          <Card withBorder p="xl" ta="center">
            <IconReceipt size={48} color="gray" style={{ margin: '0 auto' }} />
            <Text c="dimmed" mt="md">
              No charges found
            </Text>
            <Text size="sm" c="dimmed">
              {statusFilter === 'billable'
                ? 'Place orders to create billable charges, or click Add Charge for manual entry'
                : 'Try changing the status filter'}
            </Text>
          </Card>
        ) : (
          <Card withBorder p={0}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  {statusFilter === 'billable' && (
                    <Table.Th w={40}>
                      <Checkbox
                        checked={allBillableSelected}
                        indeterminate={someBillableSelected}
                        onChange={handleSelectAll}
                      />
                    </Table.Th>
                  )}
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Service/Item</Table.Th>
                  <Table.Th>Qty</Table.Th>
                  <Table.Th>Amount</Table.Th>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th w={60}></Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filteredCharges.map((charge) => {
                  const isBillable = charge.chargeItem.status === 'billable';
                  const isSelected = selectedCharges.has(charge.chargeItem.id!);

                  return (
                    <Table.Tr
                      key={charge.chargeItem.id}
                      bg={isSelected ? 'blue.0' : undefined}
                      style={{ cursor: isBillable && statusFilter === 'billable' ? 'pointer' : undefined }}
                      onClick={() => isBillable && statusFilter === 'billable' && handleToggleCharge(charge.chargeItem.id!)}
                    >
                      {statusFilter === 'billable' && (
                        <Table.Td onClick={(e) => e.stopPropagation()}>
                          {isBillable && (
                            <Checkbox
                              checked={isSelected}
                              onChange={() => handleToggleCharge(charge.chargeItem.id!)}
                            />
                          )}
                        </Table.Td>
                      )}
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          {charge.patient?.name?.[0] ? formatHumanName(charge.patient.name[0]) : 'Unknown'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">
                          {charge.chargeItem.code?.text || charge.chargeItem.code?.coding?.[0]?.display || '-'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{charge.chargeItem.quantity?.value || 1}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          ₦{(charge.chargeItem.priceOverride?.value || 0).toLocaleString()}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c="dimmed">
                          {charge.chargeItem.occurrenceDateTime ? formatDate(charge.chargeItem.occurrenceDateTime) : '-'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Badge size="sm" color={getStatusBadgeColor(charge.chargeItem.status || '')} variant="light">
                          {charge.chargeItem.status}
                        </Badge>
                      </Table.Td>
                      <Table.Td onClick={(e) => e.stopPropagation()}>
                        {isBillable && (
                          <Tooltip label="Delete">
                            <ActionIcon
                              color="red"
                              variant="light"
                              onClick={() => handleDeleteCharge(charge.chargeItem.id!)}
                            >
                              <IconTrash size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Card>
        )}

        {selectedCharges.size > 0 && (
          <Card withBorder bg="blue.0" p="sm">
            <Group justify="space-between">
              <Text fw={500}>
                {selectedCharges.size} charge{selectedCharges.size !== 1 ? 's' : ''} selected
              </Text>
              <Text fw={700} size="lg">
                Total: ₦{selectedTotal.toLocaleString()}
              </Text>
            </Group>
          </Card>
        )}
      </Stack>

      <Modal opened={addModalOpened} onClose={closeAddModal} title="Add Service Charge" size="md">
        <Stack gap="md">
          <div style={{ position: 'relative' }}>
            <TextInput
              label="Patient"
              placeholder="Search patient..."
              value={patientSearch}
              onChange={(e) => handlePatientSearch(e.target.value)}
              required
            />
            {patientResults.length > 0 && (
              <Card
                withBorder
                padding="xs"
                style={{
                  position: 'absolute',
                  zIndex: 100,
                  width: '100%',
                  maxHeight: 200,
                  overflowY: 'auto',
                }}
              >
                {patientResults.map((patient) => (
                  <Button
                    key={patient.id}
                    variant="subtle"
                    fullWidth
                    justify="flex-start"
                    onClick={() => handleSelectPatient(patient)}
                  >
                    {patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown'}
                  </Button>
                ))}
              </Card>
            )}
          </div>

          {selectedPatient && encounterResults.length > 0 && (
            <NativeSelect
              label="Encounter (Optional)"
              value={selectedEncounter?.id || ''}
              onChange={(e) => {
                const encounter = encounterResults.find((enc) => enc.id === e.target.value);
                setSelectedEncounter(encounter || null);
              }}
              data={[
                { value: '', label: 'Select encounter...' },
                ...encounterResults.map((enc) => ({
                  value: enc.id!,
                  label: `${enc.class?.display || 'Visit'} - ${enc.period?.start ? formatDate(enc.period.start) : 'Today'}`,
                })),
              ]}
            />
          )}

          <NativeSelect
            label="Service"
            value={selectedService}
            onChange={(e) => handleServiceSelect(e.target.value)}
            data={[
              { value: '', label: 'Select service...' },
              ...services.map((service) => ({
                value: service.id!,
                label: service.title || service.name || 'Service',
              })),
            ]}
            required
          />

          <Group grow>
            <NumberInput
              label="Quantity"
              value={quantity}
              onChange={(val) => setQuantity(typeof val === 'number' ? val : 1)}
              min={1}
            />
            <NumberInput
              label="Unit Price (₦)"
              value={price}
              onChange={(val) => setPrice(typeof val === 'number' ? val : 0)}
              min={0}
              thousandSeparator=","
            />
          </Group>

          <Card withBorder padding="sm" bg="blue.0">
            <Group justify="space-between">
              <Text size="sm">Total Amount:</Text>
              <Text size="lg" fw={700}>
                ₦{(price * quantity).toLocaleString()}
              </Text>
            </Group>
          </Card>

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeAddModal}>
              Cancel
            </Button>
            <Button onClick={handleAddCharge} loading={processing}>
              Add Charge
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={invoiceModalOpened} onClose={closeInvoiceModal} title="Generate Invoice" centered>
        <Stack gap="md">
          <Text>
            Create invoice(s) for {selectedCharges.size} charge{selectedCharges.size !== 1 ? 's' : ''}.
          </Text>
          <Text size="sm" c="dimmed">
            Charges will be grouped by patient - one invoice per patient.
          </Text>
          <Card withBorder p="sm">
            <Group justify="space-between">
              <Text>Total Amount:</Text>
              <Text fw={700} size="xl" c="blue">
                ₦{selectedTotal.toLocaleString()}
              </Text>
            </Group>
          </Card>
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeInvoiceModal}>
              Cancel
            </Button>
            <Button onClick={handleGenerateInvoice} loading={processing}>
              Generate Invoice
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
