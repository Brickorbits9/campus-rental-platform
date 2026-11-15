const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const
{
    createRequire
} = require('node:module');

const projectPath = path.resolve(__dirname, '..');
const apiPath = path.join(projectPath, 'miniprogram/services/api.js');

function createUiFixture(user = null)
{
    const modals = [];
    const routes = [];
    const cache = new Map();
    const app =
    {
        globalData:
        {
            user,
            settings:
            {
            }
        }
    };
    const api =
    {
        isDemo()
        {
            return true;
        },
        getDemoNow()
        {
            return Date.parse('2026-10-22T04:00:00Z');
        }
    };
    const wx =
    {
        showModal(options)
        {
            modals.push(options);
        },
        navigateTo(options)
        {
            routes.push('navigateTo:' + options.url);
        },
        switchTab(options)
        {
            routes.push('switchTab:' + options.url);
        }
    };

    function loadModule(filename)
    {
        if (filename === apiPath) return api;
        if (cache.has(filename)) return cache.get(filename);
        const module =
        {
            exports:
            {
            }
        };
        let definition;
        const baseRequire = createRequire(filename);
        const context =
        {
            module,
            exports: module.exports,
            require(request)
            {
                return request.startsWith('.') ? loadModule(baseRequire.resolve(request)) : baseRequire(request);
            },
            getApp()
            {
                return app;
            },
            wx,
            Page(value)
            {
                definition = value;
            },
            Component(value)
            {
                definition = value;
            }
        };
        new vm.Script(fs.readFileSync(filename, 'utf8'),
        {
            filename
        }).runInNewContext(context);
        const result = definition || module.exports;
        cache.set(filename, result);
        return result;
    }

    function createView(relativePath)
    {
        const definition = loadModule(path.join(projectPath, relativePath));
        const view = Object.assign(
        {
        }, definition.methods || definition);
        view.data = JSON.parse(JSON.stringify(definition.data ||
        {
        }));
        view.data.user = user;
        view.setData = function setData(values)
        {
            Object.assign(this.data, values);
        };
        return view;
    }

    return (
    {
        app,
        modals,
        routes,
        createView,
        helpers: loadModule(path.join(projectPath, 'miniprogram/components/helpers.js'))
    });
}

function actionEvent(dataset =
{
})
{
    return (
    {
        currentTarget:
        {
            dataset
        },
        detail:
        {
            itemId: 'owner-pocket4',
            value: 1
        }
    });
}

test('访客、未认证、审核中和未通过用户均可切换三个主界面', function browseMainTabs()
{
    const users = [null, ...['unverified', 'pending', 'rejected'].map(function createUser(status)
    {
        return (
        {
            id: 'browseUser',
            verificationStatus: status
        });
    })];
    for (const user of users)
    {
        const fixture = createUiFixture(user);
        const tabBar = fixture.createView('miniprogram/custom-tab-bar/index.js');
        for (const index of [1, 2, 0])
        {
            tabBar.selectTab(actionEvent(
            {
                index
            }));
            tabBar.data.selected = index;
        }
        assert.deepEqual(fixture.routes, ['switchTab:/pages/catalog/index', 'switchTab:/pages/profile/index', 'switchTab:/pages/home/index']);
        assert.equal(fixture.modals.length, 0);
    }
});

test('访客点击设备、发布、筛选和私人入口时仅提示一次请先登录', function protectGuestActions()
{
    const cases = [
        ['home', 'selectItem'],
        ['home', 'publish'],
        ['home', 'search'],
        ['home', 'openCategory',
        {
            category: '影像数码'
        }],
        ['catalog', 'selectItem'],
        ['catalog', 'publish'],
        ['catalog', 'toggleFilter'],
        ['catalog', 'selectSort'],
        ['catalog', 'search'],
        ['profile', 'openOrders',
        {
            role: 'borrower'
        }],
        ['profile', 'openPage',
        {
            url: '/pages/messages/index'
        }],
        ['profile', 'openPage',
        {
            url: '/pages/my-items/index'
        }],
        ['profile', 'openAccount']
    ];
    for (const [pageName, method, dataset] of cases)
    {
        const fixture = createUiFixture();
        const page = fixture.createView('miniprogram/pages/' + pageName + '/index.js');
        page[method](actionEvent(dataset));
        const label = pageName + '.' + method;
        assert.equal(fixture.modals.length, 1, label);
        assert.equal(fixture.modals[0].title, '请先登录', label);
        assert.equal(fixture.modals[0].cancelText, '继续浏览', label);
        assert.deepEqual(fixture.routes, [], label);
        fixture.modals[0].success(
        {
            confirm: false,
            cancel: true
        });
        assert.deepEqual(fixture.routes, [], label + ' 取消后保留当前界面');
    }
});

test('访客确认登录提示后才进入登录页面', function confirmGuestLogin()
{
    const fixture = createUiFixture();
    assert.equal(fixture.helpers.guard(), false);
    assert.deepEqual(fixture.routes, []);
    assert.equal(fixture.modals[0].confirmText, '去登录');
    fixture.modals[0].success(
    {
        confirm: true
    });
    assert.deepEqual(fixture.routes, ['navigateTo:/pages/login/index']);
});

test('审核中的用户仍可浏览，受限操作提示查看认证进度', function viewPendingProgress()
{
    const fixture = createUiFixture(
    {
        id: 'pendingUser',
        verificationStatus: 'pending'
    });
    const page = fixture.createView('miniprogram/pages/catalog/index.js');
    page.selectItem(actionEvent());
    assert.equal(fixture.modals.length, 1);
    assert.equal(fixture.modals[0].title, '认证审核中');
    assert.equal(fixture.modals[0].confirmText, '查看进度');
    assert.match(fixture.modals[0].content, /继续浏览首页、租赁和我的/);
    assert.deepEqual(fixture.routes, []);
    fixture.modals[0].success(
    {
        confirm: true
    });
    assert.deepEqual(fixture.routes, ['navigateTo:/pages/verification/index']);
});

test('已登录但尚未认证的用户不会被要求重复登录', function continueVerification()
{
    const fixture = createUiFixture(
    {
        id: 'unverifiedUser',
        verificationStatus: 'unverified'
    });
    assert.equal(fixture.helpers.guard(), false);
    assert.equal(fixture.modals[0].title, '请先完成认证');
    assert.equal(fixture.modals[0].confirmText, '去认证');
    fixture.modals[0].success(
    {
        confirm: true
    });
    assert.deepEqual(fixture.routes, ['navigateTo:/pages/verification/index']);
});

test('首页的同校好物入口允许访客直接浏览租赁主界面', function openPublicCatalog()
{
    const fixture = createUiFixture();
    const page = fixture.createView('miniprogram/pages/home/index.js');
    page.openCatalog();
    assert.deepEqual(fixture.routes, ['switchTab:/pages/catalog/index']);
    assert.equal(fixture.modals.length, 0);
});

test('认证通过后详情、发布、订单与私人入口仍可正常打开', function preserveVerifiedNavigation()
{
    const cases = [
        ['home', 'selectItem',
        {
        }, '/pages/detail/index?itemId=owner-pocket4'],
        ['home', 'publish',
        {
        }, '/pages/publish/index'],
        ['catalog', 'selectItem',
        {
        }, '/pages/detail/index?itemId=owner-pocket4'],
        ['catalog', 'publish',
        {
        }, '/pages/publish/index'],
        ['profile', 'openOrders',
        {
            role: 'borrower'
        }, '/pages/orders/index?role=borrower'],
        ['profile', 'openPage',
        {
            url: '/pages/messages/index'
        }, '/pages/messages/index'],
        ['profile', 'openAccount',
        {
        }, '/pages/account/index']
    ];
    for (const [pageName, method, dataset, route] of cases)
    {
        const fixture = createUiFixture(
        {
            id: 'verifiedUser',
            verificationStatus: 'approved'
        });
        const page = fixture.createView('miniprogram/pages/' + pageName + '/index.js');
        page[method](actionEvent(dataset));
        assert.deepEqual(fixture.routes, ['navigateTo:' + route], pageName + '.' + method);
        assert.equal(fixture.modals.length, 0);
    }
});
