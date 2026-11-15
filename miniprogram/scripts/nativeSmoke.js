const path = require('node:path');
const assert = require('node:assert/strict');
const automator = require('miniprogram-automator');
const
{
    readHome,
    resolveDeliveryPaths
} = require('./nativeQa');

async function runNativeSmoke()
{
    const output = resolveDeliveryPaths();
    let miniProgram;
    try
    {
        try
        {
            miniProgram = await automator.connect(
            {
                wsEndpoint: 'ws://127.0.0.1:9420'
            });
        }
        catch (error)
        {
            miniProgram = await automator.launch(
            {
                projectPath: path.resolve(__dirname, '..'),
                cliPath: '/Applications/wechatwebdevtools.app/Contents/MacOS/cli',
                timeout: 45000,
                trustProject: true,
                port: 9420
            });
        }
        const exceptions = [];
        miniProgram.on('exception', function recordException(error)
        {
            exceptions.push(String(error.message || error));
        });
        const home = await readHome(miniProgram);
        await miniProgram.screenshot(
        {
            path: path.join(output.previewPath, '00_首页只读检查.png')
        });
        assert.equal(exceptions.length, 0, exceptions.join('\n'));
        const result =
        {
            page: home.page.path,
            itemIds: home.data.items.map(function itemId(item)
            {
                return item.id;
            }),
            verified: Boolean(home.data.verified),
            businessWritesPerformed: false,
            exceptions
        };
        process.stdout.write(JSON.stringify(result) + '\n');
        return result;
    }
    finally
    {
        if (miniProgram) await miniProgram.disconnect();
    }
}

if (require.main === module)
{
    runNativeSmoke().catch(function handleError(error)
    {
        process.stderr.write(error.stack + '\n');
        process.exitCode = 1;
    });
}

module.exports =
{
    runNativeSmoke
};
