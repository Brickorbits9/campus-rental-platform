const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        ticketId: '',
        ticket: null,
        content: '',
        files: [],
        closeTicket: false,
        disputedAmount: ''
    },
    ...kit.commonMethods(),
    onLoad(options)
    {
        this.setData(
        {
            ticketId: options.ticketId || ''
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
            const result = await api.call('getTicket',
            {
                ticketId: this.data.ticketId
            });
            const ticket = Object.assign(
            {

            }, result.ticket,
            {
                statusLabel: (
                {
                    open: '等待平台回复',
                    processing: '平台处理中',
                    closed: '已关闭'
                })[result.ticket.status],
                messages: (result.ticket.messages || []).map(message => Object.assign(
                {

                }, message,
                {
                    senderLabel: message.sender === 'platform' ? '平台服务人员' : '申请人',
                    timeLabel: kit.dateLabel(message.at)
                }))
            });
            const roles = this.data.user && this.data.user.roles || [];
            this.setData(
            {
                ticket,
                canResolve: roles.includes('admin') || roles.includes('support'),
                canFinance: roles.includes('admin') || roles.includes('finance')
            });
        });
    },
    async chooseFiles()
    {
        if (this.data.files.length >= 6) return;
        await kit.run(this, async () =>
        {
            this.setData(
            {
                files: this.data.files.concat(await kit.uploadImages('evidence', 6 -
                    this.data.files.length))
            });
        });
    },
    changeClose(event)
    {
        this.setData(
        {
            closeTicket: event.detail.value
        });
    },
    async reply()
    {
        if (!this.data.content.trim()) return wx.showToast(
        {
            title: '请填写回复内容',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            if (this.data.canResolve)
            {
                const payload =
                {
                    ticketId: this.data.ticketId,
                    reply: this.data.content.trim(),
                    resolution: this.data.closeTicket ? 'closed' : 'processing'
                };
                if (this.data.canFinance && this.data.ticket.orderId && this.data
                    .disputedAmount !== '')
                {
                    if (!/^\d+(\.\d{1,2})?$/.test(this.data.disputedAmount)) throw new Error(
                        '争议金额最多保留两位小数');
                    payload.disputedCents = Math.round(Number(this.data.disputedAmount) * 100);
                }
                await api.call('adminResolveTicket', payload);
            }
            else await api.call('replyTicket',
            {
                ticketId: this.data.ticketId,
                content: this.data.content.trim(),
                files: this.data.files
            });
            this.setData(
            {
                content: '',
                files: [],
                disputedAmount: ''
            });
            await this.loadData();
        }, '回复已提交');
    },
    openOrder()
    {
        wx.navigateTo(
        {
            url: '/pages/order-detail/index?orderId=' + this.data.ticket.orderId
        });
    }
});
