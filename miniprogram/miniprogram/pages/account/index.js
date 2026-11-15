const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        nickname: '',
        avatar: '',
        exported: false
    },
    ...kit.commonMethods(),
    onShow()
    {
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const user = this.data.user;
            this.setData(
            {
                nickname: user && user.nickname || '',
                avatar: user && user.avatar || ''
            });
        });
    },
    async chooseAvatar()
    {
        await kit.run(this, async () =>
        {
            const images = await kit.uploadImages('item', 1);
            if (images.length) this.setData(
            {
                avatar: images[0]
            });
        });
    },
    async save()
    {
        if (!this.data.nickname.trim()) return wx.showToast(
        {
            title: '请输入昵称',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            await api.call('updateProfile',
            {
                nickname: this.data.nickname.trim(),
                avatar: this.data.avatar
            });
            await this.loadData();
        }, '资料已保存');
    },
    async exportData()
    {
        await kit.run(this, async () =>
        {
            const result = await api.call('exportMyData',
            {

            });
            const path = wx.env.USER_DATA_PATH + '/campus-rental-my-data.json';
            await new Promise((resolve, reject) => wx.getFileSystemManager().writeFile(
            {
                filePath: path,
                data: JSON.stringify(result.data, null, 2),
                encoding: 'utf8',
                success: resolve,
                fail: reject
            }));
            this.setData(
            {
                exported: true
            });
            wx.showModal(
            {
                title: '个人资料已导出',
                content: '已在本机保存你的资料、设备、订单和工单。你可以保存文件或将内容复制到自己的安全位置。',
                confirmText: '保存文件',
                cancelText: '复制内容',
                success: async result =>
                {
                    if (result.confirm && wx.shareFileMessage)
                    {
                        wx.shareFileMessage(
                        {
                            filePath: path,
                            fileName: '校园租赁_个人数据.json',
                            fail: () => wx.setClipboardData(
                            {
                                data: JSON.stringify(this
                                    .exportedData)
                            })
                        });
                    }
                    else wx.setClipboardData(
                    {
                        data: JSON.stringify(this.exportedData, null, 2)
                    });
                }
            });
            this.exportedData = result.data;
        });
    },
    logout()
    {
        wx.showModal(
        {
            title: '退出当前账户',
            content: '退出后，价格将恢复为未认证展示状态。',
            success: result =>
            {
                if (result.confirm) kit.run(this, async () =>
                {
                    await api.call('logout',
                    {

                    });
                    await getApp().refreshSession();
                    wx.switchTab(
                    {
                        url: '/pages/profile/index'
                    });
                });
            }
        });
    },
    requestDeletion()
    {
        wx.showModal(
        {
            title: '申请注销账户',
            content: '须先完成订单、退款及争议。申请后将停用账户，必要的交易资料按适用要求保留。确认提交注销申请？',
            confirmText: '提交申请',
            confirmColor: '#B42332',
            success: result =>
            {
                if (result.confirm) kit.run(this, async () =>
                {
                    await api.call('requestDeletion',
                    {

                    });
                    await api.call('logout',
                    {

                    });
                    await getApp().refreshSession();
                    wx.switchTab(
                    {
                        url: '/pages/profile/index'
                    });
                }, '注销申请已提交');
            }
        });
    }
});
