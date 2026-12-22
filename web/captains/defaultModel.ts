import type {
  ModelSelection,
  ProjectId,
  ProviderInstanceId,
  ServerSettings,
} from "@t3tools/contracts";
import { createModelSelection, pickModelSelection } from "@t3tools/shared/model";
import {
  resolveProjectSettings,
  type LegacyProjectSettingsFields,
} from "@t3tools/shared/projectSettings";

import type { ProviderInstanceEntry } from "../../providerInstances";

/** The project's saved model, then the saved default, then any model that can run. */
export function captainDefaultModel(
  settings: ServerSettings,
  project: (LegacyProjectSettingsFields & { readonly id: ProjectId }) | null,
  entries: readonly ProviderInstanceEntry[],
): ModelSelection | null {
  const available = entries.filter(
    (entry) =>
      entry.enabled &&
      entry.installed &&
      entry.isAvailable &&
      entry.snapshot.auth.status !== "unauthenticated",
  );
  const configured = resolveProjectSettings(settings, project?.id ?? null, project).settings
    .defaultModelSelection;
  for (const selection of [configured, settings.defaultModelSelection]) {
    if (
      selection &&
      available.some(
        (entry) =>
          entry.instanceId === selection.instanceId &&
          entry.models.find((model) => model.slug === selection.model)?.isLegacy !== true,
      )
    )
      return selection;
  }
  const models = available.flatMap((entry) =>
    entry.models
      .filter((model) => !model.isLegacy)
      .map((model) => ({ instanceId: entry.instanceId, model })),
  );
  const fallback = models.find(({ model }) => model.isDefault) ?? models[0];
  return fallback ? { instanceId: fallback.instanceId, model: fallback.model.slug } : null;
}

/** The reasoning these models start a captain with; any other model starts at its own default. */
const START_REASONING: Record<string, { id: string; value: string }> = {
  "claude-opus-5-6": { id: "effort", value: "medium" },
  "gpt-6.3-astra": { id: "reasoningEffort", value: "medium" },
  "zai/glm-5.4": { id: "thinking", value: "max" },
};

export function startModel(
  current: ModelSelection,
  instanceId: ProviderInstanceId,
  model: string,
): ModelSelection {
  const next = pickModelSelection(current, instanceId, model);
  const reasoning = START_REASONING[model];
  return next === current || !reasoning
    ? next
    : createModelSelection(instanceId, model, [reasoning]);
}
