// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { ImmunizationDashboard } from '../../components/immunization';

export function ImmunizationPage(): JSX.Element {
  return (
    <Container fluid py="md">
      <ImmunizationDashboard />
    </Container>
  );
}
