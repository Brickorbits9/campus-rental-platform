import
{
    env
}
from 'cloudflare:workers';
import
{
    handleFile
}
from '@/server/platform-adapter';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context:
{
    params: Promise <
    {
        path: string[]
    } >
})
{
    return handleFile(request, (await context.params).path, env);
}
