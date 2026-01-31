// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Modal,
  NativeSelect,
  NumberInput,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import type { Location } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconBed,
  IconCheck,
  IconDoor,
  IconEdit,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { useDepartments } from '../../hooks/useDepartments';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const LOCATION_TYPES = [
  { value: 'bu', label: 'Building' },
  { value: 'wi', label: 'Wing' },
  { value: 'wa', label: 'Ward' },
  { value: 'ro', label: 'Room' },
  { value: 'bd', label: 'Bed' },
  { value: 'area', label: 'Area' },
];

const PHYSICAL_TYPES = [
  { value: 'si', label: 'Site' },
  { value: 'bu', label: 'Building' },
  { value: 'wi', label: 'Wing' },
  { value: 'wa', label: 'Ward' },
  { value: 'ro', label: 'Room' },
  { value: 'bd', label: 'Bed' },
  { value: 've', label: 'Vehicle' },
  { value: 'ho', label: 'House' },
  { value: 'ca', label: 'Cabinet' },
  { value: 'area', label: 'Area' },
];

const OPERATIONAL_STATUS = [
  { value: 'C', label: 'Closed' },
  { value: 'H', label: 'Housekeeping' },
  { value: 'I', label: 'Isolated' },
  { value: 'K', label: 'Contaminated' },
  { value: 'O', label: 'Occupied' },
  { value: 'U', label: 'Unoccupied' },
];

interface LocationFormData {
  name: string;
  alias: string;
  description: string;
  locationType: string;
  physicalType: string;
  operationalStatus: string;
  managingOrganization: string;
  capacity: number;
  active: boolean;
}

const INITIAL_FORM: LocationFormData = {
  name: '',
  alias: '',
  description: '',
  locationType: 'ro',
  physicalType: 'ro',
  operationalStatus: 'U',
  managingOrganization: '',
  capacity: 1,
  active: true,
};

export function LocationManagement(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [locations, setLocations] = useState<Location[]>([]);
  const { departments, loading: departmentsLoading } = useDepartments();
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingLoc, setEditingLoc] = useState<Location | null>(null);
  const [processing, setProcessing] = useState(false);
  const [formData, setFormData] = useState<LocationFormData>(INITIAL_FORM);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const locs = await medplum.searchResources('Location', {
        _count: '200',
        _sort: 'name',
      });
      setLocations(locs);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredLocations = useMemo(() => {
    let filtered = locations;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (l) =>
          l.name?.toLowerCase().includes(term) ||
          l.alias?.some((a) => a.toLowerCase().includes(term))
      );
    }

    if (typeFilter !== 'all') {
      filtered = filtered.filter((l) => l.physicalType?.coding?.[0]?.code === typeFilter);
    }

    return filtered;
  }, [locations, searchTerm, typeFilter]);

  const getPhysicalTypeLabel = (loc: Location): string => {
    const code = loc.physicalType?.coding?.[0]?.code;
    return PHYSICAL_TYPES.find((t) => t.value === code)?.label || code || 'Unknown';
  };

  const getOpStatusLabel = (loc: Location): string => {
    const code = loc.operationalStatus?.code;
    return OPERATIONAL_STATUS.find((s) => s.value === code)?.label || code || '-';
  };

  const handleNewLocation = useCallback(() => {
    setEditingLoc(null);
    setFormData(INITIAL_FORM);
    openModal();
  }, [openModal]);

  const handleEditLocation = useCallback((loc: Location) => {
    setEditingLoc(loc);

    const capacityExt = loc.extension?.find(
      (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/location-capacity'
    );

    setFormData({
      name: loc.name || '',
      alias: loc.alias?.[0] || '',
      description: loc.description || '',
      locationType: loc.type?.[0]?.coding?.[0]?.code || 'ro',
      physicalType: loc.physicalType?.coding?.[0]?.code || 'ro',
      operationalStatus: loc.operationalStatus?.code || 'U',
      managingOrganization: loc.managingOrganization?.reference?.split('/')[1] || '',
      capacity: capacityExt?.valueInteger || 1,
      active: loc.status === 'active',
    });
    openModal();
  }, [openModal]);

  const handleSave = useCallback(async () => {
    if (!formData.name.trim()) {
      notifications.show({
        title: 'Validation Error',
        message: 'Location name is required',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const loc: Location = {
        resourceType: 'Location',
        ...(editingLoc?.id && { id: editingLoc.id }),
        name: formData.name,
        alias: formData.alias ? [formData.alias] : undefined,
        description: formData.description || undefined,
        status: formData.active ? 'active' : 'inactive',
        operationalStatus: {
          system: 'http://terminology.hl7.org/CodeSystem/v2-0116',
          code: formData.operationalStatus,
          display: OPERATIONAL_STATUS.find((s) => s.value === formData.operationalStatus)?.label,
        },
        type: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode',
                code: formData.locationType,
                display: LOCATION_TYPES.find((t) => t.value === formData.locationType)?.label,
              },
            ],
          },
        ],
        physicalType: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
              code: formData.physicalType,
              display: PHYSICAL_TYPES.find((t) => t.value === formData.physicalType)?.label,
            },
          ],
        },
        managingOrganization: formData.managingOrganization
          ? { reference: `Organization/${formData.managingOrganization}` }
          : undefined,
        extension: [
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/location-capacity',
            valueInteger: formData.capacity,
          },
        ],
      };

      if (editingLoc?.id) {
        await medplum.updateResource(loc);
      } else {
        await medplum.createResource(loc);
      }

      notifications.show({
        title: editingLoc ? 'Location Updated' : 'Location Created',
        message: `${formData.name} has been saved`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeModal();
      loadData();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [formData, editingLoc, medplum, closeModal, loadData]);

  const handleDelete = useCallback(async (loc: Location) => {
    if (!confirm(`Are you sure you want to delete "${loc.name}"?`)) {
      return;
    }

    try {
      await medplum.deleteResource('Location', loc.id!);
      notifications.show({
        title: 'Location Deleted',
        message: `${loc.name} has been removed`,
        color: 'yellow',
      });
      loadData();
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum, loadData]);

  const columns: DataTableColumn<Location>[] = [
    {
      key: 'name',
      label: 'Name',
      sortable: true,
      render: (loc) => (
        <Group gap="xs">
          {loc.physicalType?.coding?.[0]?.code === 'bd' ? (
            <IconBed size={16} color="var(--mantine-color-blue-6)" />
          ) : (
            <IconDoor size={16} color="var(--mantine-color-gray-6)" />
          )}
          <div>
            <Text size="sm" fw={500}>
              {loc.name}
            </Text>
            {loc.alias?.[0] && (
              <Text size="xs" c="dimmed">
                {loc.alias[0]}
              </Text>
            )}
          </div>
        </Group>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      render: (loc) => (
        <Badge size="sm" variant="light">
          {getPhysicalTypeLabel(loc)}
        </Badge>
      ),
    },
    {
      key: 'operationalStatus',
      label: 'Operational Status',
      render: (loc) => (
        <Badge
          size="sm"
          variant="light"
          color={
            loc.operationalStatus?.code === 'O'
              ? 'red'
              : loc.operationalStatus?.code === 'U'
              ? 'green'
              : 'gray'
          }
        >
          {getOpStatusLabel(loc)}
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (loc) => (
        <Badge
          size="sm"
          color={loc.status === 'active' ? 'green' : 'gray'}
          variant="light"
        >
          {loc.status || 'active'}
        </Badge>
      ),
    },
  ];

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
          <Title order={4}>Location Management</Title>
        </Group>

        <Group>
          <TextInput
            placeholder="Search locations..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            data={[
              { value: 'all', label: 'All Types' },
              ...PHYSICAL_TYPES,
            ]}
            style={{ width: 150 }}
          />
        </Group>

        <DataTable
          data={filteredLocations}
          columns={columns}
          keyExtractor={(loc) => loc.id || ''}
          loading={loading}
          onNewClick={handleNewLocation}
          newButtonLabel="Add Location"
          onRefresh={loadData}
          emptyMessage="No locations found. Add locations like rooms, wards, and beds"
          renderRowActions={(loc) => (
            <Group gap={4}>
              <Tooltip label="Edit">
                <ActionIcon variant="light" onClick={() => handleEditLocation(loc)}>
                  <IconEdit size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Delete">
                <ActionIcon
                  variant="light"
                  color="red"
                  onClick={() => handleDelete(loc)}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          )}
        />
      </Stack>

      <Modal
        opened={modalOpened}
        onClose={closeModal}
        title={editingLoc ? 'Edit Location' : 'Add Location'}
        size="md"
      >
        <Stack gap="md">
          <TextInput
            label="Location Name"
            placeholder="e.g., Room 101, Ward A, Bed 5"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            required
          />

          <TextInput
            label="Alias / Code"
            placeholder="e.g., R101"
            value={formData.alias}
            onChange={(e) => setFormData((prev) => ({ ...prev, alias: e.target.value }))}
          />

          <Group grow>
            <NativeSelect
              label="Location Type"
              value={formData.locationType}
              onChange={(e) => setFormData((prev) => ({ ...prev, locationType: e.target.value }))}
              data={LOCATION_TYPES}
            />
            <NativeSelect
              label="Physical Type"
              value={formData.physicalType}
              onChange={(e) => setFormData((prev) => ({ ...prev, physicalType: e.target.value }))}
              data={PHYSICAL_TYPES}
            />
          </Group>

          <Group grow>
            <NativeSelect
              label="Operational Status"
              value={formData.operationalStatus}
              onChange={(e) => setFormData((prev) => ({ ...prev, operationalStatus: e.target.value }))}
              data={OPERATIONAL_STATUS}
            />
            <NumberInput
              label="Capacity"
              value={formData.capacity}
              onChange={(val) => setFormData((prev) => ({ ...prev, capacity: typeof val === 'number' ? val : 1 }))}
              min={1}
            />
          </Group>

          <NativeSelect
            label="Managing Department"
            value={formData.managingOrganization}
            onChange={(e) => setFormData((prev) => ({ ...prev, managingOrganization: e.target.value }))}
            data={[
              { value: '', label: departmentsLoading ? 'Loading...' : 'Select department...' },
              ...departments.map((dept) => ({
                value: dept.value,
                label: dept.label,
              })),
            ]}
          />

          <Textarea
            label="Description"
            placeholder="Additional details about this location..."
            value={formData.description}
            onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
            rows={2}
          />

          <Switch
            label="Active"
            checked={formData.active}
            onChange={(e) => setFormData((prev) => ({ ...prev, active: e.currentTarget.checked }))}
          />

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeModal}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={processing}>
              {editingLoc ? 'Update' : 'Create'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
