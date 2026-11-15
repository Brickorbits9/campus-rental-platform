const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        items: []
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
            const result = await api.call('listMyItems',
            {

            });
            this.setData(
            {
                items: (result.items || []).map(function decorateEquipment(item)
                {
                    const equipment = kit.decorateItem(item);
                    const image = equipment.image || '';
                    return Object.assign(
                    {
                    }, equipment,
                    {
                        photoPending: !image || image.startsWith('/assets/products/') || image.includes('-placeholder.'),
                        statusDescription:
                        {
                            draft: '资料尚未提交，可继续编辑后申请上架。',
                            pending: '设备资料正在审核，可查看并补充资料。',
                            rejected: '请按审核意见补充资料后重新提交。',
                            approved: '已通过上架审核，可维护资料与出租档期。',
                            paused: '已暂停出租，可维护档期或恢复出租。'
                        }[equipment.status] || ''
                    });
                })
            });
        });
    },
    publish()
    {
        if (kit.guard()) wx.navigateTo(
        {
            url: '/pages/publish/index'
        });
    },
    edit(event)
    {
        wx.navigateTo(
        {
            url: '/pages/publish/index?itemId=' + event.currentTarget.dataset.id
        });
    },
    async setStatus(event)
    {
        await kit.run(this, async () =>
        {
            await api.call('setItemStatus',
            {
                itemId: event.currentTarget.dataset.id,
                status: event.currentTarget.dataset.status
            });
            await this.loadData();
        }, '设备状态已更新');
    }
});
