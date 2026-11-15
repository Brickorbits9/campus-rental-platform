const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: false,
        error: '',
        busy: false,
        agreement: false,
        nickname: '',
        returnTo: '',
        ownerPhoneMasked: '199****0000',
        adminConfigured: false,
        adminReason: '',
        isDemo: api.isDemo(),
        roles: [],
        roleIndex: 0
    },
    ...kit.commonMethods(),
    onLoad(options)
    {
        this.setData(
        {
            returnTo: options.returnTo === 'admin' ? 'admin' : ''
        });
    },
    onShow()
    {
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            this.setData(
            {
                roles: api.isDemo() && api.getDemoRoles ? api.getDemoRoles().filter(role => ['guest', 'pending', 'borrower'].includes(role.id)) : []
            });
            if (this.data.returnTo === 'admin')
            {
                const access = await api.call('getAdminAccess',
                {
                });
                this.setData(
                {
                    ownerPhoneMasked: access.ownerPhoneMasked || '199****0000',
                    adminConfigured: Boolean(access.configured) && !api.isDemo(),
                    adminReason: access.reason || '仅限负责人微信手机号授权后进入'
                });
            }
        });
    },
    toggleAgreement(event)
    {
        this.setData(
        {
            agreement: event.detail.value.includes('yes')
        });
    },
    async onPhoneNumber(event)
    {
        if (api.isDemo()) return wx.showToast(
        {
            title: '请先接入正式微信与云环境',
            icon: 'none'
        });
        if (!this.data.agreement) return wx.showToast(
        {
            title: '请先阅读并同意协议',
            icon: 'none'
        });
        if (!event.detail.code) return wx.showToast(
        {
            title: '需要手机号授权才能继续',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            await api.call('login',
            {
                phoneCode: event.detail.code,
                nickname: this.data.nickname || (this.data.returnTo === 'admin' ? '设备负责人' : '校园用户')
            });
            const session = await getApp().refreshSession();
            if (this.data.returnTo === 'admin')
            {
                const access = await api.call('getAdminAccess',
                {
                });
                if (!session.user || session.user.ownerAdministrator !== true || access.allowed !== true)
                {
                    wx.showModal(
                    {
                        title: '该账号没有后台权限',
                        content: '请使用负责人绑定的微信和手机号授权，其他账号无法进入后台。',
                        showCancel: false
                    });
                    return;
                }
                wx.redirectTo(
                {
                    url: '/pages/admin/index'
                });
                return;
            }
            wx.redirectTo(
            {
                url: '/pages/verification/index'
            });
        });
    },
    async demoLogin()
    {
        if (this.data.returnTo === 'admin') return;
        if (!this.data.agreement) return wx.showToast(
        {
            title: '请先阅读并同意协议',
            icon: 'none'
        });
        if (!api.isDemo()) return;
        await kit.run(this, async () =>
        {
            await api.setDemoRole('pending');
            await getApp().refreshSession();
            wx.redirectTo(
            {
                url: '/pages/verification/index'
            });
        });
    },
    selectDemoRole(event)
    {
        this.setData(
        {
            roleIndex: Number(event.detail.value)
        });
    },
    async enterDemoRole()
    {
        if (this.data.returnTo === 'admin') return;
        if (!api.isDemo()) return;
        await kit.run(this, async () =>
        {
            await api.setDemoRole(this.data.roles[this.data.roleIndex].id);
            await getApp().refreshSession();
            wx.switchTab(
            {
                url: '/pages/home/index'
            });
        });
    }
});
