import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";

import { ProjectFavicon } from "../ProjectFavicon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** The sidebar's own lookups, by "<environment>:<project>". */
export interface ProjectLookups {
  readonly projectByKey: ReadonlyMap<string, EnvironmentProject>;
  readonly fallbacksByKey: ReadonlyMap<string, ReadonlyArray<EnvironmentProject>>;
  readonly nameByKey: ReadonlyMap<string, string>;
}

const SHOWN = 3;

/**
 * The projects inside a folded group, most used first and muted until you point at the
 * heading. Threads without a project add nothing. */
export function GroupProjects(props: {
  readonly members: ReadonlyArray<EnvironmentThreadShell>;
  readonly lookups: ProjectLookups;
}) {
  const { projectByKey, fallbacksByKey, nameByKey } = props.lookups;
  // By name: one project can have a copy on each machine.
  const byName = new Map<string, { key: string; project: EnvironmentProject; count: number }>();
  for (const { environmentId, projectId } of props.members) {
    const key = `${environmentId}:${projectId}`;
    const project = projectByKey.get(key);
    if (!project || project.isScratch) continue;
    const name = nameByKey.get(key) ?? project.title;
    const seen = byName.get(name);
    if (seen) seen.count += 1;
    else byName.set(name, { key, project, count: 1 });
  }
  if (byName.size === 0) return null;
  const projects = [...byName].toSorted(([, a], [, b]) => b.count - a.count);
  return (
    <SharedTooltipTrigger
      label={projects.map(([name]) => name).join(", ")}
      render={
        <span
          data-group-projects
          className="flex shrink-0 items-center gap-1.5 opacity-65 saturate-50 transition-[opacity,filter] group-hover/thread-group:opacity-100 group-hover/thread-group:saturate-100"
        />
      }
    >
      {projects.slice(0, SHOWN).map(([name, { key, project }]) => (
        <ProjectFavicon
          key={name}
          project={project}
          fallbackProjects={fallbacksByKey.get(key) ?? []}
          className="size-4 shrink-0"
        />
      ))}
    </SharedTooltipTrigger>
  );
}
