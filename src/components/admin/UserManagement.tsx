// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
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
import { formatHumanName } from '@medplum/core';
import type { Practitioner, PractitionerRole } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconDotsVertical,
  IconEdit,
  IconSearch,
  IconUser,
  IconUserOff,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

interface UserWithRole {
  practitioner: Practitioner;
  roles: PractitionerRole[];
}

const ROLE_OPTIONS = [
  { value: 'doctor', label: 'Doctor' },
  { value: 'nurse', label: 'Nurse' },
  { value: 'receptionist', label: 'Receptionist' },
  { value: 'lab-technician', label: 'Lab Technician' },
  { value: 'pharmacist', label: 'Pharmacist' },
  { value: 'radiologist', label: 'Radiologist' },
  { value: 'billing', label: 'Billing Officer' },
  { value: 'admin', label: 'Administrator' },
];

const ROLE_COLORS: Record<string, string> = {
  doctor: 'blue',
  nurse: 'green',
  receptionist: 'cyan',
  'lab-technician': 'orange',
  pharmacist: 'teal',
  radiologist: 'violet',
  billing: 'pink',
  admin: 'red',
};

export function UserManagement(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserWithRole[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [selectedUser, setSelectedUser] = useState<UserWithRole | null>(null);
  const [isNewUser, setIsNewUser] = useState(false);
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);

  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState('doctor');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const practitioners = await medplum.searchResources('Practitioner', {
        _count: '200',
        _sort: 'name',
      });

      const usersWithRoles: UserWithRole[] = await Promise.all(
        practitioners.map(async (practitioner) => {
          const roles = await medplum.searchResources('PractitionerRole', {
            practitioner: `Practitioner/${practitioner.id}`,
          });
          return { practitioner, roles };
        })
      );

      setUsers(usersWithRoles);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    let filtered = users;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((u) => {
        const name = u.practitioner.name?.[0]
          ? formatHumanName(u.practitioner.name[0]).toLowerCase()
          : '';
        const email = u.practitioner.telecom?.find((t) => t.system === 'email')?.value?.toLowerCase() || '';
        return name.includes(term) || email.includes(term);
      });
    }

    if (roleFilter !== 'all') {
      filtered = filtered.filter((u) =>
        u.roles.some((r) => r.code?.[0]?.coding?.[0]?.code === roleFilter)
      );
    }

    return filtered;
  }, [users, searchTerm, roleFilter]);

  const handleNewUser = useCallback(() => {
    setSelectedUser(null);
    setIsNewUser(true);
    setFormFirstName('');
    setFormLastName('');
    setFormEmail('');
    setFormPhone('');
    setFormRole('doctor');
    openModal();
  }, [openModal]);

  const handleOpenEdit = useCallback((user: UserWithRole) => {
    setSelectedUser(user);
    setIsNewUser(false);
    const name = user.practitioner.name?.[0];
    setFormFirstName(name?.given?.[0] || '');
    setFormLastName(name?.family || '');
    setFormEmail(user.practitioner.telecom?.find((t) => t.system === 'email')?.value || '');
    setFormPhone(user.practitioner.telecom?.find((t) => t.system === 'phone')?.value || '');
    setFormRole(user.roles[0]?.code?.[0]?.coding?.[0]?.code || 'doctor');
    openModal();
  }, [openModal]);

  const handleSaveUser = useCallback(async () => {
    if (!formFirstName.trim() || !formLastName.trim()) {
      notifications.show({
        title: 'Missing Information',
        message: 'First and last name are required',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      if (isNewUser) {
        const newPractitioner: Practitioner = {
          resourceType: 'Practitioner',
          active: true,
          name: [
            {
              given: [formFirstName],
              family: formLastName,
            },
          ],
          telecom: [
            ...(formEmail ? [{ system: 'email' as const, value: formEmail }] : []),
            ...(formPhone ? [{ system: 'phone' as const, value: formPhone }] : []),
          ],
        };

        const created = await medplum.createResource(newPractitioner);

        const newRole: PractitionerRole = {
          resourceType: 'PractitionerRole',
          active: true,
          practitioner: { reference: `Practitioner/${created.id}` },
          code: [
            {
              coding: [
                {
                  system: 'https://syntelyx-emr.com/role',
                  code: formRole,
                  display: ROLE_OPTIONS.find((r) => r.value === formRole)?.label,
                },
              ],
            },
          ],
        };

        await medplum.createResource(newRole);

        notifications.show({
          title: 'User Created',
          message: `${formFirstName} ${formLastName} has been added`,
          color: 'green',
          icon: <IconCheck size={16} />,
        });
      } else if (selectedUser) {
        const updatedPractitioner: Practitioner = {
          ...selectedUser.practitioner,
          name: [
            {
              given: [formFirstName],
              family: formLastName,
            },
          ],
          telecom: [
            ...(formEmail ? [{ system: 'email' as const, value: formEmail }] : []),
            ...(formPhone ? [{ system: 'phone' as const, value: formPhone }] : []),
          ],
        };

        await medplum.updateResource(updatedPractitioner);

        notifications.show({
          title: 'User Updated',
          message: 'User information has been saved',
          color: 'green',
          icon: <IconCheck size={16} />,
        });
      }

      closeModal();
      loadUsers();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [isNewUser, selectedUser, formFirstName, formLastName, formEmail, formPhone, formRole, medplum, closeModal, loadUsers]);

  const handleToggleActive = useCallback(
    async (user: UserWithRole) => {
      setProcessing(true);
      try {
        const isActive = user.practitioner.active !== false;
        await medplum.updateResource({
          ...user.practitioner,
          active: !isActive,
        });

        notifications.show({
          title: isActive ? 'User Deactivated' : 'User Activated',
          message: `${user.practitioner.name?.[0] ? formatHumanName(user.practitioner.name[0]) : 'User'} has been ${isActive ? 'deactivated' : 'activated'}`,
          color: isActive ? 'yellow' : 'green',
        });

        loadUsers();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessing(false);
      }
    },
    [medplum, loadUsers]
  );

  const getUserRoles = (user: UserWithRole): string[] => {
    return user.roles
      .map((r) => r.code?.[0]?.coding?.[0]?.code)
      .filter((code): code is string => !!code);
  };

  const columns: DataTableColumn<UserWithRole>[] = [
    {
      key: 'name',
      label: 'Name',
      sortable: true,
      render: (user) => (
        <Text size="sm" fw={500} opacity={user.practitioner.active !== false ? 1 : 0.6}>
          {user.practitioner.name?.[0] ? formatHumanName(user.practitioner.name[0]) : 'Unknown'}
        </Text>
      ),
    },
    {
      key: 'email',
      label: 'Email',
      render: (user) => (
        <Text size="sm" opacity={user.practitioner.active !== false ? 1 : 0.6}>
          {user.practitioner.telecom?.find((t) => t.system === 'email')?.value || '-'}
        </Text>
      ),
    },
    {
      key: 'roles',
      label: 'Role(s)',
      render: (user) => {
        const roles = getUserRoles(user);
        const isActive = user.practitioner.active !== false;
        return (
          <Group gap="xs" opacity={isActive ? 1 : 0.6}>
            {roles.map((role) => (
              <Badge
                key={role}
                size="sm"
                color={ROLE_COLORS[role] || 'gray'}
                variant="light"
              >
                {ROLE_OPTIONS.find((r) => r.value === role)?.label || role}
              </Badge>
            ))}
            {roles.length === 0 && <Text size="sm" c="dimmed">No roles assigned</Text>}
          </Group>
        );
      },
    },
    {
      key: 'status',
      label: 'Status',
      width: 100,
      render: (user) => {
        const isActive = user.practitioner.active !== false;
        return (
          <Badge
            size="sm"
            color={isActive ? 'green' : 'gray'}
            variant="light"
          >
            {isActive ? 'Active' : 'Inactive'}
          </Badge>
        );
      },
    },
  ];

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} height={50} />
        ))}
      </Stack>
    );
  }

  return (
    <>
      <Stack gap="md">
        <Group justify="space-between">
          <Group>
            <TextInput
              placeholder="Search by name or email..."
              leftSection={<IconSearch size={16} />}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ width: 300 }}
            />
            <NativeSelect
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              data={[{ value: 'all', label: 'All Roles' }, ...ROLE_OPTIONS]}
              style={{ width: 160 }}
            />
          </Group>
        </Group>

        <DataTable
          data={filteredUsers}
          columns={columns}
          keyExtractor={(user) => user.practitioner.id || ''}
          loading={loading}
          onNewClick={handleNewUser}
          newButtonLabel="New..."
          onRefresh={loadUsers}
          emptyMessage="No users found"
          renderRowActions={(user) => {
             const isActive = user.practitioner.active !== false;
             return (
               <Group gap="xs">
                 <Tooltip label="Edit User">
                   <ActionIcon
                     variant="light"
                     onClick={() => handleOpenEdit(user)}
                   >
                     <IconEdit size={16} />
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
                       leftSection={isActive ? <IconUserOff size={14} /> : <IconUser size={14} />}
                       onClick={() => handleToggleActive(user)}
                     >
                       {isActive ? 'Deactivate' : 'Activate'}
                     </Menu.Item>
                   </Menu.Dropdown>
                 </Menu>
               </Group>
             );
          }}
        />
      </Stack>

      <Modal
        opened={modalOpened}
        onClose={closeModal}
        title={isNewUser ? 'Add User' : 'Edit User'}
        size="md"
      >
        <Stack gap="md">
          <Group grow>
            <TextInput
              label="First Name"
              value={formFirstName}
              onChange={(e) => setFormFirstName(e.target.value)}
              required
            />
            <TextInput
              label="Last Name"
              value={formLastName}
              onChange={(e) => setFormLastName(e.target.value)}
              required
            />
          </Group>

          <TextInput
            label="Email"
            type="email"
            value={formEmail}
            onChange={(e) => setFormEmail(e.target.value)}
          />

          <TextInput
            label="Phone"
            value={formPhone}
            onChange={(e) => setFormPhone(e.target.value)}
          />

          <NativeSelect
            label="Primary Role"
            value={formRole}
            onChange={(e) => setFormRole(e.target.value)}
            data={ROLE_OPTIONS}
          />

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeModal}>
              Cancel
            </Button>
            <Button onClick={handleSaveUser} loading={processing}>
              {isNewUser ? 'Create User' : 'Save Changes'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
