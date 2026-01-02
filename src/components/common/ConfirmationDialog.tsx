// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Group, Modal, Stack, Text, ThemeIcon } from '@mantine/core';
import {
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
  IconQuestionMark,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX, ReactNode } from 'react';

export type ConfirmationType = 'confirm' | 'delete' | 'warning' | 'info';

export interface ConfirmationDialogProps {
  /** Whether the dialog is open */
  readonly opened: boolean;
  /** Callback to close the dialog */
  readonly onClose: () => void;
  /** Callback when user confirms */
  readonly onConfirm: () => void | Promise<void>;
  /** Dialog title */
  readonly title?: string;
  /** Dialog message or content */
  readonly message?: ReactNode;
  /** Type of confirmation (affects styling) */
  readonly type?: ConfirmationType;
  /** Confirm button text */
  readonly confirmLabel?: string;
  /** Cancel button text */
  readonly cancelLabel?: string;
  /** Whether to show loading state on confirm button */
  readonly loading?: boolean;
  /** Whether confirm is dangerous (red button) */
  readonly danger?: boolean;
}

const TYPE_CONFIG: Record<ConfirmationType, { icon: ReactNode; color: string; defaultTitle: string }> = {
  confirm: {
    icon: <IconQuestionMark size={24} />,
    color: 'blue',
    defaultTitle: 'Confirm Action',
  },
  delete: {
    icon: <IconTrash size={24} />,
    color: 'red',
    defaultTitle: 'Confirm Deletion',
  },
  warning: {
    icon: <IconAlertTriangle size={24} />,
    color: 'yellow',
    defaultTitle: 'Warning',
  },
  info: {
    icon: <IconInfoCircle size={24} />,
    color: 'blue',
    defaultTitle: 'Information',
  },
};

/**
 * Reusable confirmation dialog for destructive or important actions.
 */
export function ConfirmationDialog(props: ConfirmationDialogProps): JSX.Element {
  const {
    opened,
    onClose,
    onConfirm,
    title,
    message,
    type = 'confirm',
    confirmLabel,
    cancelLabel = 'Cancel',
    loading = false,
    danger,
  } = props;

  const [isProcessing, setIsProcessing] = useState(false);
  const config = TYPE_CONFIG[type];
  const isDanger = danger ?? type === 'delete';

  const handleConfirm = useCallback(async () => {
    setIsProcessing(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setIsProcessing(false);
    }
  }, [onConfirm, onClose]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={title || config.defaultTitle}
      size="sm"
      centered
    >
      <Stack gap="md">
        <Group wrap="nowrap" align="flex-start">
          <ThemeIcon size={48} radius="xl" variant="light" color={config.color}>
            {config.icon}
          </ThemeIcon>
          <Text size="sm" style={{ flex: 1 }}>
            {message || 'Are you sure you want to proceed with this action?'}
          </Text>
        </Group>

        <Group justify="flex-end" mt="md">
          <Button variant="subtle" onClick={onClose} disabled={isProcessing || loading}>
            {cancelLabel}
          </Button>
          <Button
            color={isDanger ? 'red' : config.color}
            onClick={handleConfirm}
            loading={isProcessing || loading}
            leftSection={isDanger ? <IconTrash size={16} /> : <IconCheck size={16} />}
          >
            {confirmLabel || (isDanger ? 'Delete' : 'Confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * Hook to manage confirmation dialog state
 */
export interface UseConfirmationOptions {
  title?: string;
  message?: ReactNode;
  type?: ConfirmationType;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface UseConfirmationReturn {
  /** Open the confirmation dialog */
  confirm: (options?: UseConfirmationOptions) => Promise<boolean>;
  /** Dialog props to spread on ConfirmationDialog */
  dialogProps: {
    opened: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title?: string;
    message?: ReactNode;
    type?: ConfirmationType;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
  };
}

export function useConfirmation(): UseConfirmationReturn {
  const [opened, setOpened] = useState(false);
  const [options, setOptions] = useState<UseConfirmationOptions>({});
  const [resolver, setResolver] = useState<((value: boolean) => void) | null>(null);

  const confirm = useCallback((opts?: UseConfirmationOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setOptions(opts || {});
      setResolver(() => resolve);
      setOpened(true);
    });
  }, []);

  const handleClose = useCallback(() => {
    setOpened(false);
    resolver?.(false);
    setResolver(null);
  }, [resolver]);

  const handleConfirm = useCallback(() => {
    setOpened(false);
    resolver?.(true);
    setResolver(null);
  }, [resolver]);

  return {
    confirm,
    dialogProps: {
      opened,
      onClose: handleClose,
      onConfirm: handleConfirm,
      ...options,
    },
  };
}

/**
 * Simple confirmation function for delete actions
 */
export async function confirmDelete(itemName: string): Promise<boolean> {
  return new Promise((resolve) => {
    const result = window.confirm(`Are you sure you want to delete "${itemName}"? This action cannot be undone.`);
    resolve(result);
  });
}

/**
 * Alert dialog (just information, no confirmation needed)
 */
export interface AlertDialogProps {
  readonly opened: boolean;
  readonly onClose: () => void;
  readonly title?: string;
  readonly message?: ReactNode;
  readonly type?: 'success' | 'error' | 'warning' | 'info';
}

export function AlertDialog(props: AlertDialogProps): JSX.Element {
  const { opened, onClose, title, message, type = 'info' } = props;

  const icons: Record<string, ReactNode> = {
    success: <IconCheck size={24} />,
    error: <IconX size={24} />,
    warning: <IconAlertTriangle size={24} />,
    info: <IconInfoCircle size={24} />,
  };

  const colors: Record<string, string> = {
    success: 'green',
    error: 'red',
    warning: 'yellow',
    info: 'blue',
  };

  const titles: Record<string, string> = {
    success: 'Success',
    error: 'Error',
    warning: 'Warning',
    info: 'Information',
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={title || titles[type]}
      size="sm"
      centered
    >
      <Stack gap="md">
        <Group wrap="nowrap" align="flex-start">
          <ThemeIcon size={48} radius="xl" variant="light" color={colors[type]}>
            {icons[type]}
          </ThemeIcon>
          <Text size="sm" style={{ flex: 1 }}>
            {message}
          </Text>
        </Group>

        <Group justify="flex-end">
          <Button onClick={onClose}>OK</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
