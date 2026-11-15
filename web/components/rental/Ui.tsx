'use client';
import type {ReactNode, ButtonHTMLAttributes} from 'react';
import {SketchIcon} from './Sketch';
export function PageHeading({eyebrow, title, description, children}: {eyebrow?: string; title: string; description?: string; children?: ReactNode})
{
    return <header className="page-heading">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="page-description">{description}</p>}{children}</header>;
}
export function Button({children, secondary = false, className = '', ...props}: ButtonHTMLAttributes<HTMLButtonElement> & {secondary?: boolean})
{
    return <button {...props} className={`button ${secondary ? 'button-secondary' : ''} ${className}`}>{children}</button>;
}
export function EmptyState({title, description, action}: {title: string; description?: string; action?: ReactNode})
{
    return <div className="empty-state"><SketchIcon name="bag" size={72}/><h2>{title}</h2>{description && <p>{description}</p>}{action}</div>;
}
export function ResourceState({loading, error, reload}: {loading: boolean; error: string; reload: () => void})
{
    return loading ? <div className="loading-note" role="status">正在翻开这一页…</div> : error ? <div className="callout" role="alert"><p>{error}</p><Button secondary onClick={reload}>再试一次</Button></div> : null;
}
