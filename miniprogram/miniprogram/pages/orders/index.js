const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        orders: [],
        role: 'borrower',
        status: 'all',
        filters: [
        {
            id: 'all',
            label: '全部'
        },
        {
            id: 'pendingOwner',
            label: '待确认'
        },
        {
            id: 'pendingPayment',
            label: '待付款'
        },
        {
            id: 'renting',
            label: '租赁中'
        },
        {
            id: 'completed',
            label: '已完成'
        }]
    },
    ...kit.commonMethods(),
    onLoad(options)
    {
        this.setData(
        {
            role: options.role === 'owner' ? 'owner' : 'borrower'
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
            const result = await api.call('listOrders',
            {
                role: this.data.role,
                status: this.data.status
            });
            this.setData(
            {
                orders: (result.orders || []).map(order =>
                {
                    const decorated = kit.decorateOrder(order);
                    const owner = this.data.role === 'owner';
                    const nextLabels =
                    {
                        pendingOwner: owner ? '确认档期' : '查看申请',
                        pendingPayment: owner ? '查看付款进度' : '前往付款',
                        pendingDropoff: owner ? '查看交付安排' : '查看交接进度',
                        pendingPickup: owner ? '查看交接进度' : '查看领取安排',
                        renting: '查看取还安排',
                        pendingInspection: '查看验收进度',
                        pendingResolution: '查看处理进度'
                    };
                    return Object.assign(
                    {
                    }, decorated,
                    {
                        hasEquipmentPhoto: Boolean(decorated.itemImage && !/placeholder|\/assets\/products\//.test(decorated.itemImage)),
                        finished: ['completed', 'cancelled', 'rejected'].includes(decorated.status),
                        nextActionLabel: nextLabels[decorated.status] || '查看订单'
                    });
                })
            });
        });
    },
    switchRole(event)
    {
        this.setData(
        {
            role: event.currentTarget.dataset.role
        });
        this.loadData();
    },
    filterStatus(event)
    {
        this.setData(
        {
            status: event.currentTarget.dataset.status
        });
        this.loadData();
    },
    openOrder(event)
    {
        wx.navigateTo(
        {
            url: '/pages/order-detail/index?orderId=' + event.currentTarget.dataset.id
        });
    }
});
