// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { TelemedicineDashboard } from '../../components/telemedicine';

export function TelemedicinePage(): JSX.Element {
  return (
    <Container fluid py="md">
      <TelemedicineDashboard />
    </Container>
  );
}
