const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        user: null,
        verified: false,
        isDemo: api.isDemo(),
        roles: [],
        roleIndex: 0
    },
    ...kit.commonMethods(),
    onShow()
    {
        kit.setTab(this, 2);
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const roles = api.isDemo() && api.getDemoRoles ? api.getDemoRoles() : [];
            this.setData(
            {
                roles,
                avatarText: this.data.user ? (this.data.user.nickname || '同学').slice(0, 1) : '访',
                roleIndex: Math.max(0, roles.findIndex(role => role.id === (this.data
                    .user && this.data.user.demoRole || 'guest')))
            });
        });
    },
    openLogin()
    {
        wx.navigateTo(
        {
            url: this.data.user ? '/pages/verification/index' : '/pages/login/index'
        });
    },
    openPage(event)
    {
        if (kit.guard()) wx.navigateTo(
        {
            url: event.currentTarget.dataset.url
        });
    },
    openAccount()
    {
        if (!this.data.user) return kit.promptLogin();
        wx.navigateTo(
        {
            url: '/pages/account/index'
        });
    },
    openOrders(event)
    {
        if (kit.guard()) wx.navigateTo(
        {
            url: '/pages/orders/index?role=' + event.currentTarget.dataset.role
        });
    },
    openAdmin()
    {
        wx.navigateTo(
        {
            url: '/pages/admin/index'
        });
    },
    async switchRole(event)
    {
        if (!api.isDemo() || !api.setDemoRole) return;
        const role = this.data.roles[Number(event.detail.value)];
        await kit.run(this, async () =>
        {
            await api.setDemoRole(role.id);
            await this.loadData();
        }, '演示身份已切换');
    },
    resetDemo()
    {
        if (!api.isDemo() || !api.resetDemo) return;
        wx.showModal(
        {
            title: '重置本地演示',
            content: '演示中创建的设备、订单和工单将清空。',
            success: result =>
            {
                if (result.confirm) kit.run(this, async () =>
                {
                    await api.resetDemo();
                    await this.loadData();
                }, '演示已重置');
            }
        });
    }
});
