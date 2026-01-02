// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Card, Center, Code, Collapse, Group, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle, IconChevronDown, IconChevronUp, IconRefresh } from '@tabler/icons-react';
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

export interface ErrorBoundaryProps {
  /** Child components to render */
  readonly children: ReactNode;
  /** Fallback component to render on error */
  readonly fallback?: ReactNode;
  /** Callback when an error occurs */
  readonly onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** Whether to show error details (for development) */
  readonly showDetails?: boolean;
  /** Custom error title */
  readonly title?: string;
  /** Custom error message */
  readonly message?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showStackTrace: boolean;
}

/**
 * Error boundary component that catches JavaScript errors anywhere in the
 * child component tree and displays a fallback UI.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      showStackTrace: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    this.props.onError?.(error, errorInfo);
    
    // Log to console in development
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  handleReset = (): void => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      showStackTrace: false,
    });
  };

  handleReload = (): void => {
    window.location.reload();
  };

  toggleStackTrace = (): void => {
    this.setState((prev) => ({ showStackTrace: !prev.showStackTrace }));
  };

  render(): ReactNode {
    const { children, fallback, showDetails = false, title, message } = this.props;
    const { hasError, error, errorInfo, showStackTrace } = this.state;

    if (hasError) {
      // Use custom fallback if provided
      if (fallback) {
        return fallback;
      }

      // Default error UI
      return (
        <Center mih={300} p="xl">
          <Card withBorder shadow="sm" padding="xl" radius="md" maw={600} w="100%">
            <Stack align="center" gap="md">
              <IconAlertTriangle size={48} color="var(--mantine-color-red-6)" />
              
              <Title order={3} ta="center">
                {title || 'Something went wrong'}
              </Title>
              
              <Text c="dimmed" ta="center">
                {message || 'An unexpected error occurred. Please try again or contact support if the problem persists.'}
              </Text>

              {showDetails && error && (
                <Card withBorder w="100%" bg="red.0">
                  <Text size="sm" c="red.8" fw={500}>
                    {error.name}: {error.message}
                  </Text>
                </Card>
              )}

              <Group>
                <Button
                  variant="light"
                  leftSection={<IconRefresh size={16} />}
                  onClick={this.handleReset}
                >
                  Try Again
                </Button>
                <Button
                  variant="outline"
                  onClick={this.handleReload}
                >
                  Reload Page
                </Button>
              </Group>

              {showDetails && errorInfo && (
                <>
                  <Button
                    variant="subtle"
                    size="xs"
                    rightSection={showStackTrace ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
                    onClick={this.toggleStackTrace}
                  >
                    {showStackTrace ? 'Hide' : 'Show'} Technical Details
                  </Button>
                  
                  <Collapse in={showStackTrace}>
                    <Code block style={{ maxHeight: 200, overflow: 'auto', fontSize: 10 }}>
                      {error?.stack}
                      {'\n\nComponent Stack:\n'}
                      {errorInfo.componentStack}
                    </Code>
                  </Collapse>
                </>
              )}
            </Stack>
          </Card>
        </Center>
      );
    }

    return children;
  }
}

/**
 * Higher-order component to wrap a component with an error boundary
 */
export function withErrorBoundary<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  errorBoundaryProps?: Omit<ErrorBoundaryProps, 'children'>
): React.ComponentType<P> {
  const displayName = WrappedComponent.displayName || WrappedComponent.name || 'Component';

  const ComponentWithErrorBoundary = (props: P) => (
    <ErrorBoundary {...errorBoundaryProps}>
      <WrappedComponent {...props} />
    </ErrorBoundary>
  );

  ComponentWithErrorBoundary.displayName = `withErrorBoundary(${displayName})`;

  return ComponentWithErrorBoundary;
}
