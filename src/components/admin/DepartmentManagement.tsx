// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Modal,
  NativeSelect,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import type { Organization } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconEdit, IconTrash } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { useDepartments } from '../../hooks/useDepartments';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const DEPARTMENT_TYPES = [
  { value: 'clinical', label: 'Clinical' },
  { value: 'diagnostic', label: 'Diagnostic' },
  { value: 'support', label: 'Support Services' },
  { value: 'administrative', label: 'Administrative' },
];

interface DepartmentFormData {
  name: string;
  alias: string;
  description: string;
  type: string;
  active: boolean;
  contactPhone: string;
  contactEmail: string;
}

const INITIAL_FORM: DepartmentFormData = {
  name: '',
  alias: '',
  description: '',
  type: 'clinical',
  active: true,
  contactPhone: '',
  contactEmail: '',
};

function getDeptType(org: Organization): string {
  const typeExt = org.extension?.find(
    (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/department-type'
  );
  return typeExt?.valueString || 'clinical';
}

export function DepartmentManagement(): JSX.Element {
  const medplum = useMedplum();
  const { organizations: departments, loading, refresh: loadDepartments } = useDepartments(false);
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingDept, setEditingDept] = useState<Organization | null>(null);
  const [processing, setProcessing] = useState(false);
  const [formData, setFormData] = useState<DepartmentFormData>(INITIAL_FORM);

  const handleNewDept = useCallback(() => {
    setEditingDept(null);
    setFormData(INITIAL_FORM);
    openModal();
  }, [openModal]);

  const handleEditDept = useCallback(
    (org: Organization) => {
      setEditingDept(org);

      const phone = org.telecom?.find((t) => t.system === 'phone')?.value || '';
      const email = org.telecom?.find((t) => t.system === 'email')?.value || '';
      const descExt = org.extension?.find(
        (e) => e.url === 'https://syntelyx-emr.com/fhir/StructureDefinition/description'
      );

      setFormData({
        name: org.name || '',
        alias: org.alias?.[0] || '',
        description: descExt?.valueString || '',
        type: getDeptType(org),
        active: org.active !== false,
        contactPhone: phone,
        contactEmail: email,
      });
      openModal();
    },
    [openModal]
  );

  const handleSave = useCallback(async () => {
    if (!formData.name.trim()) {
      notifications.show({
        title: 'Validation Error',
        message: 'Department name is required',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const telecom = [];
      if (formData.contactPhone) {
        telecom.push({ system: 'phone' as const, value: formData.contactPhone });
      }
      if (formData.contactEmail) {
        telecom.push({ system: 'email' as const, value: formData.contactEmail });
      }

      const org: Organization = {
        resourceType: 'Organization',
        ...(editingDept?.id && { id: editingDept.id }),
        name: formData.name,
        alias: formData.alias ? [formData.alias] : undefined,
        active: formData.active,
        type: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/organization-type',
                code: 'dept',
                display: 'Hospital Department',
              },
              {
                system: 'https://syntelyx-emr.com/organization-type',
                code: 'department',
                display: 'Department',
              },
            ],
          },
        ],
        telecom: telecom.length > 0 ? telecom : undefined,
        extension: [
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/department-type',
            valueString: formData.type,
          },
          ...(formData.description
            ? [
                {
                  url: 'https://syntelyx-emr.com/fhir/StructureDefinition/description',
                  valueString: formData.description,
                },
              ]
            : []),
        ],
      };

      if (editingDept?.id) {
        await medplum.updateResource(org);
      } else {
        await medplum.createResource(org);
      }

      notifications.show({
        title: editingDept ? 'Department Updated' : 'Department Created',
        message: `${formData.name} has been saved`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeModal();
      loadDepartments();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [formData, editingDept, medplum, closeModal, loadDepartments]);

  const handleDelete = useCallback(
    async (org: Organization) => {
      if (!confirm(`Are you sure you want to delete "${org.name}"?`)) {
        return;
      }

      try {
        await medplum.deleteResource('Organization', org.id!);
        notifications.show({
          title: 'Department Deleted',
          message: `${org.name} has been removed`,
          color: 'yellow',
        });
        loadDepartments();
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, loadDepartments]
  );

  const columns: DataTableColumn<Organization>[] = [
    {
      key: 'name',
      label: 'Department Name',
      filterable: true,
      render: (dept) => (
        <Text size="sm" fw={500}>
          {dept.name}
        </Text>
      ),
    },
    {
      key: 'alias',
      label: 'Alias',
      render: (dept) => (
        <Text size="sm" c="dimmed">
          {dept.alias?.[0] || '-'}
        </Text>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      filterable: true,
      render: (dept) => (
        <Badge size="sm" variant="light">
          {DEPARTMENT_TYPES.find((t) => t.value === getDeptType(dept))?.label || getDeptType(dept)}
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      filterable: true,
      render: (dept) => (
        <Badge size="sm" color={dept.active !== false ? 'green' : 'gray'} variant="light">
          {dept.active !== false ? 'Active' : 'Inactive'}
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
      <DataTable
        data={departments}
        columns={columns}
        keyExtractor={(dept) => dept.id || ''}
        loading={loading}
        onNewClick={handleNewDept}
        newButtonLabel="New..."
        onRefresh={loadDepartments}
        emptyMessage="No departments found. Add departments to organize your facility."
        renderRowActions={(dept) => (
          <Group gap={4}>
            <Tooltip label="Edit">
              <ActionIcon variant="light" onClick={() => handleEditDept(dept)}>
                <IconEdit size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Delete">
              <ActionIcon variant="light" color="red" onClick={() => handleDelete(dept)}>
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        )}
      />

      <Modal opened={modalOpened} onClose={closeModal} title={editingDept ? 'Edit Department' : 'Add Department'} size="md">
        <Stack gap="md">
          <TextInput
            label="Department Name"
            placeholder="e.g., General Medicine"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            required
          />

          <TextInput
            label="Alias / Abbreviation"
            placeholder="e.g., GM"
            value={formData.alias}
            onChange={(e) => setFormData((prev) => ({ ...prev, alias: e.target.value }))}
          />

          <NativeSelect
            label="Department Type"
            value={formData.type}
            onChange={(e) => setFormData((prev) => ({ ...prev, type: e.target.value }))}
            data={DEPARTMENT_TYPES}
          />

          <Textarea
            label="Description"
            placeholder="Brief description of the department..."
            value={formData.description}
            onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
            rows={2}
          />

          <Group grow>
            <TextInput
              label="Contact Phone"
              placeholder="e.g., +234..."
              value={formData.contactPhone}
              onChange={(e) => setFormData((prev) => ({ ...prev, contactPhone: e.target.value }))}
            />
            <TextInput
              label="Contact Email"
              placeholder="e.g., dept@hospital.ng"
              value={formData.contactEmail}
              onChange={(e) => setFormData((prev) => ({ ...prev, contactEmail: e.target.value }))}
            />
          </Group>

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
              {editingDept ? 'Update' : 'Create'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
