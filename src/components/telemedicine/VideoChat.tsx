// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Box,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconSend, IconX } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import type { ChatMessage } from '../../hooks/useDailyCall';

export interface VideoChatProps {
  readonly messages: ChatMessage[];
  readonly onSendMessage: (message: string) => void;
  readonly onClose: () => void;
  readonly onMessagesViewed: () => void;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' });
}

export function VideoChat(props: VideoChatProps): JSX.Element {
  const { messages, onSendMessage, onClose, onMessagesViewed } = props;
  const [inputValue, setInputValue] = useState('');
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onMessagesViewed();
  }, [onMessagesViewed]);

  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSend = useCallback(() => {
    if (!inputValue.trim()) return;
    onSendMessage(inputValue.trim());
    setInputValue('');
  }, [inputValue, onSendMessage]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  return (
    <Paper
      shadow="md"
      radius="md"
      p={0}
      style={{
        position: 'absolute',
        right: 16,
        bottom: 80,
        width: 320,
        height: 400,
        display: 'flex',
        flexDirection: 'column',
        zIndex: 100,
        overflow: 'hidden',
      }}
    >
      <Group justify="space-between" p="sm" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
        <Group gap="xs">
          <Text fw={600} size="sm">
            Chat
          </Text>
          {messages.length > 0 && (
            <Badge size="xs" variant="light">
              {messages.length}
            </Badge>
          )}
        </Group>
        <Tooltip label="Close chat">
          <ActionIcon variant="subtle" size="sm" onClick={onClose}>
            <IconX size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>

      <ScrollArea flex={1} p="sm" viewportRef={scrollAreaRef}>
        {messages.length === 0 ? (
          <Text c="dimmed" size="sm" ta="center" py="xl">
            No messages yet. Start the conversation!
          </Text>
        ) : (
          <Stack gap="xs">
            {messages.map((msg) => (
              <Box
                key={msg.id}
                style={{
                  alignSelf: msg.isLocal ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                }}
              >
                <Paper
                  p="xs"
                  radius="md"
                  style={{
                    backgroundColor: msg.isLocal
                      ? 'var(--mantine-color-blue-6)'
                      : 'var(--mantine-color-gray-1)',
                  }}
                >
                  {!msg.isLocal && (
                    <Text size="xs" fw={600} c="dimmed" mb={2}>
                      {msg.senderName}
                    </Text>
                  )}
                  <Text size="sm" c={msg.isLocal ? 'white' : 'dark'} style={{ wordBreak: 'break-word' }}>
                    {msg.message}
                  </Text>
                  <Text size="xs" c={msg.isLocal ? 'blue.1' : 'dimmed'} ta="right" mt={2}>
                    {formatTime(msg.timestamp)}
                  </Text>
                </Paper>
              </Box>
            ))}
          </Stack>
        )}
      </ScrollArea>

      <Box p="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
        <Group gap="xs">
          <TextInput
            ref={inputRef}
            flex={1}
            placeholder="Type a message..."
            value={inputValue}
            onChange={(e) => setInputValue(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            size="sm"
          />
          <Tooltip label="Send message">
            <ActionIcon
              variant="filled"
              color="blue"
              size="lg"
              onClick={handleSend}
              disabled={!inputValue.trim()}
            >
              <IconSend size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Box>
    </Paper>
  );
}
