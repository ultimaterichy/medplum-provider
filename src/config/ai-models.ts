// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

export type AIModelProvider = 'openai' | 'anthropic' | 'google' | 'grok' | 'groq' | 'openrouter' | 'local' | 'custom';

export interface AIModel {
  id: string;
  name: string;
  provider: AIModelProvider;
  endpoint?: string;
  apiKey?: string;
  enabled: boolean;
  isDefault?: boolean;
  maxTokens?: number;
  description?: string;
  isCustom?: boolean;
}

const STORAGE_KEY = 'ai-models-config';

const DEFAULT_MODELS: AIModel[] = [
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    enabled: true,
    isDefault: true,
    maxTokens: 128000,
    description: 'Most capable OpenAI model',
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    enabled: true,
    maxTokens: 128000,
    description: 'Fast and affordable OpenAI model',
  },
  {
    id: 'gpt-4-turbo',
    name: 'GPT-4 Turbo',
    provider: 'openai',
    enabled: false,
    maxTokens: 128000,
    description: 'GPT-4 Turbo with vision',
  },
  {
    id: 'claude-3-5-sonnet',
    name: 'Claude 3.5 Sonnet',
    provider: 'anthropic',
    enabled: false,
    maxTokens: 200000,
    description: 'Anthropic Claude 3.5 Sonnet',
  },
  {
    id: 'gemini-pro',
    name: 'Gemini Pro',
    provider: 'google',
    enabled: false,
    maxTokens: 32000,
    description: 'Google Gemini Pro',
  },
  {
    id: 'grok-2',
    name: 'Grok 2',
    provider: 'grok',
    enabled: false,
    maxTokens: 131072,
    description: 'xAI Grok 2 model',
  },
  {
    id: 'groq-llama3',
    name: 'Llama 3.3 70B (Groq)',
    provider: 'groq',
    enabled: false,
    maxTokens: 128000,
    description: 'Ultra-fast Llama 3.3 70B on Groq',
  },
  {
    id: 'openrouter-auto',
    name: 'OpenRouter Auto',
    provider: 'openrouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    enabled: false,
    description: 'OpenRouter auto-routing to best model',
  },
  {
    id: 'ollama-llama3',
    name: 'Llama 3 (Ollama)',
    provider: 'local',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    enabled: false,
    description: 'Local Llama 3 via Ollama',
  },
  {
    id: 'ollama-mistral',
    name: 'Mistral (Ollama)',
    provider: 'local',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    enabled: false,
    description: 'Local Mistral via Ollama',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    provider: 'local',
    endpoint: 'http://localhost:1234/v1/chat/completions',
    enabled: false,
    description: 'Local model via LM Studio',
  },
];

function loadModelsFromStorage(): AIModel[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {
    console.warn('Failed to load AI models from storage');
  }
  return [...DEFAULT_MODELS];
}

function saveModelsToStorage(models: AIModel[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(models));
  } catch {
    console.warn('Failed to save AI models to storage');
  }
}

let cachedModels: AIModel[] | null = null;

export function getAIModels(): AIModel[] {
  if (!cachedModels) {
    cachedModels = loadModelsFromStorage();
  }
  return cachedModels;
}

export function setAIModels(models: AIModel[]): void {
  cachedModels = models;
  saveModelsToStorage(models);
}

export function resetToDefaults(): AIModel[] {
  cachedModels = [...DEFAULT_MODELS];
  saveModelsToStorage(cachedModels);
  return cachedModels;
}

export function updateModel(modelId: string, updates: Partial<AIModel>): void {
  const models = getAIModels();
  const index = models.findIndex((m) => m.id === modelId);
  if (index !== -1) {
    models[index] = { ...models[index], ...updates };
    setAIModels(models);
  }
}

export function addModel(model: AIModel): void {
  const models = getAIModels();
  models.push({ ...model, isCustom: true });
  setAIModels(models);
}

export function removeModel(modelId: string): void {
  const models = getAIModels().filter((m) => m.id !== modelId);
  setAIModels(models);
}

export function setDefaultModel(modelId: string): void {
  const models = getAIModels().map((m) => ({
    ...m,
    isDefault: m.id === modelId,
  }));
  setAIModels(models);
}

export function getEnabledModels(): AIModel[] {
  return getAIModels().filter((m) => m.enabled);
}

export function getDefaultModel(): AIModel {
  const models = getAIModels();
  return models.find((m) => m.isDefault && m.enabled) || models.find((m) => m.enabled) || models[0];
}

export function getModelById(id: string): AIModel | undefined {
  return getAIModels().find((m) => m.id === id);
}

export function getModelsForSelect(): { value: string; label: string }[] {
  return getAIModels()
    .filter((m) => m.enabled)
    .map((m) => ({
      value: m.id,
      label: m.name,
    }));
}

export function isLocalModel(modelId: string): boolean {
  const model = getModelById(modelId);
  return model?.provider === 'local';
}

export function getModelEndpoint(modelId: string): string | undefined {
  const model = getModelById(modelId);
  return model?.endpoint;
}

export const PROVIDER_OPTIONS: { value: AIModelProvider; label: string }[] = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'google', label: 'Google' },
  { value: 'grok', label: 'Grok (xAI)' },
  { value: 'groq', label: 'Groq' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'local', label: 'Local (Ollama/LM Studio)' },
  { value: 'custom', label: 'Custom API' },
];

export const PROVIDER_ENDPOINTS: Record<AIModelProvider, string> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
  google: 'https://generativelanguage.googleapis.com/v1beta/models',
  grok: 'https://api.x.ai/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  local: 'http://localhost:11434/v1/chat/completions',
  custom: '',
};
