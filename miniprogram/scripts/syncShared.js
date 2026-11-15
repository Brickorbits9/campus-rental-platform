const fs = require('node:fs');
const path = require('node:path');

const projectPath = path.resolve(__dirname, '..');
const sourcePath = path.join(projectPath, 'cloudfunctions/platform');
const outputPath = path.join(projectPath, 'miniprogram/services/platform');

function copySource(source, target)
{
    const entry = fs.statSync(source);
    if (entry.isDirectory())
    {
        fs.mkdirSync(target,
        {
            recursive: true
        });
        for (const name of fs.readdirSync(source))
        {
            copySource(path.join(source, name), path.join(target, name));
        }
        return;
    }
    if (source.endsWith('.js'))
    {
        const content = fs.readFileSync(source, 'utf8');
        if (/require\(['"](?:node:|crypto|fs|path|http|https|wx-server-sdk)/.test(content))
        {
            throw new Error('共享业务模块含服务端专属依赖: ' + source);
        }
        fs.copyFileSync(source, target);
    }
}

fs.mkdirSync(outputPath,
{
    recursive: true
});
for (const name of ['service.js', 'domain'])
{
    const filePath = path.join(sourcePath, name);
    if (!fs.existsSync(filePath))
    {
        throw new Error('业务模块尚未生成: ' + name);
    }
    copySource(filePath, path.join(outputPath, name));
}
process.stdout.write('共享业务逻辑已同步到小程序本地演示环境\n');
