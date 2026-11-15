import
{
    env
}
from 'cloudflare:workers';
import
{
    handleSession
}
from '@/server/platform-adapter';

export const dynamic = 'force-dynamic';

export async function GET(request: Request)
{
    return handleSession(request, env);
}

export async function POST(request: Request)
{
    return handleSession(request, env);
}
