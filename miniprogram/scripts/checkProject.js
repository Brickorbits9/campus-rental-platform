const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const childProcess = require('node:child_process');

const rootPath = path.resolve(__dirname, '..');
const miniPath = path.join(rootPath, 'miniprogram');
const cachePath = path.join(rootPath, '.cache');
const problems = [];

function walk(directory)
{
    if (!fs.existsSync(directory))
    {
        return [];
    }
    return fs.readdirSync(directory,
    {
        withFileTypes: true
    }).flatMap(function mapEntry(entry)
    {
        const target = path.join(directory, entry.name);
        return entry.isDirectory() ? walk(target) : [target];
    });
}

const app = JSON.parse(fs.readFileSync(path.join(miniPath, 'app.json'), 'utf8'));
for (const page of app.pages)
{
    for (const extension of ['js', 'json', 'wxml', 'wxss'])
    {
        if (!fs.existsSync(path.join(miniPath, page + '.' + extension)))
        {
            problems.push('页面缺少文件: ' + page + '.' + extension);
        }
    }
}

const files = walk(miniPath).concat(walk(path.join(rootPath, 'cloudfunctions')), walk(path.join(rootPath, 'scripts')), walk(path.join(rootPath, 'tests')));
for (const file of files)
{
    if (file.includes(path.sep + 'node_modules' + path.sep))
    {
        continue;
    }
    try
    {
        if (file.endsWith('.js'))
        {
            new vm.Script(fs.readFileSync(file, 'utf8'),
            {
                filename: file
            });
        }
        if (file.endsWith('.json'))
        {
            const json = JSON.parse(fs.readFileSync(file, 'utf8'));
            for (const name of Object.keys(json.usingComponents ||
                {
                }))
            {
                const reference = json.usingComponents[name];
                if (reference.startsWith('plugin://'))
                {
                    continue;
                }
                const target = reference.startsWith('/') ? path.join(miniPath, reference.slice(1)) : path.resolve(path.dirname(file), reference);
                if (!fs.existsSync(target + '.json') || !fs.existsSync(target + '.wxml'))
                {
                    problems.push('组件路径无效: ' + name + ' in ' + path.relative(rootPath, file));
                }
            }
        }
    }
    catch (error)
    {
        problems.push(path.relative(rootPath, file) + ': ' + error.message);
    }
}

function nativeCompile(binaryName, extension)
{
    const executable = path.join('/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec', binaryName);
    if (!fs.existsSync(executable))
    {
        process.stdout.write('未检测到微信开发者工具原生编译器，跳过 ' + extension + ' 编译\n');
        return;
    }
    fs.mkdirSync(cachePath,
    {
        recursive: true
    });
    const inputs = walk(miniPath).filter(function selectFile(file)
    {
        return file.endsWith(extension);
    }).map(function relativeFile(file)
    {
        return path.relative(miniPath, file);
    });
    const result = childProcess.spawnSync(executable, ['-o', path.join(cachePath, binaryName + '-compiled.js')].concat(inputs),
    {
        cwd: miniPath,
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024
    });
    if (result.status !== 0)
    {
        problems.push(binaryName + ' 原生编译失败: ' + (result.stderr || result.stdout || result.error));
    }
    else
    {
        process.stdout.write(extension + ' 原生编译通过 ' + inputs.length + ' 个文件\n');
    }
}

nativeCompile('wcc', '.wxml');
nativeCompile('wcsc', '.wxss');

if (problems.length)
{
    process.stderr.write(problems.join('\n') + '\n');
    process.exitCode = 1;
}
else
{
    process.stdout.write('项目结构及JavaScript语法检查通过 ' + app.pages.length + ' 个页面\n');
}
