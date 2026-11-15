import
{
    env
}
from 'cloudflare:workers';
import
{
    handlePlatform
}
from '@/server/platform-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request)
{
    return handlePlatform(request, env);
}
