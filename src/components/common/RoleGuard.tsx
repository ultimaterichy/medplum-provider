// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Alert, Center, Stack, Text, Title } from '@mantine/core';
import { IconShieldX } from '@tabler/icons-react';
import type { JSX, ReactNode } from 'react';
import { useUserRole, type UserRole } from '../../hooks/useUserRole';

interface RoleGuardProps {
  readonly children: ReactNode;
  readonly allowedRoles?: UserRole[];
  readonly route?: string;
  readonly fallback?: ReactNode;
}

export function RoleGuard({ children, allowedRoles, route, fallback }: RoleGuardProps): JSX.Element {
  const { roles, hasAccess, loading } = useUserRole();

  if (loading) {
    return <></>;
  }

  const isAllowed = allowedRoles
    ? roles.some((r) => allowedRoles.includes(r) || r === 'administrator')
    : route
      ? hasAccess(route)
      : true;

  if (!isAllowed) {
    if (fallback) {
      return <>{fallback}</>;
    }

    return (
      <Center h="60vh">
        <Stack align="center" gap="md">
          <IconShieldX size={64} color="var(--mantine-color-red-6)" />
          <Title order={3}>Access Denied</Title>
          <Text c="dimmed" ta="center" maw={400}>
            You do not have permission to access this page. Please contact your administrator if you believe this is an
            error.
          </Text>
          <Alert color="yellow" variant="light" mt="md">
            <Text size="sm">
              Your current role(s): <strong>{roles.length > 0 ? roles.join(', ') : 'None assigned'}</strong>
            </Text>
          </Alert>
        </Stack>
      </Center>
    );
  }

  return <>{children}</>;
}
