// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Container } from '@mantine/core';
import type { JSX } from 'react';
import { RadiologyWorklist } from '../../components/imaging/RadiologyWorklist';

export function RadiologyPage(): JSX.Element {
  return (
    <Container size="xl" py="md">
      <RadiologyWorklist />
    </Container>
  );
}
