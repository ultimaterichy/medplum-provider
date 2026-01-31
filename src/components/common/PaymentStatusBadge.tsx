// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Badge } from '@mantine/core';
import { IconCash, IconClock, IconReceipt } from '@tabler/icons-react';
import type { JSX, ReactNode } from 'react';
import type { PaymentStatus } from '../../types/syntelyx-emr';

export interface PaymentStatusBadgeProps {
  /** The payment status */
  readonly status: PaymentStatus;
  /** Badge size */
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Show icon */
  readonly showIcon?: boolean;
}

const STATUS_CONFIG: Record<PaymentStatus, { color: string; label: string; icon: ReactNode }> = {
  pending: { color: 'orange', label: 'Pending', icon: <IconClock size={12} /> },
  partial: { color: 'yellow', label: 'Partial', icon: <IconReceipt size={12} /> },
  paid: { color: 'green', label: 'Paid', icon: <IconCash size={12} /> },
  refunded: { color: 'gray', label: 'Refunded', icon: <IconReceipt size={12} /> },
  'insurance-pending': { color: 'blue', label: 'Insurance Pending', icon: <IconClock size={12} /> },
};

export function PaymentStatusBadge(props: PaymentStatusBadgeProps): JSX.Element {
  const { status, size = 'sm', showIcon = true } = props;
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.pending;

  return (
    <Badge color={config.color} size={size} variant="filled" leftSection={showIcon ? config.icon : undefined}>
      {config.label}
    </Badge>
  );
}
