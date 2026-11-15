import
{
    env
}
from 'cloudflare:workers';
import
{
    handleUpload
}
from '@/server/platform-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request)
{
    return handleUpload(request, env);
}
