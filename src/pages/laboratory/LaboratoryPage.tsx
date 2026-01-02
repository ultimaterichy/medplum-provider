// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { LabDashboard } from '../../components/laboratory/LabDashboard';

export function LaboratoryPage(): JSX.Element {
  return (
    <Container size="xl" py="md">
      <LabDashboard />
    </Container>
  );
}
