const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function deferredResult()
{
    let resolve;
    let reject;
    const promise = new Promise(function createDeferred(success, failure)
    {
        resolve = success;
        reject = failure;
    });
    return (
    {
        promise,
        resolve,
        reject
    });
}

function loadPage(pageName, handler)
{
    let definition;
    const calls = [];
    const toasts = [];
    const api =
    {
        call(action, payload)
        {
            calls.push(
            {
                action,
                payload
            });
            return handler(action, payload);
        },
        getDemoNow()
        {
            return Date.parse('2026-10-27T10:00:00+08:00');
        }
    };
    const helpers =
    {
        defaultPeriod()
        {
            return (
            {
                startDate: '2026-10-29',
                endDate: '2026-10-30',
                startTime: '18:00',
                endTime: '18:00'
            });
        },
        commonMethods()
        {
            return (
            {
            });
        },
        period(data)
        {
            return (
            {
                startAt: Date.parse(data.startDate + 'T' + data.startTime + ':00+08:00'),
                endAt: Date.parse(data.endDate + 'T' + data.endTime + ':00+08:00')
            });
        },
        money(value)
        {
            return String(Number(value) / 100);
        },
        rentalPricingText()
        {
            return '按订单报价计费';
        },
        guard()
        {
            return true;
        },
        async load(page, task)
        {
            await task();
        },
        decorateOrder(order)
        {
            return Object.assign(
            {
            }, order);
        },
        dateLabel(value)
        {
            return String(value);
        },
        isoDate(value)
        {
            return new Date(value).toISOString().slice(0, 10);
        }
    };
    const filename = path.resolve(__dirname, '../miniprogram/pages/' + pageName + '/index.js');
    new vm.Script(fs.readFileSync(filename, 'utf8'),
    {
        filename
    }).runInNewContext(
    {
        require(request)
        {
            return request.endsWith('/api') ? api : helpers;
        },
        wx:
        {
            showToast(options)
            {
                toasts.push(options);
            }
        },
        Page(value)
        {
            definition = value;
        }
    });
    const page = Object.assign(
    {
    }, definition);
    page.data = JSON.parse(JSON.stringify(definition.data));
    page.setData = function setData(values)
    {
        Object.assign(this.data, values);
    };
    return (
    {
        page,
        calls,
        toasts
    });
}

function quoteResult(payableCents)
{
    return (
    {
        quote:
        {
            rentCents: payableCents,
            borrowerFeeCents: 0,
            ownerFeeCents: 0,
            depositCents: 0,
            payableCents,
            feeBps: 1000
        }
    });
}

test('切换租期时旧报价不能提前结束更新状态或覆盖新报价', async function preserveLatestQuote()
{
    const requests = [deferredResult(), deferredResult()];
    const fixture = loadPage('detail', function quoteOrder()
    {
        return requests[fixture.calls.length - 1].promise;
    });
    fixture.page.data.quote = quoteResult(5000).quote;
    const first = fixture.page.loadQuote();
    assert.equal(fixture.page.data.quote, null);
    fixture.page.data.endDate = '2026-10-31';
    const second = fixture.page.loadQuote();
    requests[0].resolve(quoteResult(1000));
    await first;
    assert.equal(fixture.page.data.quoting, true);
    assert.equal(fixture.page.data.quote, null);
    requests[1].resolve(quoteResult(2000));
    await second;
    assert.equal(fixture.page.data.quoting, false);
    assert.equal(fixture.page.data.quote.payableCents, 2000);
    assert.equal(fixture.calls[1].payload.endAt, Date.parse('2026-10-31T18:00:00+08:00'));
});

test('较早报价的迟到失败不能清空已成功的新报价', async function ignoreStaleQuoteError()
{
    const requests = [deferredResult(), deferredResult()];
    const fixture = loadPage('detail', function quoteOrder()
    {
        return requests[fixture.calls.length - 1].promise;
    });
    const first = fixture.page.loadQuote();
    const second = fixture.page.loadQuote();
    requests[1].resolve(quoteResult(3000));
    await second;
    requests[0].reject(new Error('旧租期不可预约'));
    await first;
    assert.equal(fixture.page.data.quoting, false);
    assert.equal(fixture.page.data.quote.payableCents, 3000);
    assert.equal(fixture.page.data.quoteError, '');
});

test('报价更新中直接触发申请也不会提交旧金额对应的订单', async function blockChangingQuoteSubmission()
{
    const fixture = loadPage('detail', function rejectUnexpectedRequest()
    {
        throw new Error('不应调用业务接口');
    });
    fixture.page.data.quoting = true;
    fixture.page.data.agreement = true;
    fixture.page.data.quote = quoteResult(1000).quote;
    await fixture.page.requestOrder();
    assert.equal(fixture.calls.length, 0);
    assert.equal(fixture.toasts[0].title, '正在更新报价，请稍候');
});

test('订单已完成但设备仍在平台时继续准确提示出租人取回', async function preserveCollectionTask()
{
    const order =
    {
        id: 'completedOrder',
        ownerId: 'owner',
        borrowerId: 'borrower',
        status: 'completed',
        custodyStatus: 'platformAfterInspection',
        endAt: Date.parse('2026-10-29T18:00:00+08:00'),
        paymentStatus: 'paid',
        depositStatus: 'refunding',
        settlementStatus: 'processing'
    };
    const fixture = loadPage('order-detail', async function getOrder()
    {
        return (
        {
            order,
            actions: ['ownerCollect']
        });
    });
    fixture.page.data.user =
    {
        id: 'owner'
    };
    await fixture.page.loadData();
    assert.match(fixture.page.data.nextStepCopy, /设备仍在平台/);
    assert.equal(fixture.page.data.purposeOptions[0].purpose, 'ownerCollect');
    assert.equal(fixture.page.data.paymentLabel, '已支付');
    assert.equal(fixture.page.data.depositLabel, '退款处理中');
    assert.equal(fixture.page.data.settlementLabel, '处理中');
});
