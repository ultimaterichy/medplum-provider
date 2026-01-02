// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Box,
  Button,
  Checkbox,
  Group,
  Menu,
  Pagination,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import {
  IconChevronDown,
  IconColumns,
  IconFilter,
  IconPlus,
  IconRefresh,
} from '@tabler/icons-react';
import type { JSX, ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';

export interface DataTableColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  filterable?: boolean;
  width?: number | string;
  render?: (item: T, index: number) => ReactNode;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (item: T) => string;
  loading?: boolean;
  onNewClick?: () => void;
  newButtonLabel?: string;
  onRefresh?: () => void;
  onRowClick?: (item: T) => void;
  pageSize?: number;
  emptyMessage?: string;
  showFieldsToggle?: boolean;
  showFiltersToggle?: boolean;
  selectable?: boolean;
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  renderRowActions?: (item: T) => ReactNode;
  actionsColumnWidth?: number;
}

export function DataTable<T>(props: DataTableProps<T>): JSX.Element {
  const {
    data,
    columns,
    keyExtractor,
    loading = false,
    onNewClick,
    newButtonLabel = 'New...',
    onRefresh,
    onRowClick,
    pageSize = 20,
    emptyMessage = 'No data found',
    showFieldsToggle = true,
    showFiltersToggle = true,
    selectable = false,
    selectedKeys = new Set(),
    onSelectionChange,
    renderRowActions,
    actionsColumnWidth = 100,
  } = props;

  const [currentPage, setCurrentPage] = useState(1);
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(
    new Set(columns.map((c) => c.key))
  );
  const [showFilters, setShowFilters] = useState(false);

  const totalPages = Math.ceil(data.length / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, data.length);
  const paginatedData = useMemo(
    () => data.slice(startIndex, endIndex),
    [data, startIndex, endIndex]
  );

  const activeColumns = useMemo(
    () => columns.filter((c) => visibleColumns.has(c.key)),
    [columns, visibleColumns]
  );

  const handleToggleColumn = useCallback((key: string) => {
    setVisibleColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 1) next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    if (!onSelectionChange) return;
    const allKeys = new Set(paginatedData.map(keyExtractor));
    const allSelected = paginatedData.every((item) =>
      selectedKeys.has(keyExtractor(item))
    );
    if (allSelected) {
      onSelectionChange(new Set());
    } else {
      onSelectionChange(allKeys);
    }
  }, [paginatedData, keyExtractor, selectedKeys, onSelectionChange]);

  const handleSelectRow = useCallback(
    (key: string) => {
      if (!onSelectionChange) return;
      const next = new Set(selectedKeys);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      onSelectionChange(next);
    },
    [selectedKeys, onSelectionChange]
  );

  const allSelected =
    paginatedData.length > 0 &&
    paginatedData.every((item) => selectedKeys.has(keyExtractor(item)));

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Group gap="xs">
          {showFieldsToggle && (
            <Menu shadow="md" width={200}>
              <Menu.Target>
                <Button
                  variant="subtle"
                  size="sm"
                  leftSection={<IconColumns size={16} />}
                  rightSection={<IconChevronDown size={14} />}
                >
                  Fields
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {columns.map((col) => (
                  <Menu.Item
                    key={col.key}
                    onClick={() => handleToggleColumn(col.key)}
                    leftSection={
                      <Checkbox
                        size="xs"
                        checked={visibleColumns.has(col.key)}
                        onChange={() => {}}
                        styles={{ input: { cursor: 'pointer' } }}
                      />
                    }
                  >
                    {col.label}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
          )}

          {showFiltersToggle && (
            <Button
              variant={showFilters ? 'light' : 'subtle'}
              size="sm"
              leftSection={<IconFilter size={16} />}
              onClick={() => setShowFilters(!showFilters)}
            >
              Filters
            </Button>
          )}

          {onNewClick && (
            <Button
              variant="subtle"
              size="sm"
              leftSection={<IconPlus size={16} />}
              onClick={onNewClick}
            >
              {newButtonLabel}
            </Button>
          )}
        </Group>

        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {data.length === 0
              ? '0 items'
              : `${startIndex + 1}-${endIndex} of ${data.length}`}
          </Text>
          {onRefresh && (
            <Tooltip label="Refresh">
              <ActionIcon variant="subtle" onClick={onRefresh} loading={loading}>
                <IconRefresh size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {showFilters && (
        <Group gap="xs" p="xs" bg="gray.0" style={{ borderRadius: 4 }}>
          <Text size="sm" c="dimmed">
            Filters: (coming soon)
          </Text>
        </Group>
      )}

      <Box style={{ overflowX: 'auto' }}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              {selectable && (
                <Table.Th w={40}>
                  <Checkbox
                    size="xs"
                    checked={allSelected}
                    indeterminate={
                      selectedKeys.size > 0 &&
                      selectedKeys.size < paginatedData.length &&
                      !allSelected
                    }
                    onChange={handleSelectAll}
                  />
                </Table.Th>
              )}
              {activeColumns.map((col) => (
                <Table.Th key={col.key} w={col.width}>
                  {col.label}
                </Table.Th>
              ))}
              {renderRowActions && <Table.Th w={actionsColumnWidth}>Actions</Table.Th>}
            </Table.Tr>
            {showFilters && (
              <Table.Tr>
                {selectable && <Table.Th />}
                {activeColumns.map((col) => (
                  <Table.Th key={`filter-${col.key}`}>
                    {col.filterable && (
                      <Text size="xs" c="dimmed">
                        no filters
                      </Text>
                    )}
                  </Table.Th>
                ))}
                {renderRowActions && <Table.Th />}
              </Table.Tr>
            )}
          </Table.Thead>
          <Table.Tbody>
            {paginatedData.length === 0 ? (
              <Table.Tr>
                <Table.Td
                  colSpan={
                    activeColumns.length +
                    (selectable ? 1 : 0) +
                    (renderRowActions ? 1 : 0)
                  }
                >
                  <Text ta="center" c="dimmed" py="xl">
                    {loading ? 'Loading...' : emptyMessage}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ) : (
              paginatedData.map((item, index) => {
                const key = keyExtractor(item);
                return (
                  <Table.Tr
                    key={key}
                    onClick={onRowClick ? () => onRowClick(item) : undefined}
                    style={onRowClick ? { cursor: 'pointer' } : undefined}
                  >
                    {selectable && (
                      <Table.Td onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          size="xs"
                          checked={selectedKeys.has(key)}
                          onChange={() => handleSelectRow(key)}
                        />
                      </Table.Td>
                    )}
                    {activeColumns.map((col) => (
                      <Table.Td key={`${key}-${col.key}`}>
                        {col.render
                          ? col.render(item, startIndex + index)
                          : String((item as Record<string, unknown>)[col.key] ?? '')}
                      </Table.Td>
                    ))}
                    {renderRowActions && (
                      <Table.Td onClick={(e) => e.stopPropagation()}>
                        {renderRowActions(item)}
                      </Table.Td>
                    )}
                  </Table.Tr>
                );
              })
            )}
          </Table.Tbody>
        </Table>
      </Box>

      {totalPages > 1 && (
        <Group justify="center" mt="sm">
          <Pagination
            value={currentPage}
            onChange={setCurrentPage}
            total={totalPages}
            size="sm"
          />
        </Group>
      )}
    </Stack>
  );
}
