const api = require('../../services/api');
const kit = require('../../components/helpers');

const purposeLabels =
{
    ownerDrop: '出租人交付',
    borrowerPickup: '承租人领取',
    borrowerReturn: '承租人归还',
    ownerCollect: '出租人取回'
};
const fundLabels =
{
    unpaid: '未支付',
    pending: '待处理',
    notEligible: '尚未进入结算',
    partiallyRefunded: '已部分退款',
    paid: '已支付',
    succeeded: '已完成',
    processing: '处理中',
    pendingRefund: '待退款',
    refunding: '退款处理中',
    refunded: '已退款',
    partial: '部分处理中',
    disputed: '争议处理中',
    notRequired: '无需处理',
    pendingEligibility: '等待验收',
    pendingSettlement: '待结算',
    settled: '已结算',
    failed: '处理失败',
    awaiting: '等待处理'
};

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        orderId: '',
        order: null,
        actions: [],
        actionMap:
        {

        },
        isOwner: false,
        credential: null,
        extensionOpen: false,
        extensionDate: '',
        extensionTime: '18:00',
        extensionAgreement: false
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
            const result = await api.call('getOrder',
            {
                orderId: this.data.orderId
            });
            const order = kit.decorateOrder(result.order);
            const actionMap =
            {

            };
            (result.actions || []).forEach(action => actionMap[action] = true);
            const isOwner = Boolean(this.data.user && this.data.user.id === order.ownerId);
            const isBorrower = Boolean(this.data.user && this.data.user.id === order.borrowerId);
            const nextSteps =
            {
                pendingOwner: isOwner ? '请核对设备档期、租期和费用，再决定是否接单。' : '出租人确认档期后，再进行付款。',
                pendingPayment: isOwner ? '档期已确认，等待承租人完成付款。' : '出租人已确认档期，请在订单付款时限内完成付款。',
                pendingDropoff: isOwner ? '请按平台安排交付设备，交付时共同核验设备与配件。' : '等待出租人向平台交付，验机后通知领取。',
                pendingPickup: isBorrower ? '设备已交付平台，请按预约时间领取，并出示取还凭证。' : '设备已交付平台，等待承租人按预约领取。',
                renting: '请按约定时间归还，续租需先申请确认。',
                pendingInspection: '设备已归还，等待核对验机记录与归还情况。',
                pendingResolution: '订单正在处理中，进展与处理依据会保留在订单记录中。',
                completed: isOwner && ['platformAfterReturn', 'platformAfterInspection'].includes(order.custodyStatus) ? '订单已完成，设备仍在平台，请按取还凭证安排取回。押金和结算进度分别记录。' : '订单已完成，支付、押金与结算进度请分别查看下方记录。',
                cancelled: '订单已取消，退款与资金进度以实际渠道结果为准。',
                rejected: '本次租赁申请未通过，可查看订单记录了解处理情况。'
            };
            const purposeOptions = [];
            if (isOwner && order.status === 'pendingDropoff') purposeOptions.push(
            {
                purpose: 'ownerDrop',
                label: purposeLabels.ownerDrop
            });
            if (isBorrower && order.status === 'pendingPickup') purposeOptions.push(
            {
                purpose: 'borrowerPickup',
                label: purposeLabels.borrowerPickup
            });
            if (isBorrower && order.status === 'renting') purposeOptions.push(
            {
                purpose: 'borrowerReturn',
                label: purposeLabels.borrowerReturn
            });
            if (isOwner && (['platformAfterReturn', 'platformAfterInspection'].includes(order
                    .custodyStatus) || actionMap.ownerCollect)) purposeOptions.push(
            {
                purpose: 'ownerCollect',
                label: purposeLabels.ownerCollect
            });
            const extension = order.extension ? Object.assign(
            {

            }, order.extension,
            {
                endLabel: kit.dateLabel(order.extension.endAt),
                payableText: kit.money((order.extension.quote ||
                {

                }).payableCents),
                statusLabel: (
                {
                    pendingOwner: '待出租人确认',
                    pendingPayment: '待补付',
                    paid: '续租已生效',
                    rejected: '续租未通过'
                })[order.extension.status] || order.extension.status
            }) : null;
            this.setData(
            {
                order,
                hasEquipmentPhoto: Boolean(order.itemImage && !/placeholder|\/assets\/products\//.test(order.itemImage)),
                nextStepCopy: nextSteps[order.status] || '履约和资金进度分别记录，可随时查询。',
                statusIcon: order.status === 'completed' ? 'check-circle' : (order.status === 'pendingResolution' ? 'warning-circle' : 'clock'),
                item: result.item,
                actions: result.actions || [],
                actionMap,
                isOwner,
                purposeOptions,
                extension,
                extensionDate: kit.isoDate(order.endAt + 86400000),
                demoNowLabel: kit.dateLabel(api.getDemoNow()),
                paymentLabel: fundLabels[order.paymentStatus] || order.paymentStatus ||
                    '未支付',
                depositLabel: fundLabels[order.depositStatus] || order.depositStatus ||
                    '等待处理',
                settlementLabel: fundLabels[order.settlementStatus] || order
                    .settlementStatus || '等待处理',
                inspectionLabel: order.inspectionResult === 'passed' ? '验收通过' : '存在争议'
            });
        });
    },
    async acceptOrder(event)
    {
        const accept = event.currentTarget.dataset.accept === true || event.currentTarget.dataset.accept ===
            'true';
        const result = await new Promise(resolve => wx.showModal(
        {
            title: accept ? '确认接下这笔租赁' : '拒绝本次申请',
            content: accept ? '请确认设备档期、租期和费用，并同意该订单租赁合同。接单后承租人会收到付款通知。' : '申请将关闭，不会向承租人收款。',
            confirmText: accept ? '同意并接单' : '确认拒绝',
            success: resolve
        }));
        if (!result.confirm) return;
        await kit.run(this, async () =>
        {
            await api.call('acceptOrder',
            {
                orderId: this.data.orderId,
                accept,
                agreementAccepted: accept,
                reason: accept ? '' : '出租人暂时无法提供设备'
            });
            if (accept && api.subscribe) await api.subscribe().catch(() =>
            {

            });
            await this.loadData();
        }, accept ? '已接单' : '申请已拒绝');
    },
    async payOrder()
    {
        await kit.run(this, async () =>
        {
            const result = await api.call('payOrder',
            {
                orderId: this.data.orderId
            });
            if (result.requiresPayment && result.paymentParams)
            {
                await new Promise((resolve, reject) => wx.requestPayment(Object.assign(
                {

                }, result.paymentParams,
                {
                    success: resolve,
                    fail: reject
                })));
            }
            if (api.subscribe) await api.subscribe().catch(() =>
            {

            });
            await this.loadData();
            wx.showToast(
            {
                title: api.isDemo() ? '演示付款已记录' : '支付结果已刷新',
                icon: 'none'
            });
        });
    },
    cancelOrder()
    {
        wx.showModal(
        {
            title: '确认取消这笔订单',
            content: '领取前取消，退还租金、承租人佣金及押金。实际退款进度以订单记录为准。',
            success: result =>
            {
                if (result.confirm) kit.run(this, async () =>
                {
                    await api.call('cancelOrder',
                    {
                        orderId: this.data.orderId,
                        reason: '用户取消'
                    });
                    await this.loadData();
                }, '订单已取消');
            }
        });
    },
    async getCredential(event)
    {
        const purpose = event.currentTarget.dataset.purpose;
        await kit.run(this, async () =>
        {
            const result = await api.call('getCredential',
            {
                orderId: this.data.orderId,
                purpose
            });
            this.setData(
            {
                credential: Object.assign(
                {

                }, result.credential,
                {
                    label: purposeLabels[purpose],
                    expiresLabel: kit.dateLabel(result.credential.expiresAt)
                })
            });
        });
    },
    copyCredential()
    {
        wx.setClipboardData(
        {
            data: this.data.credential.code
        });
    },
    toggleExtension()
    {
        this.setData(
        {
            extensionOpen: !this.data.extensionOpen
        });
    },
    changeExtensionDate(event)
    {
        this.setData(
        {
            extensionDate: event.detail.value
        });
    },
    changeExtensionTime(event)
    {
        this.setData(
        {
            extensionTime: event.detail.value
        });
    },
    changeExtensionAgreement(event)
    {
        this.setData(
        {
            extensionAgreement: event.detail.value.includes('yes')
        });
    },
    async requestExtension()
    {
        if (!this.data.extensionAgreement) return wx.showToast(
        {
            title: '请确认续租规则',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            await api.call('requestExtension',
            {
                orderId: this.data.orderId,
                endAt: new Date(
                    `${this.data.extensionDate}T${this.data.extensionTime}:00+08:00`
                ).getTime(),
                agreementAccepted: true
            });
            this.setData(
            {
                extensionOpen: false
            });
            await this.loadData();
        }, '续租申请已提交');
    },
    async respondExtension(event)
    {
        await kit.run(this, async () =>
        {
            await api.call('respondExtension',
            {
                orderId: this.data.orderId,
                accept: event.currentTarget.dataset.accept === true || event
                    .currentTarget.dataset.accept === 'true'
            });
            await this.loadData();
        }, '续租结果已更新');
    },
    async payExtension()
    {
        await kit.run(this, async () =>
        {
            const result = await api.call('payExtension',
            {
                orderId: this.data.orderId
            });
            if (result.requiresPayment && result.paymentParams) await new Promise((resolve,
                reject) => wx.requestPayment(Object.assign(
            {

            }, result.paymentParams,
            {
                success: resolve,
                fail: reject
            })));
            await this.loadData();
        }, api.isDemo() ? '演示续租付款已记录' : '续租结果已刷新');
    },
    async confirmInspection()
    {
        const result = await new Promise(resolve => wx.showModal(
        {
            title: '确认归还验收无异议',
            content: '请先核对平台的验机记录。确认后将进入无争议押金退款及租金结算流程。',
            success: resolve
        }));
        if (!result.confirm) return;
        await kit.run(this, async () =>
        {
            await api.call('confirmInspection',
            {
                orderId: this.data.orderId
            });
            await this.loadData();
        }, '验收意见已记录');
    },
    createTicket()
    {
        wx.navigateTo(
        {
            url: '/pages/tickets/index?orderId=' + this.data.orderId
        });
    },
    async advanceDemo(event)
    {
        if (!api.isDemo()) return;
        const target = event.currentTarget.dataset.target;
        let hours = Number(event.currentTarget.dataset.hours || 0);
        if (target === 'start') hours = Math.max(0, (this.data.order.startAt - api.getDemoNow()) / 3600000);
        if (target === 'end') hours = Math.max(0, (this.data.order.endAt - api.getDemoNow()) / 3600000);
        await kit.run(this, async () =>
        {
            await api.advanceDemoTime(Math.min(168, hours));
            await this.loadData();
        }, '演示时间已推进');
    }
});
