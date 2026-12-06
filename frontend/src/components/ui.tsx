/** Shared primitives. Use these throughout features to keep interaction and styling consistent. */
import { Button as PatternFlyButton } from '@patternfly/react-core';
import type { ComponentProps, ReactNode } from 'react';
import { safeURL } from '../data/format';
export function Button(props: ComponentProps<typeof PatternFlyButton>) {
  return <PatternFlyButton variant="secondary" {...props} />;
}
export function GitHubLink({
  url,
  children,
  className,
  title,
  ...rest
}: {
  url?: string | null;
  children: ReactNode;
  className?: string;
  title?: string;
  'aria-label'?: string;
}) {
  return (
    <a
      href={safeURL(url)}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      title={title}
      {...rest}
    >
      {children}
    </a>
  );
}
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function CloseIcon() {
  return (
    <svg className="layout-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m4 4 8 8m0-8-8 8" />
    </svg>
  );
}
