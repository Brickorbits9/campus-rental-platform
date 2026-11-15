const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const automator = require('miniprogram-automator');

const defaultDeliveryPath = '/Users/brickchen/Desktop/校园租赁平台_项目资料/校园租赁平台_软件交付/真实设备与负责人后台';
const expectedItems =
{
    'owner-pocket4':
    {
        dailyRentCents: 4000,
        weeklyRentCents: 20000,
        depositCents: 4000
    },
    'owner-canon-m50ii':
    {
        dailyRentCents: 3000,
        weeklyRentCents: 15000,
        depositCents: 3000
    }
};

function resolveDeliveryPaths(override)
{
    const deliveryPath = path.resolve(override || process.env.CAMPUS_DELIVERY_PATH || defaultDeliveryPath);
    const previewPath = path.join(deliveryPath, 'preview');
    const reportPath = path.join(deliveryPath, '说明');
    fs.mkdirSync(previewPath,
    {
        recursive: true
    });
    fs.mkdirSync(reportPath,
    {
        recursive: true
    });
    return (
    {
        deliveryPath,
        previewPath,
        reportPath
    });
}

function assertCatalogItems(items, verified)
{
    assert.equal(items.length, 2, '可租目录应仅含两台已确认设备');
    assert.deepEqual(items.map(function itemId(item)
    {
        return item.id;
    }).sort(), Object.keys(expectedItems).sort());
    for (const item of items)
    {
        if (verified)
        {
            const expected = expectedItems[item.id];
            assert.equal(item.dailyRentCents, expected.dailyRentCents, item.id + ' 日租金');
            assert.equal(item.weeklyRentCents, expected.weeklyRentCents, item.id + ' 周租金');
            assert.equal(item.depositCents, expected.depositCents, item.id + ' 押金');
        }
        else
        {
            for (const field of ['dailyRentCents', 'weeklyRentCents', 'depositCents', 'ownerId'])
            {
                assert.equal(Object.hasOwn(item, field), false, '访客目录不应包含 ' + field);
            }
        }
    }
}

async function readHome(miniProgram)
{
    const page = await miniProgram.reLaunch('/pages/home/index');
    await page.waitFor(async function homeLoaded()
    {
        return !(await page.data('loading'));
    });
    const data = await page.data();
    assert.ok(!data.error, data.error || '首页加载失败');
    assertCatalogItems(data.items || [], Boolean(data.verified));
    return (
    {
        page,
        data
    });
}

async function runNativeQa(options =
{
})
{
    const output = resolveDeliveryPaths(options.deliveryPath);
    const miniProgram = await automator.connect(
    {
        wsEndpoint: options.wsEndpoint || 'ws://127.0.0.1:9420'
    });
    const results = [];
    const exceptions = [];
    const checkedRoutes = new Set();
    let initialRole = 'guest';
    let dialogsPrepared = false;
    miniProgram.on('exception', function recordException(error)
    {
        exceptions.push(String(error.message || error));
    });

    async function openPage(url)
    {
        const page = await miniProgram.reLaunch(url);
        await page.waitFor(async function pageLoaded()
        {
            return !(await page.data('loading'));
        });
        await page.waitFor(250);
        const error = await page.data('error');
        assert.ok(!error, page.path + ': ' + error);
        checkedRoutes.add(page.path);
        return page;
    }

    async function callMethod(method, argument)
    {
        return miniProgram.evaluate(async function invokeCurrentPage(name, value)
        {
            const pages = getCurrentPages();
            return pages[pages.length - 1][name](value);
        }, method, argument);
    }

    async function navigateWith(method, argument)
    {
        const previousPage = await miniProgram.currentPage();
        await miniProgram.evaluate(function invokeNavigation(name, value)
        {
            setTimeout(function navigatePage()
            {
                const pages = getCurrentPages();
                pages[pages.length - 1][name](value);
            }, 120);
            return true;
        }, method, argument);
        await previousPage.waitFor(async function navigationFinished()
        {
            return (await miniProgram.currentPage()).path !== previousPage.path;
        });
        const page = await miniProgram.currentPage();
        await page.waitFor(async function pageLoaded()
        {
            return !(await page.data('loading'));
        });
        checkedRoutes.add(page.path);
        return page;
    }

    async function switchRole(roleId)
    {
        const page = await openPage('/pages/profile/index');
        const roles = await page.data('roles');
        assert.deepEqual(roles.map(function availableRole(role)
        {
            return role.id;
        }), ['guest', 'pending', 'borrower']);
        const roleIndex = roles.findIndex(function findRole(role)
        {
            return role.id === roleId;
        });
        assert.ok(roleIndex >= 0, '没有可切换的普通身份 ' + roleId);
        await callMethod('switchRole',
        {
            detail:
            {
                value: roleIndex
            }
        });
        return page;
    }

    async function screenshot(name, scrollTop = 0)
    {
        await miniProgram.evaluate(function clearNotices()
        {
            wx.hideToast();
            wx.hideLoading();
        });
        await miniProgram.pageScrollTo(scrollTop);
        const page = await miniProgram.currentPage();
        await page.waitFor(350);
        await miniProgram.screenshot(
        {
            path: path.join(output.previewPath, name + '.png')
        });
    }

    async function rejectPrivilegedRole(roleId)
    {
        const page = await openPage('/pages/profile/index');
        const originalRoles = await page.data('roles');
        await miniProgram.evaluate(function clearRoleMessages()
        {
            getApp().nativeQaModalMessages = [];
        });
        await page.setData(
        {
            roles: [
            {
                id: roleId,
                label: roleId
            }]
        });
        try
        {
            await callMethod('switchRole',
            {
                detail:
                {
                    value: 0
                }
            });
            const state = await miniProgram.evaluate(function roleRejectionResult()
            {
                const user = getApp().globalData.user;
                return (
                {
                    role: user && user.demoRole,
                    ownerAdministrator: Boolean(user && user.ownerAdministrator),
                    messages: getApp().nativeQaModalMessages || []
                });
            });
            assert.equal(state.role, 'borrower');
            assert.equal(state.ownerAdministrator, false);
            assert.ok(state.messages.some(function validRejection(message)
            {
                return /有效的演示身份/.test(message);
            }), roleId + ' 不应成为本地可用身份');
        }
        finally
        {
            await page.setData(
            {
                roles: originalRoles
            });
        }
    }

    try
    {
        let page = await openPage('/pages/profile/index');
        assert.equal(await page.data('isDemo'), true, '该脚本仅在本地浏览模式验收');
        const user = await page.data('user');
        initialRole = user && user.demoRole || 'guest';
        await miniProgram.evaluate(function prepareNonConfirmingDialogs()
        {
            const app = getApp();
            app.nativeQaOriginalModal = wx.showModal;
            app.nativeQaModalMessages = [];
            wx.showModal = function rejectNativeQaDialog(input)
            {
                app.nativeQaModalMessages.push(String(input.content || ''));
                const result =
                {
                    confirm: false,
                    cancel: true
                };
                if (input.success) input.success(result);
                if (input.complete) input.complete(result);
                return Promise.resolve(result);
            };
        });
        dialogsPrepared = true;
        await switchRole('guest');
        page = await openPage('/pages/home/index');
        assert.equal(await page.data('verified'), false);
        assertCatalogItems(await page.data('items'), false);
        await screenshot('01_访客首页');
        await screenshot('02_访客价格遮挡', 450);
        results.push('访客仅看到两台真实设备，不返回日租、周租、押金或主人标识');

        await switchRole('borrower');
        page = await openPage('/pages/home/index');
        assert.equal(await page.data('verified'), true);
        assertCatalogItems(await page.data('items'), true);
        await screenshot('03_两台设备与租价');
        await callMethod('inputQuery',
        {
            detail:
            {
                value: 'M50'
            }
        });
        page = await navigateWith('search');
        assert.equal(page.path, 'pages/catalog/index');
        assert.equal(await page.data('query'), 'M50');
        assert.equal((await page.data('items')).length, 1);
        assert.equal((await page.data('items'))[0].id, 'owner-canon-m50ii');
        await screenshot('04_M50搜索结果');
        await openPage('/pages/home/index');
        page = await navigateWith('openCategory',
        {
            currentTarget:
            {
                dataset:
                {
                    category: '影像数码'
                }
            }
        });
        assert.equal(await page.data('category'), '影像数码');
        assertCatalogItems(await page.data('items'), true);
        await screenshot('05_影像设备列表');
        await openPage('/pages/home/index');
        page = await navigateWith('openCategory',
        {
            currentTarget:
            {
                dataset:
                {
                    category: '户外运动'
                }
            }
        });
        assert.equal(await page.data('category'), '户外运动');
        assert.deepEqual(await page.data('items'), []);
        results.push('普通借用者读取正确日周价格与押金，M50搜索和影像分类过滤通过');

        for (const itemId of Object.keys(expectedItems))
        {
            page = await openPage('/pages/detail/index?itemId=' + itemId);
            const item = await page.data('item');
            assert.equal(item.dailyRentCents, expectedItems[itemId].dailyRentCents);
            assert.equal(item.weeklyRentCents, expectedItems[itemId].weeklyRentCents);
            assert.equal(item.depositCents, expectedItems[itemId].depositCents);
            assert.equal((await page.data()).quote, null);
            assert.ok(await page.data('quoteError'), '主人未真实核验前应说明无法预约');
            await page.setData(
            {
                agreement: true
            });
            await callMethod('requestOrder');
            assert.equal((await miniProgram.currentPage()).path, 'pages/detail/index');
            await screenshot(itemId === 'owner-pocket4' ? '06_Pocket4设备详情' : '07_M50双镜头设备详情');
        }
        results.push('两台设备资料与押金正确；负责人未真实核验时不产生预约报价或订单');

        await rejectPrivilegedRole('owner');
        await rejectPrivilegedRole('admin');
        page = await openPage('/pages/profile/index');
        assert.equal(await page.data('isAdmin'), false);
        const adminEntry = await page.$('.admin-entry');
        assert.ok(adminEntry, '个人中心应有负责人后台入口');
        assert.match(await adminEntry.text(), /负责人后台/);
        await screenshot('08_个人中心与负责人入口');
        page = await navigateWith('openAdmin');
        assert.equal(page.path, 'pages/admin/index');
        assert.equal(await page.data('adminAllowed'), false);
        assert.equal(await page.data('accessConfigured'), false);
        for (const field of ['items', 'allItems', 'orders', 'tickets', 'finance', 'verifications'])
        {
            assert.deepEqual(await page.data(field), []);
        }
        assert.deepEqual(await page.data('counts'),
        {
        });
        assert.ok(await page.$('.admin-locked'));
        await screenshot('09_负责人后台锁定');
        page = await openPage('/pages/login/index?returnTo=admin');
        assert.equal(await page.data('adminConfigured'), false);
        assert.equal(await page.data('returnTo'), 'admin');
        await screenshot('10_负责人授权入口');
        results.push('后台入口可见但保持锁定，本地owner/admin角色均拒绝且不展示后台数据');

        const routes = ['/pages/login/index', '/pages/verification/index', '/pages/publish/index', '/pages/orders/index', '/pages/my-items/index', '/pages/messages/index', '/pages/tickets/index', '/pages/rules/index', '/pages/coupons/index', '/pages/account/index'];
        let existingOrderId = '';
        let existingTicketId = '';
        for (const route of routes)
        {
            page = await openPage(route);
            if (route === '/pages/login/index') await screenshot('11_普通登录');
            if (route === '/pages/publish/index') await screenshot('12_设备发布表单');
            if (route === '/pages/orders/index')
            {
                const orders = await page.data('orders') || [];
                existingOrderId = orders[0] && orders[0].id || '';
            }
            if (route === '/pages/tickets/index')
            {
                const tickets = await page.data('tickets') || [];
                existingTicketId = tickets[0] && tickets[0].id || '';
            }
        }
        if (existingOrderId)
        {
            await openPage('/pages/order-detail/index?orderId=' + encodeURIComponent(existingOrderId));
            await screenshot('13_已有订单只读查看');
        }
        if (existingTicketId)
        {
            await openPage('/pages/ticket-detail/index?ticketId=' + encodeURIComponent(existingTicketId));
            await screenshot('14_已有工单只读查看');
        }
        results.push(checkedRoutes.size + '类原生页面实际加载，无新增订单、支付、交接或工单');
        assert.equal(exceptions.length, 0, exceptions.join('\n'));
        const report =
        {
            checkedAt: new Date().toISOString(),
            environment: '微信开发者工具本地浏览；负责人真实授权尚未配置',
            resetPerformed: false,
            businessWritesPerformed: false,
            checkedPageCount: checkedRoutes.size,
            checkedRoutes: Array.from(checkedRoutes),
            results,
            exceptions
        };
        fs.writeFileSync(path.join(output.reportPath, '原生页面验收记录.json'), JSON.stringify(report, null, 4) + '\n');
        process.stdout.write(JSON.stringify(report) + '\n');
        return report;
    }
    finally
    {
        try
        {
            if (dialogsPrepared)
            {
                await miniProgram.evaluate(function restoreNativeDialogs()
                {
                    const app = getApp();
                    if (typeof app.nativeQaOriginalModal === 'function') wx.showModal = app.nativeQaOriginalModal;
                    delete app.nativeQaOriginalModal;
                    delete app.nativeQaModalMessages;
                });
            }
            if (['guest', 'pending', 'borrower'].includes(initialRole)) await switchRole(initialRole);
            await openPage('/pages/home/index');
        }
        finally
        {
            await miniProgram.disconnect();
        }
    }
}

if (require.main === module)
{
    runNativeQa().catch(function handleError(error)
    {
        process.stderr.write(error.stack + '\n');
        process.exitCode = 1;
    });
}

module.exports =
{
    runNativeQa,
    readHome,
    resolveDeliveryPaths,
    assertCatalogItems
};
