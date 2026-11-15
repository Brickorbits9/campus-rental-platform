const api = require('../services/api');

const statusLabels =
{
    draft: '草稿',
    pending: '待审核',
    approved: '已上架',
    rejected: '未通过',
    paused: '已暂停',
    pendingOwner: '待出租人确认',
    pendingPayment: '待付款',
    pendingDropoff: '待出租人交付',
    pendingPickup: '待领取',
    renting: '租赁中',
    pendingInspection: '待归还验收',
    pendingResolution: '验收与资金处理中',
    completed: '已完成',
    cancelled: '已取消'
};

const eventLabels =
{
    created: '租赁申请已提交',
    accepted: '出租人已确认档期',
    rejected: '出租人未接受申请',
    cancelled: '订单已取消',
    expired: '订单超时关闭',
    paymentConfirmed: '付款已确认',
    latePaymentRefundRequired: '关闭后到账，进入退款核对',
    ownerDrop: '出租人已向平台交付',
    borrowerPickup: '承租人已领取',
    borrowerReturn: '承租人已归还',
    ownerCollect: '出租人已取回',
    returnInspected: '平台已完成归还验收',
    inspectionConfirmed: '出租人确认验收无异议',
    disputeReviewed: '平台已复核争议金额',
    extensionRequested: '承租人申请续租',
    extensionAccepted: '出租人同意续租',
    extensionRejected: '出租人未接受续租',
    extensionPaid: '续租付款已确认',
    lateExtensionRefundRequired: '逾期续租到账，进入退款核对',
    depositRefund: '押金退款记录已更新',
    rentRefund: '租金退款记录已更新',
    settlement: '出租人结算记录已更新'
};

function money(value)
{
    const amount = Number(value || 0) / 100;
    return amount.toFixed(amount % 1 ? 2 : 0);
}

function dateLabel(value)
{
    if (!value)
    {
        return '尚未记录';
    }
    const date = new Date(value);
    const pad = number => String(number).padStart(2, '0');
    return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isoDate(value)
{
    const date = new Date(value);
    const pad = number => String(number).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function defaultPeriod(offset = 2)
{
    const start = new Date(api.getDemoNow());
    start.setDate(start.getDate() + offset);
    start.setHours(18, 0, 0, 0);
    const end = new Date(start.getTime() + 86400000);
    return (
    {
        startDate: isoDate(start),
        startTime: '18:00',
        endDate: isoDate(end),
        endTime: '18:00'
    });
}

function period(data)
{
    return (
    {
        startAt: new Date(`${data.startDate}T${data.startTime}:00+08:00`).getTime(),
        endAt: new Date(`${data.endDate}T${data.endTime}:00+08:00`).getTime()
    });
}

function decorateItem(item)
{
    return Object.assign(
    {

    }, item,
    {
        rentText: item.dailyRentCents === undefined ? '' : money(item.dailyRentCents),
        weeklyRentText: item.weeklyRentCents === undefined || item.weeklyRentCents === null ? '' : money(item.weeklyRentCents),
        depositText: item.depositCents === undefined || item.depositCents === null ? '' : money(item.depositCents),
        depositConfigured: Number.isSafeInteger(item.depositCents) && item.depositCents >= 0,
        statusLabel: statusLabels[item.status] || item.status,
        image: (item.images && item.images[0]) || item.image || '/assets/products/equipment-placeholder.png'
    });
}

function rentalPricingText(quote)
{
    const pricing = quote && quote.pricingBreakdown;
    if (!pricing)
    {
        return quote && quote.dailyRentCents !== undefined ? '¥' + money(quote.dailyRentCents) + ' × ' + quote.days + '天' : '';
    }
    const parts = [];
    if (pricing.weeklyUnits > 0)
    {
        parts.push('周租 ¥' + money(pricing.weeklyRentCents) + ' × ' + pricing.weeklyUnits + '周');
    }
    if (pricing.dailyUnits > 0)
    {
        parts.push('日租 ¥' + money(pricing.dailyRentCents) + ' × ' + pricing.dailyUnits + '天');
    }
    let text = parts.join(' + ');
    if (pricing.weeklyUnits * 7 + pricing.dailyUnits > pricing.days)
    {
        text += '（实际租期' + pricing.days + '天）';
    }
    return text;
}

function decorateOrder(order)
{
    const quote = order.quote ||
    {

    };
    return Object.assign(
    {

    }, order,
    {
        statusLabel: statusLabels[order.status] || order.status,
        startLabel: dateLabel(order.startAt),
        endLabel: dateLabel(order.endAt),
        createdLabel: dateLabel(order.createdAt),
        itemImage: order.itemImage || '/assets/products/equipment-placeholder.png',
        pricingText: rentalPricingText(quote),
        rentText: money(quote.rentCents),
        payableText: money(quote.payableCents),
        ownerReceivableText: money(quote.ownerReceivableCents),
        depositText: money(quote.depositCents),
        borrowerFeeText: money(quote.borrowerFeeCents),
        ownerFeeText: money(quote.ownerFeeCents),
        feePercent: Number(quote.feeBps || 0) / 100,
        events: (order.events || []).map(event => Object.assign(
        {

        }, event,
        {
            timeLabel: dateLabel(event.at || event.createdAt),
            label: event.label || event.message || eventLabels[event.type] || statusLabels[event.type] || '订单记录已更新'
        }))
    });
}

async function refreshSession(page)
{
    const session = await getApp().refreshSession();
    const user = session.user || null;
    const verified = Boolean(user && user.verificationStatus === 'approved');
    page.setData(
    {
        user,
        verified,
        isDemo: api.isDemo(),
        isAdmin: Boolean(user && user.ownerAdministrator === true && !api.isDemo()),
        verificationLabel: api.isDemo() ? '本地浏览，未进行真实认证' : (user && user.ownerAdministrator === true ? '负责人身份已核验' : (user ? (
        {
            approved: '校内认证已通过',
            pending: '认证审核中',
            rejected: '认证需补充',
            unverified: '尚未完成校内认证'
        } [user.verificationStatus] || '尚未完成校内认证') : '登录后开启校园租赁'))
    });
    return session;
}

function setTab(page, index)
{
    if (page.getTabBar && page.getTabBar())
    {
        page.getTabBar().setData(
        {
            selected: index
        });
    }
}

function promptLogin()
{
    const user = getApp().globalData.user;
    const pending = Boolean(user && user.verificationStatus === 'pending');
    wx.showModal(
    {
        title: user ? (pending ? '认证审核中' : '请先完成认证') : '请先登录',
        content: pending ? '资料正在审核，你可以继续浏览首页、租赁和我的。审核通过后即可查看租金并参与交易。' : '登录并完成校内认证后，即可查看租金、发布设备和下单。你可以先浏览首页、租赁和我的。',
        confirmText: user ? (pending ? '查看进度' : '去认证') : '去登录',
        cancelText: '继续浏览',
        success(result)
        {
            if (result.confirm)
            {
                wx.navigateTo(
                {
                    url: user ? '/pages/verification/index' : '/pages/login/index'
                });
            }
        }
    });
}

function guard()
{
    const user = getApp().globalData.user;
    if (!user || user.verificationStatus !== 'approved')
    {
        promptLogin();
        return false;
    }
    return true;
}

async function load(page, task)
{
    page.setData(
    {
        loading: true,
        error: ''
    });
    try
    {
        await refreshSession(page);
        await task();
    }
    catch (error)
    {
        page.setData(
        {
            error: error.message || '网络连接暂时不可用，请稍后重试。'
        });
    }
    finally
    {
        page.setData(
        {
            loading: false
        });
        wx.stopPullDownRefresh();
    }
}

async function run(page, task, successMessage)
{
    if (page.data.busy)
    {
        return;
    }
    page.setData(
    {
        busy: true
    });
    try
    {
        const result = await task();
        if (successMessage)
        {
            wx.showToast(
            {
                title: successMessage,
                icon: 'success'
            });
        }
        return result;
    }
    catch (error)
    {
        wx.showModal(
        {
            title: '暂时无法完成',
            content: error.message || '请稍后再试。',
            showCancel: false
        });
        return null;
    }
    finally
    {
        page.setData(
        {
            busy: false
        });
    }
}

function chooseImages(count = 6)
{
    return new Promise((resolve, reject) =>
    {
        if (wx.chooseMedia)
        {
            wx.chooseMedia(
            {
                count,
                mediaType: ['image'],
                sourceType: ['album', 'camera'],
                success(result)
                {
                    resolve(result.tempFiles.map(file => file.tempFilePath));
                },
                fail(error)
                {
                    if ((error.errMsg || '').includes('cancel'))
                    {
                        resolve([]);
                    }
                    else
                    {
                        reject(new Error('暂时无法读取照片，请检查相机或相册权限。'));
                    }
                }
            });
        }
        else
        {
            wx.chooseImage(
            {
                count,
                success: result => resolve(result.tempFilePaths),
                fail: () => resolve([])
            });
        }
    });
}

async function uploadImages(kind, count)
{
    const paths = await chooseImages(count);
    return Promise.all(paths.map(path => api.upload(path, kind)));
}

function previewImages(event)
{
    const files = event.currentTarget.dataset.files || [];
    if (files.length)
    {
        wx.previewImage(
        {
            current: files[Number(event.currentTarget.dataset.index || 0)],
            urls: files
        });
    }
}

function bindField(event)
{
    this.setData(
    {
        [event.currentTarget.dataset.field]: event.detail.value
    });
}

function openRules(event)
{
    wx.navigateTo(
    {
        url: '/pages/rules/index?type=' + (event.currentTarget.dataset.type || 'rental')
    });
}

function commonMethods()
{
    return (
    {
        bindField,
        openRules,
        previewImages,
        promptLogin,
        onPullDownRefresh()
        {
            this.loadData();
        }
    });
}

module.exports =
{
    money,
    dateLabel,
    isoDate,
    defaultPeriod,
    period,
    decorateItem,
    decorateOrder,
    rentalPricingText,
    refreshSession,
    setTab,
    promptLogin,
    guard,
    load,
    run,
    uploadImages,
    previewImages,
    commonMethods,
    statusLabels
};
