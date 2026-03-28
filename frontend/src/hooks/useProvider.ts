import { useState, useEffect, useCallback } from "react";
import {
  fetchProviders, fetchOllamaModels,
  type ProviderInfo, type ProviderConfig, type ProviderId,
} from "../lib/api";

export function useProvider() {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [selectedId, setSelectedId] = useState<ProviderId>("anthropic");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [apiKey, setApiKey] = useState<string>("");
  const [baseUrl, setBaseUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchProviders()
      .then((list) => {
        setProviders(list);
        // Auto-select first configured provider
        const first = list.find((p) => p.configured) ?? list[0];
        if (first) {
          setSelectedId(first.id);
          setSelectedModel(first.default_model);
          setBaseUrl(first.base_url ?? "");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const currentProvider = providers.find((p) => p.id === selectedId);

  const selectProvider = useCallback((id: ProviderId) => {
    setSelectedId(id);
    const info = providers.find((p) => p.id === id);
    if (info) {
      setSelectedModel(info.default_model);
      setBaseUrl(info.base_url ?? "");
    }
    setApiKey("");
  }, [providers]);

  const refreshOllamaModels = useCallback(async () => {
    const url = baseUrl || "http://localhost:11434";
    const models = await fetchOllamaModels(url);
    setProviders((prev) =>
      prev.map((p) =>
        p.id === "ollama"
          ? { ...p, models: models.length ? models : p.models, configured: models.length > 0 }
          : p
      )
    );
    if (models.length && selectedId === "ollama") setSelectedModel(models[0]);
  }, [baseUrl, selectedId]);

  // Build the ProviderConfig to send with requests
  const providerConfig: ProviderConfig | null = currentProvider
    ? {
        provider: selectedId,
        model: selectedModel,
        ...(apiKey ? { api_key: apiKey } : {}),
        ...(baseUrl ? { base_url: baseUrl } : {}),
      }
    : null;

  return {
    providers,
    loading,
    selectedId,
    selectedModel,
    apiKey,
    baseUrl,
    currentProvider,
    providerConfig,
    selectProvider,
    setSelectedModel,
    setApiKey,
    setBaseUrl,
    refreshOllamaModels,
  };
}
