const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        tickets: [],
        orderId: '',
        content: '',
        files: [],
        types: ['租赁咨询', '交接安排', '退款与结算', '损坏与争议', '其他问题'],
        typeIndex: 0
    },
    ...kit.commonMethods(),
    onLoad(options)
    {
        this.setData(
        {
            orderId: options.orderId || ''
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
            const result = await api.call('listTickets',
            {

            });
            this.setData(
            {
                tickets: (result.tickets || []).map(ticket => Object.assign(
                {

                }, ticket,
                {
                    statusLabel: (
                    {
                        open: '等待平台回复',
                        processing: '平台处理中',
                        closed: '已关闭'
                    })[ticket.status] || ticket.status,
                    timeLabel: kit.dateLabel(ticket.updatedAt),
                    summary: ticket.messages && ticket.messages.length ? ticket
                        .messages[ticket.messages.length - 1].content : ''
                }))
            });
        });
    },
    chooseType(event)
    {
        this.setData(
        {
            typeIndex: Number(event.detail.value)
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
    removeFile(event)
    {
        this.setData(
        {
            files: this.data.files.filter((file, index) => index !== Number(event.currentTarget.dataset
                .index))
        });
    },
    async submit()
    {
        if (!this.data.content.trim()) return wx.showToast(
        {
            title: '请填写需要平台协助的事项',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            const result = await api.call('createTicket',
            {
                orderId: this.data.orderId,
                type: this.data.types[this.data.typeIndex],
                content: this.data.content.trim(),
                files: this.data.files
            });
            this.setData(
            {
                content: '',
                files: []
            });
            wx.navigateTo(
            {
                url: '/pages/ticket-detail/index?ticketId=' + result.ticket.id
            });
        }, '工单已提交');
    },
    openTicket(event)
    {
        wx.navigateTo(
        {
            url: '/pages/ticket-detail/index?ticketId=' + event.currentTarget.dataset.id
        });
    }
});
