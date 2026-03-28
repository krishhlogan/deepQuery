import { useState, useEffect, useCallback } from "react";
import { fetchDefaultPipeline, type PhaseConfig, type PipelineConfig, type PhaseType, type ProviderConfig } from "../lib/api";

const PHASE_TYPE_LABELS: Record<PhaseType, string> = {
  planner: "Planner",
  searcher: "Web Search",
  llm: "LLM",
  reflector: "Reflection",
};

export { PHASE_TYPE_LABELS };

export function usePipeline() {
  const [pipeline, setPipeline] = useState<PipelineConfig | null>(null);
  const [isDefault, setIsDefault] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDefaultPipeline()
      .then((p) => setPipeline(p))
      .finally(() => setLoading(false));
  }, []);

  const updatePhase = useCallback((id: string, changes: Partial<PhaseConfig>) => {
    setPipeline((prev) => {
      if (!prev) return prev;
      return {
        phases: prev.phases.map((p) => (p.id === id ? { ...p, ...changes } : p)),
      };
    });
    setIsDefault(false);
  }, []);

  const movePhase = useCallback((id: string, direction: "up" | "down") => {
    setPipeline((prev) => {
      if (!prev) return prev;
      const phases = [...prev.phases];
      const idx = phases.findIndex((p) => p.id === id);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= phases.length) return prev;
      [phases[idx], phases[swapIdx]] = [phases[swapIdx], phases[idx]];
      return { phases };
    });
    setIsDefault(false);
  }, []);

  const addPhase = useCallback(() => {
    const id = `custom_${Date.now()}`;
    const newPhase: PhaseConfig = {
      id,
      name: "Custom Phase",
      type: "llm",
      enabled: true,
      system_prompt: "You are a research assistant. Analyze the provided context and add your insights.",
    };
    setPipeline((prev) => prev ? { phases: [...prev.phases, newPhase] } : prev);
    setIsDefault(false);
  }, []);

  const removePhase = useCallback((id: string) => {
    setPipeline((prev) => {
      if (!prev) return prev;
      return { phases: prev.phases.filter((p) => p.id !== id) };
    });
    setIsDefault(false);
  }, []);

  const applyProviderToAll = useCallback((provider: ProviderConfig) => {
    setPipeline((prev) => {
      if (!prev) return prev;
      return {
        phases: prev.phases.map((p) =>
          p.type !== "searcher" ? { ...p, provider } : p
        ),
      };
    });
    setIsDefault(false);
  }, []);

  const resetToDefault = useCallback(() => {
    fetchDefaultPipeline().then((p) => {
      setPipeline(p);
      setIsDefault(true);
    });
  }, []);

  return {
    pipeline,
    isDefault,
    loading,
    updatePhase,
    movePhase,
    addPhase,
    removePhase,
    applyProviderToAll,
    resetToDefault,
  };
}
