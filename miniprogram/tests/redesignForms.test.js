const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const projectPath = path.resolve(__dirname, '..');

function loadPage(pageName, options =
{
})
{
    const calls = [];
    const toasts = [];
    const api =
    {
        isDemo()
        {
            return true;
        },
        async call(action, payload)
        {
            calls.push(
            {
                action,
                payload
            });
            if (action === 'listMyItems') return (
            {
                items: options.items || []
            });
            if (action === 'saveItem') return (
            {
                item:
                {
                    id: 'savedItem'
                }
            });
            return (
            {
                user: null
            });
        },
        getDemoRoles()
        {
            return [];
        }
    };
    const kit =
    {
        commonMethods()
        {
            return (
            {
            });
        },
        isoDate()
        {
            return '2026-10-28';
        },
        money(value)
        {
            return (Number(value || 0) / 100).toFixed(2);
        },
        guard()
        {
            return true;
        },
        async load(page, task)
        {
            return task();
        },
        async run(page, task)
        {
            if (page.data.busy) return;
            page.data.busy = true;
            try
            {
                return await task();
            }
            catch (error)
            {
                return null;
            }
            finally
            {
                page.data.busy = false;
            }
        },
        async uploadImages()
        {
            if (options.uploadError) throw new Error('upload failed');
            return options.uploadedFiles || [];
        },
        decorateItem(item)
        {
            return Object.assign(
            {
                image: item.images && item.images[0] || item.image || '/assets/products/equipment-placeholder.png'
            }, item);
        }
    };
    let definition;
    const filename = path.join(projectPath, 'miniprogram/pages', pageName, 'index.js');
    new vm.Script(fs.readFileSync(filename, 'utf8'),
    {
        filename
    }).runInNewContext(
    {
        require(request)
        {
            if (request.includes('services/api')) return api;
            if (request.includes('components/helpers')) return kit;
            throw new Error(request);
        },
        Page(value)
        {
            definition = value;
        },
        getApp()
        {
            return (
            {
                async refreshSession()
                {
                    return (
                    {
                        user: null
                    });
                }
            });
        },
        wx:
        {
            showToast(value)
            {
                toasts.push(value.title);
            },
            showModal()
            {
            },
            redirectTo()
            {
            },
            switchTab()
            {
            }
        }
    });
    const page = Object.assign(
    {
    }, definition);
    page.data = JSON.parse(JSON.stringify(definition.data));
    page.setData = function setData(values)
    {
        for (const [key, value] of Object.entries(values))
        {
            const parts = key.split('.');
            if (parts.length === 1)
            {
                this.data[key] = value;
            }
            else
            {
                this.data[parts[0]][parts[1]] = value;
            }
        }
    };
    return (
    {
        page,
        calls,
        toasts
    });
}

test('登录及校内认证的同意选项仍默认未勾选', function preserveConsentDefaults()
{
    assert.equal(loadPage('login').page.data.agreement, false);
    const verification = loadPage('verification').page;
    assert.equal(verification.data.consent, false);
    assert.equal(verification.data.guardianConsent, false);
    assert.equal(loadPage('publish').page.data.ownership, false);
});

test('认证表单将原有校验原因呈现在对应字段', async function showVerificationErrors()
{
    const fixture = loadPage('verification');
    await fixture.page.submit();
    assert.equal(fixture.page.data.fieldErrors.realName, '请填写姓名');
    assert.equal(fixture.calls.length, 0);
    fixture.page.data.realName = '同学';
    await fixture.page.submit();
    assert.equal(fixture.page.data.fieldErrors.proofFiles, '请上传校内身份材料');
    fixture.page.data.proofFiles = ['proof.png'];
    await fixture.page.submit();
    assert.equal(fixture.page.data.fieldErrors.consent, '请确认资料用途');
    fixture.page.data.consent = true;
    fixture.page.data.ageIndex = 1;
    await fixture.page.submit();
    assert.equal(fixture.page.data.fieldErrors.guardianConsent, '请确认监护核验安排');
    assert.equal(fixture.calls.length, 0);
});

test('发布表单保留日价、周价与押金校验且未越过提交边界', async function preservePublishValidation()
{
    const fixture = loadPage('publish');
    const submitEvent =
    {
        currentTarget:
        {
            dataset:
            {
                submit: true
            }
        }
    };
    fixture.page.data.title = '设备';
    fixture.page.data.dailyRent = '40';
    fixture.page.data.weeklyRent = '200';
    fixture.page.data.depositMode = 'custom';
    fixture.page.data.depositAmount = '41';
    await fixture.page.save(submitEvent);
    assert.equal(fixture.page.data.fieldErrors.depositAmount, '押金不能超过一天租金');
    fixture.page.data.depositAmount = '40';
    fixture.page.data.weeklyRent = '200.000';
    await fixture.page.save(submitEvent);
    assert.equal(fixture.page.data.fieldErrors.weeklyRent, '请填写有效的每周租金');
    fixture.page.data.weeklyRent = '200';
    await fixture.page.save(submitEvent);
    assert.equal(fixture.page.data.fieldErrors.images, '请至少上传一张设备照片');
    fixture.page.data.images = ['equipment.png'];
    await fixture.page.save(submitEvent);
    assert.equal(fixture.page.data.fieldErrors.ownership, '请确认设备出租权属');
    assert.equal(fixture.calls.length, 0);
});

test('上传失败显示可重试状态并保留原照片', async function preserveUploadFailure()
{
    const fixture = loadPage('publish',
    {
        uploadError: true
    });
    fixture.page.data.images = ['original.png'];
    await fixture.page.addImages();
    assert.equal(fixture.page.data.images[0], 'original.png');
    assert.equal(fixture.page.data.uploading, false);
    assert.equal(fixture.page.data.uploadFailed, true);
});

test('发布原有删除操作保留其余照片与不可租日期', function preserveRemovalActions()
{
    const fixture = loadPage('publish');
    fixture.page.data.images = ['first.png', 'second.png'];
    fixture.page.data.unavailable = [
    {
        startAt: 1
    },
    {
        startAt: 2
    }];
    const event =
    {
        currentTarget:
        {
            dataset:
            {
                index: 0
            }
        }
    };
    fixture.page.removeImage(event);
    fixture.page.removeBlockedDate(event);
    assert.equal(fixture.page.data.images.length, 1);
    assert.equal(fixture.page.data.images[0], 'second.png');
    assert.equal(fixture.page.data.unavailable.length, 1);
    assert.equal(fixture.page.data.unavailable[0].startAt, 2);
});

test('我的设备仅将真实图片作为实拍并清楚描述当前状态', async function displayActualEquipmentPhotos()
{
    const fixture = loadPage('my-items',
    {
        items: [
        {
            id: 'placeholderItem',
            images: ['/assets/products/pocket4-placeholder.png'],
            status: 'pending'
        },
        {
            id: 'actualItem',
            images: ['cloud://environment/photo.jpg'],
            status: 'approved'
        }]
    });
    await fixture.page.loadData();
    assert.equal(fixture.page.data.items[0].photoPending, true);
    assert.match(fixture.page.data.items[0].statusDescription, /正在审核/);
    assert.equal(fixture.page.data.items[1].photoPending, false);
    assert.match(fixture.page.data.items[1].statusDescription, /已通过上架审核/);
});
