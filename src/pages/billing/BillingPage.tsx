// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { BillingDashboard } from '../../components/billing';

export function BillingPage(): JSX.Element {
  return (
    <Container size="xl" py="md">
      <BillingDashboard />
    </Container>
  );
}
