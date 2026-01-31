// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Badge } from '@mantine/core';
import type { JSX } from 'react';
import type { QueueStatus } from '../../types/syntelyx-emr';

export interface QueueStatusBadgeProps {
  /** The queue status */
  readonly status: QueueStatus;
  /** Badge size */
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}

const STATUS_CONFIG: Record<QueueStatus, { color: string; label: string }> = {
  waiting: { color: 'blue', label: 'Waiting' },
  'in-progress': { color: 'yellow', label: 'In Progress' },
  completed: { color: 'green', label: 'Completed' },
  'no-show': { color: 'gray', label: 'No Show' },
};

export function QueueStatusBadge(props: QueueStatusBadgeProps): JSX.Element {
  const { status, size = 'sm' } = props;
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.waiting;

  return (
    <Badge color={config.color} size={size} variant="filled">
      {config.label}
    </Badge>
  );
}
