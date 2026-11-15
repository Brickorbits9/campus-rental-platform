const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const beautify = require('js-beautify').js;
const
{
    Tokenizer
} = require('js-beautify/js/src/javascript/tokenizer');
const
{
    Options
} = require('js-beautify/js/src/javascript/options');

const sourceRoots = ['cloudfunctions', 'miniprogram', 'scripts', 'tests'];
const excludedDirectories = new Set(['node_modules', '.cache', '.git', '.codex', '.work', 'test-results', 'coverage', 'dist']);

function tokenizeSource(source)
{
    const tokenizer = new Tokenizer(source, new Options(
    {
        unescape_strings: false
    }));
    const stream = tokenizer.tokenize();
    const tokens = [];
    let cursor = 0;

    function locateToken(token)
    {
        if (token.comments_before)
        {
            token.comments_before.restart();
            while (token.comments_before.hasNext())
            {
                locateToken(token.comments_before.next());
            }
        }
        if (!token.text)
        {
            return;
        }
        const start = source.indexOf(token.text, cursor);
        if (start < 0)
        {
            throw new Error('无法定位源代码词元，格式化已停止');
        }
        token.start = start;
        token.end = start + token.text.length;
        cursor = token.end;
        tokens.push(token);
    }

    while (stream.hasNext())
    {
        locateToken(stream.next());
    }
    return tokens;
}

function applyEdits(source, edits)
{
    let result = source;
    edits.sort(function sortEdits(first, second)
    {
        return second.start - first.start || second.end - first.end;
    });
    for (const edit of edits)
    {
        result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
    }
    return result;
}

function preserveReturnSemicolons(source)
{
    const tokens = tokenizeSource(source);
    const edits = [];
    for (let index = 0; index < tokens.length - 1; index += 1)
    {
        const token = tokens[index];
        const next = tokens[index + 1];
        if (token.text === 'return' && token.type === 'TK_RESERVED' && next.text !== ';' && /[\n\r]/.test(source.slice(token.end, next.start)))
        {
            edits.push(
            {
                start: token.end,
                end: token.end,
                text: ';'
            });
        }
    }
    return applyEdits(source, edits);
}

function protectReturnedObjects(source)
{
    const tokens = tokenizeSource(source);
    const edits = [];
    for (let index = 0; index < tokens.length - 1; index += 1)
    {
        const token = tokens[index];
        const next = tokens[index + 1];
        if (token.text !== 'return' || token.type !== 'TK_RESERVED' || next.text !== '{' || !next.closed)
        {
            continue;
        }
        if (/[\n\r]/.test(source.slice(token.end, next.start)))
        {
            continue;
        }
        edits.push(
        {
            start: token.end,
            end: token.end,
            text: ' ('
        });
        edits.push(
        {
            start: next.closed.end,
            end: next.closed.end,
            text: ')'
        });
    }
    return applyEdits(source, edits);
}

function expandBraces(source)
{
    const edits = [];
    for (const token of tokenizeSource(source))
    {
        if (!['TK_START_BLOCK', 'TK_END_BLOCK'].includes(token.type) || !['{', '}'].includes(token.text))
        {
            continue;
        }
        const lineStart = source.lastIndexOf('\n', token.start - 1) + 1;
        const prefix = source.slice(lineStart, token.start);
        if (!prefix.trim())
        {
            continue;
        }
        const indent = (prefix.match(/^[\t ]*/) || [''])[0];
        let start = token.start;
        while (start > lineStart && /[\t ]/.test(source[start - 1]))
        {
            start -= 1;
        }
        edits.push(
        {
            start,
            end: token.start,
            text: '\n' + indent
        });
    }
    return applyEdits(source, edits);
}

function getLiteralTexts(source)
{
    return tokenizeSource(source).filter(function isLiteral(token)
    {
        return token.type === 'TK_STRING';
    }).map(function getText(token)
    {
        return token.text;
    });
}

function formatSource(source, filename = 'source.js')
{
    new vm.Script(source,
    {
        filename
    });
    const literals = getLiteralTexts(source);
    let formatted = beautify(protectReturnedObjects(preserveReturnSemicolons(source)),
    {
        indent_size: 4,
        brace_style: 'expand',
        preserve_newlines: true,
        max_preserve_newlines: 2,
        end_with_newline: true,
        unescape_strings: false,
        e4x: false
    });
    formatted = protectReturnedObjects(formatted);
    formatted = expandBraces(formatted);
    new vm.Script(formatted,
    {
        filename
    });
    if (JSON.stringify(literals) !== JSON.stringify(getLiteralTexts(formatted)))
    {
        throw new Error(filename + ' 的字符串、正则或模板内容发生变化，格式化已停止');
    }
    return formatted;
}

function collectSourceFiles(rootDirectory)
{
    const files = [];

    function visit(directory)
    {
        if (!fs.existsSync(directory))
        {
            return;
        }
        for (const entry of fs.readdirSync(directory,
            {
                withFileTypes: true
            }))
        {
            const absolutePath = path.join(directory, entry.name);
            if (entry.isDirectory() && !excludedDirectories.has(entry.name))
            {
                visit(absolutePath);
            }
            else if (entry.isFile() && entry.name.endsWith('.js'))
            {
                files.push(absolutePath);
            }
        }
    }
    for (const sourceRoot of sourceRoots)
    {
        visit(path.join(rootDirectory, sourceRoot));
    }
    return files.sort();
}

function main()
{
    const rootDirectory = path.resolve(__dirname, '..');
    const checkOnly = process.argv.includes('--check');
    const changes = [];
    for (const filename of collectSourceFiles(rootDirectory))
    {
        const original = fs.readFileSync(filename, 'utf8');
        const formatted = formatSource(original, filename);
        if (original !== formatted)
        {
            changes.push(
            {
                filename,
                formatted
            });
        }
    }
    if (!checkOnly)
    {
        for (const change of changes)
        {
            fs.writeFileSync(change.filename, change.formatted);
        }
    }
    process.stdout.write(JSON.stringify(
    {
        checked: collectSourceFiles(rootDirectory).length,
        changed: changes.length,
        checkOnly
    }) + '\n');
    if (checkOnly && changes.length)
    {
        process.exitCode = 1;
    }
}

if (require.main === module)
{
    main();
}

module.exports =
{
    formatSource,
    collectSourceFiles
};
