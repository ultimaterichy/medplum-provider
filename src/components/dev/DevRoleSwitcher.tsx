// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { ActionIcon, Badge, Menu, Tooltip } from '@mantine/core';
import { IconUserCog } from '@tabler/icons-react';
import type { JSX } from 'react';
import type { UserRole } from '../../hooks/useUserRole';
import { DEV_ROLE_STORAGE_KEY, ROLE_DISPLAY_INFO } from '../../config/dev-roles';

interface DevRoleSwitcherProps {
  readonly currentRole: UserRole;
  readonly onRoleChange: (role: UserRole | null) => void;
  readonly isOverridden: boolean;
}

export function DevRoleSwitcher({ currentRole, onRoleChange, isOverridden }: DevRoleSwitcherProps): JSX.Element | null {
  if (import.meta.env.PROD) {
    return null;
  }

  const roleInfo = ROLE_DISPLAY_INFO[currentRole];

  return (
    <Menu shadow="md" width={220} position="bottom-end">
      <Menu.Target>
        <Tooltip label="Dev: Switch Role">
          <ActionIcon
            variant={isOverridden ? 'filled' : 'light'}
            color={isOverridden ? 'orange' : 'gray'}
            size="lg"
            style={{
              position: 'fixed',
              bottom: 20,
              right: 20,
              zIndex: 9999,
            }}
          >
            <IconUserCog size={20} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>

      <Menu.Dropdown>
        <Menu.Label>
          Dev Role Switcher
          {isOverridden && (
            <Badge size="xs" color="orange" ml="xs">
              Override Active
            </Badge>
          )}
        </Menu.Label>

        <Menu.Item
          color={!isOverridden ? 'blue' : undefined}
          onClick={() => onRoleChange(null)}
        >
          Use Real Role {!isOverridden && '✓'}
        </Menu.Item>

        <Menu.Divider />
        <Menu.Label>Override as:</Menu.Label>

        {(Object.entries(ROLE_DISPLAY_INFO) as [UserRole, typeof ROLE_DISPLAY_INFO[UserRole]][]).map(([role, info]) => (
          <Menu.Item
            key={role}
            leftSection={<Badge size="xs" color={info.color}>{info.short}</Badge>}
            color={isOverridden && currentRole === role ? 'blue' : undefined}
            onClick={() => onRoleChange(role)}
          >
            {info.label} {isOverridden && currentRole === role && '✓'}
          </Menu.Item>
        ))}

        <Menu.Divider />
        <Menu.Label c="dimmed" fz="xs">
          Stored in localStorage as "{DEV_ROLE_STORAGE_KEY}"
        </Menu.Label>
      </Menu.Dropdown>
    </Menu>
  );
}
