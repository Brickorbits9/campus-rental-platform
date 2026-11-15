'use client';
import {createContext, useContext, useEffect, useState, useCallback} from 'react';
import {call, type Entity, type Session} from './client';

export type PlatformContext = {session: Session; refreshSession: () => Promise<void>; navigate: (path: string) => void; guard: () => boolean; notify: (message: string) => void};
export const Platform = createContext<PlatformContext | null>(null);
export function usePlatform()
{
    const value = useContext(Platform);
    if (!value) throw new Error('页面上下文尚未就绪');
    return value;
}
export function useResource(action: string, payload: Entity = {})
{
    const [data, setData] = useState<Entity | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [version, setVersion] = useState(0);
    const key = JSON.stringify(payload);
    const reload = useCallback(() => setVersion(value => value + 1), []);
    useEffect(() =>
    {
        let active = true;
        setLoading(true);
        setError('');
        call(action, JSON.parse(key)).then(result => {if (active) setData(result);}).catch(reason => {if (active) setError(reason.message);}).finally(() => {if (active) setLoading(false);});
        return () => {active = false;};
    }, [action, key, version]);
    return {data, error, loading, reload};
}
