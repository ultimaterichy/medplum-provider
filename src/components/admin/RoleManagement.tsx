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
import type { AccessPolicy, AccessPolicyResource } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconEdit,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

const RESOURCE_TYPES = [
  'Patient',
  'Encounter',
  'Observation',
  'Condition',
  'MedicationRequest',
  'ServiceRequest',
  'DiagnosticReport',
  'Appointment',
  'Task',
  'Communication',
  'ChargeItem',
  'Invoice',
  'Claim',
] as const;

const PREDEFINED_ROLES = [
  { name: 'Physician', description: 'Full clinical access with prescribing rights' },
  { name: 'Nurse', description: 'Clinical access without prescribing' },
  { name: 'Receptionist', description: 'Registration and scheduling access' },
  { name: 'Lab Technician', description: 'Laboratory module access' },
  { name: 'Pharmacist', description: 'Pharmacy module access' },
  { name: 'Radiologist', description: 'Radiology module access' },
  { name: 'Billing Clerk', description: 'Billing and invoicing access' },
  { name: 'Administrator', description: 'Full system access' },
];

interface RoleFormData {
  name: string;
  permissions: Record<string, { read: boolean; write: boolean }>;
}

function hasReadAccess(resource: AccessPolicyResource): boolean {
  if (resource.interaction) {
    return resource.interaction.includes('read') || resource.interaction.includes('search');
  }
  return true;
}

function hasWriteAccess(resource: AccessPolicyResource): boolean {
  if (resource.interaction) {
    return resource.interaction.includes('create') || resource.interaction.includes('update');
  }
  return true;
}

export function RoleManagement(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [accessPolicies, setAccessPolicies] = useState<AccessPolicy[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingPolicy, setEditingPolicy] = useState<AccessPolicy | null>(null);
  const [processing, setProcessing] = useState(false);

  const [formData, setFormData] = useState<RoleFormData>({
    name: '',
    permissions: {},
  });

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    try {
      const policies = await medplum.searchResources('AccessPolicy', {
        _count: '100',
        _sort: 'name',
      });
      setAccessPolicies(policies);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadPolicies();
  }, [loadPolicies]);

  const filteredPolicies = useMemo(() => {
    if (!searchTerm) return accessPolicies;
    const term = searchTerm.toLowerCase();
    return accessPolicies.filter((p) => p.name?.toLowerCase().includes(term));
  }, [accessPolicies, searchTerm]);

  const handleNewRole = useCallback(() => {
    setEditingPolicy(null);
    setFormData({
      name: '',
      permissions: RESOURCE_TYPES.reduce(
        (acc, rt) => ({ ...acc, [rt]: { read: false, write: false } }),
        {}
      ),
    });
    openModal();
  }, [openModal]);

  const handleEditRole = useCallback((policy: AccessPolicy) => {
    setEditingPolicy(policy);
    
    const permissions: Record<string, { read: boolean; write: boolean }> = {};
    RESOURCE_TYPES.forEach((rt) => {
      const resource = policy.resource?.find((r) => r.resourceType === rt);
      if (resource) {
        permissions[rt] = {
          read: hasReadAccess(resource),
          write: hasWriteAccess(resource),
        };
      } else {
        permissions[rt] = { read: false, write: false };
      }
    });

    setFormData({
      name: policy.name || '',
      permissions,
    });
    openModal();
  }, [openModal]);

  const togglePermission = useCallback((resourceType: string, permission: 'read' | 'write') => {
    setFormData((prev) => {
      const current = prev.permissions[resourceType] || { read: false, write: false };
      const updated = { ...current };

      if (permission === 'write') {
        updated.write = !updated.write;
        if (updated.write) updated.read = true;
      } else {
        updated.read = !updated.read;
        if (!updated.read) updated.write = false;
      }

      return {
        ...prev,
        permissions: { ...prev.permissions, [resourceType]: updated },
      };
    });
  }, []);

  const applyTemplate = useCallback((roleName: string) => {
    const templates: Record<string, string[]> = {
      Physician: ['Patient', 'Encounter', 'Observation', 'Condition', 'MedicationRequest', 'ServiceRequest', 'DiagnosticReport', 'Appointment', 'Task', 'Communication'],
      Nurse: ['Patient', 'Encounter', 'Observation', 'Condition', 'ServiceRequest', 'Appointment', 'Task', 'Communication'],
      Receptionist: ['Patient', 'Appointment', 'Communication'],
      'Lab Technician': ['Patient', 'ServiceRequest', 'DiagnosticReport', 'Observation', 'Task'],
      Pharmacist: ['Patient', 'MedicationRequest', 'Task'],
      Radiologist: ['Patient', 'ServiceRequest', 'DiagnosticReport', 'Task'],
      'Billing Clerk': ['Patient', 'Encounter', 'ChargeItem', 'Invoice', 'Claim'],
      Administrator: RESOURCE_TYPES as unknown as string[],
    };

    const allowedResources = templates[roleName] || [];

    const permissions: Record<string, { read: boolean; write: boolean }> = {};
    RESOURCE_TYPES.forEach((rt) => {
      const hasAccess = allowedResources.includes(rt);
      permissions[rt] = {
        read: hasAccess,
        write: hasAccess && roleName !== 'Receptionist',
      };
    });

    setFormData({
      name: roleName,
      permissions,
    });
  }, []);

  const handleSave = useCallback(async () => {
    if (!formData.name.trim()) {
      notifications.show({
        title: 'Validation Error',
        message: 'Role name is required',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const resources: AccessPolicyResource[] = RESOURCE_TYPES
        .filter((rt) => formData.permissions[rt]?.read)
        .map((rt) => {
          const hasWrite = formData.permissions[rt]?.write;
          const interaction: AccessPolicyResource['interaction'] = hasWrite
            ? ['read', 'vread', 'search', 'create', 'update', 'delete', 'history']
            : ['read', 'vread', 'search', 'history'];
          
          return {
            resourceType: rt,
            interaction,
          };
        });

      const policy: AccessPolicy = {
        resourceType: 'AccessPolicy',
        ...(editingPolicy?.id && { id: editingPolicy.id }),
        name: formData.name,
        resource: resources,
      };

      if (editingPolicy?.id) {
        await medplum.updateResource(policy);
      } else {
        await medplum.createResource(policy);
      }

      notifications.show({
        title: editingPolicy ? 'Role Updated' : 'Role Created',
        message: `${formData.name} has been saved`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeModal();
      loadPolicies();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [formData, editingPolicy, medplum, closeModal, loadPolicies]);

  const handleDelete = useCallback(async (policy: AccessPolicy) => {
    if (!confirm(`Are you sure you want to delete the role "${policy.name}"?`)) {
      return;
    }

    try {
      await medplum.deleteResource('AccessPolicy', policy.id!);
      notifications.show({
        title: 'Role Deleted',
        message: `${policy.name} has been removed`,
        color: 'yellow',
      });
      loadPolicies();
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum, loadPolicies]);

  const columns: DataTableColumn<AccessPolicy>[] = [
    {
      key: 'name',
      label: 'Role Name',
      sortable: true,
      render: (policy) => (
        <Text size="sm" fw={500}>
          {policy.name}
        </Text>
      ),
    },
    {
      key: 'resource',
      label: 'Permissions',
      render: (policy) => (
        <Group gap={4}>
          {policy.resource?.slice(0, 3).map((r) => (
            <Badge key={r.resourceType} size="xs" variant="light">
              {r.resourceType}
            </Badge>
          ))}
          {(policy.resource?.length || 0) > 3 && (
            <Badge size="xs" variant="light" color="gray">
              +{(policy.resource?.length || 0) - 3}
            </Badge>
          )}
        </Group>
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
          <Title order={4}>Role Management</Title>
        </Group>

        <TextInput
          placeholder="Search roles..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        <DataTable
          data={filteredPolicies}
          columns={columns}
          keyExtractor={(policy) => policy.id || ''}
          loading={loading}
          onNewClick={handleNewRole}
          newButtonLabel="Create Role"
          onRefresh={loadPolicies}
          emptyMessage="No roles defined. Create roles to manage user permissions"
          renderRowActions={(policy) => (
            <Group gap={4}>
              <Tooltip label="Edit">
                <ActionIcon
                  variant="light"
                  onClick={() => handleEditRole(policy)}
                >
                  <IconEdit size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Delete">
                <ActionIcon
                  variant="light"
                  color="red"
                  onClick={() => handleDelete(policy)}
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
        title={editingPolicy ? 'Edit Role' : 'Create Role'}
        size="lg"
      >
        <Stack gap="md">
          {!editingPolicy && (
            <Card withBorder padding="sm" bg="blue.0">
              <Text size="sm" fw={500} mb="xs">
                Quick Templates
              </Text>
              <Group gap="xs">
                {PREDEFINED_ROLES.map((role) => (
                  <Badge
                    key={role.name}
                    variant="light"
                    style={{ cursor: 'pointer' }}
                    onClick={() => applyTemplate(role.name)}
                  >
                    {role.name}
                  </Badge>
                ))}
              </Group>
            </Card>
          )}

          <TextInput
            label="Role Name"
            placeholder="e.g., Senior Physician"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            required
          />

          <Text fw={500} size="sm">
            Permissions
          </Text>
          <Card withBorder padding="sm" style={{ maxHeight: 300, overflowY: 'auto' }}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Resource</Table.Th>
                  <Table.Th w={80}>Read</Table.Th>
                  <Table.Th w={80}>Write</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {RESOURCE_TYPES.map((rt) => (
                  <Table.Tr key={rt}>
                    <Table.Td>
                      <Text size="sm">{rt}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Checkbox
                        checked={formData.permissions[rt]?.read || false}
                        onChange={() => togglePermission(rt, 'read')}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Checkbox
                        checked={formData.permissions[rt]?.write || false}
                        onChange={() => togglePermission(rt, 'write')}
                        disabled={!formData.permissions[rt]?.read}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeModal}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={processing}>
              {editingPolicy ? 'Update Role' : 'Create Role'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
