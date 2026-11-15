import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectDeliveryRoot = '/Users/brickchen/Desktop/正在做的项目/校园租赁平台_项目资料';
const deliveryRoot = path.resolve(process.env.CAMPUS_WEB_DELIVERY_PATH || path.join(projectDeliveryRoot, '校园租赁平台_软件交付', '网站端'));
const sourceCopyRoot = path.join(deliveryRoot, '网站源码');
const archivePath = path.join(deliveryRoot, '校园租赁平台_网站端.zip');
const sourceEntries = ['app', 'components', 'db', 'drizzle', 'examples', 'hooks', 'lib', 'public', 'scripts', 'server', 'tests', 'vendor', 'worker', '.openai/hosting.json', '.gitignore', 'README.md', 'DESIGN.md', 'package.json', 'package-lock.json', 'cloudflare-env.d.ts', 'components.json', 'drizzle.config.ts', 'eslint.config.mjs', 'next.config.ts', 'postcss.config.mjs', 'tsconfig.json', 'vite.config.ts', 'LICENSE', 'LICENSE.md'];
const excludedNames = new Set(['node_modules', 'dist', 'out', '.next', '.wrangler', '.vinext', '.sites-runtime', '.git', '.agents', '.codex', '__pycache__', '.cache', 'coverage', 'outputs', 'work', '.DS_Store', '.npmrc', '.netrc', '.authinfo']);
const textExtensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.json', '.jsonc', '.md', '.txt', '.sql', '.toml', '.yaml', '.yml', '.html', '.css']);
const secretPatterns = [/-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/, /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{24,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16})\b/, /(?:_authToken|CLOUDFLARE_API_TOKEN|OPENAI_API_KEY|AWS_SECRET_ACCESS_KEY|client_secret|refresh_token)\s*[=:]\s*["']?[A-Za-z0-9_./+=-]{20,}/i];
const packagedFiles = [];

function inside(directory, file)
{
    const relative = path.relative(directory, file);
    return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function excluded(file)
{
    return file.split(path.sep).some(name => excludedNames.has(name) || /^\.env/i.test(name) || /^\.dev\.vars/i.test(name) || /(?:^|[._-])(?:credentials?|secrets?|tokens?)(?:[._-]|$)/i.test(name) || /\.(?:pem|key|p12|pfx|keystore|sqlite|sqlite3|db|tsbuildinfo|log|zip|tar|gz)$/i.test(name));
}

function inspectFile(file)
{
    const information = fs.lstatSync(file);
    if (information.isSymbolicLink()) throw new Error('交付源码不能包含符号链接：' + path.relative(sourceRoot, file));
    if (!information.isFile()) return information;
    if (textExtensions.has(path.extname(file).toLowerCase()) || path.basename(file) === '.gitignore')
    {
        const content = fs.readFileSync(file, 'utf8');
        if (secretPatterns.some(pattern => pattern.test(content))) throw new Error('文件疑似包含凭据，停止打包：' + path.relative(sourceRoot, file));
    }
    return information;
}

function copySource(file, relative)
{
    if (excluded(relative)) return;
    const information = inspectFile(file);
    if (information.isDirectory())
    {
        for (const name of fs.readdirSync(file).sort()) copySource(path.join(file, name), path.join(relative, name));
        return;
    }
    const target = path.join(sourceCopyRoot, relative);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    if (path.resolve(file) !== path.resolve(target)) fs.copyFileSync(file, target);
    packagedFiles.push(path.relative(deliveryRoot, target).split(path.sep).join('/'));
}

function includeDelivery(file, relative)
{
    if (excluded(relative)) return;
    const information = inspectFile(file);
    if (information.isDirectory())
    {
        for (const name of fs.readdirSync(file).sort()) includeDelivery(path.join(file, name), path.join(relative, name));
        return;
    }
    packagedFiles.push(relative.split(path.sep).join('/'));
}

if (!process.env.CAMPUS_WEB_DELIVERY_PATH && !fs.statSync(projectDeliveryRoot).isDirectory()) throw new Error('请使用桌面现有的校园租赁平台项目资料目录。');
if (inside(sourceRoot, deliveryRoot) || inside(sourceRoot, archivePath)) throw new Error('交付目录必须位于网站源码目录之外。');
for (const required of ['package.json', 'package-lock.json', '.openai/hosting.json', 'app/layout.tsx', 'server/platform.generated.js', 'worker/index.ts', 'vendor/shadcn-tailwind-4.13.0.LICENSE.md', 'scripts/vite/sites-vite-plugin.LICENSE'])
{
    if (!fs.existsSync(path.join(sourceRoot, required))) throw new Error('缺少网站交付文件：' + required);
}
if (!fs.readdirSync(path.join(sourceRoot, 'drizzle')).some(name => name.endsWith('.sql'))) throw new Error('缺少数据库迁移。');
fs.mkdirSync(sourceCopyRoot, {recursive: true});
for (const entry of sourceEntries)
{
    const file = path.join(sourceRoot, entry);
    if (fs.existsSync(file)) copySource(file, entry);
}
for (const name of ['使用说明.md', '验收记录.md', '验收结果.json', '网站地址.txt', '预览'])
{
    const file = path.join(deliveryRoot, name);
    if (fs.existsSync(file)) includeDelivery(file, name);
}
const files = Array.from(new Set(packagedFiles)).sort();
const program = 'import json, pathlib, sys, zipfile\nroot=pathlib.Path(sys.argv[1])\noutput=pathlib.Path(sys.argv[2])\nfiles=json.load(sys.stdin)\nwith zipfile.ZipFile(output,"w",zipfile.ZIP_DEFLATED,compresslevel=6) as archive:\n for name in files:\n  file=root/name\n  if file.resolve()==output.resolve(): raise ValueError("archive recursion")\n  archive.write(file,name)\nwith zipfile.ZipFile(output) as archive:\n if archive.testzip() is not None: raise ValueError("archive integrity")\n';
const result = spawnSync('python3', ['-c', program, deliveryRoot, archivePath], {input: JSON.stringify(files), encoding: 'utf8'});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stderr || '压缩包生成失败');
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex');
fs.writeFileSync(path.join(deliveryRoot, '交付包校验.txt'), sha256 + '  ' + path.basename(archivePath) + '\n');
process.stdout.write(JSON.stringify({sourceRoot, sourceCopyRoot, archivePath, files: files.length, sha256}) + '\n');
