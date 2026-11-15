import
{
    build
}
from 'esbuild';
import path from 'node:path';
import
{
    fileURLToPath
}
from 'node:url';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const miniProgramRoot = path.resolve(webRoot, '..', 'miniprogram');
await build(
{
    stdin:
    {
        contents: "import service from './cloudfunctions/platform/service.js'; import repository from './miniprogram/services/memoryRepository.js'; import seed from './miniprogram/services/demoSeed.js'; export const createService = service.createService; export const createMemoryRepository = repository.createMemoryRepository; export const createDemoSeed = seed.createDemoSeed;",
        resolveDir: miniProgramRoot,
        sourcefile: 'platform-entry.js'
    },
    outfile: path.join(webRoot, 'server/platform.generated.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minifyWhitespace: true,
    legalComments: 'none'
});
process.stdout.write('校园租赁业务已同步至网站服务端\n');
