// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { AdminDashboard } from '../../components/admin/AdminDashboard';

export function AdminPage(): JSX.Element {
  return (
    <Container size="xl" py="md">
      <AdminDashboard />
    </Container>
  );
}
