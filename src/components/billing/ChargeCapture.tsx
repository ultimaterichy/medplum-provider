// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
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
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName } from '@medplum/core';
import type { ActivityDefinition, ChargeItem, Encounter, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconPlus,
  IconReceipt,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

import { DataTable, DataTableColumn } from '../common/DataTable';

interface ChargeItemWithDetails {
  chargeItem: ChargeItem;
  patient?: Patient;
  encounter?: Encounter;
}

export function ChargeCapture(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [charges, setCharges] = useState<ChargeItemWithDetails[]>([]);
  const [services, setServices] = useState<ActivityDefinition[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [addModalOpened, { open: openAddModal, close: closeAddModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);

  // Add charge form state
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | null>(null);
  const [selectedService, setSelectedService] = useState('');
  const [quantity, setQuantity] = useState<number>(1);
  const [price, setPrice] = useState<number>(0);
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [encounterResults, setEncounterResults] = useState<Encounter[]>([]);

  // Load pending charges
  const loadCharges = useCallback(async () => {
    setLoading(true);
    try {
      // ChargeItem doesn't support status search param - filter client-side
      const allChargeItems = await medplum.searchResources('ChargeItem', {
        _sort: '-_lastUpdated',
        _count: '200',
      });
      // Filter for billable and planned statuses
      const chargeItems = allChargeItems.filter(
        (item) => item.status === 'billable' || item.status === 'planned'
      );

      const chargesWithDetails: ChargeItemWithDetails[] = await Promise.all(
        chargeItems.map(async (item) => {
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

  // Load services catalog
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

  // Filter charges
  const filteredCharges = useMemo(() => {
    if (!searchTerm) return charges;
    const term = searchTerm.toLowerCase();
    return charges.filter((c) => {
      const patientName = c.patient?.name?.[0]
        ? formatHumanName(c.patient.name[0]).toLowerCase()
        : '';
      const serviceName = (c.chargeItem.code?.text || '').toLowerCase();
      return patientName.includes(term) || serviceName.includes(term);
    });
  }, [charges, searchTerm]);

  // Search patients
  const handlePatientSearch = useCallback(async (term: string) => {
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
  }, [medplum]);

  // Select patient and load encounters
  const handleSelectPatient = useCallback(async (patient: Patient) => {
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
  }, [medplum]);

  // Handle service selection
  const handleServiceSelect = useCallback((serviceId: string) => {
    setSelectedService(serviceId);
    const service = services.find((s) => s.id === serviceId);
    if (service) {
      const priceExt = service.extension?.find(
        (e) => e.url === 'https://nigeria-emr.com/fhir/StructureDefinition/service-price'
      );
      setPrice(priceExt?.valueMoney?.value || 0);
    }
  }, [services]);

  // Add new charge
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

      // Reset form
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
  }, [selectedPatient, selectedEncounter, selectedService, quantity, price, services, medplum, closeAddModal, loadCharges]);

  // Delete charge
  const handleDeleteCharge = useCallback(async (chargeId: string) => {
    try {
      await medplum.deleteResource('ChargeItem', chargeId);
      notifications.show({
        title: 'Charge Deleted',
        message: 'Charge has been removed',
        color: 'yellow',
      });
      loadCharges();
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum, loadCharges]);

  const columns: DataTableColumn<ChargeItemWithDetails>[] = useMemo(
    () => [
      {
        key: 'patient',
        label: 'Patient',
        sortable: true,
        render: (item: ChargeItemWithDetails) => (
          <Text size="sm" fw={500}>
            {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown'}
          </Text>
        ),
      },
      {
        key: 'service',
        label: 'Service',
        sortable: true,
        render: (item: ChargeItemWithDetails) => (
          <Text size="sm">
            {item.chargeItem.code?.text || item.chargeItem.code?.coding?.[0]?.display || '-'}
          </Text>
        ),
      },
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (item: ChargeItemWithDetails) => (
          <Text size="sm">
            {item.chargeItem.occurrenceDateTime ? formatDate(item.chargeItem.occurrenceDateTime) : '-'}
          </Text>
        ),
      },
      {
        key: 'quantity',
        label: 'Qty',
        render: (item: ChargeItemWithDetails) => <Text size="sm">{item.chargeItem.quantity?.value || 1}</Text>,
      },
      {
        key: 'amount',
        label: 'Amount',
        sortable: true,
        render: (item: ChargeItemWithDetails) => (
          <Text size="sm" fw={500}>
            ₦{(item.chargeItem.priceOverride?.value || 0).toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (item: ChargeItemWithDetails) => (
          <Badge
            size="sm"
            color={item.chargeItem.status === 'billable' ? 'blue' : 'gray'}
            variant="light"
          >
            {item.chargeItem.status}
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
        <Title order={4}>Charge Capture</Title>

        {/* Search */}
        <TextInput
          placeholder="Search by patient or service..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        {/* Charges Table */}
        <DataTable
          data={filteredCharges}
          columns={columns}
          keyExtractor={(item) => item.chargeItem.id!}
          loading={loading}
          onNewClick={openAddModal}
          newButtonLabel="Add Charge"
          onRefresh={loadCharges}
          emptyMessage="No pending charges"
          renderRowActions={(item) => (
            <Tooltip label="Delete">
              <ActionIcon
                color="red"
                variant="light"
                onClick={() => handleDeleteCharge(item.chargeItem.id!)}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        />
      </Stack>

      {/* Add Charge Modal */}
      <Modal
        opened={addModalOpened}
        onClose={closeAddModal}
        title="Add Service Charge"
        size="md"
      >
        <Stack gap="md">
          {/* Patient Search */}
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

          {/* Encounter Selection */}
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

          {/* Service Selection */}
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
              <Text size="lg" fw={700}>₦{(price * quantity).toLocaleString()}</Text>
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
    </>
  );
}
