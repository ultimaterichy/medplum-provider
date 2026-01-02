// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Center, Loader, Stack, Text } from '@mantine/core';
import type { JSX } from 'react';

export interface LoadingSpinnerProps {
  /** Size of the spinner */
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Loading message to display */
  readonly message?: string;
  /** Whether to center the spinner in its container */
  readonly centered?: boolean;
  /** Whether to take full height of container */
  readonly fullHeight?: boolean;
  /** Color of the spinner */
  readonly color?: string;
}

/**
 * Consistent loading spinner component used throughout the application.
 * Provides visual feedback during async operations.
 */
export function LoadingSpinner(props: LoadingSpinnerProps): JSX.Element {
  const {
    size = 'md',
    message,
    centered = true,
    fullHeight = false,
    color = 'blue',
  } = props;

  const content = (
    <Stack align="center" gap="sm">
      <Loader size={size} color={color} />
      {message && (
        <Text size="sm" c="dimmed">
          {message}
        </Text>
      )}
    </Stack>
  );

  if (centered) {
    return (
      <Center h={fullHeight ? '100%' : undefined} mih={fullHeight ? 200 : undefined}>
        {content}
      </Center>
    );
  }

  return content;
}

/**
 * Full-page loading overlay
 */
export interface LoadingOverlayProps {
  /** Whether the overlay is visible */
  readonly visible: boolean;
  /** Loading message */
  readonly message?: string;
}

export function LoadingOverlay(props: LoadingOverlayProps): JSX.Element | null {
  const { visible, message = 'Loading...' } = props;

  if (!visible) return null;

  return (
    <Center
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        zIndex: 1000,
      }}
    >
      <LoadingSpinner size="lg" message={message} />
    </Center>
  );
}

/**
 * Inline loading indicator for buttons and small spaces
 */
export interface InlineLoaderProps {
  /** Whether loading is active */
  readonly loading?: boolean;
  /** Content to show when not loading */
  readonly children: React.ReactNode;
}

export function InlineLoader(props: InlineLoaderProps): JSX.Element {
  const { loading, children } = props;

  if (loading) {
    return <Loader size="xs" />;
  }

  return <>{children}</>;
}
