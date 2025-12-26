# AGENTS.md - Coding Agent Guidelines

This document provides guidelines for AI coding agents working in the Medplum Provider repository.

## Build, Lint, and Test Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Type-check and build for production (`tsc && vite build`) |
| `npm run lint` | Run ESLint on the entire project |
| `npm run lint:fix` | Run ESLint with auto-fix |
| `npm test` | Run all tests once |
| `npm run test:coverage` | Run tests with coverage report |

### Running a Single Test

```bash
# Run a specific test file
npx vitest run src/components/Conditions/ConditionModal.test.tsx

# Run tests matching a pattern
npx vitest run --testNamePattern="renders correctly"

# Run tests in watch mode for a specific file
npx vitest src/components/Conditions/ConditionModal.test.tsx
```

### Environment Requirements

- Node.js: `^22.18.0 || >=24.2.0`
- Package Manager: `npm@10.9.4`

## Code Style Guidelines

### File Header

All source files must include the copyright header:

```typescript
// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
```

### Import Organization

Organize imports in this order:

1. External library imports (React, Mantine, Medplum)
2. Internal/local imports (relative paths)
3. CSS module imports (last)

```typescript
// External libraries
import { Box, Card, Stack, Title } from '@mantine/core';
import { createReference, getReferenceString } from '@medplum/core';
import type { Encounter, Patient, Task } from '@medplum/fhirtypes';
import { Loading, useMedplum, useResource } from '@medplum/react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';

// Internal imports
import { SAVE_TIMEOUT_MS } from '../../config/constants';
import { useEncounterChart } from '../../hooks/useEncounterChart';
import { showErrorNotification } from '../../utils/notifications';

// CSS imports
import classes from './Component.module.css';
```

### Type Imports

Use `import type` for type-only imports:

```typescript
import type { Encounter, Patient, Practitioner } from '@medplum/fhirtypes';
import type { JSX } from 'react';
```

### Naming Conventions

| Element | Convention | Example |
|---------|------------|---------|
| Components | PascalCase | `EncounterChart`, `TaskBoard` |
| Hooks | camelCase with `use` prefix | `useEncounter`, `usePatient` |
| Utility functions | camelCase | `createEncounter`, `showErrorNotification` |
| Constants | UPPER_SNAKE_CASE | `SAVE_TIMEOUT_MS`, `FHIR_ACT_REASON_SYSTEM` |
| Types/Interfaces | PascalCase | `EncounterChartProps`, `ConditionDialogProps` |
| Test files | `*.test.tsx` or `*.test.ts` | `ConditionModal.test.tsx` |
| CSS modules | `*.module.css` | `TaskBoard.module.css` |

### Component Patterns

Use function declarations or arrow functions with explicit `JSX.Element` return type:

```typescript
export function SignInPage(): JSX.Element {
  return <div>...</div>;
}

// Or arrow function
export const EncounterChart = (props: EncounterChartProps): JSX.Element => {
  return <div>...</div>;
};
```

### Props Interfaces

Use `readonly` for props and destructure in function body:

```typescript
export interface ConditionDialogProps {
  readonly patient: Patient;
  readonly encounter: Encounter;
  readonly onSubmit: (condition: Condition) => void;
}

export default function ConditionModal(props: ConditionDialogProps): JSX.Element {
  const { patient, encounter, onSubmit } = props;
  // ...
}
```

### Error Handling

Use `showErrorNotification()` from `@/utils/notifications`:

```typescript
import { showErrorNotification } from '../../utils/notifications';

// In async operations
fetchData().catch((err) => showErrorNotification(err));

// In try/catch blocks
try {
  const result = await updateResource(medplum, resource);
} catch (err) {
  showErrorNotification(err);
}
```

### Formatting (Prettier)

- Print width: 120 characters
- Single quotes
- Trailing commas: ES5 style

## Testing Guidelines

### Testing Stack

- Framework: Vitest
- Environment: jsdom
- Libraries: `@testing-library/react`, `@testing-library/user-event`
- Mocking: `@medplum/mock` (MockClient)

### Component Test Structure

```typescript
import { MantineProvider } from '@mantine/core';
import { MockClient } from '@medplum/mock';
import { MedplumProvider } from '@medplum/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';

describe('ComponentName', () => {
  let medplum: MockClient;

  beforeEach(() => {
    medplum = new MockClient();
    vi.clearAllMocks();
  });

  const setup = (props = {}) => {
    return render(
      <MemoryRouter>
        <MedplumProvider medplum={medplum}>
          <MantineProvider>
            <Component {...props} />
          </MantineProvider>
        </MedplumProvider>
      </MemoryRouter>
    );
  };

  test('renders correctly', async () => {
    setup();
    await waitFor(() => {
      expect(screen.getByText('Expected Text')).toBeInTheDocument();
    });
  });
});
```

### Hook Test Structure

```typescript
import { renderHook, waitFor } from '@testing-library/react';

describe('useHookName', () => {
  const wrapper = ({ children }) => (
    <MedplumProvider medplum={medplum}>{children}</MedplumProvider>
  );

  test('returns expected value', async () => {
    const { result } = renderHook(() => useHookName(), { wrapper });
    await waitFor(() => {
      expect(result.current).toBeDefined();
    });
  });
});
```

## Project Structure

```
src/
├── components/          # Reusable UI components (co-located tests)
├── config/              # Configuration constants
├── hooks/               # Custom React hooks
├── pages/               # Page-level components
├── test-utils/          # Testing utilities
├── types/               # TypeScript type definitions
├── utils/               # Utility functions
├── App.tsx              # Main app with routing
├── main.tsx             # Entry point
└── test.setup.ts        # Test configuration
```

## Key Dependencies

- **UI**: Mantine v8 (`@mantine/core`, `@mantine/hooks`, `@mantine/notifications`)
- **Medplum**: `@medplum/core`, `@medplum/react`, `@medplum/fhirtypes`
- **Routing**: React Router v7
- **Icons**: Tabler Icons (`@tabler/icons-react`)
- **Date/Time**: Day.js
- **Build**: Vite v7
- **React**: v19

## TypeScript Configuration

- Strict mode enabled
- ESNext target and module system
- React JSX transform (not classic)
- No JavaScript files allowed (`allowJs: false`)
- Bundler module resolution
