// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { PharmacyDashboard } from '../../components/pharmacy/PharmacyDashboard';

export function PharmacyPage(): JSX.Element {
  return (
    <Container size="xl" py="md">
      <PharmacyDashboard />
    </Container>
  );
}
