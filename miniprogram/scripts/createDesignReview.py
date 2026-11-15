import argparse
import datetime
import json
from pathlib import Path


defaultRoot = Path('/Users/brickchen/Desktop/校园租赁平台_项目资料/校园租赁平台_界面设计')
roleNames = {'guest': '访客', 'pending': '待认证 / 审核中', 'borrower': '本地浏览身份'}


def readReports(designRoot):
    reports = []
    for reportPath in sorted((designRoot / '预览').glob('*px/原生设计验收*.json')):
        try:
            report = json.loads(reportPath.read_text(encoding='utf-8'))
        except (ValueError, OSError) as error:
            reports.append({'path': reportPath.relative_to(designRoot).as_posix(), 'status': 'unreadable', 'readError': str(error)})
            continue
        report['path'] = reportPath.relative_to(designRoot).as_posix()
        reports.append(report)
    return reports


def collectScreenshots(designRoot, reports):
    screenshots = {}
    missingFiles = []
    for report in sorted(reports, key=lambda item: item.get('completedAt') or item.get('checkedAt', '')):
        for screenshot in report.get('screenshots', []):
            imagePath = Path(screenshot.get('file', ''))
            if not imagePath.is_absolute():
                imagePath = designRoot / imagePath
            try:
                relativePath = imagePath.resolve().relative_to(designRoot.resolve()).as_posix()
            except ValueError:
                missingFiles.append({'report': report['path'], 'file': str(imagePath), 'reason': 'outside-design-directory'})
                continue
            if not imagePath.is_file():
                missingFiles.append({'report': report['path'], 'file': relativePath, 'reason': 'missing-file'})
                continue
            role = screenshot.get('role', 'unknown')
            label = report.get('viewportLabel', '')
            title = imagePath.stem
            if title.startswith(role + '_'):
                title = title[len(role) + 1:]
            if label and title.endswith('_' + label):
                title = title[:-(len(label) + 1)]
            record = dict(screenshot)
            record.update({
                'file': relativePath,
                'title': title,
                'width': report.get('window', {}).get('windowWidth'),
                'height': report.get('window', {}).get('windowHeight'),
                'fontSize': report.get('baseFontSize'),
                'viewportLabel': label,
                'roleName': roleNames.get(role, role),
                'sourceReport': report['path'],
                'reportStatus': report.get('status', 'unknown'),
                'capturedAt': report.get('completedAt') or report.get('checkedAt'),
                'localDemoOnly': report.get('localDemoOnly'),
            })
            screenshots[relativePath] = record
    return list(screenshots.values()), missingFiles


def buildCoverage(reports, screenshots, missingFiles):
    groups = {}
    for screenshot in screenshots:
        key = (screenshot.get('width'), screenshot.get('fontSize'))
        group = groups.setdefault(key, {'width': key[0], 'fontSize': key[1], 'screenshots': 0, 'routes': set(), 'roles': set(), 'states': set(), 'rootOverflowSamples': 0, 'layoutMeasurementErrorSamples': 0})
        group['screenshots'] += 1
        group['routes'].add(screenshot.get('route'))
        group['roles'].add(screenshot.get('role'))
        group['states'].add(screenshot.get('state'))
        group['rootOverflowSamples'] += screenshot.get('layout', {}).get('rootHorizontalOverflow') is True
        group['layoutMeasurementErrorSamples'] += bool(screenshot.get('layout', {}).get('measurementErrors'))
    for group in groups.values():
        for key in ['routes', 'roles', 'states']:
            group[key] = sorted(value for value in group[key] if value)
        group['routeCount'] = len(group['routes'])
    reportFields = ['path', 'status', 'phase', 'requestedRole', 'viewportLabel', 'window', 'baseFontSize', 'checkedAt', 'completedAt', 'checkedPageCount', 'checkedRoutes', 'failures', 'exceptions', 'restoredInitialRole', 'localDemoOnly', 'businessWritesPerformed', 'resetPerformed', 'fabricatedRecords', 'adminUnlocked', 'readError']
    return {
        'generatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'source': '微信开发者工具原生模拟器截图与自动化报告',
        'screenshotCount': len(screenshots),
        'deduplication': '同一图片路径只保留完成时间或检查时间最新的报告元数据。',
        'groups': sorted(groups.values(), key=lambda group: (group['width'] or 0, group['fontSize'] or 0)),
        'reports': [{key: report[key] for key in reportFields if key in report} for report in reports],
        'missingFiles': missingFiles,
        'limitations': [
            '本地浏览身份不是正式校内认证；演示模式不发生真实交易。',
            '负责人后台仅记录合法权限下的锁定页面；六个管理区段的样式实现不代表已完成授权后的功能验收。',
            '当前设备未绑定正式负责人，真实预约报价、支付、交接及结算需在正式环境验证。',
            '根元素宽度与有限按钮样本不能代替所有后代元素、无障碍阅读或真实设备测试。',
            '报告中的17条路由包括负责人锁定页；同一路由的协议与隐私政策使用不同查询参数。',
        ],
        'screenshots': screenshots,
    }


def renderHtml(coverage):
    payload = json.dumps(coverage, ensure_ascii=False).replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
    template = '''<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>校园租赁 · 原生界面预览</title>
<style>
:root { color-scheme:light; --bg:#F5F6F8; --surface:#FFFFFF; --text:#202124; --muted:#626872; --line:#E5E7EB; --brand:#FFE24A; --control:#838A95; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:16px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; }
button,select { font:inherit; color:inherit; }
button,a,select { -webkit-tap-highlight-color:transparent; }
a { color:var(--text); text-underline-offset:4px; }
button:focus-visible,select:focus-visible,a:focus-visible,summary:focus-visible { outline:3px solid #202124; outline-offset:4px; }
.layout { max-width:1500px; margin:auto; display:grid; grid-template-columns:268px 1fr; gap:40px; padding:40px 32px 64px; }
aside { position:sticky; top:32px; align-self:start; }
.brand { width:32px; height:5px; margin-bottom:20px; border-radius:2px; background:var(--brand); }
h1 { margin:0 0 8px; font-size:26px; line-height:1.35; font-weight:600; }
.subtitle { color:var(--muted); margin:0 0 28px; font-size:14px; }
.filters { display:grid; gap:16px; }
label { display:grid; gap:6px; font-size:14px; font-weight:500; }
select { width:100%; min-height:48px; background:var(--surface); border:1px solid var(--control); border-radius:12px; padding:10px 12px; }
.filter-action { min-height:48px; border:0; border-radius:12px; background:var(--brand); font-weight:500; cursor:pointer; }
.links { display:flex; flex-wrap:wrap; gap:12px; margin-top:24px; font-size:14px; }
.notice { color:var(--muted); font-size:14px; margin:24px 0 0; }
main { min-width:0; }
.intro { border-bottom:1px solid var(--line); padding-bottom:24px; margin-bottom:28px; }
h2 { margin:0 0 8px; font-size:24px; font-weight:600; line-height:1.4; }
.intro p { margin:0; color:var(--muted); }
.stats { display:flex; gap:24px; flex-wrap:wrap; margin-top:20px; }
.stats strong { font-size:24px; font-weight:600; padding-right:4px; }
.stats span { color:var(--muted); font-size:14px; }
.matrix { width:100%; border-collapse:collapse; font-size:14px; text-align:left; margin:20px 0 0; }
.matrix th,.matrix td { padding:10px 8px 10px 0; border-bottom:1px solid var(--line); vertical-align:top; }
.matrix th { font-weight:500; color:var(--muted); }
details { margin:20px 0 0; }
summary { cursor:pointer; font-size:14px; min-height:48px; display:list-item; padding:12px 0; }
details ul { color:var(--muted); font-size:14px; padding-left:20px; margin:0; }
.result-title { margin:0 0 20px; font-size:16px; font-weight:500; }
.gallery { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:32px 24px; align-items:start; }
figure { margin:0; min-width:0; max-width:430px; }
.screen-button { display:block; width:100%; padding:0; border:1px solid var(--line); border-radius:20px; background:var(--surface); overflow:hidden; cursor:zoom-in; }
.screen-button img { display:block; width:100%; height:auto; aspect-ratio:var(--ratio); object-fit:contain; }
figcaption { margin-top:12px; }
figcaption h3 { margin:0 0 3px; font-size:16px; line-height:1.5; font-weight:500; overflow-wrap:anywhere; }
.meta,.state { margin:0; font-size:14px; color:var(--muted); }
.state { margin-top:4px; }
.screen-links { margin-top:8px; display:flex; gap:16px; font-size:14px; }
.empty { padding:48px 0; color:var(--muted); }
dialog { width:min(96vw,960px); max-height:96vh; padding:0; border:0; border-radius:20px; background:var(--surface); color:var(--text); }
dialog::backdrop { background:rgba(32,33,36,.68); }
.dialog-head { position:sticky; top:0; display:flex; align-items:center; justify-content:space-between; gap:16px; padding:12px 20px; background:var(--surface); border-bottom:1px solid var(--line); }
.dialog-head h2 { font-size:16px; margin:0; }
.close { min-height:48px; min-width:64px; border:1px solid var(--control); border-radius:12px; background:var(--surface); cursor:pointer; }
.dialog-image { display:block; width:min(100%,520px); height:auto; margin:auto; }
@media(max-width:900px) { .layout { grid-template-columns:1fr; gap:32px; padding:24px 20px 48px; } aside { position:static; } .subtitle { margin-bottom:20px; } .filters { grid-template-columns:repeat(3,minmax(0,1fr)); } .filter-action { grid-column:1/-1; } .notice { margin-top:16px; } .gallery { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media(max-width:520px) { .filters { grid-template-columns:1fr; } .filter-action { grid-column:auto; } .gallery { grid-template-columns:1fr; } .matrix { font-size:12px; } .stats { gap:16px; } }
@media(prefers-reduced-motion:reduce) { * { scroll-behavior:auto!important; } }
</style>
</head>
<body>
<div class="layout">
<aside>
<div class="brand" aria-hidden="true"></div>
<h1>校园租赁<br>原生界面预览</h1>
<p class="subtitle">珠海校区 · 银白 / 石墨 / 阳光黄</p>
<div class="filters">
<label>窗口宽度<select id="widthFilter"><option value="all">全部宽度</option></select></label>
<label>浏览身份<select id="roleFilter"><option value="all">全部身份</option></select></label>
<label>字体设置<select id="fontFilter"><option value="all">全部字体</option></select></label>
<button class="filter-action" id="resetFilters" type="button">查看全部截图</button>
</div>
<div class="links"><a href="设计规范.md">设计规范</a><a href="验收记录.md">验收记录</a><a href="验收覆盖.json">原始覆盖数据</a></div>
<p class="notice">截图来自微信开发者工具的实际运行页面。演示模式不发生真实交易，本地浏览身份与正式校内认证分别表达。</p>
</aside>
<main>
<section class="intro" aria-labelledby="previewTitle">
<h2 id="previewTitle">设备真实，费用清楚。</h2>
<p>首页、租赁目录、设备详情、订单、表单与支持页面使用同一套设计规则。</p>
<div class="stats" id="stats"></div>
<details><summary>查看原生尺寸覆盖与验收边界</summary><table class="matrix"><thead><tr><th scope="col">实际窗口</th><th scope="col">字体设置</th><th scope="col">路由</th><th scope="col">截图</th></tr></thead><tbody id="coverageRows"></tbody></table><ul id="limitations"></ul></details>
</section>
<p class="result-title" id="resultCount" aria-live="polite"></p>
<section class="gallery" id="gallery" aria-label="实际运行截图"></section>
</main>
</div>
<dialog id="imageDialog" aria-labelledby="imageTitle"><div class="dialog-head"><h2 id="imageTitle"></h2><button class="close" id="closeDialog" type="button">关闭</button></div><img class="dialog-image" id="dialogImage" alt=""></dialog>
<script id="reviewData" type="application/json">__PAYLOAD__</script>
<script>
const reviewData = JSON.parse(document.getElementById('reviewData').textContent);
const widthFilter = document.getElementById('widthFilter');
const roleFilter = document.getElementById('roleFilter');
const fontFilter = document.getElementById('fontFilter');
const gallery = document.getElementById('gallery');
const imageDialog = document.getElementById('imageDialog');
const routeOrder = ['home','catalog','detail','profile','login','verification','publish','my-items','orders','order-detail','messages','tickets','ticket-detail','coupons','rules','account','admin'];
const stateNames = {'owner-locked':'负责人权限未开通','verification-pending':'认证申请审核中','verification-approved':'本地浏览身份已启用','empty':'真实空数据','feature-unavailable':'当前功能未开放'};
function addOption(select, value, text)
{
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = text;
    select.append(option);
}
function makeText(tag, text, className)
{
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
}
function openImage(screenshot)
{
    document.getElementById('imageTitle').textContent = screenshot.title + ' · ' + screenshot.width + 'px';
    const image = document.getElementById('dialogImage');
    image.src = screenshot.file;
    image.alt = screenshot.title + '，' + screenshot.roleName + '，实际窗口' + screenshot.width + '像素';
    imageDialog.showModal();
}
function renderGallery()
{
    const visible = reviewData.screenshots.filter(item => (widthFilter.value === 'all' || String(item.width) === widthFilter.value) && (roleFilter.value === 'all' || item.role === roleFilter.value) && (fontFilter.value === 'all' || String(item.fontSize) === fontFilter.value));
    visible.sort((first, second) => first.width - second.width || first.fontSize - second.fontSize || first.role.localeCompare(second.role) || routeOrder.indexOf(first.route.split('/')[1]) - routeOrder.indexOf(second.route.split('/')[1]) || first.scrollTop - second.scrollTop || first.title.localeCompare(second.title, 'zh-CN'));
    gallery.replaceChildren();
    document.getElementById('resultCount').textContent = visible.length + ' 张实际运行截图';
    if (!visible.length) gallery.append(makeText('p', '当前筛选暂无已采集截图。', 'empty'));
    for (const screenshot of visible)
    {
        const figure = document.createElement('figure');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'screen-button';
        button.setAttribute('aria-label', '放大查看' + screenshot.title);
        button.style.setProperty('--ratio', screenshot.width + ' / ' + screenshot.height);
        const image = document.createElement('img');
        image.src = screenshot.file;
        image.alt = screenshot.title + '，' + screenshot.roleName + '，' + screenshot.width + 'px窗口，字体设置' + screenshot.fontSize;
        image.loading = 'lazy';
        button.append(image);
        button.addEventListener('click', () => openImage(screenshot));
        const caption = document.createElement('figcaption');
        caption.append(makeText('h3', screenshot.title));
        caption.append(makeText('p', screenshot.width + ' × ' + screenshot.height + ' · 字体' + screenshot.fontSize + ' · ' + screenshot.roleName, 'meta'));
        if (stateNames[screenshot.state]) caption.append(makeText('p', stateNames[screenshot.state], 'state'));
        if (screenshot.reportStatus !== 'completed') caption.append(makeText('p', '采集报告尚未完成', 'state'));
        const links = document.createElement('div');
        links.className = 'screen-links';
        const original = makeText('a', '查看原图');
        original.href = screenshot.file;
        const report = makeText('a', '采集记录');
        report.href = screenshot.sourceReport;
        links.append(original, report);
        caption.append(links);
        figure.append(button, caption);
        gallery.append(figure);
    }
}
const widths = [...new Set(reviewData.screenshots.map(item => item.width))].sort((a,b) => a-b);
const fonts = [...new Set(reviewData.screenshots.map(item => item.fontSize))].sort((a,b) => a-b);
const roles = [...new Map(reviewData.screenshots.map(item => [item.role,item.roleName])).entries()];
widths.forEach(width => addOption(widthFilter,width,width + 'px'));
fonts.forEach(font => addOption(fontFilter,font,'字体设置 ' + font + (font > 16 ? ' · 大字体' : ' · 标准')));
roles.forEach(([role,name]) => addOption(roleFilter,role,name));
if (widths.includes(390)) widthFilter.value = '390';
if (fonts.includes(16)) fontFilter.value = '16';
if (roles.some(([role]) => role === 'borrower')) roleFilter.value = 'borrower';
for (const [value,label] of [[reviewData.screenshotCount,'张截图'],[new Set(reviewData.screenshots.map(item => item.route)).size,'条原有路由'],[widths.length,'种实际窗口宽度']])
{
    const item = document.createElement('div');
    item.append(makeText('strong',String(value)),makeText('span',label));
    document.getElementById('stats').append(item);
}
for (const group of reviewData.groups)
{
    const row = document.createElement('tr');
    [group.width + 'px',String(group.fontSize),group.routeCount + ' / 17',String(group.screenshots)].forEach(value => row.append(makeText('td',value)));
    document.getElementById('coverageRows').append(row);
}
reviewData.limitations.forEach(text => document.getElementById('limitations').append(makeText('li',text)));
[widthFilter,roleFilter,fontFilter].forEach(select => select.addEventListener('change',renderGallery));
document.getElementById('resetFilters').addEventListener('click', () =>
{
    [widthFilter,roleFilter,fontFilter].forEach(select => select.value = 'all');
    renderGallery();
});
document.getElementById('closeDialog').addEventListener('click', () => imageDialog.close());
imageDialog.addEventListener('click', event =>
{
    if (event.target === imageDialog) imageDialog.close();
});
renderGallery();
</script>
</body>
</html>
'''
    return template.replace('__PAYLOAD__', payload)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--design-root', type=Path, default=defaultRoot)
    args = parser.parse_args()
    designRoot = args.design_root
    reports = readReports(designRoot)
    screenshots, missingFiles = collectScreenshots(designRoot, reports)
    coverage = buildCoverage(reports, screenshots, missingFiles)
    (designRoot / '验收覆盖.json').write_text(json.dumps(coverage, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (designRoot / '界面预览.html').write_text(renderHtml(coverage), encoding='utf-8')
    print(json.dumps({'reports': len(reports), 'screenshots': len(screenshots), 'missingFiles': len(missingFiles), 'groups': [{key: group[key] for key in ['width', 'fontSize', 'routeCount', 'screenshots']} for group in coverage['groups']], 'html': str(designRoot / '界面预览.html')}, ensure_ascii=False))


if __name__ == '__main__':
    main()
