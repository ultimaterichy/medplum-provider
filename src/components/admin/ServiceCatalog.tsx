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
import type { ActivityDefinition } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconCurrencyNaira,
  IconEdit,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const SERVICE_CATEGORIES = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'laboratory', label: 'Laboratory' },
  { value: 'radiology', label: 'Radiology' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'procedure', label: 'Procedure' },
  { value: 'nursing', label: 'Nursing' },
  { value: 'admission', label: 'Admission' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'supplies', label: 'Medical Supplies' },
  { value: 'other', label: 'Other' },
];

interface ServiceFormData {
  name: string;
  title: string;
  description: string;
  category: string;
  code: string;
  price: number;
  duration: number;
  active: boolean;
}

const INITIAL_FORM: ServiceFormData = {
  name: '',
  title: '',
  description: '',
  category: 'consultation',
  code: '',
  price: 0,
  duration: 30,
  active: true,
};

export function ServiceCatalog(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState<ActivityDefinition[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingService, setEditingService] = useState<ActivityDefinition | null>(null);
  const [processing, setProcessing] = useState(false);
  const [formData, setFormData] = useState<ServiceFormData>(INITIAL_FORM);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const defs = await medplum.searchResources('ActivityDefinition', {
        _count: '200',
        _sort: 'title',
      });
      setServices(defs);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const getCategory = (service: ActivityDefinition): string => {
    const topicCode = service.topic?.[0]?.coding?.[0]?.code;
    return topicCode || 'other';
  };

  const getPrice = (service: ActivityDefinition): number => {
    const priceExt = service.extension?.find(
      (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/service-price'
    );
    return priceExt?.valueMoney?.value || 0;
  };

  const filteredServices = useMemo(() => {
    let filtered = services;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.name?.toLowerCase().includes(term) ||
          s.title?.toLowerCase().includes(term) ||
          s.code?.coding?.[0]?.code?.toLowerCase().includes(term)
      );
    }

    if (categoryFilter !== 'all') {
      filtered = filtered.filter((s) => getCategory(s) === categoryFilter);
    }

    return filtered;
  }, [services, searchTerm, categoryFilter]);

  const handleNewService = useCallback(() => {
    setEditingService(null);
    setFormData(INITIAL_FORM);
    openModal();
  }, [openModal]);

  const handleEditService = useCallback((service: ActivityDefinition) => {
    setEditingService(service);

    const durationExt = service.extension?.find(
      (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/service-duration'
    );

    setFormData({
      name: service.name || '',
      title: service.title || '',
      description: service.description || '',
      category: getCategory(service),
      code: service.code?.coding?.[0]?.code || '',
      price: getPrice(service),
      duration: durationExt?.valueInteger || 30,
      active: service.status === 'active',
    });
    openModal();
  }, [openModal]);

  const generateCode = useCallback((category: string, name: string): string => {
    const catPrefix = category.substring(0, 3).toUpperCase();
    const namePrefix = name.replace(/[^a-zA-Z]/g, '').substring(0, 3).toUpperCase();
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    return `${catPrefix}-${namePrefix}${random}`;
  }, []);

  const handleSave = useCallback(async () => {
    if (!formData.name.trim() || !formData.title.trim()) {
      notifications.show({
        title: 'Validation Error',
        message: 'Service name and title are required',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const serviceCode = formData.code || generateCode(formData.category, formData.name);

      const service: ActivityDefinition = {
        resourceType: 'ActivityDefinition',
        ...(editingService?.id && { id: editingService.id }),
        name: formData.name,
        title: formData.title,
        description: formData.description || undefined,
        status: formData.active ? 'active' : 'retired',
        code: {
          coding: [
            {
              system: 'https://syntelyx-emr.com/service-codes',
              code: serviceCode,
              display: formData.title,
            },
          ],
          text: formData.title,
        },
        topic: [
          {
            coding: [
              {
                system: 'https://syntelyx-emr.com/service-category',
                code: formData.category,
                display: SERVICE_CATEGORIES.find((c) => c.value === formData.category)?.label,
              },
            ],
          },
        ],
        extension: [
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/service-price',
            valueMoney: {
              value: formData.price,
              currency: 'NGN',
            },
          },
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/service-duration',
            valueInteger: formData.duration,
          },
        ],
      };

      if (editingService?.id) {
        await medplum.updateResource(service);
      } else {
        await medplum.createResource(service);
      }

      notifications.show({
        title: editingService ? 'Service Updated' : 'Service Created',
        message: `${formData.title} has been saved`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeModal();
      loadServices();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [formData, editingService, generateCode, medplum, closeModal, loadServices]);

  const handleDelete = useCallback(async (service: ActivityDefinition) => {
    if (!confirm(`Are you sure you want to delete "${service.title}"?`)) {
      return;
    }

    try {
      await medplum.deleteResource('ActivityDefinition', service.id!);
      notifications.show({
        title: 'Service Deleted',
        message: `${service.title} has been removed`,
        color: 'yellow',
      });
      loadServices();
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum, loadServices]);

  const columns: DataTableColumn<ActivityDefinition>[] = [
    {
      key: 'service',
      label: 'Service',
      sortable: true,
      render: (service) => (
        <div>
          <Text size="sm" fw={500}>
            {service.title}
          </Text>
          <Text size="xs" c="dimmed" lineClamp={1}>
            {service.description || service.name}
          </Text>
        </div>
      ),
    },
    {
      key: 'code',
      label: 'Code',
      render: (service) => (
        <Text size="sm" ff="monospace">
          {service.code?.coding?.[0]?.code || '-'}
        </Text>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      render: (service) => (
        <Badge size="sm" variant="light">
          {SERVICE_CATEGORIES.find((c) => c.value === getCategory(service))?.label ||
            getCategory(service)}
        </Badge>
      ),
    },
    {
      key: 'price',
      label: 'Price',
      render: (service) => (
        <Text size="sm" fw={500}>
          ₦{getPrice(service).toLocaleString()}
        </Text>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (service) => (
        <Badge
          size="sm"
          color={service.status === 'active' ? 'green' : 'gray'}
          variant="light"
        >
          {service.status}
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
          <Title order={4}>Service Catalog</Title>
        </Group>

        <Group>
          <TextInput
            placeholder="Search services..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            data={[
              { value: 'all', label: 'All Categories' },
              ...SERVICE_CATEGORIES,
            ]}
            style={{ width: 180 }}
          />
        </Group>

        <DataTable
          data={filteredServices}
          columns={columns}
          keyExtractor={(service) => service.id || ''}
          loading={loading}
          onNewClick={handleNewService}
          newButtonLabel="Add Service"
          onRefresh={loadServices}
          emptyMessage="No services found. Add services to your catalog"
          renderRowActions={(service) => (
            <Group gap={4}>
              <Tooltip label="Edit">
                <ActionIcon variant="light" onClick={() => handleEditService(service)}>
                  <IconEdit size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Delete">
                <ActionIcon
                  variant="light"
                  color="red"
                  onClick={() => handleDelete(service)}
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
        title={editingService ? 'Edit Service' : 'Add Service'}
        size="md"
      >
        <Stack gap="md">
          <TextInput
            label="Service Name (Internal)"
            placeholder="e.g., general_consultation"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            required
          />

          <TextInput
            label="Display Title"
            placeholder="e.g., General Consultation"
            value={formData.title}
            onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
            required
          />

          <Group grow>
            <NativeSelect
              label="Category"
              value={formData.category}
              onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
              data={SERVICE_CATEGORIES}
            />
            <TextInput
              label="Service Code"
              placeholder="Auto-generated if empty"
              value={formData.code}
              onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
            />
          </Group>

          <Group grow>
            <NumberInput
              label="Price (₦)"
              value={formData.price}
              onChange={(val) => setFormData((prev) => ({ ...prev, price: typeof val === 'number' ? val : 0 }))}
              min={0}
              thousandSeparator=","
              leftSection={<IconCurrencyNaira size={16} />}
            />
            <NumberInput
              label="Duration (minutes)"
              value={formData.duration}
              onChange={(val) => setFormData((prev) => ({ ...prev, duration: typeof val === 'number' ? val : 30 }))}
              min={5}
              max={480}
            />
          </Group>

          <Textarea
            label="Description"
            placeholder="Service description..."
            value={formData.description}
            onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
            rows={2}
          />

          <Switch
            label="Active"
            description="Inactive services won't appear in selection lists"
            checked={formData.active}
            onChange={(e) => setFormData((prev) => ({ ...prev, active: e.currentTarget.checked }))}
          />

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeModal}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={processing}>
              {editingService ? 'Update' : 'Create'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
