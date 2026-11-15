const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const childProcess = require('node:child_process');

const projectPath = path.resolve(__dirname, '..');
const deliveryPath = process.env.CAMPUS_DELIVERY_PATH || '/Users/brickchen/Desktop/校园租赁平台_项目资料/校园租赁平台_软件交付/真实设备与负责人后台';
const sourcePath = path.join(deliveryPath, '微信小程序源码');
const archivePath = path.join(deliveryPath, '校园租赁平台_真实设备与负责人后台.zip');
const designPath = process.env.CAMPUS_DESIGN_PATH || '/Users/brickchen/Desktop/校园租赁平台_项目资料/校园租赁平台_界面设计';
const allowedEntries = ['miniprogram', 'cloudfunctions', 'scripts', 'tests', 'package.json', 'package-lock.json', 'project.config.json', '.gitignore', 'README.md'];
const excludedEntries = new Set(['node_modules', '__pycache__', '.DS_Store', 'project.private.config.json', '.cache', '.env']);

function copyEntry(source, target)
{
    if (path.resolve(source) === path.resolve(target))
    {
        return;
    }
    const name = path.basename(source);
    if (excludedEntries.has(name) || name.startsWith('.env.') && name !== '.env.example')
    {
        return;
    }
    const info = fs.lstatSync(source);
    if (info.isSymbolicLink())
    {
        throw new Error('交付源码不包含符号链接: ' + source);
    }
    if (info.isDirectory())
    {
        fs.mkdirSync(target,
        {
            recursive: true
        });
        for (const entry of fs.readdirSync(source))
        {
            copyEntry(path.join(source, entry), path.join(target, entry));
        }
        return;
    }
    fs.copyFileSync(source, target);
}

fs.mkdirSync(deliveryPath,
{
    recursive: true
});
fs.mkdirSync(path.join(deliveryPath, '说明'),
{
    recursive: true
});
for (const entry of allowedEntries)
{
    const source = path.join(projectPath, entry);
    if (!fs.existsSync(source))
    {
        throw new Error('缺少交付源码: ' + entry);
    }
    copyEntry(source, path.join(sourcePath, entry));
}
for (const entry of ['界面预览.html', '设计规范.md', '验收记录.md', '验收覆盖.json', '预览', '验证'])
{
    const source = path.join(designPath, entry);
    if (fs.existsSync(source))
    {
        copyEntry(source, path.join(deliveryPath, entry));
    }
}
if (fs.existsSync(archivePath))
{
    fs.unlinkSync(archivePath);
}
const result = childProcess.spawnSync('python3', [path.join(__dirname, 'createArchive.py'), deliveryPath, archivePath],
{
    cwd: deliveryPath,
    encoding: 'utf8'
});
if (result.status !== 0)
{
    throw new Error(result.stderr || '交付压缩包生成失败');
}
const hash = crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex');
fs.writeFileSync(path.join(deliveryPath, '说明', '交付包校验.txt'), hash + '  ' + path.basename(archivePath) + '\n');
process.stdout.write(JSON.stringify(
{
    sourcePath: sourcePath,
    archivePath: archivePath,
    sha256: hash
}) + '\n');
