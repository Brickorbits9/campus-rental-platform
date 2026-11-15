export type Entity = Record<string, any>;
export type DemoRole = 'guest' | 'pending' | 'borrower';
export type Session = { user: Entity | null; role: DemoRole; demo: boolean };

async function readResponse(response: Response): Promise<Entity>
{
    const body = await response.json() as Entity;
    if (!response.ok || body.error) throw new Error(body.error?.message || body.message || '暂时没有连接上，请重试。');
    return body;
}

export async function call(action: string, payload: Entity = {})
{
    return readResponse(await fetch('/api/platform', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action, payload})}));
}

export async function getSession(): Promise<Session>
{
    return readResponse(await fetch('/api/session', {cache: 'no-store'})) as Promise<Session>;
}

export async function setDemoRole(role: DemoRole): Promise<Session>
{
    return readResponse(await fetch('/api/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({role})})) as Promise<Session>;
}

export async function uploadFile(file: File, kind = 'item'): Promise<string>
{
    const data = new FormData();
    data.set('file', file);
    data.set('kind', kind);
    const result = await readResponse(await fetch('/api/upload', {method: 'POST', body: data}));
    return result.fileId;
}

export function money(cents?: number | null)
{
    return cents === undefined || cents === null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0);
}

export function dateLabel(value?: number)
{
    return value ? new Intl.DateTimeFormat('zh-CN', {month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai'}).format(new Date(value)) : '尚未安排';
}
