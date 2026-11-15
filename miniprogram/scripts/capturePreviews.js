const
{
    runNativeQa
} = require('./nativeQa');

async function capturePreviews()
{
    return runNativeQa();
}

if (require.main === module)
{
    capturePreviews().catch(function handleError(error)
    {
        process.stderr.write(error.stack + '\n');
        process.exitCode = 1;
    });
}

module.exports =
{
    capturePreviews
};
