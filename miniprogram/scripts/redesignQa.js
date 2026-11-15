const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const automator = require('miniprogram-automator');

const availableRoles = ['guest', 'pending', 'borrower'];
const availablePhases = ['full', 'core', 'states', 'pages', 'fold', 'readability', 'form'];
const publicPriceFields = ['dailyRentCents', 'weeklyRentCents', 'depositCents', 'ownerId'];
const pageLabels =
{
    home: '首页',
    catalog: '租赁目录',
    profile: '我的',
    login: '登录',
    verification: '校内认证',
    detail: '设备详情',
    publish: '发布设备',
    orders: '订单列表',
    'order-detail': '订单详情',
    'my-items': '我的设备',
    messages: '平台通知',
    tickets: '客服与申诉',
    'ticket-detail': '工单详情',
    rules: '租赁规则',
    coupons: '优惠券',
    admin: '负责人后台',
    account: '账户设置'
};

function resolveOptions(argumentsList = process.argv.slice(2))
{
    let role = 'all';
    let phase = process.env.CAMPUS_QA_MODE || 'full';
    for (const argument of argumentsList)
    {
        const value = argument.replace(/^--(?:role|phase)=/, '');
        if (availableRoles.includes(value) || value === 'all')
        {
            role = value;
        }
        else if (availablePhases.includes(value))
        {
            phase = value;
        }
        else
        {
            throw new Error('不支持的验收参数：' + argument);
        }
    }
    if (!availablePhases.includes(phase)) throw new Error('CAMPUS_QA_MODE 应为 full、core、states、pages、fold、readability 或 form');
    return (
    {
        role,
        phase,
        designPath: path.resolve(process.env.CAMPUS_DESIGN_PATH || '/Users/brickchen/Desktop/校园租赁平台_项目资料/校园租赁平台_界面设计'),
        viewportLabel: process.env.CAMPUS_VIEWPORT_LABEL || ''
    });
}

function safeFilename(value)
{
    return String(value).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 100);
}

function classifyState(data, notes)
{
    if (notes.missingRecord) return 'no-existing-record';
    if (data.adminAllowed === false && Object.hasOwn(data, 'accessReason')) return 'owner-locked';
    if (data.error) return /登录|认证|权限|身份|角色/.test(data.error) ? 'permission-limited' : 'error';
    if (Object.hasOwn(data, 'user') && !data.user && notes.pageName === 'account') return 'not-logged-in';
    if (notes.pageName === 'verification' && data.user) return 'verification-' + data.user.verificationStatus;
    if (notes.pageName === 'coupons' && data.enabled === false) return 'feature-unavailable';
    const listField =
    {
        home: 'items',
        catalog: 'items',
        orders: 'orders',
        'my-items': 'items',
        messages: 'messages',
        coupons: 'coupons'
    } [notes.pageName];
    if (listField && Array.isArray(data[listField]) && data[listField].length === 0) return 'empty';
    if (notes.pageName === 'tickets' && Array.isArray(data.tickets) && data.tickets.length === 0) return 'empty-with-contact-form';
    return 'ready';
}

async function readLayout(page, windowWidth)
{
    const result =
    {
        pageSize: null,
        root: null,
        rootHorizontalOverflow: null,
        buttonSampleCount: 0,
        minimumButtonHeight: null,
        buttonSampleScope: '当前页面选择器可访问的前16个button，不代表全部自定义组件内部按钮',
        measurementErrors: []
    };
    try
    {
        result.pageSize = await page.size();
    }
    catch (error)
    {
        result.measurementErrors.push('page.size: ' + error.message);
    }
    for (const selector of ['.container', '.home-page', '.profile-page', '.detail-content', '.order-detail-page', '.admin-page'])
    {
        try
        {
            const element = await page.$(selector);
            if (!element) continue;
            const [size, offset] = await Promise.all([element.size(), element.offset()]);
            const width = Number.parseFloat(size.width);
            const left = Number.parseFloat(offset.left);
            result.root =
            {
                selector,
                width: Number.isFinite(width) ? width : null,
                left: Number.isFinite(left) ? left : null
            };
            if (Number.isFinite(width) && Number.isFinite(left))
            {
                result.rootHorizontalOverflow = left < -1 || left + width > windowWidth + 1;
            }
            break;
        }
        catch (error)
        {
            result.measurementErrors.push(selector + ': ' + error.message);
        }
    }
    try
    {
        const buttons = (await page.$$('button')).slice(0, 16);
        const heights = [];
        const sizes = await Promise.all(buttons.map(function readButtonSize(button)
        {
            return button.size();
        }));
        for (const size of sizes)
        {
            const height = Number.parseFloat(size.height);
            if (height > 0) heights.push(height);
        }
        result.buttonSampleCount = heights.length;
        if (heights.length) result.minimumButtonHeight = Math.min(...heights);
    }
    catch (error)
    {
        result.measurementErrors.push('button.size: ' + error.message);
    }
    return result;
}

async function runRedesignQa(options = resolveOptions())
{
    const miniProgram = await automator.connect(
    {
        wsEndpoint: process.env.CAMPUS_AUTOMATION_ENDPOINT || 'ws://127.0.0.1:9420'
    });
    const report =
    {
        checkedAt: new Date().toISOString(),
        status: 'running',
        phase: options.phase,
        requestedRole: options.role,
        viewportLabel: options.viewportLabel,
        window: null,
        baseFontSize: null,
        localDemoOnly: true,
        businessWritesPerformed: false,
        resetPerformed: false,
        fabricatedRecords: false,
        adminUnlocked: false,
        initialRole: null,
        restoredInitialRole: false,
        screenshots: [],
        checkedRoutes: [],
        exceptions: [],
        failures: [],
        limitations: [
            '本脚本只读取模拟器实际窗口尺寸，不调整或伪造设备宽度。',
            '只有现有本地普通浏览身份可切换，不进行负责人模拟登录。',
            '负责人后台六段样式不能代替真实负责人授权后的功能验收。',
            '无现有订单或工单时，只记录真实的空数据或无记录状态。',
            '布局数值来自官方自动化接口的根元素及有限按钮样本，不代替逐图视觉复核。'
        ]
    };
    let initialRole = 'guest';
    let activeRole = '';
    let previewPath = '';
    let reportPath = '';
    const checkedRoutes = new Set();

    function saveReport()
    {
        if (!reportPath) return;
        report.checkedRoutes = Array.from(checkedRoutes);
        report.checkedPageCount = checkedRoutes.size;
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 4) + '\n');
    }

    async function waitForPage(page)
    {
        await page.waitFor(async function pageFinishedLoading()
        {
            return !(await page.data('loading'));
        });
        await page.waitFor(300);
        return page;
    }

    async function openPage(route)
    {
        console.log('读取 ' + activeRole + ' ' + route);
        const page = await miniProgram.reLaunch(route);
        return waitForPage(page);
    }

    async function readSessionState()
    {
        return miniProgram.evaluate(function readActualIdentity()
        {
            const user = getApp().globalData.user;
            return (
            {
                loggedIn: Boolean(user),
                demoRole: user && user.demoRole || 'guest',
                verificationStatus: user && user.verificationStatus || 'guest',
                ownerAdministrator: Boolean(user && user.ownerAdministrator)
            });
        });
    }

    async function switchRole(role)
    {
        const page = await openPage('/pages/profile/index');
        assert.equal(await page.data('isDemo'), true, '仅可在本地演示环境运行此脚本');
        const roles = await page.data('roles') || [];
        const roleIndex = roles.findIndex(function findRole(entry)
        {
            return entry.id === role;
        });
        assert.ok(roleIndex >= 0, '本地身份不可用：' + role);
        await miniProgram.evaluate(async function selectExistingBrowseRole(index)
        {
            const pages = getCurrentPages();
            await pages[pages.length - 1].switchRole(
            {
                detail:
                {
                    value: index
                }
            });
            wx.hideToast();
            wx.hideLoading();
            return true;
        }, roleIndex);
        activeRole = role;
        const session = await readSessionState();
        assert.equal(session.demoRole, role, '本地身份未切换至目标状态');
        return session;
    }

    async function captureCurrent(name, notes =
    {
    })
    {
        const page = await miniProgram.currentPage();
        const data = await page.data();
        const pageName = page.path.split('/')[1];
        const fileName = safeFilename(activeRole + '_' + name + (options.viewportLabel ? '_' + options.viewportLabel : '')) + '.png';
        await miniProgram.evaluate(function clearTransientFeedback()
        {
            wx.hideToast();
            wx.hideLoading();
            return true;
        });
        await miniProgram.screenshot(
        {
            path: path.join(previewPath, fileName)
        });
        const entry =
        {
            role: activeRole,
            route: page.path,
            query: page.query,
            file: path.join(previewPath, fileName),
            state: classifyState(data, Object.assign(
            {
                pageName
            }, notes)),
            error: data.error || '',
            identity: await readSessionState(),
            scrollTop: Number(await page.scrollTop()),
            notes: notes.message || '',
            nativePageRendered: true,
            ownerFunctionalityVerified: false,
            publicPricesProtected: null,
            capabilities:
            {
                pricesAvailable: Boolean(data.verified),
                quoteAvailable: pageName === 'detail' ? Boolean(data.quote) : null,
                quoteUnavailableReason: pageName === 'detail' ? data.quoteError || '' : '',
                ownerControlsAvailable: Boolean(data.adminAllowed),
                couponsEnabled: pageName === 'coupons' ? Boolean(data.enabled) : null
            },
            visibleRecordCounts: Object.fromEntries(['items', 'orders', 'tickets', 'messages', 'coupons'].filter(function hasVisibleList(field)
            {
                return Array.isArray(data[field]);
            }).map(function countVisibleList(field)
            {
                return [field, data[field].length];
            })),
            layout: await readLayout(page, report.window.windowWidth)
        };
        if (['guest', 'pending'].includes(activeRole) && ['home', 'catalog'].includes(pageName))
        {
            assert.equal(Boolean(data.verified), false, '未认证目录不应标记为已认证');
            for (const item of data.items || [])
            {
                for (const field of publicPriceFields)
                {
                    assert.equal(Object.hasOwn(item, field), false, page.path + ' 不应向未认证用户返回 ' + field);
                }
            }
            entry.publicPricesProtected = !data.error;
        }
        if (pageName === 'admin')
        {
            assert.equal(Boolean(data.adminAllowed), false, '本地模式不应解锁负责人后台');
            for (const field of ['items', 'allItems', 'orders', 'tickets', 'finance', 'verifications'])
            {
                assert.equal((data[field] || []).length, 0, '锁定状态不应返回后台资料');
            }
            entry.notes = '已验证真实负责人锁定页；六个管理区段未获真实授权，仅完成设计及静态检查。';
        }
        checkedRoutes.add(page.path);
        report.screenshots.push(entry);
        saveReport();
        return (
        {
            page,
            data,
            entry
        });
    }

    async function captureRoute(route, name, notes =
    {
    })
    {
        try
        {
            await openPage(route);
            await miniProgram.pageScrollTo(0);
            return await captureCurrent(name, notes);
        }
        catch (error)
        {
            report.failures.push(
            {
                role: activeRole,
                route,
                name,
                message: error.message
            });
            saveReport();
            console.error('未能完成 ' + name + ': ' + error.message);
            return null;
        }
    }

    async function captureBottom(name)
    {
        if (process.env.CAMPUS_QA_BOTTOMS === '0') return null;
        try
        {
            await miniProgram.pageScrollTo(100000);
            const page = await miniProgram.currentPage();
            await page.waitFor(350);
            return await captureCurrent(name,
            {
                message: '原生页面滚至实际底部，用于检查末项内容和底部固定操作栏。'
            });
        }
        catch (error)
        {
            report.failures.push(
            {
                role: activeRole,
                name,
                message: error.message
            });
            saveReport();
            return null;
        }
    }

    async function captureMainPages()
    {
        for (const name of ['home', 'catalog', 'profile'])
        {
            await captureRoute('/pages/' + name + '/index', pageLabels[name]);
            await captureBottom(pageLabels[name] + '_底部');
        }
    }

    async function captureDetails()
    {
        for (const [itemId, label] of [
                ['owner-pocket4', 'Pocket4'],
                ['owner-canon-m50ii', '佳能M50双镜头']
            ])
        {
            await captureRoute('/pages/detail/index?itemId=' + encodeURIComponent(itemId), label + '_设备详情');
            await captureBottom(label + '_详情底部');
        }
    }

    async function captureCompletePages()
    {
        await captureMainPages();
        await captureRoute('/pages/login/index', pageLabels.login);
        await captureRoute('/pages/verification/index', pageLabels.verification);
        await captureDetails();
        await captureRoute('/pages/publish/index', pageLabels.publish);
        await captureBottom('发布设备_表单底部');
        await captureRoute('/pages/my-items/index', pageLabels['my-items']);
        const borrowerOrders = await captureRoute('/pages/orders/index?role=borrower', '订单列表_我租入的');
        const ownerOrders = await captureRoute('/pages/orders/index?role=owner', '订单列表_我租出的');
        const orders = [
            ...(borrowerOrders && borrowerOrders.data.orders || []),
            ...(ownerOrders && ownerOrders.data.orders || [])
        ];
        const existingOrderId = orders[0] && orders[0].id || '';
        await captureRoute('/pages/order-detail/index' + (existingOrderId ? '?orderId=' + encodeURIComponent(existingOrderId) : ''), pageLabels['order-detail'],
        {
            missingRecord: !existingOrderId,
            message: existingOrderId ? '读取当前身份实际可见的已有订单，不进行支付、取消、续租或交接。' : '当前身份没有已有订单；未伪造订单，只展示页面实际无记录状态。'
        });
        if (existingOrderId) await captureBottom('订单详情_记录底部');
        await captureRoute('/pages/messages/index', pageLabels.messages);
        const ticketList = await captureRoute('/pages/tickets/index', pageLabels.tickets);
        await captureBottom('客服与申诉_表单底部');
        const tickets = ticketList && ticketList.data.tickets || [];
        const existingTicketId = tickets[0] && tickets[0].id || '';
        await captureRoute('/pages/ticket-detail/index' + (existingTicketId ? '?ticketId=' + encodeURIComponent(existingTicketId) : ''), pageLabels['ticket-detail'],
        {
            missingRecord: !existingTicketId,
            message: existingTicketId ? '读取当前身份实际可见的已有工单，不回复或更改处理状态。' : '当前身份没有已有工单；未伪造消息、证据或处理结果。'
        });
        if (existingTicketId) await captureBottom('工单详情_记录底部');
        await captureRoute('/pages/coupons/index', pageLabels.coupons);
        for (const [type, label] of [
                ['rental', '租赁规则'],
                ['service', '服务协议'],
                ['privacy', '隐私政策']
            ])
        {
            await captureRoute('/pages/rules/index?type=' + type, label);
            await captureBottom(label + '_原文底部');
        }
        await captureRoute('/pages/account/index', pageLabels.account);
        await captureRoute('/pages/admin/index', '负责人后台_真实锁定');
        await captureRoute('/pages/login/index?returnTo=admin', '负责人身份授权_未开通');
    }

    async function captureSection(selector, name)
    {
        const top = await miniProgram.evaluate(function readSectionTop(sectionSelector)
        {
            return new Promise(function resolveSection(resolve)
            {
                wx.createSelectorQuery().select(sectionSelector).boundingClientRect(function readRect(rect)
                {
                    resolve(rect ? rect.top : null);
                }).exec();
            });
        }, selector);
        assert.notEqual(top, null, '缺少待检查区段 ' + selector);
        const page = await miniProgram.currentPage();
        const scrollTop = await page.scrollTop();
        await miniProgram.pageScrollTo(Math.max(0, Number(scrollTop) + Number(top) - report.window.statusBarHeight - 88));
        await page.waitFor(300);
        return captureCurrent(name,
        {
            message: '滚动至真实页面区段，检查大字体下的完整金额、时间或表单提示。'
        });
    }

    async function captureReadability()
    {
        await openPage('/pages/home/index');
        await miniProgram.pageScrollTo(280);
        await captureCurrent('首页_金额可读性');
        await openPage('/pages/detail/index?itemId=owner-canon-m50ii');
        await captureSection('.price-line', '佳能M50双镜头_租金与押金');
        await captureSection('.date-range', '佳能M50双镜头_取还日期');
        const ordersPage = await openPage('/pages/orders/index?role=borrower');
        const orders = await ordersPage.data('orders');
        if (orders && orders[0])
        {
            await captureSection('.order-dates', '订单列表_取还时间与金额');
            await openPage('/pages/order-detail/index?orderId=' + encodeURIComponent(orders[0].id));
            await captureSection('.fee-panel', '订单详情_费用明细');
        }
        const publishPage = await openPage('/pages/publish/index');
        const title = await publishPage.data('title');
        assert.equal(title, '', '只检查未填写的新设备表单');
        await miniProgram.pageScrollTo(100000);
        await publishPage.waitFor(350);
        const submit = await publishPage.$('.publish-actions button.primary');
        assert.ok(submit, '缺少提交审核按钮');
        await submit.tap();
        await publishPage.waitFor(async function nameErrorVisible()
        {
            return Boolean((await publishPage.data('fieldErrors') || {}).title);
        });
        assert.equal((await publishPage.data('fieldErrors')).title, '请填写设备名称');
        await captureSection('.field-invalid', '发布设备_设备名称未填写校验');
    }

    async function captureUnsubmittedForm()
    {
        const page = await openPage('/pages/verification/index');
        const user = await page.data('user');
        assert.equal(user && user.verificationStatus, 'unverified', '只记录实际未提交的认证身份');
        await captureCurrent('校内认证_未提交表单');
        await captureBottom('校内认证_未提交表单底部');
        const submit = await page.$('button.primary');
        await submit.tap();
        await page.waitFor(async function nameErrorVisible()
        {
            return Boolean((await page.data('fieldErrors') || {}).realName);
        });
        assert.equal((await page.data('fieldErrors')).realName, '请填写姓名');
        await captureSection('.field-invalid', '校内认证_姓名校验');
    }

    miniProgram.on('exception', function recordException(error)
    {
        report.exceptions.push(String(error.message || error));
        saveReport();
    });

    try
    {
        const profile = await openPage('/pages/profile/index');
        assert.equal(await profile.data('isDemo'), true, '脚本不在正式云端环境运行');
        const user = await profile.data('user');
        initialRole = user && user.demoRole || 'guest';
        assert.ok(availableRoles.includes(initialRole), '当前身份不能安全恢复，停止验收');
        report.initialRole = initialRole;
        const environment = await miniProgram.evaluate(function readActualEnvironment()
        {
            const windowInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            const baseInfo = wx.getAppBaseInfo ? wx.getAppBaseInfo() : windowInfo;
            return (
            {
                windowInfo:
                {
                    windowWidth: windowInfo.windowWidth,
                    windowHeight: windowInfo.windowHeight,
                    screenWidth: windowInfo.screenWidth,
                    screenHeight: windowInfo.screenHeight,
                    pixelRatio: windowInfo.pixelRatio,
                    statusBarHeight: windowInfo.statusBarHeight,
                    safeArea: windowInfo.safeArea
                },
                fontSizeSetting: baseInfo.fontSizeSetting || null
            });
        });
        assert.ok(Number(environment.windowInfo.windowWidth) > 0, '无法读取模拟器实际宽度');
        report.window = environment.windowInfo;
        report.baseFontSize = environment.fontSizeSetting;
        previewPath = path.join(options.designPath, '预览', report.window.windowWidth + 'px');
        fs.mkdirSync(previewPath,
        {
            recursive: true
        });
        const reportName = safeFilename('原生设计验收_' + options.phase + '_' + options.role + (options.viewportLabel ? '_' + options.viewportLabel : '')) + '.json';
        reportPath = path.join(previewPath, reportName);
        saveReport();
        const roles = options.role === 'all' ? availableRoles : [options.role];
        for (const role of roles)
        {
            await switchRole(role);
            if (options.phase === 'fold')
            {
                await captureRoute('/pages/home/index', '首页');
            }
            else if (options.phase === 'readability')
            {
                await captureReadability();
            }
            else if (options.phase === 'form')
            {
                await captureUnsubmittedForm();
            }
            else if (options.phase === 'pages' || options.phase === 'full' && role === 'borrower')
            {
                await captureCompletePages();
            }
            else
            {
                await captureMainPages();
                if (options.phase !== 'core') await captureRoute('/pages/verification/index', pageLabels.verification);
                if (options.phase === 'core' && role === 'borrower') await captureDetails();
            }
        }
        report.status = report.failures.length || report.exceptions.length || report.screenshots.some(function hasUnexpectedPageError(entry)
        {
            return entry.state === 'error';
        }) ? 'needs-review' : 'completed';
        report.completedAt = new Date().toISOString();
    }
    catch (error)
    {
        report.status = 'failed';
        report.failures.push(
        {
            message: error.message
        });
        throw error;
    }
    finally
    {
        try
        {
            if (report.initialRole)
            {
                await switchRole(initialRole);
                report.restoredInitialRole = true;
                await miniProgram.reLaunch('/pages/home/index');
            }
        }
        catch (error)
        {
            report.restoredInitialRole = false;
            report.failures.push(
            {
                stage: 'restore-initial-role',
                message: error.message
            });
            report.status = 'needs-review';
        }
        finally
        {
            saveReport();
            await miniProgram.disconnect();
        }
    }
    console.log(JSON.stringify(
    {
        status: report.status,
        reportPath,
        width: report.window.windowWidth,
        screenshotCount: report.screenshots.length,
        checkedPageCount: report.checkedPageCount,
        failures: report.failures,
        exceptions: report.exceptions,
        restoredInitialRole: report.restoredInitialRole
    }));
    return report;
}

if (require.main === module)
{
    runRedesignQa().catch(function handleError(error)
    {
        console.error(error.stack);
        process.exitCode = 1;
    });
}

module.exports =
{
    resolveOptions,
    classifyState,
    runRedesignQa
};
