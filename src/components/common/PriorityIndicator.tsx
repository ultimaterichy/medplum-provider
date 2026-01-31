// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Badge, Group, Text, Tooltip } from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import type { JSX } from 'react';
import { TRIAGE_LEVELS, type TriageLevel } from '../../types/syntelyx-emr';

export interface PriorityIndicatorProps {
  /** The triage level */
  readonly level: TriageLevel;
  /** Show only the badge without text */
  readonly compact?: boolean;
  /** Badge size */
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}

export function PriorityIndicator(props: PriorityIndicatorProps): JSX.Element {
  const { level, compact = false, size = 'sm' } = props;
  const config = TRIAGE_LEVELS[level];

  if (compact) {
    return (
      <Tooltip label={`${config.name} - ${config.description}`}>
        <Badge
          color={config.color}
          size={size}
          variant="filled"
          style={{ backgroundColor: config.color }}
          leftSection={level === 'red' ? <IconAlertCircle size={12} /> : undefined}
        >
          {config.name}
        </Badge>
      </Tooltip>
    );
  }

  return (
    <Group gap="xs">
      <Badge
        color={config.color}
        size={size}
        variant="filled"
        style={{ backgroundColor: config.color }}
        leftSection={level === 'red' ? <IconAlertCircle size={12} /> : undefined}
      >
        {config.name}
      </Badge>
      <Text size="xs" c="dimmed">
        Target: {config.targetMinutes === 0 ? 'Immediate' : `< ${config.targetMinutes} min`}
      </Text>
    </Group>
  );
}
