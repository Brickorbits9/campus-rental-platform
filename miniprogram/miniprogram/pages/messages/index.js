const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        messages: []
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
            const result = await api.call('listMessages',
            {

            });
            this.setData(
            {
                messages: (result.messages || []).map(message => Object.assign(
                {

                }, message,
                {
                    readAt: message.readAt || (message.read ? message.createdAt : null),
                    timeLabel: kit.dateLabel(message.createdAt || message.at)
                }))
            });
        });
    },
    async openMessage(event)
    {
        const message = this.data.messages.find(value => value.id === event.currentTarget.dataset.id);
        await kit.run(this, async () =>
        {
            await api.call('markMessageRead',
            {
                messageId: message.id
            });
            if (message.orderId) wx.navigateTo(
            {
                url: '/pages/order-detail/index?orderId=' + message.orderId
            });
            else await this.loadData();
        });
    },
    async subscribe()
    {
        await kit.run(this, async () =>
        {
            const result = await api.subscribe();
            wx.showModal(
            {
                title: api.isDemo() ? '本地演示通知' : '通知授权结果',
                content: api.isDemo() ? '演示仅记录站内通知，不会向微信账号或手机号发送消息。' : '授权结果以微信弹窗选择为准。未授权也可以在这里查看订单状态。',
                showCancel: false
            });
            return result;
        });
    }
});
