import { Tag } from "@/components/Tag";
import {
  formatTimeLabel,
  fromProjectDateValue,
  fromProjectTimeValue,
} from "@/lib/projectDate";
import { ProjectFragment } from "@repo/graphql";
import {
  PROJECT_DATE_FORMAT,
  isProjectToday,
  untitledProjectName,
} from "@repo/lib";
import {
  Button,
  DateDisplay,
  DateDisplayRelative,
  Link,
  Popover,
  PopoverContent,
  PopoverMenuItem,
  PopoverSubMenu,
  PopoverTrigger,
  cn,
} from "@repo/ui";
import { MouseEvent, ReactNode } from "react";
import { IoCloudDoneOutline } from "react-icons/io5";
import { MdCoPresent } from "react-icons/md";
import { VscCopy, VscKebabVertical, VscScreenNormal } from "react-icons/vsc";

export type ProjectCardScreen = {
  id: string;
  name: string;
  currentProjectId?: string | null;
};

type ProjectCardProps = {
  project: ProjectFragment;
  linkHref: string;
  renderHref?: string;
  actions?: ReactNode;
  onLinkClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  screens?: ProjectCardScreen[];
  onAssignToScreen?: (screenId: string) => void;
  onDuplicate?: () => void;
  /** Names of categories that start new projects from this one */
  templateFor?: string[];
};

export const ProjectCard = ({
  project,
  linkHref,
  renderHref,
  actions,
  onLinkClick,
  screens,
  onAssignToScreen,
  onDuplicate,
  templateFor,
}: ProjectCardProps) => {
  const assignableScreens = onAssignToScreen ? (screens ?? []) : [];
  const hasMenu = !!renderHref || !!onDuplicate || assignableScreens.length > 0;
  const time = fromProjectTimeValue(project.targetTime);
  const isToday = isProjectToday(project.targetDate);
  const cloudIcon = project.cloudConnectionId && (
    <IoCloudDoneOutline className="shrink-0" />
  );

  return (
    <div
      key={project.id}
      className={cn(
        "project--project-card group",
        isToday &&
          "rounded-sm bg-blue-50 shadow-[inset_4px_0_0_var(--color-accent)] hover:bg-blue-100!",
      )}
      data-today={isToday || undefined}
      role="group"
      data-testid="project-card"
      data-project-slug={project.slug}
    >
      <div className="flex items-center gap-2 justify-between sm:justify-start">
        <Link
          href={linkHref}
          onClick={onLinkClick}
          className="project--project-card-main-link"
        >
          {project.targetDate ? (
            <>
              <div className="flex items-center gap-1.5">
                <DateDisplay
                  date={fromProjectDateValue(project.targetDate)}
                  formatToken={PROJECT_DATE_FORMAT}
                  className="text-sm font-bold sm:font-medium"
                />
                {time && (
                  <span className="text-sm text-secondary">
                    {formatTimeLabel(time)}
                  </span>
                )}
                {isToday && (
                  <span className="rounded-sm bg-red-500 px-2 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wide text-white">
                    Today
                  </span>
                )}
                {cloudIcon}
              </div>
              <p className="text-xs">{project.name}</p>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <p className="text-sm">
                {project.name !== ""
                  ? project.name
                  : untitledProjectName(project.createdAt)}
              </p>
              {cloudIcon}
            </div>
          )}
          <p className="text-xs text-tertiary">
            {[
              project.category?.name,
              templateFor && templateFor.length > 0
                ? `Default project for ${templateFor.join(", ")}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </Link>
        <div className="flex">
          {actions}
          {hasMenu && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  role="button"
                  aria-label="More options"
                  data-testid="project-card-menu"
                  className="text-tertiary hover:bg-blue-100 hover:text-accent opacity-100 md:opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100"
                >
                  <VscKebabVertical />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                hideArrow
                hideCloseButton
                className="w-64 p-1"
              >
                {renderHref && (
                  <PopoverMenuItem
                    label="Open renderer"
                    description="Show this project on a display"
                    icon={<MdCoPresent />}
                    href={renderHref}
                    isExternal
                  />
                )}
                {onDuplicate && (
                  <PopoverMenuItem
                    label="Duplicate project"
                    description="Create a copy of this project"
                    icon={<VscCopy />}
                    onClick={onDuplicate}
                  />
                )}
                {assignableScreens.length > 0 && (
                  <PopoverSubMenu
                    label="Assign to virtual screen"
                    icon={<VscScreenNormal />}
                    contentClassName="max-h-80 overflow-y-auto"
                  >
                    {assignableScreens.map((screen) => (
                      <PopoverMenuItem
                        key={screen.id}
                        label={screen.name}
                        description={
                          screen.currentProjectId === project.id
                            ? "Currently showing this project"
                            : undefined
                        }
                        disabled={screen.currentProjectId === project.id}
                        onClick={() => onAssignToScreen?.(screen.id)}
                      />
                    ))}
                  </PopoverSubMenu>
                )}
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>
      <div className="flex flex-col-reverse sm:flex-row gap-1 sm:gap-4 items-start sm:items-center">
        <div className="flex gap-1">
          {project.projectTags.nodes.map((projectTag, i) => (
            <Tag key={i} tag={projectTag.tag!} />
          ))}
        </div>
        <p className="text-primary text-xs text-right">
          Updated <DateDisplayRelative date={new Date(project.updatedAt)} />
        </p>
      </div>
    </div>
  );
};
