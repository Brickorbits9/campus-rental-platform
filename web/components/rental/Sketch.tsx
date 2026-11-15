import type {CSSProperties} from 'react';
const paths: Record<string, string[]> =
{
    camera: ['M5 9 8 5 17 5 20 9 26 9 27 25 3 26 3 10Z','M20 17C20 24 10 24 10 17S20 10 20 17Z','M23 12 24 12'],
    search: ['M20 13C20 23 5 23 5 13S20 3 20 13Z','M18 20 27 28'],
    user: ['M21 10C21 18 11 18 11 10S21 3 21 10Z','M5 28C4 15 28 15 27 28'],
    bag: ['M5 10 26 9 28 28 3 27Z','M10 12C8 0 23 0 21 12'],
    arrow: ['M3 16C11 15 18 16 27 15','M20 8 28 15 21 23'],
    back: ['M29 16 5 16','M12 8 4 16 12 24'],
    calendar: ['M4 8 28 7 28 28 4 28Z','M10 3 10 12','M22 3 22 11','M5 15 27 15','M11 20 13 20','M20 20 22 20'],
    check: ['M5 16 12 24 27 7'],
    close: ['M7 6 25 26','M25 6 7 26'],
    plus: ['M16 5 16 27','M5 16 27 16'],
    upload: ['M16 22 16 4','M9 11 16 4 23 11','M4 20 4 28 28 28 28 20'],
    shield: ['M16 3 28 8 26 21C24 27 19 30 16 31 7 26 4 22 4 8Z','M10 16 15 21 23 12'],
    mail: ['M3 8 29 7 28 26 3 26Z','M4 9 16 19 28 8'],
    book: ['M16 7C10 3 4 6 3 7L3 28C8 25 12 25 16 28 22 25 26 25 29 28L29 7C24 4 20 4 16 7Z','M16 7 16 28'],
    headphones: ['M4 21 4 16C3 0 29 0 28 16L28 23','M4 16 9 16 9 26 3 25Z','M23 16 28 16 29 25 23 26Z'],
    leaf: ['M4 29C5 14 14 3 29 4 30 21 18 30 4 29Z','M5 28 23 10'],
    play: ['M10 5 27 16 9 28Z'],
    laptop: ['M6 5 26 6 25 22 7 22Z','M6 23 2 28 30 28 26 23'],
    tent: ['M3 28 15 4 30 28Z','M15 4 15 28','M10 28 15 17 22 28'],
    heart: ['M16 28C-9 10 9-1 16 10 23-1 42 9 16 28Z'],
    note: ['M7 3 27 4 26 29 5 28Z','M11 10 22 10','M11 16 21 16','M11 22 18 22'],
    sun: ['M23 16C24 26 8 27 8 16S23 6 23 16Z','M16 1 16 5','M16 27 16 31','M1 16 5 16','M27 16 31 16','M5 5 8 8','M25 25 28 28'],
    bell: ['M7 21 8 12C8 2 24 2 24 12L26 23 5 23Z','M12 27C15 31 19 30 21 27'],
    chat: ['M3 5 29 6 28 23 15 23 7 29 8 23 3 23Z','M9 12 23 12','M9 17 19 17'],
    ticket: ['M4 5 28 5 28 12C20 13 20 20 28 21L28 28 4 28 4 21C12 20 12 13 4 12Z','M18 8 18 11','M18 15 18 18','M18 22 18 25'],
    clock: ['M29 16C29 34 3 33 3 16S29-1 29 16Z','M16 7 16 17 23 21'],
    photo: ['M4 7 28 6 28 28 3 27Z','M4 23 12 15 19 22 24 17 28 22','M22 12 22 13'],
    lock: ['M7 14 26 13 26 29 6 29Z','M11 13C6-1 27-1 22 13','M16 19 16 23']
};
export function SketchIcon({name = 'camera', size = 28, className = '', style}: {name?: string; size?: number; className?: string; style?: CSSProperties})
{
    return <svg className={`sketch-icon ${className}`} width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{(paths[name] || paths.note).map((d, index) => <path d={d} key={index}/>)}</svg>;
}
export function BrandMark({size = 40}: {size?: number})
{
    return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M4 31C11 19 24 4 32 11C42 21 18 43 17 33C16 25 36 17 44 25"/></svg>;
}
export function HeroDrawing()
{
    return <img className="hero-drawing" src="/illustrations/campus-sharing.webp" alt="两位同学在校园里分享相机的原创手绘插画" width="1536" height="1024" fetchPriority="high"/>;
}
