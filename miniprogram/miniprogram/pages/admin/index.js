const api = require('../../services/api');
const kit = require('../../components/helpers');

const purposeOptions = [
{
    id: 'ownerDrop',
    label: '出租人交付'
},
{
    id: 'borrowerPickup',
    label: '承租人领取'
},
{
    id: 'borrowerReturn',
    label: '承租人归还'
},
{
    id: 'ownerCollect',
    label: '出租人取回'
}];

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        section: 'devices',
        adminAllowed: false,
        accessConfigured: false,
        accessReason: '',
        ownerPhoneMasked: '199****0000',
        isDemo: api.isDemo(),
        allItems: [],
        sections: [
        {
            id: 'devices',
            label: '设备管理'
        },
        {
            id: 'review',
            label: '认证与上架'
        },
        {
            id: 'handoff',
            label: '订单与交接'
        },
        {
            id: 'support',
            label: '服务工单'
        },
        {
            id: 'funds',
            label: '退款与结算'
        },
        {
            id: 'settings',
            label: '运营设置'
        }],
        counts:
        {

        },
        verifications: [],
        items: [],
        orders: [],
        tickets: [],
        finance: [],
        reviewReason: '',
        selectedOrderId: '',
        selectedOrder: null,
        purposeOptions,
        purposeIndex: 0,
        credentialCode: '',
        notes: '',
        proofFiles: [],
        checked: [],
        inspectionIndex: 0,
        inspectionResults: ['验收通过', '存在争议'],
        disputedAmount: '',
        acceptingOrders: true,
        couponsEnabled: false,
        announcementsText: '',
        serviceStart: '18:00',
        serviceEnd: '20:00',
        capacity: '2'
    },
    ...kit.commonMethods(),
    onShow()
    {
        this.loadData();
    },
    clearAdminState()
    {
        this.setData(
        {
            adminAllowed: false,
            counts:
            {
            },
            verifications: [],
            items: [],
            allItems: [],
            orders: [],
            tickets: [],
            finance: [],
            selectedOrderId: '',
            selectedOrder: null,
            canReview: false,
            canOperate: false,
            canSupport: false,
            canFinance: false,
            canSettings: false
        });
    },
    async loadData()
    {
        const selectedOrderId = this.data.selectedOrderId;
        this.clearAdminState();
        this.setData(
        {
            loading: true,
            error: ''
        });
        try
        {
            const access = await api.call('getAdminAccess',
            {
            });
            const allowed = access.allowed === true && !api.isDemo();
            this.setData(
            {
                accessConfigured: Boolean(access.configured) && !api.isDemo(),
                ownerPhoneMasked: access.ownerPhoneMasked || '199****0000',
                accessReason: api.isDemo() ? '当前为本地浏览，正式 AppID 和云环境尚未配置，负责人授权暂不可用。' : (access.reason || '请使用负责人微信和绑定手机号授权登录。')
            });
            if (!allowed) return;
            await kit.refreshSession(this);
            if (!this.data.user || this.data.user.ownerAdministrator !== true)
            {
                this.setData(
                {
                    accessReason: '负责人身份信息未通过核验，请重新授权登录。'
                });
                return;
            }
            const result = await api.call('adminOverview',
            {
            });
            const orders = (result.orders || []).map(kit.decorateOrder);
            const settings = result.settings ||
            {
            };
            const service = settings.serviceHours ||
            {
            };
            const selectedOrder = orders.find(order => order.id === selectedOrderId) || null;
            const allItems = (result.items || []).map(item => Object.assign(
            {
            }, kit.decorateItem(item),
            {
                canManage: item.ownerId === this.data.user.id && !item.retiredDemo && !item.retiredReason
            }));
            this.setData(
            {
                adminAllowed: true,
                counts: result.counts ||
                {
                },
                verifications: (result.verifications || []).map(value => Object.assign(
                {
                }, value,
                {
                    identityLabel: (
                    {
                        student: '学生',
                        staff: '教职工',
                        worker: '校内工作人员'
                    })[value.identityType] || value.identityType,
                    timeLabel: kit.dateLabel(value.submittedAt || value.createdAt)
                })),
                items: allItems.filter(item => item.status === 'pending'),
                allItems,
                orders,
                tickets: (result.tickets || []).map(ticket => Object.assign(
                {
                }, ticket,
                {
                    statusLabel: (
                    {
                        open: '待处理',
                        processing: '处理中',
                        closed: '已关闭'
                    })[ticket.status],
                    summary: ticket.messages && ticket.messages.length ? ticket.messages[ticket.messages.length - 1].content : ''
                })),
                finance: (result.finance || []).map(entry => Object.assign(
                {
                }, entry,
                {
                    amountText: kit.money(entry.amountCents),
                    timeLabel: kit.dateLabel(entry.createdAt)
                })),
                selectedOrder,
                selectedOrderId: selectedOrder ? selectedOrder.id : '',
                canReview: true,
                canOperate: true,
                canSupport: true,
                canFinance: true,
                canSettings: true,
                acceptingOrders: settings.acceptingOrders !== false,
                couponsEnabled: Boolean(settings.couponsEnabled),
                announcementsText: (settings.announcements || []).join('\n'),
                serviceStart: service.start || '18:00',
                serviceEnd: service.end || '20:00',
                capacity: String(service.capacity || 2)
            });
        }
        catch (error)
        {
            this.clearAdminState();
            this.setData(
            {
                accessReason: error.message || '暂时无法核验负责人权限，请稍后重试。'
            });
        }
        finally
        {
            this.setData(
            {
                loading: false
            });
            wx.stopPullDownRefresh();
        }
    },
    guardAdmin()
    {
        if (this.data.adminAllowed && this.data.user && this.data.user.ownerAdministrator === true && !api.isDemo()) return true;
        wx.showToast(
        {
            title: '请先完成负责人授权',
            icon: 'none'
        });
        return false;
    },
    loginOwner()
    {
        if (api.isDemo()) return;
        wx.navigateTo(
        {
            url: '/pages/login/index?returnTo=admin'
        });
    },
    async syncOwnerCatalog()
    {
        if (!this.guardAdmin()) return;
        await kit.run(this, async () =>
        {
            await api.call('adminSyncOwnerCatalog',
            {
            });
            await this.loadData();
        }, '负责人设备目录已同步');
    },
    editItem(event)
    {
        if (!this.guardAdmin()) return;
        const item = this.data.allItems.find(value => value.id === event.currentTarget.dataset.id);
        if (!item || !item.canManage) return;
        wx.navigateTo(
        {
            url: '/pages/publish/index?itemId=' + encodeURIComponent(item.id)
        });
    },
    async setDeviceStatus(event)
    {
        if (!this.guardAdmin()) return;
        const item = this.data.allItems.find(value => value.id === event.currentTarget.dataset.id);
        const status = event.currentTarget.dataset.status;
        if (!item || !item.canManage || !((item.status === 'approved' && status === 'paused') || (item.status === 'paused' && status === 'approved'))) return;
        await kit.run(this, async () =>
        {
            await api.call('setItemStatus',
            {
                itemId: item.id,
                status
            });
            await this.loadData();
        }, status === 'paused' ? '已暂停出租' : '已恢复出租');
    },
    changeSection(event)
    {
        this.setData(
        {
            section: event.currentTarget.dataset.id
        });
    },
    async review(event)
    {
        if (!this.guardAdmin()) return;
        const input = event.currentTarget.dataset;
        const approved = input.approved === true || input.approved === 'true';
        if (!approved && !this.data.reviewReason.trim()) return wx.showToast(
        {
            title: '请填写需补充的事项',
            icon: 'none'
        });
        const result = await new Promise(resolve => wx.showModal(
        {
            title: approved ? '确认审核通过' : '退回补充资料',
            content: input.kind === 'verification' ? '请核对校内身份证明与监护安排，再提交审核结果。' : '请确认所有权、设备状态及图片文字没有泄露价格或联系方式。',
            success: resolve
        }));
        if (!result.confirm) return;
        await kit.run(this, async () =>
        {
            const payload =
            {
                approved,
                reason: this.data.reviewReason.trim()
            };
            payload[input.kind === 'verification' ? 'userId' : 'itemId'] = input.id;
            await api.call(input.kind === 'verification' ? 'adminReviewVerification' :
                'adminReviewItem', payload);
            this.setData(
            {
                reviewReason: ''
            });
            await this.loadData();
        }, '审核结果已保存');
    },
    selectOrder(event)
    {
        if (!this.guardAdmin()) return;
        const selectedOrder = this.data.orders.find(order => order.id === event.currentTarget.dataset.id);
        if (!selectedOrder) return;
        let purposeIndex = 0;
        if (selectedOrder.status === 'pendingPickup') purposeIndex = 1;
        if (selectedOrder.status === 'renting') purposeIndex = 2;
        if (selectedOrder.status === 'pendingResolution' || selectedOrder.status === 'completed') purposeIndex =
            3;
        this.setData(
        {
            selectedOrder,
            selectedOrderId: selectedOrder.id,
            purposeIndex,
            credentialCode: '',
            notes: '',
            proofFiles: [],
            checked: [],
            disputedAmount: ''
        });
    },
    choosePurpose(event)
    {
        this.setData(
        {
            purposeIndex: Number(event.detail.value)
        });
    },
    changeChecklist(event)
    {
        this.setData(
        {
            checked: event.detail.value
        });
    },
    chooseInspection(event)
    {
        this.setData(
        {
            inspectionIndex: Number(event.detail.value)
        });
    },
    async chooseEvidence()
    {
        if (!this.guardAdmin()) return;
        if (this.data.proofFiles.length >= 6) return;
        await kit.run(this, async () => this.setData(
        {
            proofFiles: this.data.proofFiles.concat(await kit.uploadImages('evidence', 6 -
                this.data.proofFiles.length))
        }));
    },
    async submitHandoff()
    {
        if (!this.guardAdmin()) return;
        if (!this.data.selectedOrder) return;
        if (this.data.checked.length !== 2) return wx.showToast(
        {
            title: '请完成两项检查',
            icon: 'none'
        });
        if (!this.data.credentialCode.trim()) return wx.showToast(
        {
            title: '请输入本人出示的凭证',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            await api.call('recordHandoff',
            {
                orderId: this.data.selectedOrderId,
                purpose: purposeOptions[this.data.purposeIndex].id,
                code: this.data.credentialCode.trim(),
                notes: this.data.notes.trim(),
                proofFiles: this.data.proofFiles,
                accessoriesChecked: true,
                conditionChecked: true
            });
            this.setData(
            {
                credentialCode: '',
                proofFiles: [],
                notes: '',
                checked: []
            });
            await this.loadData();
        }, '交接记录已保存');
    },
    async submitInspection()
    {
        if (!this.guardAdmin()) return;
        if (!this.data.notes.trim()) return wx.showToast(
        {
            title: '请填写验机记录',
            icon: 'none'
        });
        if (this.data.inspectionIndex === 1 && !/^\d+(\.\d{1,2})?$/.test(this.data.disputedAmount))
            return wx.showToast(
            {
                title: '请填写有效的争议金额',
                icon: 'none'
            });
        await kit.run(this, async () =>
        {
            await api.call('inspectReturn',
            {
                orderId: this.data.selectedOrderId,
                result: this.data.inspectionIndex === 0 ? 'passed' : 'disputed',
                notes: this.data.notes.trim(),
                proofFiles: this.data.proofFiles,
                disputedCents: this.data.inspectionIndex === 1 ? Math.round(Number(this
                    .data.disputedAmount) * 100) : 0
            });
            this.setData(
            {
                proofFiles: [],
                notes: '',
                disputedAmount: ''
            });
            await this.loadData();
        }, '验收结果已保存');
    },
    async processFunds(event)
    {
        if (!this.guardAdmin()) return;
        const input = event.currentTarget.dataset;
        const names =
        {
            depositRefund: '押金退款',
            rentRefund: '租金退款',
            settlement: '出租人结算'
        };
        const result = await new Promise(resolve => wx.showModal(
        {
            title: (api.isDemo() ? '演示' : '发起') + names[input.kind],
            content: api.isDemo() ? '将使用本地模拟支付记录，不会发生真实资金划转。' : '请核对订单和渠道记录，系统将校验可处理金额及处理条件。',
            success: resolve
        }));
        if (!result.confirm) return;
        await kit.run(this, async () =>
        {
            await api.call('adminProcessFunds',
            {
                orderId: input.id,
                kind: input.kind
            });
            await this.loadData();
        }, '资金记录已刷新');
    },
    changeSetting(event)
    {
        this.setData(
        {
            [event.currentTarget.dataset.field]: event.detail.value
        });
    },
    async saveSettings()
    {
        if (!this.guardAdmin()) return;
        await kit.run(this, async () =>
        {
            await api.call('adminUpdateSettings',
            {
                acceptingOrders: this.data.acceptingOrders,
                couponsEnabled: this.data.couponsEnabled,
                announcements: this.data.announcementsText.split('\n').map(text => text
                    .trim()).filter(Boolean),
                serviceHours:
                {
                    start: this.data.serviceStart,
                    end: this.data.serviceEnd,
                    capacity: Number(this.data.capacity)
                }
            });
            await this.loadData();
        }, '运营设置已保存');
    },
    openOrder(event)
    {
        wx.navigateTo(
        {
            url: '/pages/order-detail/index?orderId=' + event.currentTarget.dataset.id
        });
    },
    openTicket(event)
    {
        wx.navigateTo(
        {
            url: '/pages/ticket-detail/index?ticketId=' + event.currentTarget.dataset.id
        });
    }
});
